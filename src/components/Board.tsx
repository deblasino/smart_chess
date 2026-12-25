import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { Chess, type PieceSymbol } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Color } from '../lib/types';

export interface Arrow { uci: string; tone: 'good' | 'bad' }

interface Props {
  fen: string;
  orientation: Color;
  lastMove?: string | null;
  arrows?: Arrow[];
  /** Se presente, chi ha il tratto può muovere. */
  onMove?: (uci: string) => void;
  /** Cambia per rimettere i pezzi a posto dopo una mossa rifiutata. */
  revision?: number;
  small?: boolean;
  label: string;
}

const long = (c: Color) => (c === 'w' ? 'white' : 'black');
const keys = (uci: string): Key[] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];
const PROMOTIONS: [PieceSymbol, string][] = [['q', 'Donna'], ['n', 'Cavallo'], ['r', 'Torre'], ['b', 'Alfiere']];

export function Board({ fen, orientation, lastMove, arrows, onMove, revision = 0, small, label }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const initial = useRef(fen);
  const side = useRef(orientation);
  const handler = useRef(onMove);
  handler.current = onMove;
  const [promoting, setPromoting] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(0);

  const position = useMemo(() => {
    const chess = new Chess(fen);
    const dests = new Map<Key, Key[]>();
    const promotions = new Set<string>();
    for (const m of chess.moves({ verbose: true })) {
      dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
      if (m.promotion) promotions.add(m.from + m.to);
    }
    return { turn: chess.turn() as Color, check: chess.inCheck(), dests, promotions };
  }, [fen]);
  const promotions = useRef(position.promotions);
  promotions.current = position.promotions;

  useEffect(() => {
    api.current = Chessground(el.current!, {
      // Posizione già pronta: altrimenti i pezzi partirebbero animati dalla posizione iniziale.
      fen: initial.current,
      orientation: long(side.current),
      animation: { duration: 180 },
      coordinates: !small,
      viewOnly: small,
      drawable: { enabled: false },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      movable: {
        free: false,
        showDests: true,
        events: {
          after: (from, to) => {
            const uci = from + to;
            if (promotions.current.has(uci)) setPromoting(uci);
            else handler.current?.(uci);
          },
        },
      },
    });
    return () => api.current?.destroy();
  }, [small]);

  const interactive = Boolean(onMove);
  useEffect(() => {
    setPromoting(null);
    api.current?.set({
      fen,
      orientation: long(orientation),
      turnColor: long(position.turn),
      check: position.check,
      lastMove: lastMove ? keys(lastMove) : undefined,
      movable: { color: interactive ? long(position.turn) : undefined, dests: interactive ? position.dests : new Map() },
    });
  }, [fen, orientation, lastMove, interactive, position, revision, cancelled]);

  useEffect(() => {
    const shapes: DrawShape[] = (arrows ?? []).map((a) => {
      const [orig, dest] = keys(a.uci);
      return { orig, dest, brush: a.tone === 'good' ? 'green' : 'red' };
    });
    api.current?.setAutoShapes(shapes);
  }, [arrows, fen]);

  return (
    <div className={small ? 'board board-small' : 'board'} role="img" aria-label={label}>
      <div ref={el} className="cg-wrap" />
      {promoting && (
        <div className="promotion" role="dialog" aria-label="Scegli il pezzo">
          {PROMOTIONS.map(([p, name]) => (
            <button key={p} onClick={() => { setPromoting(null); onMove?.(promoting + p); }}>
              {name}
            </button>
          ))}
          <button className="quiet" onClick={() => setCancelled((n) => n + 1)}>Annulla</button>
        </div>
      )}
    </div>
  );
}
