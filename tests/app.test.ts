import { describe, expect, it } from 'vitest';
import { openingName, parseGame, type ApiGame } from '../src/lib/chesscom';
import type { Evaluator } from '../src/lib/engine';
import { fromLichess, judge } from '../src/lib/exercise';
import { parsePuzzle } from '../src/lib/lichess';
import { nextReview, ownQueue, pickCategory, rankCategories } from '../src/lib/training';
import type { LichessPuzzle, Mistake, Review } from '../src/lib/types';

const api = (over: Partial<ApiGame> = {}): ApiGame => ({
  url: 'https://www.chess.com/game/live/42',
  pgn: '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:09:58.7]} 1... e5 {[%clk 0:09:59]} 2. Bc4 {[%clk 0:09:50]} 2... Nc6 {[%clk 0:09:50]} 3. Qh5 {[%clk 0:09:40]} 3... Nf6 {[%clk 0:09:30]} 4. Qxf7# {[%clk 0:09:30]} 1-0\n',
  end_time: 1_798_000_000,
  time_class: 'rapid',
  rules: 'chess',
  eco: 'https://www.chess.com/openings/Caro-Kann-Defense-Exchange-Variation-3...cxd5',
  white: { username: 'Rivale', rating: 950, result: 'win' },
  black: { username: 'Ale', rating: 900, result: 'checkmated' },
  ...over,
});

describe('partite di chess.com', () => {
  it('legge la partita dal punto di vista del giocatore', () => {
    expect(parseGame(api(), 'ALE')).toMatchObject({
      key: 'ale|42', color: 'b', opponent: 'Rivale', outcome: 'loss', ending: 'checkmated',
      opening: 'Caro Kann Defense Exchange Variation',
      moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'],
    });
  });
  it('scarta varianti e partite senza mosse', () => {
    expect(parseGame(api({ rules: 'chess960' }), 'ale')).toBeNull();
    expect(parseGame(api({ pgn: undefined }), 'ale')).toBeNull();
  });
  it('regge un’apertura senza nome', () => expect(openingName(undefined)).toBe(''));
});

describe('puzzle di Lichess', () => {
  it('parte dalla posizione dopo l’ultima mossa della partita', () => {
    const p = parsePuzzle(
      { game: { id: 'g', pgn: 'e4 e5 Bc4 Nc6 Qh5 Nf6' }, puzzle: { id: 'p', rating: 800, solution: ['h5f7'], initialPly: 5 } },
      'mateIn1', 'easiest',
    )!;
    expect(p.fen.split(' ')[1]).toBe('w');
    expect(p.lastMove).toBe('g8f6');
    expect(fromLichess(p, 'matto_mancato')).toMatchObject({ mate: true, steps: 1 });
  });
  it('scarta un puzzle con mosse impossibili', () => {
    expect(parsePuzzle(
      { game: { id: 'g', pgn: 'e4 e5' }, puzzle: { id: 'p', rating: 800, solution: ['a1a8'], initialPly: 1 } }, 'fork', 'easiest',
    )).toBeNull();
  });
});

describe('correzione delle mosse', () => {
  const never = (): Evaluator => { throw new Error('il motore non serviva'); };
  // Matto in 2: 1.Tb7 (qualsiasi) 2.Ta8#
  const fen = '6k1/8/8/8/8/8/1R6/R5K1 w - - 0 1';
  const puzzle: LichessPuzzle = {
    id: 'p', angle: 'mateIn2', difficulty: 'easiest', rating: 900, fen, lastMove: null,
    solution: ['b2b7', 'g8f8', 'a1a8'], gameUrl: '',
  };
  const ex = fromLichess(puzzle, 'matto_mancato');

  it('segue la linea e risponde per l’avversario', async () => {
    const first = await judge(ex, { fen, played: [] }, 'b2b7', never);
    expect(first).toMatchObject({ kind: 'continue', reply: 'g8f8' });
    if (first.kind !== 'continue') return;
    expect((await judge(ex, first.progress, 'a1a8', never)).kind).toBe('solved');
    expect((await judge(ex, first.progress, 'a1a2', () => ({ evaluate: async () => [{ score: -900, pv: ['f8g8'] }] }))).kind).toBe('wrong');
  });
  it('rifiuta una prima mossa sbagliata', async () => {
    expect((await judge(ex, { fen, played: [] }, 'b2b3', never)).kind).toBe('wrong');
  });
  it('accetta le alternative equivalenti di un esercizio dalle proprie partite', async () => {
    const own = { ...ex, source: 'mie' as const, mate: false, steps: 1, accept: ['b2b7', 'a1a7'] };
    expect((await judge(own, { fen, played: [] }, 'a1a7', never)).kind).toBe('solved');
    expect((await judge(own, { fen, played: [] }, 'b2b7', never)).kind).toBe('solved');
  });
});

describe('ripasso', () => {
  const mistake = (id: string, category: Mistake['category'], drop: number) =>
    ({ id, gameKey: id, category, drop, puzzle: {} }) as unknown as Mistake;
  const day = 86_400_000;

  it('allunga gli intervalli e ricomincia dopo uno sbaglio', () => {
    const a = nextReview(undefined, 'x', 'ale', true, 0);
    expect(a.due).toBe(day);
    const b = nextReview(a, 'x', 'ale', true, 0);
    expect(b.due).toBe(3 * day);
    expect(nextReview(b, 'x', 'ale', false, 0)).toMatchObject({ box: 0, due: 600_000 });
  });
  it('mette prima gli esercizi scaduti e nasconde quelli non ancora da rivedere', () => {
    const reviews = new Map<string, Review>([
      ['b', { puzzleId: 'b', username: 'ale', box: 0, due: 5 }],
      ['c', { puzzleId: 'c', username: 'ale', box: 1, due: 500 }],
    ]);
    const list = ['a', 'b', 'c'].map((id) => mistake(id, 'altro', 20));
    expect(ownQueue(list, reviews, 10).map((m) => m.id)).toEqual(['b', 'a']);
  });
  it('sceglie i temi in base al costo degli errori', () => {
    const stats = rankCategories([mistake('a', 'pezzo_gratis', 10), mistake('b', 'tattica_mancata', 30), mistake('c', 'altro', 90)]);
    expect(stats.map((s) => s.category)).toEqual(['altro', 'tattica_mancata', 'pezzo_gratis']);
    expect(pickCategory(stats, 0.5)).toBe('tattica_mancata');
    expect(pickCategory(stats, 0.9)).toBe('pezzo_gratis');
    expect(pickCategory([], 0.5)).toBe('pezzo_gratis');
  });
});
