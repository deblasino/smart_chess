import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyzeGame, classify, makePuzzle, type MoveContext } from '../src/lib/analyze';
import { exchangeGain, fenAfter, lineGain, mateIn, mateScore, winPercent } from '../src/lib/chess';
import { Engine, parseInfo } from '../src/lib/engine';
import { findMotif, isBackRankMate } from '../src/lib/motifs';
import type { Color, Game } from '../src/lib/types';
import { nodePort } from './uci-node';

describe('punteggi', () => {
  it('converte i matti avanti e indietro', () => {
    expect(mateIn(mateScore(2))).toBe(2);
    expect(mateIn(mateScore(-3))).toBe(-3);
    expect(mateIn(350)).toBeNull();
    expect(winPercent(mateScore(1))).toBe(100);
    expect(winPercent(0)).toBe(50);
  });
  it('legge le righe del motore e ignora i punteggi parziali', () => {
    expect(parseInfo('info depth 9 multipv 2 score cp -31 nodes 5 pv e2e4 e7e5')).toEqual({
      index: 2, line: { score: -31, pv: ['e2e4', 'e7e5'] },
    });
    expect(parseInfo('info depth 9 score cp 40 lowerbound nodes 5 pv e2e4')).toBeNull();
  });
});

describe('materiale', () => {
  it('un cambio alla pari non guadagna nulla, un pezzo indifeso sì', () => {
    // Torre bianca in e1 contro cavallo in e5: difeso dal pedone d6, poi indifeso.
    expect(exchangeGain('4k3/8/3p4/4n3/8/8/8/4R1K1 w - - 0 1', 'e1e5')).toBe(-2);
    expect(exchangeGain('4k3/8/8/4n3/8/8/8/4R1K1 w - - 0 1', 'e1e5')).toBe(3);
  });
  it('non conta il materiale a metà di un cambio', () => {
    expect(lineGain('4k3/8/3p4/4n3/8/8/8/4R1K1 w - - 0 1', ['e1e5', 'd6e5'])).toBe(-2);
  });
});

describe('motivi tattici', () => {
  it('forchetta di cavallo', () => {
    expect(findMotif('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7'])).toBe('forchetta');
  });
  it('inchiodatura e infilata', () => {
    expect(findMotif('4k3/8/4q3/8/8/8/8/R5K1 w - - 0 1', ['a1e1'])).toBe('inchiodatura');
    expect(findMotif('4q3/8/4k3/8/8/8/8/R5K1 w - - 0 1', ['a1e1'])).toBe('infilata');
  });
  it('matto sull’ultima traversa, ma non con la donna accanto al re', () => {
    expect(isBackRankMate('6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1', ['d1d8'])).toBe(true);
    expect(isBackRankMate('6k1/5pp1/6N1/8/7Q/8/8/6K1 w - - 0 1', ['h4h8'])).toBe(false);
  });
});

describe('classificazione', () => {
  const ctx = (fen: string, played: string, best: string[], reply: string[], before: number, after: number): MoveContext => ({
    fen, played, ply: 30,
    best: [{ score: before, pv: best }],
    reply: [{ score: -after, pv: reply }],
  });
  const kings = '4k3/pppp4/8/8/8/8/PPPP4';

  it('distingue un pezzo messo in presa da una minaccia già presente', () => {
    // La torre nera in h8 controlla la colonna h.
    const moved = ctx(`4k2r/pppp4/8/8/8/6N1/PPPP4/4K3 w - - 0 1`, 'g3h5', ['g3e4'], ['h8h5'], 0, -400);
    expect(classify(moved).category).toBe('pezzo_in_presa');
    const ignored = ctx(`4k2r/pppp4/8/7N/8/8/PPPP4/4K3 w - - 0 1`, 'a2a3', ['h5f4'], ['h8h5'], 0, -400);
    expect(classify(ignored).category).toBe('minaccia_ignorata');
  });
  it('riconosce un pezzo gratis non preso', () => {
    const c = ctx(`4k3/pppp4/8/7n/8/8/PPPP4/4K2R w - - 0 1`, 'a2a3', ['h1h5'], ['h5f4'], 500, 100);
    expect(classify(c).category).toBe('pezzo_gratis');
  });
  it('riconosce i matti mancati e concessi', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
    expect(classify(ctx(fen, 'd1d2', ['d1d8'], ['g7g6'], mateScore(1), 500))).toEqual({
      category: 'matto_mancato', motif: 'ultima_traversa',
    });
    const danger = '3r2k1/5ppp/8/8/8/8/3R1PPP/6K1 w - - 0 1';
    expect(classify(ctx(danger, 'd2b2', ['d2d8'], ['d8d1'], mateScore(1), mateScore(-1))).category).toBe('matto_mancato');
    expect(classify(ctx(danger, 'd2b2', ['h2h3'], ['d8d1'], 0, mateScore(-1))).category).toBe('matto_concesso');
  });
  it('senza perdite concrete non inventa un motivo', () => {
    expect(classify(ctx(`${kings}/4K3 w - - 0 1`, 'a2a3', ['a2a4'], ['a7a6'], 200, -200)).category).toBe('finale');
  });
  it('propone di punire l’errore quando le mosse buone erano troppe', () => {
    const c = ctx('4k2r/pppp4/8/8/8/6N1/PPPP4/4K3 w - - 0 1', 'g3h5', ['g3e4'], ['h8h5'], 0, -400);
    c.best = ['g3e4', 'g3f5', 'g3e2', 'a2a3'].map((m) => ({ score: 0, pv: [m] }));
    c.reply = [{ score: 400, pv: ['h8h5'] }, { score: 0, pv: ['a7a6'] }];
    const p = makePuzzle('x', c, 'pezzo_in_presa', null)!;
    expect(p.kind).toBe('punisci');
    expect(p.fen).toBe(fenAfter(c.fen, 'g3h5'));
    expect(p.accept).toEqual(['h8h5']);
  });
});

describe('analisi completa con Stockfish', () => {
  let engine: Engine;
  beforeAll(() => { engine = new Engine(nodePort()); });
  afterAll(() => engine.close());
  const game = (color: Color, moves: string): Game => ({ key: 'io|1', color, moves: moves.split(' ') }) as Game;

  it('trova il matto del barbiere concesso dal Nero', async () => {
    const a = (await analyzeGame(game('b', 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#'), engine))!;
    expect(a.scores).toHaveLength(8);
    const last = a.mistakes.at(-1)!;
    expect(last.playedSan).toBe('Nf6');
    expect(last.category).toBe('matto_concesso');
    expect(last.puzzle).not.toBeNull();
  }, 60_000);

  it('non segnala errori a chi ha giocato bene', async () => {
    const a = (await analyzeGame(game('w', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'), engine))!;
    expect(a.mistakes).toEqual([]);
  }, 60_000);
});
