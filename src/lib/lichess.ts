import { Chess } from 'chess.js';
import { toUci } from './chess';
import type { Category, Difficulty, LichessPuzzle, Motif } from './types';

interface ApiPuzzle {
  game: { id: string; pgn: string };
  puzzle: { id: string; rating: number; solution: string[]; initialPly: number };
}

const MOTIF_ANGLE: Record<Motif, string> = {
  forchetta: 'fork',
  inchiodatura: 'pin',
  infilata: 'skewer',
  scoperta: 'discoveredAttack',
  ultima_traversa: 'backRankMate',
};

const CATEGORY_ANGLES: Record<Category, string[]> = {
  pezzo_in_presa: ['hangingPiece'],
  pezzo_gratis: ['hangingPiece'],
  minaccia_ignorata: ['defensiveMove', 'hangingPiece'],
  tattica_mancata: ['fork', 'pin', 'skewer', 'discoveredAttack'],
  tattica_subita: ['fork', 'pin', 'skewer', 'discoveredAttack'],
  matto_mancato: ['mateIn1', 'mateIn2'],
  matto_concesso: ['mateIn1', 'mateIn2', 'backRankMate'],
  finale: ['endgame'],
  altro: ['middlegame'],
};

/** Temi di Lichess da allenare per un tipo di errore; i motivi visti in partita vengono prima. */
export function anglesFor(category: Category, motifs: (Motif | null)[]): string[] {
  const seen = motifs.filter((m): m is Motif => m !== null).map((m) => MOTIF_ANGLE[m]);
  return seen.length ? [...new Set(seen)] : CATEGORY_ANGLES[category];
}

export function parsePuzzle(raw: ApiPuzzle, angle: string, difficulty: Difficulty): LichessPuzzle | null {
  const chess = new Chess();
  try {
    chess.loadPgn(raw.game.pgn);
    const last = chess.history({ verbose: true }).at(-1);
    const fen = chess.fen();
    for (const u of raw.puzzle.solution) {
      chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    }
    return {
      id: raw.puzzle.id,
      angle,
      difficulty,
      rating: raw.puzzle.rating,
      fen,
      lastMove: last ? toUci(last) : null,
      solution: raw.puzzle.solution,
      gameUrl: `https://lichess.org/training/${raw.puzzle.id}`,
    };
  } catch {
    return null;
  }
}

export async function fetchPuzzles(angle: string, difficulty: Difficulty, count = 20): Promise<LichessPuzzle[]> {
  const res = await fetch(`https://lichess.org/api/puzzle/batch/${angle}?nb=${count}&difficulty=${difficulty}`);
  if (!res.ok) throw new Error(`Lichess ha risposto ${res.status}`);
  const { puzzles } = (await res.json()) as { puzzles: ApiPuzzle[] };
  return puzzles.map((p) => parsePuzzle(p, angle, difficulty)).filter((p): p is LichessPuzzle => p !== null);
}
