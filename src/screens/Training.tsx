import { useCallback, useEffect, useRef, useState } from 'react';
import { Board } from '../components/Board';
import { fenAfter, figurine, lineToSan, turnOf } from '../lib/chess';
import { Engine } from '../lib/engine';
import { fromLichess, fromMistake, judge, type Exercise, type Progress } from '../lib/exercise';
import { anglesFor } from '../lib/lichess';
import { ownQueue, pickCategory, rankCategories, solvedToday } from '../lib/training';
import { CATEGORY, count } from '../lib/texts';
import type { Category, Difficulty } from '../lib/types';
import { getState, nextLichess, recordAttempt, saveSettings, useStore, visibleMistakes } from '../store';

type Phase = 'play' | 'busy' | 'wrong' | 'solved' | 'shown';

const DIFFICULTY: Record<Difficulty, string> = { easiest: 'Facili', easier: 'Medi', normal: 'Difficili' };
const REPLY_DELAY = 350;
const LINE_DELAY = 800;

async function choose(theme: Category | null, turn: number, avoid: string | null): Promise<Exercise | null> {
  const s = getState();
  const mistakes = visibleMistakes(s);
  const stats = rankCategories(mistakes);
  const queue = ownQueue(theme ? mistakes.filter((m) => m.category === theme) : mistakes, s.reviews, Date.now())
    .filter((m) => m.id !== avoid);
  const own = () => {
    const m = queue[0];
    return m ? fromMistake(m, s.games.find((g) => g.key === m.gameKey)!) : null;
  };
  // Due posizioni dalle proprie partite, poi un puzzle di Lichess sullo stesso tipo di errore.
  if (queue.length && turn % 3 !== 2) return own();
  const category = theme ?? pickCategory(stats, Math.random());
  const angles = anglesFor(category, stats.find((c) => c.category === category)?.mistakes.map((m) => m.motif) ?? []);
  try {
    const p = await nextLichess(angles[Math.floor(Math.random() * angles.length)]);
    if (p) return fromLichess(p, category);
  } catch (e) {
    console.warn('Lichess non disponibile', e);
  }
  return own();
}

export function Training({ theme, mistakeId }: { theme: Category | null; mistakeId: string | null }) {
  const s = useStore();
  const [ex, setEx] = useState<Exercise | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Progress>({ fen: '', played: [] });
  const [phase, setPhase] = useState<Phase>('play');
  const [hint, setHint] = useState(false);
  const [revision, setRevision] = useState(0);
  const recorded = useRef(false);
  const turn = useRef(0);
  const token = useRef(0);
  const engine = useRef<Engine | null>(null);

  useEffect(() => () => {
    token.current++;
    engine.current?.close();
    engine.current = null;
  }, []);

  const start = useCallback((next: Exercise | null) => {
    setEx(next);
    setLoading(false);
    setPhase('play');
    setHint(false);
    recorded.current = false;
    if (next) setProgress({ fen: next.fen, played: [] });
  }, []);

  const load = useCallback(async (avoid: string | null) => {
    const mine = ++token.current;
    setLoading(true);
    const next = await choose(theme, turn.current++, avoid);
    if (mine === token.current) start(next);
  }, [theme, start]);

  useEffect(() => {
    if (mistakeId) {
      const st = getState();
      const m = visibleMistakes(st).find((x) => x.id === mistakeId);
      if (m?.puzzle) {
        token.current++;
        start(fromMistake(m, st.games.find((g) => g.key === m.gameKey)!));
        return;
      }
    }
    void load(null);
  }, [mistakeId, load, start]);

  const record = (solved: boolean) => {
    if (recorded.current || !ex) return;
    recorded.current = true;
    void recordAttempt({ puzzleId: ex.id, source: ex.source, category: ex.category, solved });
  };

  const onMove = async (uci: string) => {
    if (!ex) return;
    const mine = ++token.current;
    const from = progress;
    setPhase('busy');
    setProgress({ fen: fenAfter(from.fen, uci), played: [...from.played, uci] });
    let verdict;
    try {
      verdict = await judge(ex, from, uci, () => (engine.current ??= new Engine()));
    } catch (e) {
      console.error(e);
      verdict = { kind: 'wrong' as const };
    }
    if (mine !== token.current) return;
    if (verdict.kind === 'wrong') {
      record(false);
      setTimeout(() => {
        if (mine !== token.current) return;
        setProgress(from);
        setRevision((n) => n + 1);
        setPhase('wrong');
      }, REPLY_DELAY);
    } else if (verdict.kind === 'solved') {
      record(true);
      setProgress(verdict.progress);
      setPhase('solved');
    } else {
      const { progress: next } = verdict;
      setHint(false);
      setTimeout(() => {
        if (mine !== token.current) return;
        setProgress(next);
        setPhase('play');
      }, REPLY_DELAY);
    }
  };

  /** Gioca da sola la linea principale, a partire dalla mossa `from`. */
  const playLine = (from: number) => {
    if (!ex) return;
    const mine = ++token.current;
    let fen = ex.fen;
    ex.line.slice(0, from).forEach((u) => (fen = fenAfter(fen, u)));
    let n = from;
    setProgress({ fen, played: ex.line.slice(0, n) });
    const step = () => {
      if (mine !== token.current || n >= ex.line.length) return;
      fen = fenAfter(fen, ex.line[n++]);
      setProgress({ fen, played: ex.line.slice(0, n) });
      setTimeout(step, LINE_DELAY);
    };
    setTimeout(step, LINE_DELAY / 2);
  };

  const showSolution = () => {
    record(false);
    setPhase('shown');
    playLine(0);
  };
  const next = () => {
    if (mistakeId) window.location.hash = '#/allenamento';
    else void load(ex?.id ?? null);
  };

  const today = solvedToday(s.attempts, Date.now());
  const head = (
    <div className="title-row">
      <h1>{theme ? CATEGORY[theme].name : 'Allenamento'}</h1>
      <label className="select">Puzzle
        <select value={s.settings.difficulty} onChange={(e) => void saveSettings({ difficulty: e.target.value as Difficulty })}>
          {Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
    </div>
  );

  if (!ex) {
    return (
      <section>
        {head}
        <p className="empty">
          {loading ? 'Preparo l’esercizio…' : 'Nessun esercizio disponibile. Controlla la connessione, oppure aspetta che l’analisi trovi i primi errori.'}
        </p>
        {!loading && <button className="primary" onClick={() => void load(null)}>Riprova</button>}
      </section>
    );
  }

  const me = turnOf(ex.fen);
  const n = progress.played.length;
  const onLine = progress.played.every((u, i) => u === ex.line[i]);
  const hintMove = onLine ? ex.line[n] : undefined;
  const over = phase === 'solved' || phase === 'shown';
  const canMove = (phase === 'play' || phase === 'wrong') && turnOf(progress.fen) === me;
  const lastMove = progress.played.at(-1) ?? ex.lastMove;

  return (
    <section>
      {head}
      <div className="play">
        <div className="play-board">
          <Board
            key={ex.id} fen={progress.fen} orientation={me} lastMove={lastMove} revision={revision}
            onMove={canMove ? (u) => void onMove(u) : undefined}
            label={`${ex.task} Muove il ${me === 'w' ? 'Bianco' : 'Nero'}.`}
          />
        </div>
        <div className="play-side">
          <p className="soft">{ex.title}</p>
          <h2 className="task">{ex.task}</h2>
          <p className="to-move"><span className={`disc ${me}`} />Muove il {me === 'w' ? 'Bianco' : 'Nero'}</p>
          <div aria-live="polite">
            {phase === 'wrong' && <div className="verdict bad"><p><strong>Non è questa.</strong> Riprova: guarda prima scacchi e catture.</p></div>}
            {hint && hintMove && !over && <p className="hint">Muovi il pezzo in {hintMove.slice(0, 2)}.</p>}
            {phase === 'solved' && (
              <div className="verdict good"><p><strong>Giusto!</strong> {ex.outcome}</p></div>
            )}
            {phase === 'shown' && (
              <div className="verdict"><p><strong>Soluzione: {figurine(lineToSan(ex.fen, ex.line, ex.steps * 2 - 1).join(' '))}</strong></p><p>{ex.outcome}</p></div>
            )}
          </div>
          {over ? (
            <>
              <button className="primary wide" onClick={next} disabled={loading}>Prossimo</button>
              <div className="button-row">
                {ex.line.length > 1 && <button onClick={() => playLine(0)}>Rivedi la linea</button>}
                <a className="button" href={ex.link.href} {...(ex.source === 'lichess' ? { target: '_blank', rel: 'noreferrer' } : {})}>{ex.link.label}</a>
              </div>
            </>
          ) : (
            <div className="button-row">
              <button onClick={() => { record(false); setHint(true); }} disabled={hint || !hintMove || !canMove}>Aiuto</button>
              <button onClick={showSolution} disabled={phase === 'busy'}>Mostra la soluzione</button>
            </div>
          )}
          <p className="soft today">
            {today.total ? `Oggi: ${today.solved} su ${count(today.total, 'esercizio', 'esercizi')} al primo colpo.` : 'Gli esercizi sbagliati tornano nei giorni successivi.'}
          </p>
        </div>
      </div>
    </section>
  );
}
