import { figurine, formatScore, lineToSan, mateIn, playUci, fenAfter } from './chess';
import { Chess, type PieceSymbol } from 'chess.js';
import type { Category, Game, Mistake, Motif, Phase, TimeClass } from './types';

export const CATEGORY: Record<Category, { name: string; what: string; tip: string }> = {
  pezzo_in_presa: {
    name: 'Pezzo lasciato in presa',
    what: 'Dopo la tua mossa l’avversario può catturare un pezzo e guadagnare materiale.',
    tip: 'Prima di lasciare il pezzo, guarda la casa d’arrivo: quante volte è attaccata e quante è difesa? Poi controlla cosa ha smesso di difendere il pezzo che muovi.',
  },
  minaccia_ignorata: {
    name: 'Minaccia ignorata',
    what: 'Un tuo pezzo era già attaccato e la tua mossa non lo ha messo al sicuro.',
    tip: 'Dopo ogni mossa dell’avversario chiediti: “Che cosa vuole catturare adesso?”. Rispondi solo dopo aver trovato la minaccia.',
  },
  pezzo_gratis: {
    name: 'Pezzo gratis non preso',
    what: 'Potevi catturare guadagnando materiale, e non lo hai fatto.',
    tip: 'Prima di scegliere, passa in rassegna tutte le catture possibili, anche quelle che sembrano strane. A questo livello capita spesso che ci sia un pezzo gratis.',
  },
  tattica_mancata: {
    name: 'Tattica mancata',
    what: 'C’era una combinazione di poche mosse che guadagnava materiale.',
    tip: 'Cerca nell’ordine scacchi, catture e minacce. Se due pezzi avversari sono indifesi, spesso esiste una mossa che li attacca insieme.',
  },
  tattica_subita: {
    name: 'Tattica subita',
    what: 'La tua mossa ha permesso all’avversario una combinazione che guadagna materiale.',
    tip: 'Prima di confermare la mossa, cerca gli scacchi e le catture che l’avversario avrebbe subito dopo.',
  },
  matto_mancato: {
    name: 'Matto mancato',
    what: 'Avevi un matto in poche mosse.',
    tip: 'Quando il re avversario è scoperto, guarda tutti gli scacchi, uno per uno, prima di qualsiasi altra mossa.',
  },
  matto_concesso: {
    name: 'Matto concesso',
    what: 'La tua mossa ha permesso all’avversario di dare matto.',
    tip: 'Se la donna avversaria si avvicina al tuo re, fermati e controlla quali scacchi ha a disposizione. Dopo l’arrocco, una casa di fuga per il re aiuta.',
  },
  finale: {
    name: 'Errore nel finale',
    what: 'Con pochi pezzi sulla scacchiera, la mossa ha rovinato la posizione.',
    tip: 'Nel finale il re è un pezzo d’attacco: portalo al centro. Poi spingi i pedoni passati.',
  },
  altro: {
    name: 'Altri errori',
    what: 'La posizione è peggiorata molto, ma senza una perdita di materiale immediata.',
    tip: 'Rivedi queste posizioni con calma e confronta la tua mossa con quella consigliata.',
  },
};

export const MOTIF: Record<Motif, string> = {
  forchetta: 'forchetta',
  inchiodatura: 'inchiodatura',
  infilata: 'infilata',
  scoperta: 'attacco di scoperta',
  ultima_traversa: 'matto sull’ultima traversa',
};

const ARTICLE: Record<Motif, string> = {
  forchetta: 'una ', inchiodatura: 'un’', infilata: 'un’', scoperta: 'un ', ultima_traversa: 'un ',
};

export const PHASE: Record<Phase, string> = { apertura: 'Apertura', mediogioco: 'Mediogioco', finale: 'Finale' };
export const TIME_CLASS: Record<TimeClass, string> = { rapid: 'Rapid', blitz: 'Blitz', bullet: 'Bullet', daily: 'Per corrispondenza' };
export const OUTCOME = { win: 'Vinta', loss: 'Persa', draw: 'Patta' } as const;

const ENDING: Record<string, string> = {
  checkmated: 'per scacco matto',
  resigned: 'per abbandono',
  timeout: 'per il tempo',
  abandoned: 'per abbandono',
  stalemate: 'per stallo',
  repetition: 'per ripetizione',
  agreed: 'd’accordo',
  insufficient: 'per materiale insufficiente',
  timevsinsufficient: 'per materiale insufficiente',
  '50move': 'per la regola delle 50 mosse',
};
export const outcomeText = (g: Game) => `${OUTCOME[g.outcome]} ${ENDING[g.ending] ?? ''}`.trim();

const PIECE: Record<PieceSymbol, string> = {
  p: 'il pedone', n: 'il cavallo', b: 'l’alfiere', r: 'la torre', q: 'la donna', k: 'il re',
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const count = plural;
const matto = (n: number) => `matto in ${Math.max(1, n)}`;

/** Spiegazione breve ricavata dall'analisi, senza AI. */
export function explain(m: Mistake): string {
  const best = figurine(m.bestSan);
  const reply = m.refutation.length ? figurine(lineToSan(fenAfter(m.fen, m.played), m.refutation, 1)[0]) : '';
  const motif = m.motif ? ` È ${ARTICLE[m.motif]}${MOTIF[m.motif]}.` : '';
  const target = (fen: string, uci: string) => {
    const taken = playUci(new Chess(fen), uci).captured;
    return taken ? PIECE[taken] : 'materiale';
  };
  switch (m.category) {
    case 'matto_mancato':
      return `Avevi ${matto(mateIn(m.before) ?? 1)} con ${best}.${motif}`;
    case 'matto_concesso':
      return `Dopo la tua mossa l’avversario ha ${matto(Math.abs(mateIn(m.after) ?? 1))}, a partire da ${reply}.${motif} Meglio ${best}.`;
    case 'pezzo_in_presa':
      return `Con ${reply} l’avversario prende ${target(fenAfter(m.fen, m.played), m.refutation[0])} e guadagna materiale. Meglio ${best}.`;
    case 'minaccia_ignorata':
      return `L’avversario minacciava già ${reply}, che prende ${target(fenAfter(m.fen, m.played), m.refutation[0])}. Meglio ${best}.`;
    case 'pezzo_gratis':
      return `Con ${best} prendevi ${target(m.fen, m.best)} e guadagnavi materiale.`;
    case 'tattica_mancata':
      return `${best} iniziava una combinazione che guadagna materiale.${motif}`;
    case 'tattica_subita':
      return `${reply} inizia una combinazione dell’avversario che guadagna materiale.${motif} Meglio ${best}.`;
    default:
      return `La valutazione passa da ${formatScore(m.before)} a ${formatScore(m.after)}. Meglio ${best}.`;
  }
}

export function shortDate(seconds: number): string {
  const d = new Date(seconds * 1000);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}
