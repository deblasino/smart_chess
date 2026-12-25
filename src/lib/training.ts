import type { Analysis, Attempt, Category, Game, Mistake, Review } from './types';

const DAY = 86_400_000;
/** Giorni prima di rivedere un esercizio, dopo ogni risposta giusta di fila. */
const INTERVALS = [1, 3, 7, 16, 35];

export function nextReview(previous: Review | undefined, puzzleId: string, username: string, solved: boolean, now: number): Review {
  const box = solved ? Math.min((previous?.box ?? -1) + 1, INTERVALS.length - 1) : 0;
  // Dopo uno sbaglio l'esercizio torna quasi subito, ma non come prossimo della fila.
  return { puzzleId, username, box, due: now + (solved ? INTERVALS[box] * DAY : 10 * 60_000) };
}

export interface CategoryStat {
  category: Category;
  mistakes: Mistake[];
  games: number;
  cost: number;
}

/** Tipi di errore dal più costoso (punti di probabilità di vittoria persi in totale). */
export function rankCategories(mistakes: Mistake[]): CategoryStat[] {
  const by = new Map<Category, Mistake[]>();
  for (const m of mistakes) by.set(m.category, [...(by.get(m.category) ?? []), m]);
  return [...by.entries()]
    .map(([category, list]) => ({
      category,
      mistakes: list,
      games: new Set(list.map((m) => m.gameKey)).size,
      cost: list.reduce((s, m) => s + m.drop, 0),
    }))
    .sort((a, b) => b.cost - a.cost);
}

/** Esercizi già visti e scaduti prima, poi quelli nuovi dalle partite più recenti. */
export function ownQueue(mistakes: Mistake[], reviews: Map<string, Review>, now: number): Mistake[] {
  const usable = mistakes.filter((m) => m.puzzle);
  const due = usable
    .filter((m) => (reviews.get(m.id)?.due ?? Infinity) <= now)
    .sort((a, b) => reviews.get(a.id)!.due - reviews.get(b.id)!.due);
  return [...due, ...usable.filter((m) => !reviews.has(m.id))];
}

/** Sceglie il tema del prossimo puzzle in proporzione a quanto costa ogni tipo di errore. */
export function pickCategory(stats: CategoryStat[], random: number): Category {
  const named = stats.filter((s) => s.category !== 'altro' && s.cost > 0);
  const total = named.reduce((s, c) => s + c.cost, 0);
  if (!total) return 'pezzo_gratis';
  let left = random * total;
  for (const s of named) {
    left -= s.cost;
    if (left <= 0) return s.category;
  }
  return named[0].category;
}

export interface Trend { recent: number; previous: number; size: number }

/** Errori per partita: le ultime `size` partite analizzate contro le `size` precedenti. */
export function trend(games: Game[], analyses: Map<string, Analysis>): Trend | null {
  const counts = games.flatMap((g) => analyses.get(g.key)?.mistakes.length ?? []);
  const size = Math.min(10, Math.floor(counts.length / 2));
  if (size < 5) return null;
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  return { recent: mean(counts.slice(0, size)), previous: mean(counts.slice(size, size * 2)), size };
}

export function solvedToday(attempts: Attempt[], now: number): { solved: number; total: number } {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const today = attempts.filter((a) => a.at >= start);
  return { solved: today.filter((a) => a.solved).length, total: today.length };
}
