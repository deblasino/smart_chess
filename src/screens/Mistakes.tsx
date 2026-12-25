import { Board } from '../components/Board';
import { rankCategories, trend, type CategoryStat } from '../lib/training';
import { CATEGORY, count, explain, PHASE } from '../lib/texts';
import type { Phase } from '../lib/types';
import { useStore, visibleGames, visibleMistakes } from '../store';

const one = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 });

export function Mistakes() {
  const s = useStore();
  const analysed = visibleGames(s).filter((g) => s.analyses.has(g.key));
  const mistakes = visibleMistakes(s);
  const stats = rankCategories(mistakes);
  // "Altri errori" è un cesto misto: non è un consiglio utile, quindi resta in fondo.
  const ordered = [...stats.filter((c) => c.category !== 'altro'), ...stats.filter((c) => c.category === 'altro')];

  if (!mistakes.length) {
    return (
      <section>
        <h1>Errori</h1>
        <p className="empty">{s.analysis || s.importing ? 'Sto analizzando le partite. I primi errori compaiono qui tra poco.' : 'Non ci sono ancora errori da mostrare.'}</p>
      </section>
    );
  }
  const top = ordered[0];
  const change = trend(visibleGames(s), s.analyses);
  const max = Math.max(...stats.map((c) => c.cost));
  return (
    <section>
      <h1>Errori</h1>
      <div className="focus">
        <p className="soft">Da allenare per primo</p>
        <h2>{CATEGORY[top.category].name}</h2>
        <p>{CATEGORY[top.category].tip}</p>
        <a className="button primary" href={`#/allenamento/tema/${top.category}`}>Allenati su questo</a>
      </div>
      <p className="summary">
        {count(mistakes.length, 'errore importante', 'errori importanti')} in {count(analysed.length, 'partita analizzata', 'partite analizzate')}: {one(mistakes.length / analysed.length)} a partita.
        {change && ` Nelle ultime ${change.size} la media è ${one(change.recent)}, nelle ${change.size} precedenti era ${one(change.previous)}.`}
      </p>
      <Phases counts={mistakes.map((m) => m.phase)} />
      <h2 className="list-title">Dal più costoso</h2>
      <div className="categories">
        {ordered.map((c) => <CategoryRow key={c.category} stat={c} max={max} total={analysed.length} />)}
      </div>
    </section>
  );
}

function Phases({ counts }: { counts: Phase[] }) {
  return (
    <dl className="phases">
      {(Object.keys(PHASE) as Phase[]).map((p) => {
        const n = counts.filter((c) => c === p).length;
        return <div key={p}><dt>{PHASE[p]}</dt><dd>{n}</dd></div>;
      })}
    </dl>
  );
}

function CategoryRow({ stat, max, total }: { stat: CategoryStat; max: number; total: number }) {
  const s = useStore();
  const { name, what, tip } = CATEGORY[stat.category];
  return (
    <details className="category">
      <summary>
        <span className="category-name">{name}</span>
        <span className="soft">{stat.mistakes.length} in {stat.games} {stat.games === 1 ? 'partita' : 'partite'} su {total}</span>
        <span className="bar" aria-hidden="true"><span style={{ width: `${(stat.cost / max) * 100}%` }} /></span>
      </summary>
      <p>{what}</p>
      <p><strong>Cosa fare:</strong> {tip}</p>
      <ul className="examples">
        {stat.mistakes.slice(0, 3).map((m) => {
          const game = s.games.find((g) => g.key === m.gameKey)!;
          return (
            <li key={m.id}>
              <a href={`#/partite/${game.id}/${m.ply + 1}`}>
                <Board small fen={m.fen} orientation={game.color} arrows={[{ uci: m.played, tone: 'bad' }, { uci: m.best, tone: 'good' }]} label={`Partita con ${game.opponent}`} />
                <span>{explain(m)}</span>
              </a>
            </li>
          );
        })}
      </ul>
      <a className="button" href={`#/allenamento/tema/${stat.category}`}>Allenati su questo</a>
    </details>
  );
}
