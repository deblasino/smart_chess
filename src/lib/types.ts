export type Color = 'w' | 'b';
export type TimeClass = 'rapid' | 'blitz' | 'bullet' | 'daily';
export type Outcome = 'win' | 'loss' | 'draw';

export interface Game {
  /** `${username}|${id chess.com}`: la stessa partita può essere vista da due giocatori diversi. */
  key: string;
  id: string;
  username: string;
  url: string;
  color: Color;
  opponent: string;
  myRating: number;
  opponentRating: number;
  outcome: Outcome;
  /** Motivo della fine secondo chess.com, per esempio "checkmated" o "timeout". */
  ending: string;
  timeClass: TimeClass;
  /** Secondi dall'epoca Unix. */
  endTime: number;
  opening: string;
  moves: string[];
}

export type Category =
  | 'pezzo_in_presa'
  | 'minaccia_ignorata'
  | 'pezzo_gratis'
  | 'tattica_mancata'
  | 'tattica_subita'
  | 'matto_mancato'
  | 'matto_concesso'
  | 'finale'
  | 'altro';

export type Motif = 'forchetta' | 'inchiodatura' | 'infilata' | 'scoperta' | 'ultima_traversa';
export type Phase = 'apertura' | 'mediogioco' | 'finale';

/** Valutazione in centesimi di pedone; i matti sono ±(100000 - mosse al matto). */
export type Score = number;

export interface Line {
  /** Dal punto di vista di chi muove. */
  score: Score;
  pv: string[];
}

export interface Puzzle {
  id: string;
  /** `trova`: la mossa che ti è sfuggita. `punisci`: giochi per l'avversario e sfrutti l'errore. */
  kind: 'trova' | 'punisci';
  fen: string;
  lastMove: string | null;
  /** Tutte le prime mosse accettate, la migliore per prima. */
  accept: string[];
  /** Linea principale a partire da `fen`. */
  line: string[];
  /** Mosse al matto, se la soluzione è un matto. */
  mateIn: number | null;
}

export interface Mistake {
  id: string;
  gameKey: string;
  ply: number;
  fen: string;
  played: string;
  playedSan: string;
  best: string;
  bestSan: string;
  bestLine: string[];
  refutation: string[];
  /** Dal punto di vista del giocatore. */
  before: Score;
  after: Score;
  /** Punti percentuali di probabilità di vittoria persi. */
  drop: number;
  category: Category;
  motif: Motif | null;
  phase: Phase;
  puzzle: Puzzle | null;
}

export interface Analysis {
  gameKey: string;
  version: number;
  /** Una valutazione per posizione (iniziale inclusa), dal punto di vista del Bianco. */
  scores: Score[];
  mistakes: Mistake[];
}

export interface Review {
  puzzleId: string;
  username: string;
  box: number;
  /** Millisecondi. */
  due: number;
}

export interface Attempt {
  at: number;
  username: string;
  puzzleId: string;
  source: 'mie' | 'lichess';
  category: Category;
  solved: boolean;
}

export interface LichessPuzzle {
  id: string;
  angle: string;
  difficulty: Difficulty;
  rating: number;
  fen: string;
  lastMove: string | null;
  solution: string[];
  gameUrl: string;
}

export type Difficulty = 'easiest' | 'easier' | 'normal';

export interface Settings {
  username: string;
  timeClasses: TimeClass[];
  difficulty: Difficulty;
  /** Mesi già scaricati per intero, per giocatore. */
  complete: Record<string, string[]>;
}
