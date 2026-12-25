import { useEffect } from 'react';
import { CATEGORY } from './lib/texts';
import type { Category } from './lib/types';
import { useRoute } from './lib/router';
import { Games } from './screens/Games';
import { GameView } from './screens/GameView';
import { Mistakes } from './screens/Mistakes';
import { SettingsPage } from './screens/SettingsPage';
import { Training } from './screens/Training';
import { Welcome } from './screens/Welcome';
import { refresh, stopAnalysis, useStore } from './store';

const TABS = [['partite', 'Partite'], ['errori', 'Errori'], ['allenamento', 'Allenamento'], ['impostazioni', 'Impostazioni']] as const;

export function App() {
  const s = useStore();
  const [page, a, b] = useRoute();
  const tab = TABS.some(([id]) => id === page) ? page : 'partite';
  useEffect(() => { window.scrollTo(0, 0); }, [page, a, b]);

  if (!s.ready) return <p className="empty">Apro l’app…</p>;
  if (!s.settings.username) return <Welcome />;
  return (
    <div className="shell">
      <nav aria-label="Sezioni">
        <span className="brand">Smart Chess</span>
        {TABS.map(([id, label]) => (
          <a key={id} href={`#/${id}`} aria-current={id === tab ? 'page' : undefined}><Icon id={id} />{label}</a>
        ))}
      </nav>
      <main>
        <Status />
        {tab === 'partite' && (a ? <GameView key={`${a}/${b}`} id={a} startPly={Number(b) || 0} /> : <Games />)}
        {tab === 'errori' && <Mistakes />}
        {tab === 'allenamento' && (
          <Training
            key={`${a}/${b}`}
            theme={a === 'tema' && b in CATEGORY ? (b as Category) : null}
            mistakeId={a === 'errore' ? b : null}
          />
        )}
        {tab === 'impostazioni' && <SettingsPage />}
      </main>
    </div>
  );
}

function Status() {
  const { analysis: job, importError, analysisError } = useStore();
  const error = importError ?? analysisError;
  return (
    <>
      {error && <p className="banner error" role="alert">{error} <button onClick={() => void refresh()}>Riprova</button></p>}
      {job && (
        <div className="banner">
          <span>Analizzo la partita {job.done + 1} di {job.total}. Tieni aperta l’app.</span>
          <button onClick={stopAnalysis}>Ferma</button>
          <progress max={job.total} value={job.done + job.fraction} aria-label="Avanzamento dell’analisi" />
        </div>
      )}
    </>
  );
}

const PATHS: Record<string, string> = {
  partite: 'M4 5h16M4 12h16M4 19h10',
  errori: 'M12 4v10M12 19v.5',
  allenamento: 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l8-8',
  impostazioni: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
};
const Icon = ({ id }: { id: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[id]} /></svg>
);
