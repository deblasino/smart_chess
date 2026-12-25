import { mateScore, terminalScore } from './chess';
import type { Line } from './types';

export interface Search {
  nodes: number;
  multipv?: number;
}

export interface Evaluator {
  evaluate(fen: string, search: Search): Promise<Line[]>;
}

/** Il minimo che serve per parlare UCI: un Worker nel browser, un processo nei test. */
export interface UciPort {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (error: Error) => void): void;
  close(): void;
}

function workerPort(): UciPort {
  const worker = new Worker(new URL('engine/stockfish.js', document.baseURI));
  return {
    send: (c) => worker.postMessage(c),
    onLine: (f) => worker.addEventListener('message', (e) => String(e.data).split('\n').forEach(f)),
    onError: (f) => worker.addEventListener('error', () => f(new Error('Stockfish non si è avviato.'))),
    close: () => worker.terminate(),
  };
}

export function parseInfo(line: string): { index: number; line: Line } | null {
  if (!line.startsWith('info ') || /\b(upper|lower)bound\b/.test(line)) return null;
  const score = line.match(/ score (cp|mate) (-?\d+)/);
  const pv = line.match(/ pv (.+)$/);
  if (!score || !pv) return null;
  const n = Number(score[2]);
  return {
    index: Number(line.match(/ multipv (\d+)/)?.[1] ?? 1),
    line: { score: score[1] === 'cp' ? n : mateScore(n), pv: pv[1].trim().split(/\s+/) },
  };
}

export class Engine implements Evaluator {
  private port: UciPort;
  private queue: Promise<unknown> = Promise.resolve();
  private listener: (line: string) => void = () => {};
  private fail: (error: Error) => void = () => {};
  private broken: Error | null = null;
  private multipv = 1;

  constructor(port: UciPort = workerPort()) {
    this.port = port;
    port.onLine((l) => this.listener(l));
    port.onError((e) => {
      this.broken = e;
      this.fail(e);
    });
    this.queue = this.ask('uci', 'uciok').then(() => {
      port.send('setoption name Hash value 32');
      return this.ask('isready', 'readyok');
    });
    this.queue.catch(() => {});
  }

  private ask(command: string, until: string, each?: (line: string) => void): Promise<void> {
    if (this.broken) return Promise.reject(this.broken);
    return new Promise((resolve, reject) => {
      this.fail = reject;
      this.listener = (l) => {
        if (l.startsWith(until)) resolve();
        else each?.(l);
      };
      this.port.send(command);
    });
  }

  /** Linee migliori, dalla più forte, valutate per chi deve muovere. */
  evaluate(fen: string, { nodes, multipv = 1 }: Search): Promise<Line[]> {
    const done = terminalScore(fen);
    if (done !== null) return Promise.resolve([{ score: done, pv: [] }]);
    const run = this.queue.then(async () => {
      if (this.multipv !== multipv) {
        this.port.send(`setoption name MultiPV value ${multipv}`);
        this.multipv = multipv;
      }
      const lines: Line[] = [];
      this.port.send(`position fen ${fen}`);
      await this.ask(`go nodes ${nodes}`, 'bestmove', (l) => {
        const info = parseInfo(l);
        if (info) lines[info.index - 1] = info.line;
      });
      const found = lines.filter(Boolean);
      if (!found.length) throw new Error(`Nessuna valutazione per ${fen}`);
      return found;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  close() {
    this.port.close();
    this.fail(new Error('Motore chiuso.'));
  }
}
