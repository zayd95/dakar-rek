import type { Leg, ZoneId } from './track';

/** What is carried, who rides against you, and the jobs: words and numbers only. Every name is invented. */
export type CargoId = 'pain' | 'oeufs' | 'thiebou' | 'mouton' | 'matelas' | 'gateau' | 'ballons' | 'thiof' | 'griot' | 'frigo' | 'pasteques' | 'passagers';
export interface Cargo {
  id: CargoId; name: string; /** One short line: what it does to the ride. */ line: string;
  /** Pieces on the rack. */ n: number;
  /** 0 a brick … 1 eggs: how easily a blow or a sway loses a piece. */ frail: number;
  /** How far the pile swings. */ sway: number;
  /** Multipliers on the ride: pull, answer of the bars, gravity. */ pull: number; snap: number; gravity: number;
  /** Pay for a full load, before distance (F CFA). */ pay: number;
  /** What it does by itself. */ twist?: 'bleats' | 'sail' | 'float' | 'cats' | 'sings' | 'ram' | 'spills' | 'melons';
}
const c = (id: CargoId, name: string, line: string, n: number, frail: number, sway: number, pull: number, snap: number, gravity: number, pay: number, twist?: Cargo['twist']): Cargo => ({ id, name, line, n, frail, sway, pull, snap, gravity, pay, twist });
export const CARGOS: Record<CargoId, Cargo> = {
  pain: c('pain', 'Pain chaud', 'Léger et solide. Fonce.', 6, 0.2, 0.55, 1, 1, 1, 1000),
  oeufs: c('oeufs', 'Plateaux d’œufs', 'Un choc, une omelette.', 6, 1, 0.8, 1, 1, 1, 2400),
  thiebou: c('thiebou', 'Thiébou jën', 'Le bol déborde quand tu dérapes trop.', 4, 0.6, 1.15, 0.97, 1, 1, 1900, 'spills'),
  mouton: c('mouton', 'Mouton de Tabaski', 'Il gigote. Il a son avis sur la route.', 1, 0.15, 0.5, 0.9, 0.95, 1, 2200, 'bleats'),
  matelas: c('matelas', 'Matelas géant', 'Il prend le vent : tu planes.', 3, 0.35, 1.2, 0.95, 0.9, 0.62, 1700, 'sail'),
  gateau: c('gateau', 'Gâteau de mariage', 'Cinq étages. Bonne chance.', 5, 0.8, 1.1, 0.97, 1, 1, 3200),
  ballons: c('ballons', 'Ballons', 'La gravité ? Quelle gravité ?', 7, 0.45, 0.25, 1.05, 1.05, 0.42, 1600, 'float'),
  thiof: c('thiof', 'Thiof frais', 'Tous les chats de Dakar l’ont senti.', 3, 0.4, 0.6, 1, 1, 1, 1800, 'cats'),
  griot: c('griot', 'Le griot Baye Tama', 'Il chante ta série : elle dure plus longtemps.', 1, 0.1, 0.35, 0.95, 1, 1, 1800, 'sings'),
  frigo: c('frigo', 'Un frigo', 'Lourd, mais il passe à travers tout.', 1, 0.1, 0.5, 0.78, 0.82, 1.15, 2300, 'ram'),
  pasteques: c('pasteques', 'Pastèques', 'Elles roulent. Pas toujours avec toi.', 6, 0.6, 1, 0.92, 0.95, 1, 2100, 'melons'),
  passagers: c('passagers', 'Tes passagers', 'Ils ont payé pour arriver.', 8, 0.35, 0.7, 1, 1, 1, 3000),
};

export interface Rival { name: string; /** Skill 0…1. */ k: number; paint: number; helmet: number; shout: string }
export const RIVALS: readonly Rival[] = [
  { name: 'Modou Vitesse', k: 0.9, paint: 0xd8342a, helmet: 0xf2c230, shout: 'Maa ngi dem !' },
  { name: 'Astou Sans-Frein', k: 0.82, paint: 0x7c3aa8, helmet: 0xff7fb0, shout: 'Bouge de là !' },
  { name: 'Pape Klaxon', k: 0.72, paint: 0x1f7a4d, helmet: 0xe9e2cf, shout: 'Tuuut !' },
  { name: 'Ibou le Vent', k: 0.62, paint: 0x1f63b5, helmet: 0xd8342a, shout: 'Le vent, c’est moi' },
  { name: 'Grand Zal', k: 0.5, paint: 0x20201f, helmet: 0x3fae8f, shout: 'Ndank ndank…' },
];

export type EventId = 'sheep' | 'cart' | 'jam' | 'melons' | 'ramp' | 'flood' | 'ball' | 'parade' | 'gust' | 'pirogue' | 'crossers' | 'hens' | 'works' | 'rapide';
export interface Mission {
  id: string; kind: 'livraison' | 'course' | 'folie';
  title: string; place: string; brief: string;
  legs: Leg[]; seed: number; chaos: number;
  cargo?: CargoId; /** How many places to deliver to, spread along the way. */ drops?: number;
  /** Seconds for three, two, one cowrie (deliveries); for a race: places. */ marks: readonly [number, number, number];
  rivals?: number; hour: 'midi' | 'soir' | 'nuit' | 'harmattan' | 'pluie'; police?: boolean; vehicle?: 'moto' | 'rapide';
  events?: readonly EventId[]; prize: number;
}
const L = (zone: ZoneId, chunks: number, turn = 0, climb = 0): Leg => ({ zone, len: chunks * 48, turn, climb });
/** There, and part of the way back by the next street: the last `n` legs again in reverse, their bends the other way. */
const back = (legs: Leg[], n: number): Leg[] => [...legs, ...legs.slice(-n - 1, -1).reverse().map(l => ({ ...l, turn: -(l.turn ?? 0), climb: -(l.climb ?? 0) }))];
export const MISSIONS: readonly Mission[] = [
  { id: 'm1', kind: 'livraison', title: 'Le pain du matin', place: 'Médina', brief: 'Trois maisons, du pain chaud. Montre que tu sais rouler.', seed: 11, chaos: 0.45, cargo: 'pain', drops: 3, marks: [47, 56, 95], hour: 'midi', prize: 1500, events: ['hens', 'crossers', 'ball', 'cart'],
    legs: back([L('medina', 3), L('medina', 1, 78), L('medina', 2), L('medina', 1, -80), L('medina', 2), L('medina', 1, -72), L('plateau', 3), L('plateau', 1, 82), L('plateau', 4)], 5) },
  { id: 'm2', kind: 'livraison', title: 'Omelette interdite', place: 'Sandaga', brief: 'Six plateaux d’œufs à travers le marché. Pas un choc.', seed: 23, chaos: 0.6, cargo: 'oeufs', drops: 1, marks: [56, 66, 100], hour: 'midi', prize: 2000, events: ['crossers', 'cart', 'hens', 'rapide'],
    legs: back([L('plateau', 3), L('plateau', 1, -80), L('marche', 3), L('marche', 1, 76), L('marche', 3), L('marche', 1, 70), L('medina', 3), L('medina', 1, -84), L('medina', 3)], 6) },
  { id: 'm3', kind: 'course', title: 'La course du goudron', place: 'Corniche Ouest', brief: 'Cinq tiak-tiak, une corniche, la plage si tu l’oses.', seed: 31, chaos: 0.55, marks: [1, 2, 3], rivals: 5, hour: 'midi', prize: 3000, events: ['ramp', 'pirogue', 'cart'],
    legs: back([L('corniche', 4, 14), L('corniche', 2, -48), L('corniche', 3, 10, 5), L('corniche', 2, 52, -4), L('corniche', 3, -12), L('corniche', 2, -44), L('yoff', 3, 10), L('yoff', 2, 46), L('yoff', 4)], 5) },
  { id: 'm4', kind: 'livraison', title: 'Tabaski, c’est demain', place: 'Pikine', brief: 'Le mouton n’a rien demandé. Son futur propriétaire attend.', seed: 47, chaos: 0.7, cargo: 'mouton', drops: 1, marks: [80, 91, 130], hour: 'soir', prize: 2500, events: ['sheep', 'cart', 'flood', 'hens', 'rapide'],
    legs: back([L('pikine', 3), L('pikine', 1, 84), L('pikine', 2), L('pikine', 1, -78), L('vdn', 4, 20), L('vdn', 2, 46), L('vdn', 4, -12), L('pikine', 3), L('pikine', 1, 76), L('pikine', 2)], 7) },
  { id: 'm5', kind: 'folie', title: 'Le matelas volant', place: 'VDN', brief: 'Un matelas, des tremplins, du vent. Marque 20 000 points de style.', seed: 59, chaos: 0.75, cargo: 'matelas', drops: 1, marks: [20000, 10000, 3000], hour: 'midi', prize: 2500, events: ['ramp', 'works', 'gust', 'melons', 'ramp'],
    legs: back([L('vdn', 5, 18), L('vdn', 2, -52), L('vdn', 5, 10), L('vdn', 2, 48), L('corniche', 4, -14), L('corniche', 2, 44), L('corniche', 5)], 5) },
  { id: 'm6', kind: 'livraison', title: 'Le gâteau de la mariée', place: 'Plateau', brief: 'Cinq étages de crème et le mariage a commencé.', seed: 61, chaos: 0.7, cargo: 'gateau', drops: 1, marks: [79, 91, 130], hour: 'soir', prize: 3500, events: ['parade', 'jam', 'crossers', 'rapide'],
    legs: back([L('marche', 3), L('marche', 1, -74), L('marche', 2), L('plateau', 3), L('plateau', 1, 86), L('plateau', 4), L('plateau', 1, -78), L('corniche', 4, 12), L('corniche', 2, -46), L('corniche', 3)], 8) },
  { id: 'm7', kind: 'course', title: 'Nuit blanche à la Médina', place: 'Médina', brief: 'Les rues étroites, la nuit, et Modou Vitesse qui te cherche.', seed: 73, chaos: 0.75, marks: [1, 2, 3], rivals: 5, hour: 'nuit', prize: 4000, events: ['ball', 'cart', 'ramp', 'rapide'],
    legs: back([L('medina', 3), L('medina', 1, -84), L('medina', 2), L('medina', 1, 76), L('medina', 1), L('medina', 1, 80), L('marche', 3), L('marche', 1, -78), L('plateau', 4), L('plateau', 1, -82), L('plateau', 3), L('plateau', 1, 80), L('plateau', 3)], 10) },
  { id: 'm8', kind: 'livraison', title: 'Le thiof et la police', place: 'Yoff', brief: 'Du poisson frais, des chats, et un gendarme de mauvaise humeur.', seed: 83, chaos: 0.95, cargo: 'thiof', drops: 2, marks: [82, 94, 135], hour: 'soir', police: true, prize: 4000, events: ['pirogue', 'sheep', 'crossers', 'melons', 'ramp'],
    legs: back([L('yoff', 4, -12), L('yoff', 2, 48), L('yoff', 3), L('corniche', 4, 10, 4), L('corniche', 2, -52), L('corniche', 4, 0, -4), L('medina', 2), L('medina', 1, 82), L('medina', 3)], 6) },
  { id: 'm9', kind: 'livraison', title: 'Car rapide, dernier départ', place: 'Pikine', brief: 'Le chauffeur est malade. Tu as le volant, huit passagers et aucun frein connu.', seed: 97, chaos: 0.85, cargo: 'passagers', drops: 3, marks: [86, 98, 140], hour: 'midi', vehicle: 'rapide', prize: 5000, events: ['jam', 'cart', 'sheep', 'works', 'melons'],
    legs: back([L('pikine', 4), L('vdn', 5, -16), L('vdn', 2, 44), L('vdn', 4), L('plateau', 4), L('plateau', 1, -72), L('plateau', 4)], 5) },
  { id: 'm10', kind: 'course', title: 'Le tour de Dakar', place: 'Toute la ville', brief: 'Six quartiers, cinq rivaux, l’hivernage. Le titre se joue ici.', seed: 101, chaos: 1.05, marks: [1, 2, 3], rivals: 5, hour: 'pluie', prize: 8000, events: ['flood', 'ramp', 'jam', 'melons', 'sheep', 'parade', 'gust'],
    legs: back([L('plateau', 3), L('plateau', 1, 80), L('marche', 3), L('marche', 1, -76), L('medina', 3), L('medina', 1, -80), L('medina', 1), L('corniche', 4, 14), L('corniche', 2, 50), L('corniche', 3), L('yoff', 3, -10), L('yoff', 2, -44), L('vdn', 5, 10), L('vdn', 2, 46), L('pikine', 3), L('pikine', 1, -82), L('pikine', 3)], 6) },
];

/** The workshop: what each rung adds. */
export type UpId = 'moteur' | 'pneus' | 'turbo' | 'sangles';
export const UPS: Record<UpId, { name: string; line: string; cost: readonly number[] }> = {
  moteur: { name: 'Moteur', line: 'Vitesse et reprise', cost: [2500, 6000, 12000, 22000] },
  pneus: { name: 'Pneus', line: 'Tenue en virage et sur le sable', cost: [2000, 5000, 10000, 18000] },
  turbo: { name: 'Turbo', line: 'Il brûle plus longtemps', cost: [2500, 6000, 12000, 22000] },
  sangles: { name: 'Sangles', line: 'Le chargement tient mieux', cost: [1500, 4000, 8000, 15000] },
};
export const PAINTS = [{ name: 'Rouge Sandaga', hex: 0xd6332a, cost: 0 }, { name: 'Vert Casamance', hex: 0x1f8a55, cost: 1500 }, { name: 'Bleu car rapide', hex: 0x1c5fb8, cost: 1500 }, { name: 'Jaune taxi', hex: 0xf2b81c, cost: 3000 }, { name: 'Noir minuit', hex: 0x22242a, cost: 5000 }, { name: 'Rose bazin', hex: 0xe0568f, cost: 5000 }] as const;

/** Short things people shout. */
export const SHOUTS = { near: ['Hé boy !', 'Danga dof?', 'Attention !', 'Waay !', 'Ndank ndank !'], dodge: ['Wóoy !', 'Yàlla !', 'Hé !'], drop: ['Jërëjëf !', 'Merci boy !', 'Baax na !', 'Waaw góor !'] } as const;
export const STYLE = { near: 'Frôlé !', ultra: 'Au millimètre !', drift: 'Dérapage', air: 'Envolée', trick: 'Figure !', smash: 'Cassé', punt: 'Bélier !', sheep: 'Bêêê !', slip: 'Aspiration', ball: 'BUT !', police: 'Semé !', rival: 'Dégagé !', oncoming: 'Contresens' } as const;
