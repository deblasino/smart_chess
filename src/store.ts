import { useSyncExternalStore } from 'react';
import { ANALYSIS_VERSION, analyzeGame } from './lib/analyze';
import { fetchMonth, fetchMonths, ImportError } from './lib/chesscom';
import { db } from './lib/db';
import { Engine } from './lib/engine';
import { fetchPuzzles } from './lib/lichess';
import { nextReview } from './lib/training';
import type { Analysis, Attempt, Game, LichessPuzzle, Mistake, Review, Settings } from './lib/types';

/** Partite scaricate e analizzate per volta: abbastanza per vedere uno schema, poche per un telefono. */
export const BATCH = 20;

export interface State {
  ready: boolean;
  settings: Settings;
  games: Game[];
  analyses: Map<string, Analysis>;
  reviews: Map<string, Review>;
  attempts: Attempt[];
  importing: boolean;
  importError: string | null;
  hasOlder: boolean;
  analysis: { done: number; total: number; fraction: number; current: string } | null;
  analysisError: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  username: '',
  timeClasses: ['rapid', 'blitz', 'daily'],
  difficulty: 'easiest',
  complete: {},
};

let state: State = {
  ready: false,
  settings: DEFAULT_SETTINGS,
  games: [],
  analyses: new Map(),
  reviews: new Map(),
  attempts: [],
  importing: false,
  importError: null,
  hasOlder: false,
  analysis: null,
  analysisError: null,
};
const listeners = new Set<() => void>();

export const getState = () => state;
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useStore = () => useSyncExternalStore(subscribe, getState);

/** Partite nelle cadenze scelte, dalla più recente. */
export const visibleGames = (s: State) => s.games.filter((g) => s.settings.timeClasses.includes(g.timeClass));
export const visibleMistakes = (s: State): Mistake[] =>
  visibleGames(s).flatMap((g) => s.analyses.get(g.key)?.mistakes ?? []);

// --- Avvio e impostazioni -------------------------------------------------

export async function init() {
  const d = await db();
  const settings = { ...DEFAULT_SETTINGS, ...(await d.get('settings', 'me')) };
  set({ settings });
  if (settings.username) await loadUser(settings.username);
  set({ ready: true });
  if (settings.username) void refresh();
}

async function loadUser(username: string) {
  const d = await db();
  const [games, analyses, reviews, attempts] = await Promise.all([
    d.getAllFromIndex('games', 'username', username),
    d.getAll('analyses'),
    d.getAllFromIndex('reviews', 'username', username),
    d.getAllFromIndex('attempts', 'username', username),
  ]);
  set({
    games: games.sort((a, b) => b.endTime - a.endTime),
    analyses: new Map(
      analyses
        .filter((a) => a.version === ANALYSIS_VERSION && a.gameKey.startsWith(`${username}|`))
        .map((a) => [a.gameKey, a]),
    ),
    reviews: new Map(reviews.map((r) => [r.puzzleId, r])),
    attempts,
  });
}

export async function saveSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  set({ settings });
  await (await db()).put('settings', settings, 'me');
}

/** Il nome viene salvato solo se chess.com lo riconosce. */
export async function connect(input: string): Promise<boolean> {
  const username = input.trim().toLowerCase();
  if (!username) return false;
  set({ importing: true, importError: null });
  try {
    await fetchMonths(username);
  } catch (e) {
    set({ importing: false, importError: messageOf(e) });
    return false;
  }
  stopAnalysis();
  set({ importing: false, hasOlder: false });
  await loadUser(username);
  await saveSettings({ username });
  void refresh();
  return true;
}

export async function setTimeClasses(timeClasses: Settings['timeClasses']) {
  await saveSettings({ timeClasses });
  void refresh();
}

const messageOf = (e: unknown) =>
  e instanceof ImportError ? e.message : 'Qualcosa è andato storto durante il download. Riprova.';

// --- Partite ---------------------------------------------------------------

/** Un mese è completo se è stato scaricato quando era già finito da almeno un giorno. */
function isClosed(month: string, now: number): boolean {
  const [y, m] = month.split('/').map(Number);
  return now > Date.UTC(y, m, 2);
}

/** Scarica i mesi mancanti, dal più recente, finché `needed` lo chiede. */
async function importGames(needed: (s: State, month: string) => boolean) {
  if (state.importing || !state.settings.username) return;
  const username = state.settings.username;
  const same = () => state.settings.username === username;
  set({ importing: true, importError: null });
  try {
    const complete = new Set(state.settings.complete[username]);
    let left = (await fetchMonths(username)).filter((m) => !complete.has(m));
    while (left.length && same() && needed(state, left[0])) {
      const month = left[0];
      const fresh = await fetchMonth(username, month);
      if (!same()) return;
      await addGames(fresh);
      left = left.slice(1);
      if (isClosed(month, Date.now())) {
        complete.add(month);
        await saveSettings({ complete: { ...state.settings.complete, [username]: [...complete] } });
      }
    }
    if (same()) set({ hasOlder: left.length > 0 });
  } catch (e) {
    if (same()) set({ importError: messageOf(e) });
  } finally {
    set({ importing: false });
  }
}

async function addGames(fresh: Game[]) {
  const known = new Set(state.games.map((g) => g.key));
  const added = fresh.filter((g) => !known.has(g.key));
  if (!added.length) return;
  const tx = (await db()).transaction('games', 'readwrite');
  await Promise.all([...added.map((g) => tx.store.put(g)), tx.done]);
  set({ games: [...state.games, ...added].sort((a, b) => b.endTime - a.endTime) });
}

const monthOf = (g: Game) => {
  const d = new Date(g.endTime * 1000);
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Scarica le partite nuove e analizza le più recenti. */
export async function refresh() {
  const newest = state.games[0] ? monthOf(state.games[0]) : '';
  await importGames((s, month) => (newest !== '' && month >= newest) || visibleGames(s).length < BATCH);
  void analyzeRecent();
}

export async function loadOlder() {
  const target = visibleGames(state).length + BATCH;
  await importGames((s) => visibleGames(s).length < target);
}

// --- Analisi ---------------------------------------------------------------

let run = 0;

export function stopAnalysis() {
  run++;
  set({ analysis: null });
}

export const analyzeRecent = () => analyze(visibleGames(state).slice(0, BATCH));

export async function analyzeMore() {
  const todo = visibleGames(state).filter((g) => !state.analyses.has(g.key));
  await analyze(todo.slice(0, BATCH));
}

export async function analyze(games: Game[]) {
  const queue = games.filter((g) => !state.analyses.has(g.key));
  if (!queue.length) return;
  const mine = ++run;
  const cancelled = () => mine !== run;
  let engine: Engine | null = null;
  let lock: WakeLockSentinel | null = null;
  set({ analysisError: null, analysis: { done: 0, total: queue.length, fraction: 0, current: queue[0].key } });
  try {
    engine = new Engine();
    // Su telefono lo schermo che si spegne fermerebbe l'analisi.
    lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
    for (const [done, game] of queue.entries()) {
      const result = await analyzeGame(
        game,
        engine,
        (fraction) => !cancelled() && set({ analysis: { done, total: queue.length, fraction, current: game.key } }),
        cancelled,
      );
      if (!result || cancelled()) return;
      await (await db()).put('analyses', result);
      if (cancelled()) return;
      set({ analyses: new Map(state.analyses).set(game.key, result) });
    }
  } catch (e) {
    console.error(e);
    if (!cancelled()) set({ analysisError: 'L’analisi si è interrotta. Le partite già analizzate sono salve.' });
  } finally {
    engine?.close();
    void lock?.release().catch(() => {});
    if (!cancelled()) set({ analysis: null });
  }
}

// --- Allenamento -------------------------------------------------------------

export async function recordAttempt(attempt: Omit<Attempt, 'at' | 'username'>) {
  const now = Date.now();
  const username = state.settings.username;
  const d = await db();
  const full: Attempt = { ...attempt, at: now, username };
  set({ attempts: [...state.attempts, full] });
  await d.add('attempts', full);
  if (attempt.source === 'mie') {
    const review = nextReview(state.reviews.get(attempt.puzzleId), attempt.puzzleId, username, attempt.solved, now);
    set({ reviews: new Map(state.reviews).set(review.puzzleId, review) });
    await d.put('reviews', review);
  }
}

const inFlight = new Map<string, Promise<void>>();

/** Un puzzle mai provato sul tema. Le scorte restano nel browser, così funziona anche senza rete. */
export async function nextLichess(angle: string): Promise<LichessPuzzle | null> {
  const { difficulty } = state.settings;
  const d = await db();
  const available = async () => {
    const tried = new Set(state.attempts.filter((a) => a.source === 'lichess').map((a) => a.puzzleId));
    return (await d.getAll('lichess')).filter(
      (p) => p.angle === angle && p.difficulty === difficulty && !tried.has(p.id),
    );
  };
  const refill = () => {
    const id = `${angle}/${difficulty}`;
    let job = inFlight.get(id);
    if (!job) {
      job = fetchPuzzles(angle, difficulty)
        .then(async (list) => {
          for (const p of list) await d.put('lichess', p);
        })
        .finally(() => inFlight.delete(id));
      inFlight.set(id, job);
    }
    return job;
  };
  let stock = await available();
  if (!stock.length) {
    await refill();
    stock = await available();
  } else if (stock.length < 5) {
    void refill().catch(() => {});
  }
  return stock[0] ?? null;
}
