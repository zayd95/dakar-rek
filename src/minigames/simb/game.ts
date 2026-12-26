import type { GameEntry } from '../types';
export const game: GameEntry = {
  card: { id: 'simb', kind: 'stage', title: 'Simb', place: 'Médina, le faux lion', hub: 'plateau', line: 'Ce soir, le lion, c’est toi.',
    how: ['Les tambours parlent : écoute', 'Réponds pareil, sur les trois tambours', 'Silence ? Cherche qui n’a pas de ticket'], ink: '#7a3d08', paper: '#ffdf8f', unit: 'pts', order: 3, big: true },
  load: low => import('./simb').then(async m => { await m.loadSimb(low); return m.simb; }),
};
