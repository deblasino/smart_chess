import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Board, type Arrow } from '../components/Board';
import { figurine, formatScore, toUci, winPercent } from '../lib/chess';
import { CATEGORY, count, explain, outcomeText, shortDate } from '../lib/texts';
import { analyze, useStore } from '../store';

export function GameView({ id, startPly }: { id: string; startPly?: number }) {
  const s = useStore();
  const game = s.games.find((g) => g.id === id);
  const analysis = game && s.analyses.get(game.key);
  const [at, setAt] = useState(startPly ?? 0);
  const list = useRef<HTMLOListElement>(null);

  const line = useMemo(() => {
    const chess = new Chess();
    const out = [{ fen: chess.fen(), uci: null as string | null, san: '' }];
    for (const san of game?.moves ?? []) {
      const m = chess.move(san);
      out.push({ fen: chess.fen(), uci: toUci(m), san: m.san });
    }
    return out;
  }, [game]);
  const last = line.length - 1;
  const go = (n: number) => setAt(Math.max(0, Math.min(last, n)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setAt((n) => Math.min(last, n + 1));
      if (e.key === 'ArrowLeft') setAt((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);
  useEffect(() => {
    // Scorre solo l'elenco delle mosse, non la pagina.
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && row) box.scrollTop = row.offsetTop - box.clientHeight / 2;
  }, [at]);

  if (!game) return <section><h1>Partita non trovata</h1><a href="#/partite">Torna alle partite</a></section>;

  const mistakes = analysis?.mistakes ?? [];
  const byPly = new Map(mistakes.map((m) => [m.ply + 1, m]));
  const here = byPly.get(at);
  const arrows: Arrow[] = here ? [{ uci: here.played, tone: 'bad' }] : [];
  const next = mistakes.find((m) => m.ply + 1 > at);
  const prev = mistakes.findLast((m) => m.ply + 1 < at);
  const score = analysis?.scores[at];
  const white = score === undefined ? 50 : winPercent(score);

  return (
    <section>
      <a className="back" href="#/partite">Partite</a>
      <h1>{game.opponent}</h1>
      <p className="soft under-title">
        {outcomeText(game)} · {shortDate(game.endTime)}{game.opening && ` · ${game.opening}`} ·{' '}
        <a href={game.url} target="_blank" rel="noreferrer">Apri su chess.com</a>
      </p>
      <div className="play">
        <div className="play-board">
          <Board
            fen={line[at].fen} lastMove={line[at].uci} orientation={game.color} arrows={arrows}
            label={at ? `Posizione dopo ${line[at].san}` : 'Posizione iniziale'}
          />
          {score !== undefined && (
            <div className="eval" role="img" aria-label={`Valutazione ${formatScore(score)}`}>
              <span style={{ width: `${white}%` }} /><b>{formatScore(score)}</b>
            </div>
          )}
          <div className="stepper">
            <button onClick={() => go(0)} disabled={!at} aria-label="Inizio">⏮&#xFE0E;</button>
            <button onClick={() => go(at - 1)} disabled={!at} aria-label="Mossa precedente">◀&#xFE0E;</button>
            <button onClick={() => go(at + 1)} disabled={at === last} aria-label="Mossa successiva">▶&#xFE0E;</button>
            <button onClick={() => go(last)} disabled={at === last} aria-label="Fine">⏭&#xFE0E;</button>
          </div>
        </div>
        <div className="play-side">
          {here ? (
            <div className="verdict bad">
              <h2>{CATEGORY[here.category].name}</h2>
              <p>{explain(here)}</p>
              {here.puzzle && <a className="button" href={`#/allenamento/errore/${encodeURIComponent(here.id)}`}>Riprova questa posizione</a>}
            </div>
          ) : (
            <p className="hint">
              {!analysis ? 'Questa partita non è ancora analizzata.'
                : mistakes.length ? `${count(mistakes.length, 'errore importante', 'errori importanti')} in questa partita.`
                  : 'Nessun errore importante in questa partita. Ben giocata!'}
            </p>
          )}
          {!analysis && !s.analysis && <button className="primary" onClick={() => void analyze([game])}>Analizza</button>}
          {mistakes.length > 0 && (
            <div className="button-row">
              <button disabled={!prev} onClick={() => prev && go(prev.ply + 1)}>Errore precedente</button>
              <button disabled={!next} onClick={() => next && go(next.ply + 1)}>Errore successivo</button>
            </div>
          )}
          <ol className="moves" ref={list}>
            {Array.from({ length: Math.ceil(last / 2) }, (_, i) => (
              <li key={i}>
                <span className="soft">{i + 1}</span>
                {[i * 2 + 1, i * 2 + 2].map((n) => n <= last && (
                  <button key={n} className={byPly.has(n) ? 'wrong' : ''} aria-current={n === at ? 'step' : undefined} onClick={() => go(n)}>
                    {figurine(line[n].san)}{byPly.has(n) && '?'}
                  </button>
                ))}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
