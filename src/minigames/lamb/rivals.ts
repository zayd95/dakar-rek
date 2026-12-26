import type { Nature } from './brain';
import type { Man } from './rules';

/**
 * The ladder: eight invented men, each to be beaten his own way. `tell` is how long his wind-ups last (against yours), `str` his strength. `key` is the one thing to know about him,
 * said before the bout. Names, écuries and faces are ours; nobody real is meant.
 */
export interface Rival {
  id: string; name: string; from: string; nick: string; key: string; skin: number; heavy: boolean; cloth: number; trim: number; short: number; rank: number;
  purse: number; place: 0 | 1 | 2; bpm: number; man: Partial<Man>; n: Nature; taunt: string;
}
const C = (push: number, side: number, bait: number, punch: number, regrip: number, throwAt: number, anchor: number) => ({ push, side, bait, punch, regrip, throwAt, anchor });
export const RIVALS: readonly Rival[] = [
  { id: 'modou', name: 'Modou Taureau', from: 'Yoff', nick: 'le pêcheur', key: 'Il arme de loin et fonce tout droit : esquive, puis punis.', skin: 0x3f2618, heavy: false, cloth: 0x2f63a8, trim: 0xe9ddc4, short: 0x1a1c24, rank: 0, purse: 5000, place: 1, bpm: 96, taunt: 'Tu vas goûter le sable !',
    man: { tell: 2.7, str: 0.86, vit: 78 }, n: { jab: 1, hook: 0.3, heavy: 1.7, grab: 0.8, feint: 0, guard: 0.3, press: 0.8, read: 0.14, react: 0.34, learn: 0.1, wait: 1.3, chain: 1, patience: 0.3, clinch: C(0.7, 0.15, 0.1, 0.5, 0.3, 0.68, 0.25) } },
  { id: 'baye', name: 'Baye Mur', from: 'Pikine', nick: 'la muraille', key: 'Il se cache derrière sa garde : la saisie passe à travers.', skin: 0x4e2e1c, heavy: true, cloth: 0xe8dcc0, trim: 0xa32a1c, short: 0x2a1a14, rank: 1, purse: 10000, place: 0, bpm: 98, taunt: 'Frappe. Frappe encore.',
    man: { tell: 2.3, str: 0.95, vit: 95, speed: 0.85 }, n: { jab: 1, hook: 0.5, heavy: 0.6, grab: 0.3, feint: 0.1, guard: 3.4, press: 0.4, read: 0.42, react: 0.26, learn: 0.25, wait: 1.1, chain: 2, patience: 0.7, clinch: C(0.45, 0.2, 0.1, 0.4, 0.4, 0.66, 0.5) } },
  { id: 'sidy', name: 'Sidy Éclair', from: 'Médina', nick: 'l’éclair', key: 'Rapide, mais sans souffle : fais-le courir, il s’essouffle.', skin: 0x5b3420, heavy: false, cloth: 0xe0a526, trim: 0x1a1c24, short: 0x5a1a14, rank: 1, purse: 20000, place: 1, bpm: 112, taunt: 'Tu ne me verras même pas.',
    man: { tell: 1.75, str: 0.9, vit: 84, speed: 1.35, ribs: 0.4 }, n: { jab: 2.2, hook: 1.6, heavy: 0.5, grab: 0.5, feint: 0.9, guard: 0.3, press: 0.95, read: 0.38, react: 0.21, learn: 0.4, wait: 0.62, chain: 3, patience: 0.2, clinch: C(0.3, 0.45, 0.2, 0.4, 0.3, 0.62, 0.4) } },
  { id: 'gorgui', name: 'Gorgui Baobab', from: 'Fatick', nick: 'le baobab', key: 'Au corps à corps il écrase tout. Garde-le loin, ou tire quand il pousse.', skin: 0x3b2216, heavy: true, cloth: 0x1f6b45, trim: 0xe0a526, short: 0x18140f, rank: 2, purse: 35000, place: 2, bpm: 102, taunt: 'Un baobab, ça ne se déracine pas.',
    man: { tell: 2.0, str: 1.22, vit: 110, speed: 0.85 }, n: { jab: 0.5, hook: 0.4, heavy: 0.9, grab: 2.6, feint: 0.4, guard: 0.6, press: 1, read: 0.4, react: 0.25, learn: 0.4, wait: 0.95, chain: 1, patience: 0.4, clinch: C(0.78, 0.1, 0.05, 0.3, 0.6, 0.6, 0.55) } },
  { id: 'assane', name: 'Assane Caméléon', from: 'Rufisque', nick: 'le caméléon', key: 'Il apprend tes coups. Ne fais jamais trois fois la même chose.', skin: 0x6b3f25, heavy: false, cloth: 0xb8322a, trim: 0xe8dcc0, short: 0x1f3a2c, rank: 2, purse: 60000, place: 0, bpm: 108, taunt: 'Je t’ai regardé lutter.',
    man: { tell: 1.75, str: 1.0, vit: 100 }, n: { jab: 1.2, hook: 0.9, heavy: 0.9, grab: 1.2, feint: 1.2, guard: 1.2, press: 0.75, read: 0.44, react: 0.21, learn: 1, wait: 0.8, chain: 2, patience: 0.5, clinch: C(0.35, 0.3, 0.25, 0.4, 0.5, 0.6, 0.55) } },
  { id: 'double', name: 'Double Xaju', from: 'Guédiawaye', nick: 'le menteur', key: 'La moitié de ses coups sont des feintes : attends que son poing parte.', skin: 0x45291a, heavy: false, cloth: 0x23222c, trim: 0xd8402a, short: 0x3a3a44, rank: 3, purse: 100000, place: 1, bpm: 116, taunt: 'Regarde bien ma main droite…',
    man: { tell: 1.6, str: 1.04, vit: 104, speed: 1.1 }, n: { jab: 1, hook: 1.2, heavy: 1.5, grab: 1.1, feint: 2.8, guard: 0.6, press: 0.85, read: 0.5, react: 0.19, learn: 0.6, wait: 0.66, chain: 2, patience: 0.4, clinch: C(0.25, 0.3, 0.38, 0.4, 0.5, 0.58, 0.6) } },
  { id: 'pathe', name: 'Pathé Tonnerre', from: 'Thiaroye', nick: 'le tonnerre', key: 'Un seul de ses coups ferme un œil. Pare, ne bloque pas.', skin: 0x3b2216, heavy: true, cloth: 0x9c2218, trim: 0xe0a526, short: 0x120c0a, rank: 3, purse: 180000, place: 2, bpm: 110, taunt: 'Quand je frappe, il pleut.',
    man: { tell: 1.65, str: 1.26, vit: 120 }, n: { jab: 0.8, hook: 1.6, heavy: 2.4, grab: 0.9, feint: 0.9, guard: 0.7, press: 0.9, read: 0.5, react: 0.19, learn: 0.5, wait: 0.7, chain: 3, patience: 0.4, clinch: C(0.55, 0.25, 0.15, 0.7, 0.5, 0.57, 0.55) } },
  { id: 'njaay', name: 'Njaay Géwël', from: 'Dakar', nick: 'le roi du géew', key: 'Il change de lutte à chaque instant. Lis-le.', skin: 0x2f1b12, heavy: true, cloth: 0xf0e4c8, trim: 0xd9a032, short: 0x5a1420, rank: 4, purse: 400000, place: 2, bpm: 120, taunt: 'Le géew est à moi depuis dix ans.',
    man: { tell: 1.45, str: 1.24, vit: 130, speed: 1.1, charm: 'racine' }, n: { jab: 1.4, hook: 1.4, heavy: 1.5, grab: 1.5, feint: 1.6, guard: 1.2, press: 0.9, read: 0.62, react: 0.17, learn: 0.9, wait: 0.55, chain: 3, patience: 0.5, clinch: C(0.35, 0.3, 0.25, 0.5, 0.6, 0.55, 0.65) } },
];
