import { count, outcomeText, shortDate, TIME_CLASS } from '../lib/texts';
import type { Game } from '../lib/types';
import { analyze, analyzeMore, BATCH, loadOlder, useStore, visibleGames } from '../store';

export function Games() {
  const s = useStore();
  const games = visibleGames(s);
  const missing = games.filter((g) => !s.analyses.has(g.key)).length;
  const hidden = s.games.length - games.length;

  if (!games.length) {
    return (
      <section>
        <h1>Partite</h1>
        <p className="empty">
          {s.importing ? 'Scarico le partite da chess.com…'
            : hidden ? 'Nessuna partita nelle cadenze scelte. Puoi cambiarle nelle impostazioni.'
              : 'Nessuna partita trovata. Giocane una su chess.com e torna qui.'}
        </p>
      </section>
    );
  }
  return (
    <section>
      <div className="title-row">
        <h1>Partite</h1>
        {missing > 0 && !s.analysis && (
          <button onClick={() => void analyzeMore()}>Analizza {missing > BATCH ? `altre ${BATCH}` : count(missing, 'partita', 'partite')}</button>
        )}
      </div>
      <ul className="games">
        {games.map((g) => <Row key={g.key} game={g} />)}
      </ul>
      {s.hasOlder && (
        <button className="wide" disabled={s.importing} onClick={() => void loadOlder()}>
          {s.importing ? 'Scarico…' : 'Carica partite più vecchie'}
        </button>
      )}
    </section>
  );
}

function Row({ game: g }: { game: Game }) {
  const s = useStore();
  const analysis = s.analyses.get(g.key);
  const running = s.analysis?.current === g.key;
  return (
    <li>
      <a href={`#/partite/${g.id}`}>
        <span className={`result ${g.outcome}`} aria-hidden="true">{{ win: '1', loss: '0', draw: '½' }[g.outcome]}</span>
        <span className="game-main">
          <strong>{g.opponent} <span className="soft">({g.opponentRating})</span></strong>
          <span className="soft">{outcomeText(g)}{g.opening && ` · ${g.opening}`}</span>
        </span>
        <span className="game-side">
          <span>
            {analysis ? (analysis.mistakes.length ? count(analysis.mistakes.length, 'errore', 'errori') : 'Nessun errore')
              : running ? `${Math.round(s.analysis!.fraction * 100)}%` : ''}
          </span>
          <span className="soft">{TIME_CLASS[g.timeClass]} · {shortDate(g.endTime)}</span>
        </span>
      </a>
      {!analysis && !s.analysis && (
        <button className="row-action" onClick={() => void analyze([g])} aria-label={`Analizza la partita con ${g.opponent}`}>Analizza</button>
      )}
    </li>
  );
}
