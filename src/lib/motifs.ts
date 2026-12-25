import { Chess, type Square } from 'chess.js';
import { PIECE_VALUE, playUci } from './chess';
import type { Color, Motif } from './types';

const worth = (type: keyof typeof PIECE_VALUE) => (type === 'k' ? 100 : PIECE_VALUE[type]);

const DIRS: Record<string, [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
DIRS.q = [...DIRS.b, ...DIRS.r];

function enemies(c: Chess, enemy: Color) {
  return c.board().flat().filter((p) => p !== null && p.color === enemy) as {
    square: Square; type: keyof typeof PIECE_VALUE; color: Color;
  }[];
}

function isFork(c: Chess, sq: Square, me: Color, enemy: Color): boolean {
  const mine = c.get(sq)!;
  const targets = enemies(c, enemy).filter((p) => {
    if (p.type === 'p' || !c.attackers(p.square, me).includes(sq)) return false;
    return worth(p.type) > worth(mine.type) || c.attackers(p.square, enemy).length === 0;
  });
  return targets.length >= 2;
}

function ray(c: Chess, sq: Square, me: Color): Motif | null {
  const mine = c.get(sq)!;
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  for (const [df, dr] of DIRS[mine.type] ?? []) {
    const hit: (keyof typeof PIECE_VALUE)[] = [];
    for (let f = file + df, r = rank + dr; f >= 0 && f < 8 && r >= 0 && r < 8 && hit.length < 2; f += df, r += dr) {
      const p = c.get((String.fromCharCode(97 + f) + (r + 1)) as Square);
      if (!p) continue;
      if (p.color === me) break;
      hit.push(p.type);
    }
    if (hit.length < 2 || hit[0] === 'p' || hit[1] === 'p') continue;
    if (worth(hit[0]) > worth(hit[1])) return 'infilata';
    if (worth(hit[1]) > worth(hit[0]) && worth(hit[1]) > worth(mine.type)) return 'inchiodatura';
  }
  return null;
}

function isDiscovered(before: Chess, after: Chess, to: Square, me: Color, enemy: Color): boolean {
  return enemies(after, enemy).some((p) => {
    if (worth(p.type) < 5) return false;
    const old = before.attackers(p.square, me);
    return after.attackers(p.square, me).some(
      (a) => a !== to && !old.includes(a) && 'brq'.includes(after.get(a)!.type),
    );
  });
}

/** Riconosce il motivo tattico nella prima o nella seconda mossa di chi attacca. */
export function findMotif(fen: string, line: string[]): Motif | null {
  const c = new Chess(fen);
  const me = c.turn();
  const enemy: Color = me === 'w' ? 'b' : 'w';
  for (let i = 0; i < Math.min(line.length, 3); i++) {
    const before = new Chess(c.fen());
    const m = playUci(c, line[i]);
    if (i % 2) continue;
    if (isDiscovered(before, c, m.to, me, enemy)) return 'scoperta';
    if (isFork(c, m.to, me, enemy)) return 'forchetta';
    const r = ray(c, m.to, me);
    if (r) return r;
  }
  return null;
}

/** Vero se la linea finisce con un matto di torre o donna sull'ultima traversa. */
export function isBackRankMate(fen: string, line: string[]): boolean {
  const c = new Chess(fen);
  let last = null;
  for (const u of line) last = playUci(c, u);
  if (!last || !c.isCheckmate()) return false;
  const loser = c.turn();
  const home = loser === 'w' ? '1' : '8';
  const king = enemies(c, loser).find((p) => p.type === 'k')!;
  // Un pezzo protetto accanto al re dà matto per un altro motivo.
  const distance = Math.abs(king.square.charCodeAt(0) - last.to.charCodeAt(0));
  return distance > 1 && king.square[1] === home && last.to[1] === home && 'rq'.includes(c.get(last.to)!.type);
}
