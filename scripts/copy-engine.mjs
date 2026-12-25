// Copia Stockfish (versione leggera, un solo thread) tra i file statici del sito.
// La versione multi-thread richiede header HTTP che GitHub Pages non permette di impostare.
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const from = path.join(root, 'node_modules', 'stockfish');
const to = path.join(root, 'public', 'engine');
mkdirSync(to, { recursive: true });
copyFileSync(path.join(from, 'bin/stockfish-19-lite-single.js'), path.join(to, 'stockfish.js'));
copyFileSync(path.join(from, 'bin/stockfish-19-lite-single.wasm'), path.join(to, 'stockfish.wasm'));
copyFileSync(path.join(from, 'Copying.txt'), path.join(to, 'Copying.txt'));
