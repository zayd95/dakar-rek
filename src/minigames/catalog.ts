import type { GameCard, GameEntry, GameId } from './types';

/** The posters: what each game says of itself before it starts (short: read standing up, on a phone). */
const OWN: Record<GameId, GameCard> = {
  camp: { id: 'camp', kind: 'world', title: 'Camp', place: 'Le terrain du quartier', hub: 'corniche', line: 'Le foot de rue, puis les Navétanes.', how: [], ink: '#1f7a4d', paper: '#f6e3b4', unit: 'buts', order: 1, big: true },
  lamb: { id: 'lamb', kind: 'world', title: 'Làmb', place: 'Arène de Pikine', hub: 'pikine', line: 'Le sable, le sabar, et un seul debout.', how: ['Saisis-le quand il s’ouvre.', 'Choisis ta prise, tiens FORCE.', 'Mets-le au sol : c’est gagné.'], ink: '#b3321f', paper: '#f7dfa8', unit: 'victoires', order: 0, big: true },
  peche: { id: 'peche', kind: 'stage', title: 'Le grand filet', place: 'Soumbédioune', hub: 'corniche', line: 'Remonte le filet avant que la mer ne le reprenne.', how: ['Garde le doigt appuyé : tu tires.', 'Une grosse vague arrive ? Lâche.', 'Le filet craque dans le rouge.'], ink: '#155e75', paper: '#fbe2b0', unit: 'kg' },
  sandaga: { id: 'sandaga', kind: 'stage', title: 'L’étal de Sandaga', place: 'Plateau', hub: 'plateau', line: 'Sers tout le monde avant qu’on aille voir en face.', how: ['Touche ce que la cliente demande.', 'Panier rempli : elle paie et s’en va.', 'Vite et sans erreur, les pourboires montent.'], ink: '#a5371c', paper: '#ffe6a6', unit: 'F' },
  garage: { id: 'garage', kind: 'stage', title: 'Garage Modou', place: 'Pikine, bord de route', hub: 'pikine', line: 'Le car rapide repart dans deux minutes.', how: ['Tourne la clé en rond pour dévisser.', 'Glisse la roue, pose la neuve.', 'Serre en croix, jamais en rond.'], ink: '#1d4e89', paper: '#ffdc7c', unit: 'pts' },
  dibi: { id: 'dibi', kind: 'world', title: 'Dibiterie', place: 'Chez Pathé', hub: 'pikine', line: 'Le feu, la viande, et la file qui s’allonge.', how: ['Pose, retourne quand c’est doré.', 'Sers avant que ça brûle.'], ink: '#8a2b12', paper: '#ffd79a', unit: '%' },
  danse: { id: 'danse', kind: 'world', title: 'La Vague', place: 'Ngor, la nuit', hub: 'almadies', line: 'Le mbalax monte, la piste est à toi.', how: ['Touche et glisse sur le temps.', 'Enchaîne : la foule te suit.'], ink: '#6b2a83', paper: '#ffd2b8', unit: '%' },
};
/** The games that plug themselves in (types.ts `GameEntry`): every `src/minigames/<id>/game.ts`. */
export const ENTRIES: Record<GameId, GameEntry> = Object.fromEntries(Object.values(import.meta.glob<{ game: GameEntry }>('./*/game.ts', { eager: true })).map(m => [m.game.card.id, m.game]));
export const GAMES: Record<GameId, GameCard> = { ...OWN, ...Object.fromEntries(Object.entries(ENTRIES).map(([id, e]) => [id, e.card])) };
export const GAME_IDS: GameId[] = Object.keys(GAMES).sort((a, b) => (GAMES[a].order ?? 50) - (GAMES[b].order ?? 50));

/** Cowries for a score (0–3): the shells that were money here before money, instead of stars. */
export const cowries = (score: number): 0 | 1 | 2 | 3 => (score >= 0.88 ? 3 : score >= 0.65 ? 2 : score >= 0.35 ? 1 : 0);

/** A game's record lives in the save's counters (no migration): best points, best cowries, times played. */
export const recordKeys = (id: GameId) => ({ best: `mg_${id}_best`, shells: `mg_${id}_cauris`, played: `mg_${id}_n` });
export interface GameRecord { best: number; shells: number; played: number }
export function recordOf(c: Record<string, number>, id: GameId): GameRecord { const k = recordKeys(id); return { best: c[k.best] ?? 0, shells: c[k.shells] ?? 0, played: c[k.played] ?? 0 }; }
/** Writes a finished game into the counters; true when the points beat the record. */
export function writeRecord(c: Record<string, number>, id: GameId, points: number, score: number): boolean {
  const k = recordKeys(id), was = c[k.best] ?? 0, beat = points > was;
  c[k.played] = (c[k.played] ?? 0) + 1;
  if (beat) c[k.best] = Math.round(points);
  c[k.shells] = Math.max(c[k.shells] ?? 0, cowries(score));
  return beat && was > 0;
}

/** The cowries drawn (host.css sizes them). */
const SHELL = (on: boolean, i: number) => `<svg class="${on ? '' : 'off'}" style="--i:${i}" viewBox="0 0 40 52" aria-hidden="true"><path d="M20 2C31 2 38 13 38 27S31 50 20 50 2 41 2 27 9 2 20 2z" fill="#fff6e2" stroke="#6b4a2a" stroke-width="2.4"/><path d="M20 7c4 8 4 30 0 38-4-8-4-30 0-38z" fill="#6b4a2a"/><path d="M15.500 13l4 1.500M14 20l5 1M13.500 27h5.500M14 34l5-1M15.500 41l4-1.500M24.500 13l-4 1.500M26 20l-5 1M26.500 27H21M26 34l-5-1M24.500 41l-4-1.500" stroke="#fff6e2" stroke-width="2"/><path d="M8 16c2-5 5-8 8-9" stroke="#e8c793" stroke-width="2.600" fill="none" stroke-linecap="round"/></svg>`;
export const shells = (n: number) => `<span class="mg-shells" role="img" aria-label="${n} cauris sur 3">${[0, 1, 2].map(i => SHELL(i < n, i)).join('')}</span>`;

/** A bout's worth in cowries: on his back three, on points or by the edge two, a draw one. */
export const boutScore = (r: { winner: string | null; outcome: string }) => (r.winner === 'player' ? (r.outcome === 'projection' ? 0.95 : 0.7) : r.winner === null ? 0.4 : 0.1);
