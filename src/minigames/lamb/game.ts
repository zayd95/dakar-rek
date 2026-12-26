import type { GameEntry } from '../types';
export const game: GameEntry = {
  card: { id: 'lamb', kind: 'stage', title: 'Làmb', place: 'Le géew', hub: 'pikine', line: 'Un cercle de sable. Un seul reste debout.',
    how: ['Lis ses épaules : esquive, pare, puis punis', 'Au corps à corps, projette-le là où il penche', 'Celui qui tombe a perdu'], ink: '#8a1f14', paper: '#f2d3a0', unit: 'pts', order: 0, big: true },
  load: low => import('./lamb').then(async m => { await m.loadLamb(low); return m.lamb; }),
};
