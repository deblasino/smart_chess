import { Chess } from 'chess.js';
import { mateIn, playUci } from './chess';
import type { Evaluator } from './engine';
import { CATEGORY, explain } from './texts';
import type { Category, Game, LichessPuzzle, Mistake } from './types';

/** Un esercizio pronto da giocare, qualunque sia la provenienza. */
export interface Exercise {
  id: string;
  source: 'mie' | 'lichess';
  category: Category;
  fen: string;
  lastMove: string | null;
  accept: string[];
  line: string[];
  /** Quante mosse deve trovare chi risolve. */
  steps: number;
  mate: boolean;
  title: string;
  task: string;
  outcome: string;
  link: { href: string; label: string };
}

const matto = (n: number) => `matto in ${n}`;

export function fromMistake(m: Mistake, game: Game): Exercise {
  const p = m.puzzle!;
  const mine = p.kind === 'trova';
  return {
    id: m.id,
    source: 'mie',
    category: m.category,
    fen: p.fen,
    lastMove: p.lastMove,
    accept: p.accept,
    line: p.line,
    steps: p.mateIn ?? 1,
    mate: p.mateIn !== null,
    title: `Dalla tua partita con ${game.opponent}`,
    task: p.mateIn
      ? mine ? `Trova il ${matto(p.mateIn)}.` : `Ora giochi per l’avversario: trova il ${matto(p.mateIn)}.`
      : mine ? 'Qui hai sbagliato. Trova la mossa migliore.' : 'Ora giochi per l’avversario: punisci il tuo errore.',
    outcome: `${CATEGORY[m.category].name}. ${explain(m)}`,
    link: { href: `#/partite/${game.id}/${m.ply + 1}`, label: 'Rivedi la partita' },
  };
}

export function fromLichess(p: LichessPuzzle, category: Category): Exercise {
  const steps = Math.ceil(p.solution.length / 2);
  const end = new Chess(p.fen);
  p.solution.forEach((u) => playUci(end, u));
  const mate = end.isCheckmate();
  return {
    id: p.id,
    source: 'lichess',
    category,
    fen: p.fen,
    lastMove: p.lastMove,
    accept: [p.solution[0]],
    line: p.solution,
    steps,
    mate,
    title: 'Puzzle di Lichess',
    task: mate ? `Trova il ${matto(steps)}.` : steps === 1 ? 'Trova la mossa migliore.' : `Trova la combinazione: ${steps} mosse.`,
    outcome: `Simile ai tuoi errori “${CATEGORY[category].name}”. Difficoltà ${p.rating}.`,
    link: { href: p.gameUrl, label: 'Apri su Lichess' },
  };
}

export interface Progress {
  fen: string;
  /** Mosse già giocate, da entrambe le parti. */
  played: string[];
}

export type Verdict =
  | { kind: 'wrong' }
  | { kind: 'solved'; progress: Progress }
  | { kind: 'continue'; progress: Progress; reply: string };

/** Giudica una mossa. Il motore serve solo quando un matto si allontana dalla linea prevista. */
export async function judge(ex: Exercise, at: Progress, uci: string, engine: () => Evaluator): Promise<Verdict> {
  const board = new Chess(at.fen);
  playUci(board, uci);
  const mated = board.isCheckmate();
  const n = at.played.length;
  const progress = { fen: board.fen(), played: [...at.played, uci] };
  if (mated) return { kind: 'solved', progress };

  const onLine = at.played.every((m, i) => m === ex.line[i]);
  const expected = onLine && uci === ex.line[n];
  const left = ex.steps - n / 2 - 1;
  const advance = (reply: string): Verdict => {
    const next = new Chess(progress.fen);
    playUci(next, reply);
    return { kind: 'continue', reply, progress: { fen: next.fen(), played: [...progress.played, reply] } };
  };

  if (expected) {
    if (left <= 0 && !ex.mate) return { kind: 'solved', progress };
    const reply = ex.line[n + 1];
    if (reply) return advance(reply);
  }
  if (!ex.mate) {
    return n === 0 && ex.accept.includes(uci) ? { kind: 'solved', progress } : { kind: 'wrong' };
  }
  if (n === 0 && ex.source === 'lichess' && !expected) return { kind: 'wrong' };
  if (n === 0 && !ex.accept.includes(uci)) return { kind: 'wrong' };
  const [defence] = await engine().evaluate(progress.fen, { nodes: 200_000 });
  const m = mateIn(defence.score);
  if (m === null || defence.score > 0 || !defence.pv[0]) return { kind: 'wrong' };
  return advance(defence.pv[0]);
}
