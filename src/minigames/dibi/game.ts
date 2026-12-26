import type { GameEntry } from '../types';
export const game: GameEntry = {
  card: { id: 'dibi', kind: 'stage', title: 'Dibiterie', place: 'Chez Pathé, Pikine', hub: 'pikine', line: 'Le feu, la viande, et la file qui s’allonge.',
    how: ['Touche le feu : la viande tombe dessus', 'Quand c’est doré, touche pour retourner, puis pour sortir', 'Touche la planche, vite : tu découpes, ça part'], ink: '#8a2b12', paper: '#ffd79a', unit: 'F', order: 2, big: true },
  load: low => import('./dibi').then(async m => { await m.loadDibi(low); return m.dibi; }),
};
