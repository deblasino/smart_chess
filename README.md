# Smart Chess

App web per allenarsi a scacchi partendo dai propri errori. Scarica le partite da chess.com, le analizza
con Stockfish nel browser e trasforma gli errori in esercizi. Funziona da PC e da telefono.

Non c'è un server: partite, analisi e progressi restano nel browser di chi la usa.

## Come funziona

1. **Partite** (`src/lib/chesscom.ts`): legge l'API pubblica di chess.com, dal mese più recente.
2. **Analisi** (`src/lib/engine.ts`, `src/lib/analyze.ts`): Stockfish valuta ogni posizione, poi ricontrolla più a fondo
   le mosse sospette. Una mossa è un errore se fa perdere almeno 10 punti di probabilità di vittoria.
3. **Errori** (`classify` in `src/lib/analyze.ts`, `src/lib/motifs.ts`): li divide in pezzi in presa, minacce ignorate,
   pezzi gratis non presi, tattiche mancate o subite, matti mancati o concessi, finali.
4. **Puzzle** (`src/lib/exercise.ts`, `src/lib/training.ts`): ripropone le posizioni sbagliate a intervalli crescenti e
   aggiunge puzzle di Lichess sugli stessi temi.
5. **Memoria** (`src/lib/db.ts`, `src/store.ts`): salva tutto in IndexedDB.

## Sviluppo

Serve Node.js 22 o successivo.

```bash
npm install
npm run dev      # avvia l'app in locale
npm test         # test, compresa un'analisi vera con Stockfish
npm run build    # crea il sito in dist/
```

## Pubblicazione

A ogni modifica su `main`, GitHub Actions esegue i test e pubblica il sito su GitHub Pages. La prima volta bisogna
scegliere **GitHub Actions** come sorgente in *Settings → Pages*.

## Licenza

GPL-3.0-or-later, richiesta da Stockfish e chessground, che fanno parte dell'app.
Il motore è [Stockfish.js](https://github.com/nmrugg/stockfish.js); i puzzle vengono da [Lichess](https://lichess.org).
