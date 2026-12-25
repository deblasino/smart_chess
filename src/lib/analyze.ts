import { Chess } from 'chess.js';
import {
  exchangeGain, fenAfter, lineGain, mateIn, passTurn, phaseOf, PIECE_VALUE, playUci, toUci, turnOf, winPercent,
} from './chess';
import type { Evaluator } from './engine';
import { findMotif, isBackRankMate } from './motifs';
import type { Analysis, Category, Game, Line, Mistake, Motif, Puzzle, Score } from './types';

/** Da aumentare quando cambiano le regole: le partite già viste vengono rianalizzate. */
export const ANALYSIS_VERSION = 1;

const SCAN = { nodes: 50_000 };
const VERIFY = { nodes: 200_000, multipv: 4 };
/** Punti di probabilità di vittoria persi perché una mossa conti come errore. */
export const MISTAKE_DROP = 10;
/** Senza una perdita concreta serve un crollo più netto: il resto è rumore sotto i 1500 punti. */
const VAGUE_DROP = 20;
/** Un matto più lungo di così non è un'occasione realistica a questo livello. */
const MATE_HORIZON = 3;
/** Quanto può essere peggiore della migliore una mossa accettata come soluzione. */
const ACCEPT_MARGIN = 6;

export interface MoveContext {
  fen: string;
  played: string;
  /** Linee dalla posizione di partenza, per il giocatore. */
  best: Line[];
  /** Linee dopo la mossa giocata, per l'avversario. */
  reply: Line[];
  ply: number;
}

function missedMate(before: Score, after: Score): boolean {
  const b = mateIn(before);
  const a = mateIn(after);
  return b !== null && b > 0 && b <= MATE_HORIZON && !(a !== null && a >= 0 && after > 0);
}

export function classify({ fen, played, best, reply, ply }: MoveContext): {
  category: Category;
  motif: Motif | null;
} {
  const before = best[0].score;
  const after = -reply[0].score;
  const bestLine = best[0].pv;
  const punish = reply[0].pv;

  if (missedMate(before, after)) {
    return { category: 'matto_mancato', motif: isBackRankMate(fen, bestLine) ? 'ultima_traversa' : null };
  }
  const replyFen = fenAfter(fen, played);
  const allowed = mateIn(after);
  const already = mateIn(before);
  if (allowed !== null && after < 0 && Math.abs(allowed) <= MATE_HORIZON + 1 && !(already !== null && before < 0)) {
    return { category: 'matto_concesso', motif: isBackRankMate(replyFen, punish) ? 'ultima_traversa' : null };
  }

  const board = new Chess(fen);
  const move = playUci(board, played);
  const taken = move.captured ? PIECE_VALUE[move.captured] : 0;
  const lost = lineGain(replyFen, punish) - taken;
  const missed = lineGain(fen, bestLine) - taken;

  if (lost >= 2 && lost >= missed) {
    const first = punish[0];
    const target = first.slice(2, 4);
    const isCapture = Boolean(board.get(target as never));
    if (isCapture && exchangeGain(replyFen, first) >= 2) {
      const passed = passTurn(fen);
      const wasThere = target !== move.to && passed !== null;
      return { category: wasThere && threatened(passed, first) ? 'minaccia_ignorata' : 'pezzo_in_presa', motif: null };
    }
    return { category: 'tattica_subita', motif: findMotif(replyFen, punish) };
  }
  if (missed >= 2) {
    const target = new Chess(fen).get(bestLine[0].slice(2, 4) as never);
    if (target && exchangeGain(fen, bestLine[0]) >= 2) return { category: 'pezzo_gratis', motif: null };
    return { category: 'tattica_mancata', motif: findMotif(fen, bestLine) };
  }
  return { category: phaseOf(fen, ply) === 'finale' ? 'finale' : 'altro', motif: null };
}

/** La cattura era già possibile e vantaggiosa prima della mossa del giocatore? */
function threatened(passedFen: string, capture: string): boolean {
  try {
    return exchangeGain(passedFen, capture) >= 2;
  } catch {
    return false;
  }
}

function acceptable(lines: Line[]): string[] {
  const top = lines[0].score;
  const topMate = mateIn(top);
  return lines
    .filter((l) => {
      if (topMate !== null && top > 0) {
        const m = mateIn(l.score);
        return m !== null && l.score > 0 && m <= Math.max(topMate, MATE_HORIZON);
      }
      return winPercent(top) - winPercent(l.score) <= ACCEPT_MARGIN;
    })
    .map((l) => l.pv[0]);
}

const CONCEDED: Category[] = ['pezzo_in_presa', 'minaccia_ignorata', 'tattica_subita', 'matto_concesso'];

/**
 * Un esercizio vale solo se la soluzione è quasi obbligata. Quando la posizione di partenza ha
 * troppe mosse buone, si passa dall'altra parte della scacchiera e si punisce l'errore.
 */
export function makePuzzle(id: string, ctx: MoveContext, category: Category, previous: string | null): Puzzle | null {
  const build = (kind: Puzzle['kind'], fen: string, lines: Line[], lastMove: string | null): Puzzle | null => {
    if (new Chess(fen).moves().length < 3) return null;
    const accept = acceptable(lines);
    if (accept.length > 2) return null;
    const m = mateIn(lines[0].score);
    return {
      id, kind, fen, lastMove, accept,
      line: lines[0].pv.slice(0, 7),
      mateIn: m !== null && m > 0 && m <= MATE_HORIZON ? m : null,
    };
  };
  const find = build('trova', ctx.fen, ctx.best, previous);
  if (find || !CONCEDED.includes(category)) return find;
  return build('punisci', fenAfter(ctx.fen, ctx.played), ctx.reply, ctx.played);
}

export async function analyzeGame(
  game: Game,
  engine: Evaluator,
  onProgress: (fraction: number) => void = () => {},
  cancelled: () => boolean = () => false,
): Promise<Analysis | null> {
  const chess = new Chess();
  const fens = [chess.fen()];
  const ucis: string[] = [];
  const sans: string[] = [];
  for (const san of game.moves) {
    const m = chess.move(san);
    ucis.push(toUci(m));
    sans.push(m.san);
    fens.push(chess.fen());
  }

  const scan: Line[] = [];
  for (let i = 0; i < fens.length; i++) {
    if (cancelled()) return null;
    scan.push((await engine.evaluate(fens[i], SCAN))[0]);
    onProgress((i + 1) / fens.length);
  }

  const mistakes: Mistake[] = [];
  for (let ply = 0; ply < ucis.length; ply++) {
    const fen = fens[ply];
    if (turnOf(fen) !== game.color || ucis[ply] === scan[ply].pv[0]) continue;
    if (!isMistake(scan[ply].score, -scan[ply + 1].score)) continue;
    if (cancelled()) return null;

    // Seconda valutazione, più profonda: scarta i falsi allarmi e trova le alternative.
    const best = await engine.evaluate(fen, VERIFY);
    const reply = await engine.evaluate(fens[ply + 1], VERIFY);
    const before = best[0].score;
    const after = -reply[0].score;
    if (ucis[ply] === best[0].pv[0] || !isMistake(before, after)) continue;

    const ctx: MoveContext = { fen, played: ucis[ply], best, reply, ply };
    const id = `${game.key}|${ply}`;
    const { category, motif } = classify(ctx);
    const drop = Math.max(0, winPercent(before) - winPercent(after));
    if (category === 'altro' && drop < VAGUE_DROP) continue;
    mistakes.push({
      id,
      gameKey: game.key,
      ply,
      fen,
      played: ucis[ply],
      playedSan: sans[ply],
      best: best[0].pv[0],
      bestSan: playUci(new Chess(fen), best[0].pv[0]).san,
      bestLine: best[0].pv.slice(0, 8),
      refutation: reply[0].pv.slice(0, 8),
      before,
      after,
      // Un matto mancato pesa anche quando la partita resta vinta.
      drop: Math.max(MISTAKE_DROP, drop),
      category,
      motif,
      phase: phaseOf(fen, ply),
      puzzle: makePuzzle(id, ctx, category, ply ? ucis[ply - 1] : null),
    });
  }

  return {
    gameKey: game.key,
    version: ANALYSIS_VERSION,
    scores: scan.map((l, i) => (turnOf(fens[i]) === 'w' ? l.score : -l.score)),
    mistakes,
  };
}

function isMistake(before: Score, after: Score): boolean {
  return missedMate(before, after) || winPercent(before) - winPercent(after) >= MISTAKE_DROP;
}
