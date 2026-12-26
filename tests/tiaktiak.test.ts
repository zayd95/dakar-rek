import { describe, expect, it } from 'vitest';
import { Bike, MOTO, STEP, type Controls, type Ground } from '../src/minigames/tiaktiak/bike';
import { Bot } from '../src/minigames/tiaktiak/bot';
import { CARGOS, MISSIONS, UPS } from '../src/minigames/tiaktiak/content';
import { ALL_EVENTS, BODY, Sim, type Rules } from '../src/minigames/tiaktiak/sim';
import { homeLayout, visibleApps } from '../src/ui/phone/registry';
import { phoneHooks } from '../src/ui/phoneHooks';
import { MAXLEN, Track, wander } from '../src/minigames/tiaktiak/track';

const ups = { moteur: 0, pneus: 0, turbo: 0, sangles: 0 };
const tour = (seed: number): Rules => ({ mode: 'tournee', seed, chaos: 0.5, cargo: null, drops: 0, rivals: 0, police: false, events: null, rapide: false, time: 34, ups, rain: false });
const job = (i: number): Rules => { const m = MISSIONS[i]; return { mode: m.kind, seed: m.seed, chaos: m.chaos, cargo: m.cargo ?? null, drops: m.drops ?? 1, rivals: m.rivals ?? 0, police: !!m.police, events: m.events ?? null, rapide: m.vehicle === 'rapide', time: 0, ups, rain: m.hour === 'pluie' }; };
const ride = (s: Sim, k: number, seconds: number, seed = 5) => { const b = new Bot(k, seed); s.start(); let n = 0; while (s.state !== 'over' && n < seconds / STEP) { s.step(b.step(s, STEP)); n++; } return n * STEP; };
const flat: Ground = { height: () => 0, sand: () => 0, water: () => 0 };
const hands = (o: Partial<Controls> = {}): Controls => ({ steer: 0, drift: false, turbo: false, horn: false, ...o });
const straight = () => new Track([{ zone: 'vdn', len: 48 * 40, turn: 0 }]);

describe('the ride answers the thumb', () => {
  it('goes sideways within a sixth of a second, and stops when the thumb does', () => {
    const b = new Bike(MOTO, straight(), flat); b.place(40, 0, 20); let t = 0; while (b.vd < 4 && t < 1) { b.step(STEP, hands({ steer: 1 })); t += STEP; } expect(t).toBeLessThan(0.17);
    for (let i = 0; i < 0.5 / STEP; i++) b.step(STEP, hands()); expect(Math.abs(b.vd)).toBeLessThan(0.4);
  });
  it('a long drift pays a boost when it is let go', () => {
    const b = new Bike(MOTO, straight(), flat); b.place(40, -4, 20); for (let i = 0; i < 1.6 / STEP; i++) b.step(STEP, hands({ steer: 0.4, drift: true })); expect(b.tier).toBeGreaterThan(0); b.step(STEP, hands()); expect(b.boost).toBeGreaterThan(0.2);
  });
  it('a full bar burns as a turbo, an empty one does nothing', () => {
    const b = new Bike(MOTO, straight(), flat); b.place(40, 0, 20); b.gauge = 0.6; b.step(STEP, hands({ turbo: true })); expect(b.boost).toBe(0); b.step(STEP, hands()); b.gauge = 1; b.step(STEP, hands({ turbo: true })); expect(b.boost).toBeGreaterThan(1); expect(b.gauge).toBeLessThan(0.01);
  });
  it('gives the same ride for the same hands', () => { const run = () => { const s = new Sim(new Track(wander(3)), tour(3)); ride(s, 0.6, 20); return [s.bike.s, s.bike.d, s.score]; }; expect(run()).toEqual(run()); });
});

describe('the round', () => {
  it('ends by itself, and lasts long enough to be worth it', () => { for (const seed of [100, 102, 104]) { const t = ride(new Sim(new Track(wander(seed)), tour(seed)), 0.3, 500); expect(t).toBeGreaterThan(60); expect(t).toBeLessThan(480); } });
  it('offers two different loads at every arch, and pays what was brought', () => { const s = new Sim(new Track(wander(7)), tour(7)); expect(s.gate.a).not.toBe(s.gate.b); ride(s, 0.8, 60); expect(s.delivered).toBeGreaterThan(0); expect(s.money).toBeGreaterThan(0); });
  it('never runs out of road', () => { const t = new Track(wander(9)); expect(t.len).toBeGreaterThan(12000); expect(t.len).toBeLessThanOrEqual(MAXLEN); });
});

describe('the jobs', () => {
  it('can all be finished by an ordinary rider, with a shell to show for it', () => {
    MISSIONS.forEach((m, i) => { const s = new Sim(new Track(m.legs), job(i)); ride(s, 0.4, 200); expect(s.state, m.id).toBe('over'); if (m.kind === 'livraison') expect(s.clock, m.id).toBeLessThan(m.marks[2]); if (m.kind === 'folie') expect(s.score, m.id).toBeGreaterThan(m.marks[2]); });
  });
  it('asks for more each time a shell is added', () => { for (const m of MISSIONS) { const [a, b, c] = m.marks; if (m.kind === 'folie') { expect(a).toBeGreaterThan(b); expect(b).toBeGreaterThan(c); } else { expect(a).toBeLessThan(b); expect(b).toBeLessThan(c); } for (const e of m.events ?? []) expect(ALL_EVENTS).toContain(e); if (m.cargo) expect(CARGOS[m.cargo]).toBeDefined(); } });
  it('has upgrades that cost more as they climb', () => { for (const u of Object.values(UPS)) expect([...u.cost].sort((a, b) => a - b)).toEqual([...u.cost]); });
});

describe('the street', () => {
  it('leaves a way through every jam', () => {
    for (const zone of ['plateau', 'vdn', 'corniche'] as const) for (let seed = 1; seed < 12; seed++) { const T = new Track([{ zone, len: 48 * 12, turn: 0 }]), s = new Sim(T, { ...tour(seed), mode: 'livraison', cargo: 'pain', drops: 1 }); for (const c of s.cars) c.on = false; s.event(200, T.zoneAt(200), 'jam'); const H = T.zoneAt(200).half;
      for (let x = 200; x < 240; x += 2) { const near = s.cars.filter(c => c.on && Math.abs(c.s - x) < BODY[c.kind].l + 1); let ok = false; for (let d = -H + 0.5; d < H - 0.4 && !ok; d += 0.1) ok = near.every(c => Math.abs(c.d - d) > BODY[c.kind].w + 0.42); expect(ok, `${zone} ${seed} ${x}`).toBe(true); } }
  });
  it('makes nothing while it plays: the pools keep their size', () => { const s = new Sim(new Track(wander(5)), tour(5)), n = [s.cars.length, s.props.length, s.folk.length, s.patches.length, s.said.length]; ride(s, 0.7, 60); expect([s.cars.length, s.props.length, s.folk.length, s.patches.length, s.said.length]).toEqual(n); });
});

describe('its place in the city', () => {
  it('is on the phone, first row, once the city gives it a way in', () => {
    phoneHooks.openTurbo = undefined; expect(visibleApps().some(a => a.id === 'turbo')).toBe(false);
    phoneHooks.openTurbo = () => {}; expect(homeLayout().grid.slice(0, 4).some(a => a.id === 'turbo')).toBe(true); phoneHooks.openTurbo = undefined;
  });
});
