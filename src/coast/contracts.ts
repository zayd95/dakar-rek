import type { GameState } from '../core/state';
import type { HubId } from '../core/types';

export interface Point {
  hub: HubId;
  x: number;
  z: number;
  name: string;
  stop?: boolean;
  pickup?: boolean;
}
export const garage: Point = { hub: 'almadies', x: -57, z: 79, name: 'Atelier Sillage', stop: true };
const coast = (x: number, z: number, name: string, stop = false): Point => ({ hub: 'corniche', x, z, name, stop });
const market = coast(-60, -30, 'Remettre le colis', true);
const turn = coast(-60, -60, 'Carrefour de Fann');
const east = coast(115, -60, 'Route de Mermoz');
const west: Point = { hub: 'mermoz', x: -115, z: 0, name: 'Entrée de Mermoz' };
export const jobs = [
  {
    name: 'Le dernier colis',
    fee: 3500,
    time: 0,
    line: 'Livre les maillots sur la Corniche et ramène la berline.',
    path: [market, garage],
  },
  {
    name: 'Chrono de la VDN',
    fee: 8500,
    time: 290,
    line: 'À Mermoz, fais le tour du quartier puis reviens par la VDN.',
    path: [
      turn,
      east,
      west,
      ...[
        [0, 0],
        [0, 60],
        [-60, 60],
        [-60, 0],
      ].map(([x, z]): Point => ({ hub: 'mermoz', x, z, name: 'Tour de Sacré-Cœur' })),
      west,
      east,
      turn,
      garage,
    ],
  },
  {
    name: 'Le coup du Mirage',
    fee: 6500,
    time: 0,
    line: 'Voler la berline du Mirage ? Tu perdras ma confiance. La patrouille te suivra.',
    path: [
      { ...coast(-60, 30, 'Mirage · saisir la mallette', true), pickup: true },
      coast(-60, 60, 'Cap au sud'),
      coast(0, 60, 'Rue du large'),
      coast(0, -60, 'Retour au nord'),
      turn,
      garage,
    ],
  },
];
export const K = {
  job: 'ow2.job',
  stage: 'ow2.stage',
  until: 'ow2.until',
  heat: 'ow2.heat',
  trust: 'ow2.trust',
  failed: 'ow2.failed',
};
export const paid = (id: number) => 'ow2.done.' + id;
export function current(s: GameState) {
  const c = s.data.counters,
    id = (c[K.job] || 0) - 1,
    job = jobs[id],
    stage = c[K.stage] || 0;
  const point = job?.path[stage];
  return job && point ? { id, job, stage, point } : null;
}
export function accept(s: GameState, id: number, now: number) {
  const c = s.data.counters,
    job = jobs[id];
  if (!job || current(s)) return false;
  Object.assign(c, {
    [K.job]: id + 1,
    [K.stage]: 0,
    [K.until]: job.time ? now + job.time * 1000 : 0,
    [K.failed]: 0,
    [K.heat]: 0,
  });
  return true;
}
export function cancel(s: GameState, failed = false) {
  const run = current(s);
  if (!run) return;
  Object.assign(s.data.counters, { [K.job]: 0, [K.stage]: 0, [K.heat]: 0, [K.until]: 0, [K.failed]: failed ? run.id + 1 : 0 });
}
export type Car = { hub: HubId; x: number; z: number; speed: number };
export function atPoint(car: Car, p: Point) {
  return (
    car.hub === p.hub && Math.hypot(car.x - p.x, car.z - p.z) <= (p.stop ? 9 : 13) && (!p.stop || Math.abs(car.speed) <= 1.5)
  );
}
export function tick(s: GameState, car: Car | null, now: number, dt: number, action = false) {
  const run = current(s);
  if (!run) return;
  const { job, point: p, id, stage } = run,
    c = s.data.counters;
  if (c[K.until] && now >= c[K.until]) {
    cancel(s, true);
    return 'Temps écoulé · réessayer à l’atelier';
  }
  if (!car) return;
  if (![car.x, car.z, car.speed].every(Number.isFinite) || Math.max(Math.abs(car.x), Math.abs(car.z)) > 2500) {
    cancel(s, true);
    return 'Hors parcours';
  }
  if (id === 2 && !stage) c[K.heat] = 1;
  if (c[K.heat] > 0 && stage) c[K.heat] = Math.max(0, c[K.heat] - Math.min(0.1, dt) / 12);
  if (!atPoint(car, p) || (p.pickup && !action)) return;
  if (p.pickup) c[K.heat] = 2;
  if (p === garage) {
    if (c[K.heat] > 0) return;
    const fee = c[paid(id)] ? 0 : job.fee;
    cancel(s);
    if (!fee) return 'Entraînement terminé';
    s.count(paid(id));
    s.count(K.trust, id === 2 ? -1 : 1);
    s.addMoney(fee, job.name);
    return 'Nafi · ' + (id === 2 ? 'Je garde mes distances.' : 'Jërëjëf !') + ' +' + fee + ' F';
  }
  c[K.stage]++;
  return p.pickup ? 'Mallette récupérée · patrouille !' : p === market ? 'Maillots livrés · Jërëjëf !' : 'Étape validée';
}
