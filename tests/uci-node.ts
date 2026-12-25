import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { UciPort } from '../src/lib/engine';

/** Lo stesso Stockfish del sito, avviato come processo per i test. */
export function nodePort(): UciPort {
  const file = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));
  const child = spawn(process.execPath, [file], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  return {
    send: (c) => child.stdin.write(`${c}\n`),
    onLine: (f) => lines.on('line', f),
    onError: (f) => child.on('error', f),
    close: () => child.kill(),
  };
}
