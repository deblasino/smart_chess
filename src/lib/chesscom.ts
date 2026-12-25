import { Chess } from 'chess.js';
import type { Game, Outcome, TimeClass } from './types';

const API = 'https://api.chess.com/pub/player';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const DRAWS = new Set([
  'agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient',
]);

interface ApiPlayer { username: string; rating: number; result: string }
export interface ApiGame {
  url: string;
  pgn?: string;
  end_time: number;
  time_class: TimeClass;
  rules: string;
  initial_setup?: string;
  eco?: string;
  white: ApiPlayer;
  black: ApiPlayer;
}

export class ImportError extends Error {}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string): Promise<T> {
  let last = 'chess.com non risponde. Controlla la connessione e riprova.';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(1500 * attempt);
    let res: Response;
    try {
      // Dal secondo tentativo si salta la cache: a volte conserva risposte che il browser rifiuta.
      res = await fetch(url, attempt ? { cache: 'reload' } : undefined);
    } catch {
      continue;
    }
    if (res.ok) return res.json() as Promise<T>;
    if (res.status === 404) throw new ImportError('Su chess.com non esiste nessun giocatore con questo nome.');
    if (res.status === 429) last = 'chess.com ha ricevuto troppe richieste. Riprova tra qualche minuto.';
  }
  throw new ImportError(last);
}

const playerUrl = (username: string) => `${API}/${encodeURIComponent(username.toLowerCase())}`;

/** Mesi in cui il giocatore ha partite, dal più recente. */
export async function fetchMonths(username: string): Promise<string[]> {
  const { archives } = await getJson<{ archives: string[] }>(`${playerUrl(username)}/games/archives`);
  return archives
    .map((u) => u.match(/(\d{4}\/\d{2})$/)?.[1])
    .filter((m): m is string => Boolean(m))
    .reverse();
}

export async function fetchMonth(username: string, month: string): Promise<Game[]> {
  const { games } = await getJson<{ games: ApiGame[] }>(`${playerUrl(username)}/games/${month}`);
  return games.map((g) => parseGame(g, username)).filter((g): g is Game => g !== null).reverse();
}

export function openingName(eco: string | undefined): string {
  const slug = eco?.split('/openings/')[1];
  if (!slug) return '';
  return decodeURIComponent(slug).replace(/-?\d+\..*$/, '').replace(/-/g, ' ').trim();
}

/** Null per le varianti, le posizioni personalizzate e le partite senza abbastanza mosse. */
export function parseGame(g: ApiGame, username: string): Game | null {
  if (g.rules !== 'chess' || !g.pgn || (g.initial_setup && g.initial_setup !== START)) return null;
  const user = username.toLowerCase();
  const isWhite = g.white.username.toLowerCase() === user;
  const me = isWhite ? g.white : g.black;
  const rival = isWhite ? g.black : g.white;
  const chess = new Chess();
  try {
    chess.loadPgn(g.pgn);
  } catch {
    return null;
  }
  const moves = chess.history();
  if (moves.length < 6) return null;
  const outcome: Outcome = me.result === 'win' ? 'win' : DRAWS.has(me.result) ? 'draw' : 'loss';
  const id = g.url.split('/').pop()!;
  return {
    key: `${user}|${id}`,
    id,
    username: user,
    url: g.url,
    color: isWhite ? 'w' : 'b',
    opponent: rival.username,
    myRating: me.rating,
    opponentRating: rival.rating,
    outcome,
    ending: outcome === 'win' ? rival.result : me.result,
    timeClass: g.time_class,
    endTime: g.end_time,
    opening: openingName(g.eco),
    moves,
  };
}
