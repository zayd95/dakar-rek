import type { GameEntry } from '../types';

/** « Tiak Tiak Turbo » on the wall of the mini games: found there by the host on its own. */
export const game: GameEntry = {
  card: {
    id: 'tiaktiak', kind: 'stage', title: 'Tiak Tiak Turbo', place: 'Plateau', hub: 'plateau',
    line: 'Livre dans le vrai trafic de Dakar. Vite. Trop vite.',
    how: ['Pouce gauche : tourne. La moto accélère seule.', 'DRIFT dans les virages, TURBO quand la jauge est pleine.', 'Frôle, saute, casse : la série paie.'],
    ink: '#d6332a', paper: '#ffd98a', unit: 'pts', order: 1, big: true,
  },
  load: async () => { const [m] = await Promise.all([import('./tiaktiak'), import('./face').then(f => f.face())]); return m.tiaktiak; },
};
