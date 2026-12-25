import { useState, type FormEvent } from 'react';
import { TIME_CLASS } from '../lib/texts';
import type { TimeClass } from '../lib/types';
import { connect, refresh, setTimeClasses, useStore } from '../store';

export function SettingsPage() {
  const s = useStore();
  const [name, setName] = useState(s.settings.username);
  const [saved, setSaved] = useState(false);
  const chosen = s.settings.timeClasses;
  const toggle = (t: TimeClass) => {
    const next = chosen.includes(t) ? chosen.filter((x) => x !== t) : [...chosen, t];
    if (next.length) void setTimeClasses(next);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(await connect(name));
  };
  return (
    <section className="settings">
      <h1>Impostazioni</h1>
      <form onSubmit={submit}>
        <label htmlFor="user">Nome utente su chess.com</label>
        <div className="field-row">
          <input id="user" value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} autoCapitalize="none" spellCheck={false} required />
          <button disabled={s.importing || name.trim().toLowerCase() === s.settings.username}>Cambia</button>
        </div>
        {saved && <p className="note" role="status">Giocatore cambiato.</p>}
      </form>
      <fieldset>
        <legend>Partite da analizzare</legend>
        {(Object.keys(TIME_CLASS) as TimeClass[]).map((t) => (
          <label key={t} className="check">
            <input type="checkbox" checked={chosen.includes(t)} disabled={chosen.length === 1 && chosen[0] === t} onChange={() => toggle(t)} />
            {TIME_CLASS[t]}
          </label>
        ))}
        <p className="note">Le bullet sono escluse in partenza: molti errori lì dipendono solo dal tempo.</p>
      </fieldset>
      <div>
        <button onClick={() => void refresh()} disabled={s.importing}>{s.importing ? 'Cerco…' : 'Cerca partite nuove'}</button>
        <p className="note">Una partita appena finita può comparire con qualche ora di ritardo.</p>
      </div>
      <div className="about">
        <p className="note">
          Analisi e progressi restano in questo browser: telefono e PC non si sincronizzano. Partite da chess.com,
          puzzle da <a href="https://lichess.org" target="_blank" rel="noreferrer">Lichess</a>, analisi
          di <a href="https://stockfishchess.org" target="_blank" rel="noreferrer">Stockfish</a>.{' '}
          <a href="https://github.com/deblasino/smart_chess" target="_blank" rel="noreferrer">Codice sorgente</a> con licenza GPL-3.0.
        </p>
      </div>
    </section>
  );
}
