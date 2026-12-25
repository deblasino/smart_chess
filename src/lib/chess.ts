import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, Phase, Score } from './types';

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const MATE = 100_000;

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
export const toUci = (m: Pick<Move, 'from' | 'to' | 'promotion'>): string => m.from + m.to + (m.promotion ?? '');

export function playUci(chess: Chess, uci: string): Move {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

export function fenAfter(fen: string, uci: string): string {
  const c = new Chess(fen);
  playUci(c, uci);
  return c.fen();
}

export function mateScore(movesToMate: number): Score {
  return movesToMate > 0 ? MATE - movesToMate : -MATE - movesToMate;
}

/** Mosse al matto (positive se vince chi guarda), oppure null. */
export function mateIn(score: Score): number | null {
  if (Math.abs(score) < MATE - 1000) return null;
  return score > 0 ? MATE - score : -MATE - score;
}

/** Probabilità di vittoria 0-100, con la curva usata da Lichess. */
export function winPercent(score: Score): number {
  if (mateIn(score) !== null) return score > 0 ? 100 : 0;
  return 100 / (1 + Math.exp(-0.00368208 * score));
}

export function material(chess: Chess, color: Color): number {
  let sum = 0;
  for (const row of chess.board()) {
    for (const p of row) if (p) sum += p.color === color ? PIECE_VALUE[p.type] : -PIECE_VALUE[p.type];
  }
  return sum;
}

/** Esito del cambio sulla casa d'arrivo di una cattura, se entrambi ricatturano al meglio. */
export function exchangeGain(fen: string, uci: string): number {
  const c = new Chess(fen);
  const m = playUci(c, uci);
  const gained =
    (m.captured ? PIECE_VALUE[m.captured] : 0) + (m.promotion ? PIECE_VALUE[m.promotion] - 1 : 0);
  return gained - Math.max(0, bestRecapture(c, m.to));
}

function bestRecapture(c: Chess, square: Square): number {
  const cheapest = c
    .moves({ verbose: true })
    .filter((m) => m.to === square && m.captured && (!m.promotion || m.promotion === 'q'))
    .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece])[0];
  if (!cheapest) return 0;
  const m = c.move(cheapest);
  const gained =
    PIECE_VALUE[m.captured!] + (m.promotion ? PIECE_VALUE[m.promotion] - 1 : 0);
  const net = gained - Math.max(0, bestRecapture(c, square));
  c.undo();
  return net;
}

/**
 * Materiale guadagnato da chi muove lungo una linea. Conta solo i momenti "tranquilli":
 * a metà di un cambio il conteggio sarebbe ingannevole.
 */
export function lineGain(fen: string, line: string[], maxPlies = 7): number {
  const c = new Chess(fen);
  const me = c.turn();
  const start = material(c, me);
  let gain = 0;
  const captures: boolean[] = [];
  const balance: number[] = [];
  for (const uci of line.slice(0, maxPlies + 1)) {
    captures.push(Boolean(playUci(c, uci).captured));
    balance.push(material(c, me) - start);
  }
  for (let i = 0; i < Math.min(balance.length, maxPlies); i++) {
    if (!captures[i + 1]) gain = balance[i];
  }
  return gain;
}

/** Stessa posizione, ma con il tratto all'altro giocatore. Null se non è legale. */
export function passTurn(fen: string): string | null {
  const c = new Chess(fen);
  if (c.inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return parts.join(' ');
}

export function phaseOf(fen: string, ply: number): Phase {
  const pieces = (fen.split(' ')[0].match(/[nbrq]/gi) ?? []).length;
  if (pieces <= 6) return 'finale';
  return ply < 20 ? 'apertura' : 'mediogioco';
}

/** Punteggio di una posizione conclusa per chi deve muovere, null se si può ancora giocare. */
export function terminalScore(fen: string): Score | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return -MATE;
  if (c.isStalemate() || c.isInsufficientMaterial()) return 0;
  return null;
}

const FIGURINE: Record<string, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
/** Notazione con le figure: si legge uguale in ogni lingua. */
export const figurine = (san: string): string => san.replace(/[KQRBN]/g, (l) => FIGURINE[l] + '\uFE0E');

export function lineToSan(fen: string, line: string[], max = 6): string[] {
  const c = new Chess(fen);
  return line.slice(0, max).map((u) => playUci(c, u).san);
}

export function formatScore(score: Score): string {
  const m = mateIn(score);
  if (m !== null) return m === 0 ? 'matto' : `${m > 0 ? '+' : '−'}M${Math.abs(m)}`;
  const v = (Math.abs(score) / 100).toFixed(1).replace('.', ',');
  return v === '0,0' ? v : `${score > 0 ? '+' : '−'}${v}`;
}
