import '@fontsource-variable/archivo';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { init } from './store';

createRoot(document.getElementById('root')!).render(<App />);
init().catch((e) => {
  console.error(e);
  document.getElementById('root')!.textContent =
    'Il browser non permette di salvare i dati. Se sei in navigazione privata, apri l’app in una finestra normale.';
});
