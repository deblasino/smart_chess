import { useState, type FormEvent } from 'react';
import { Board } from '../components/Board';
import { connect, useStore } from '../store';

export function Welcome() {
  const { importing, importError } = useStore();
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void connect(name);
  };
  return (
    <main className="welcome">
      <div className="welcome-text">
        <p className="brand">Smart Chess</p>
        <h1>Allenati sulle mosse che hai sbagliato davvero</h1>
        <p className="lead">
          L’app scarica le tue partite da chess.com, trova gli errori e li trasforma in esercizi.
        </p>
        <form onSubmit={submit}>
          <label htmlFor="username">Il tuo nome utente su chess.com</label>
          <div className="field-row">
            <input
              id="username" value={name} onChange={(e) => setName(e.target.value)}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" required
              aria-describedby={importError ? 'username-error' : 'username-note'} aria-invalid={Boolean(importError)}
            />
            <button className="primary" disabled={importing}>{importing ? 'Cerco…' : 'Inizia'}</button>
          </div>
          {importError
            ? <p id="username-error" className="error" role="alert">{importError}</p>
            : <p id="username-note" className="note">Non serve la password: le partite su chess.com sono pubbliche.</p>}
        </form>
      </div>
      <Board
        fen="6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1" orientation="w"
        arrows={[{ uci: 'd1d8', tone: 'good' }]} label="Esempio: la torre dà matto in d8"
      />
    </main>
  );
}
