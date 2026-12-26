import { Bike, CAR_RAPIDE, MOTO, STEP, type Controls, type Ground } from './bike';
import { CARGOS, RIVALS, STYLE, type Cargo, type CargoId, type EventId } from './content';
import { CROSS, clamp, lerp, rng, smooth, type Rnd, type Track, type Zone } from './track';

/**
 * Everything that happens in « Tiak Tiak Turbo », without three.js and without a clock of its own: the street's traffic, its people and animals, the chaos director,
 * the load on the rack, the police, the rivals, the score. `step()` advances 1/120 s; `scene.ts` draws what is here, `ears.ts` listens to `said`. All pools: a run makes nothing.
 */
export type CarKind = 'taxi' | 'sedan' | 'sedan2' | 'suv' | 'pickup' | 'truck' | 'bus' | 'rapide' | 'rapide2' | 'moto' | 'cart' | 'police' | 'rival';
export const BODY: Record<CarKind, { w: number; l: number; h: number; heavy: boolean; pace: number }> = {
  taxi: { w: 0.85, l: 2.15, h: 1.45, heavy: false, pace: 1.12 }, sedan: { w: 0.89, l: 2.25, h: 1.45, heavy: false, pace: 1 }, sedan2: { w: 0.89, l: 2.25, h: 1.45, heavy: false, pace: 1.05 }, suv: { w: 0.97, l: 2.42, h: 1.9, heavy: false, pace: 1 },
  pickup: { w: 0.91, l: 2.6, h: 1.8, heavy: false, pace: 0.95 }, truck: { w: 1.15, l: 3.7, h: 2.9, heavy: true, pace: 0.85 }, bus: { w: 1.25, l: 5.8, h: 3.25, heavy: true, pace: 0.8 }, rapide: { w: 1.05, l: 3.15, h: 2.95, heavy: true, pace: 0.95 }, rapide2: { w: 1.05, l: 3.15, h: 2.95, heavy: true, pace: 0.95 },
  moto: { w: 0.38, l: 0.98, h: 1.6, heavy: false, pace: 1.25 }, cart: { w: 0.85, l: 2.3, h: 1.6, heavy: false, pace: 0.38 }, police: { w: 0.4, l: 1.05, h: 1.7, heavy: false, pace: 2 }, rival: { w: 0.38, l: 0.98, h: 1.7, heavy: false, pace: 2 } };
export interface Car {
  on: boolean; kind: CarKind; id: number; s: number; d: number; y: number; ps: number; pd: number; py: number; v: number; dir: 1 | -1; pace: number;
  /** Target across the road; heading off the road's (rad, + right). */ to: number; yaw: number; pyaw: number; side: number;
  mood: 'go' | 'stop' | 'wait' | 'cross' | 'hit' | 'jam'; t: number; blink: -1 | 0 | 1;
  /** Smallest gap while it was beside the player; 9 when it was not. */ gap: number; beside: boolean; touched: number;
  // knocked away
  vs: number; vd: number; vy: number; roll: number; spin: number; rollV: number; spinV: number;
  // rivals and police
  who: number; phi: number; boost: number; down: number; done: number; lean: number; plan: number; honk: number; drop: number; cruise: number;
}
export type PropKind = 'crate' | 'basket' | 'table' | 'parasol' | 'chair' | 'cone' | 'barrel' | 'tyre' | 'melon' | 'coin' | 'stall' | 'pirogue' | 'barrier' | 'tent' | 'gas' | 'ball' | 'goal' | 'rock';
export const PROP: Record<PropKind, { r: number; l: number; h: number; solid: boolean; pts: number; jolt: number; slow: number }> = {
  crate: { r: 0.35, l: 0.35, h: 0.6, solid: false, pts: 60, jolt: 0.1, slow: 0.985 }, basket: { r: 0.4, l: 0.4, h: 0.5, solid: false, pts: 60, jolt: 0.06, slow: 0.99 }, table: { r: 0.8, l: 0.55, h: 0.8, solid: false, pts: 120, jolt: 0.18, slow: 0.96 }, parasol: { r: 0.35, l: 0.35, h: 2.4, solid: false, pts: 100, jolt: 0.06, slow: 0.99 },
  chair: { r: 0.35, l: 0.35, h: 0.8, solid: false, pts: 50, jolt: 0.05, slow: 0.99 }, cone: { r: 0.25, l: 0.25, h: 0.6, solid: false, pts: 40, jolt: 0.02, slow: 0.995 }, barrel: { r: 0.38, l: 0.38, h: 0.95, solid: false, pts: 90, jolt: 0.25, slow: 0.93 }, tyre: { r: 0.4, l: 0.4, h: 0.3, solid: false, pts: 40, jolt: 0.1, slow: 0.98 },
  melon: { r: 0.3, l: 0.3, h: 0.35, solid: false, pts: 80, jolt: 0.16, slow: 0.97 }, coin: { r: 0.75, l: 0.75, h: 2.2, solid: false, pts: 0, jolt: 0, slow: 1 }, stall: { r: 1.0, l: 1.3, h: 2.2, solid: false, pts: 250, jolt: 0.3, slow: 0.9 }, pirogue: { r: 0.75, l: 4.2, h: 1.0, solid: true, pts: 0, jolt: 0.6, slow: 0.6 },
  barrier: { r: 1.1, l: 0.25, h: 1.0, solid: false, pts: 110, jolt: 0.25, slow: 0.93 }, tent: { r: 0.3, l: 0.3, h: 2.5, solid: true, pts: 0, jolt: 0.5, slow: 0.6 }, gas: { r: 0.25, l: 0.25, h: 0.6, solid: false, pts: 80, jolt: 0.2, slow: 0.95 }, ball: { r: 0.35, l: 0.35, h: 0.5, solid: false, pts: 150, jolt: 0, slow: 1 }, goal: { r: 0.9, l: 0.3, h: 1.2, solid: false, pts: 100, jolt: 0.05, slow: 0.98 }, rock: { r: 0.6, l: 0.6, h: 0.7, solid: true, pts: 0, jolt: 0.6, slow: 0.6 } };
export interface Prop { on: boolean; kind: PropKind; id: number; s: number; d: number; y: number; h: number; ps: number; pd: number; vs: number; vd: number; yaw: number; seed: number; /** Seconds since it was hit (< 0: untouched). */ gone: number; hs: number; hd: number; hv: number; fly: boolean }
export type FolkKind = 'man' | 'woman' | 'kid' | 'drummer' | 'dancer' | 'shepherd' | 'cop' | 'sheep' | 'hen' | 'goat' | 'cat' | 'carrier' | 'client';
export interface Folk { on: boolean; kind: FolkKind; id: number; s: number; d: number; ps: number; pd: number; vs: number; vd: number; yaw: number; seed: number; /** Dodge: time in the leap (0 none), its side. */ leap: number; leapD: number; wave: number; walk: number; mind: number; near: boolean }
/** Things laid on the road that change its height, its grip, or both. */
export interface Patch { on: boolean; kind: 'ramp' | 'bump' | 'flood' | 'plank'; s: number; d: number; l: number; w: number; h: number; id: number }
export interface Gate { on: boolean; s: number; to: number; a: CargoId; b: CargoId; pa: number; pb: number }

export type SaidKind = 'near' | 'smash' | 'coin' | 'crash' | 'up' | 'side' | 'wall' | 'land' | 'tier' | 'boost' | 'turbo' | 'drift' | 'hop' | 'punt' | 'lose' | 'load' | 'deliver' | 'gate' | 'chain' | 'bank' | 'break' | 'sheep' | 'hens' | 'dodge' | 'horn' | 'splash' | 'police' | 'caught' | 'free' | 'rival' | 'rivalhit' | 'pass' | 'zone' | 'ball' | 'gust' | 'melon' | 'event' | 'finish' | 'over' | 'low' | 'trick' | 'shout' | 'npc' | 'slip' | 'bleat';
export interface Said { kind: SaidKind; s: number; d: number; a: number; b: number; text: string }

export interface Rules {
  mode: 'tournee' | 'livraison' | 'course' | 'folie'; seed: number; chaos: number;
  cargo: CargoId | null; drops: number; rivals: number; police: boolean; events: readonly EventId[] | null; rapide: boolean; time: number;
  ups: { moteur: number; pneus: number; turbo: number; sangles: number };
  rain: boolean;
}
export const ALL_EVENTS: readonly EventId[] = ['sheep', 'cart', 'jam', 'melons', 'ramp', 'flood', 'ball', 'parade', 'gust', 'pirogue', 'crossers', 'hens', 'works', 'rapide'];
const CARS = 40, PROPS = 150, FOLK = 64, PATCHES = 14, SAID = 96;
/** Lamp posts and trees at the kerb: the picture (kit.ts) and the crash agree on this. */
export const POST = { every: 24, at: 9, off: 0.75, r: 0.16 };
/** Which zones have one, on which side of the road (+ right). */
export const posts = (z: Zone, sg: number) => z.id === 'marche' ? 0 : z.id === 'medina' || z.id === 'pikine' ? (sg > 0 ? 1 : 0) : z.beach && sg < 0 ? 2 : 1;

export class Sim {
  readonly bike: Bike; readonly r: Rnd; readonly ground: Ground;
  readonly cars: Car[] = []; readonly props: Prop[] = []; readonly folk: Folk[] = []; readonly patches: Patch[] = [];
  readonly gate: Gate = { on: false, s: 0, to: 0, a: 'pain', b: 'pain', pa: 0, pb: 0 };
  readonly said: Said[] = []; saidN = 0;
  t = 0; state: 'ready' | 'ride' | 'down' | 'over' = 'ready'; downT = 0; safe = 0; downV = 0; downD = 0;
  /** Seconds left (tournée) or run (missions). */ clock = 0; chaos: number;
  // the load
  cargo: Cargo | null = null; left = 0; tilt = 0; tiltV = 0; private strain = 0; from = 0; to = 0; delivered = 0; drops: number[] = []; loadT = 0; joltV = 0;
  // the score
  chain = 0; chainPts = 0; chainT = 0; mult = 1; score = 0; money = 0; bestChain = 0; stats = { near: 0, ultra: 0, smash: 0, punt: 0, crash: 0, air: 0, drift: 0, coins: 0, trick: 0, perfect: 0 };
  heat = 0; police = 0; policeT = 0; private bust = 0;
  place = 1; private lastPlace = 1; finished = false; wind = 0; windT = 0; private windDir = 1; slip = 0; private slipT = 0; private hornT = 0; private coinRow = 0; private lastZone = ''; private driftM = 0; private airM = 0;
  private nid = 1; private chunkAt = 0; private eventAt = 0; private think = 0; private carT = 0; private lastLow = 9; private lastEvent: EventId | '' = ''; private trickDone = false; level = 0; private bleatT = 3; private spill = 0;
  constructor(readonly track: Track, readonly rules: Rules) {
    this.r = rng(rules.seed * 7919 + 17); this.chaos = rules.chaos;
    for (let i = 0; i < CARS; i++) this.cars.push({ on: false, kind: 'taxi', id: 0, s: 0, d: 0, y: 0, ps: 0, pd: 0, py: 0, v: 0, dir: 1, pace: 1, to: 0, yaw: 0, pyaw: 0, side: 0, mood: 'go', t: 0, blink: 0, gap: 9, beside: false, touched: 0, vs: 0, vd: 0, vy: 0, roll: 0, spin: 0, rollV: 0, spinV: 0, who: 0, phi: 0, boost: 0, down: 0, done: 0, lean: 0, plan: 0, honk: 0, drop: 0, cruise: 0 });
    for (let i = 0; i < PROPS; i++) this.props.push({ on: false, kind: 'crate', id: 0, s: 0, d: 0, y: 0, h: 0, ps: 0, pd: 0, vs: 0, vd: 0, yaw: 0, seed: 0, gone: -1, hs: 0, hd: 0, hv: 0, fly: false });
    for (let i = 0; i < FOLK; i++) this.folk.push({ on: false, kind: 'man', id: 0, s: 0, d: 0, ps: 0, pd: 0, vs: 0, vd: 0, yaw: 0, seed: 0, leap: 0, leapD: 0, wave: 0, walk: 0, mind: 0, near: false });
    for (let i = 0; i < PATCHES; i++) this.patches.push({ on: false, kind: 'bump', s: 0, d: 0, l: 1, w: 1, h: 0, id: 0 });
    for (let i = 0; i < SAID; i++) this.said.push({ kind: 'near', s: 0, d: 0, a: 0, b: 0, text: '' });
    this.ground = { height: (s, d) => track.height(s, d) + this.patchH(s, d), sand: (s, d) => { const h = track.at(track.half, s); return Math.abs(d) < h ? track.at(track.sand, s) : d < 0 && track.at(track.beach, s) > 0.4 && -d > h + track.at(track.walkL, s) + 1 ? 0.95 : 0.12; }, water: (s, d) => this.waterAt(s, d) };
    const b = this.bike = new Bike(rules.rapide ? CAR_RAPIDE : MOTO, track, this.ground), u = rules.ups;
    this.tune(); b.place(16, track.zoneAt(16).lanes[0].d * (rules.mode === 'course' ? 0.2 : 1), 0); b.gauge = 1 + (u.turbo > 1 ? 1 : 0);
    this.clock = rules.time; this.chunkAt = 60; this.eventAt = 120;
    if (rules.cargo) this.load(rules.cargo);
    if (rules.mode === 'tournee') { this.gate.on = true; this.openGate(62); this.to = 0; }
    else { const n = Math.max(1, rules.drops), end = track.len - 70; for (let i = 1; i <= n; i++) this.drops.push(Math.round(lerp(0, end, i / n))); this.to = this.drops[0]; this.from = 16; }
    for (let i = 0; i < rules.rivals; i++) this.rivalAt(i);
    this.fill(16, 235); this.lastZone = track.zoneAt(16).id;
  }

  // ------------------------------------------------------------------ small helpers
  private tell(kind: SaidKind, s = this.bike.s, d = this.bike.d, a = 0, b = 0, text = '') { const e = this.said[this.saidN % SAID]; e.kind = kind; e.s = s; e.d = d; e.a = a; e.b = b; e.text = text; this.saidN++; }
  private tune() { const u = this.rules.ups, c = this.cargo, t = this.bike.tune, rain = this.rules.rain ? 1.35 : 1; t.top = 1 + u.moteur * 0.03; t.pull = (1 + u.moteur * 0.09) * (c?.pull ?? 1); t.snap = (1 + u.pneus * 0.05) * (c?.snap ?? 1) / (rain > 1 ? 1.06 : 1); t.push = (1 - u.pneus * 0.1) * rain; t.turbo = 1 + u.turbo * 0.13; t.gravity = c?.gravity ?? 1; }
  private patchH(s: number, d: number) {
    let h = 0; for (const p of this.patches) { if (!p.on || p.kind === 'flood') continue; const u = s - p.s; if (u < 0 || u > p.l) continue; const a = Math.abs(d - p.d); if (a > p.w) continue;
      if (p.kind === 'ramp') h = Math.max(h, p.h * (u / p.l) ** 1.25); else if (p.kind === 'bump') h = Math.max(h, p.h * Math.sin(Math.PI * u / p.l)); else h = Math.max(h, p.h * Math.min(1, u / 1.2, (p.l - u) / 1.2)); }
    return h;
  }
  private waterAt(s: number, d: number) { let w = 0; for (const p of this.patches) if (p.on && p.kind === 'flood' && s > p.s && s < p.s + p.l && Math.abs(d - p.d) < p.w) w = Math.min(1, Math.min(s - p.s, p.s + p.l - s) / 3); for (const p of this.patches) if (p.on && p.kind === 'plank' && s > p.s && s < p.s + p.l && Math.abs(d - p.d) < p.w) return 0; if (this.track.at(this.track.beach, s) > 0.5 && d < -this.track.at(this.track.limL, s) + 3.5) w = 0.7; return w; }
  private free<T extends { on: boolean; s: number }>(a: T[]): T | null { for (const x of a) if (!x.on) return x; return null; }
  car(kind: CarKind, s: number, d: number, dir: 1 | -1, v: number, mood: Car['mood'] = 'go'): Car | null {
    const c = this.free(this.cars); if (!c) return null; c.on = true; c.kind = kind; c.id = this.nid++; c.s = c.ps = s; c.d = c.pd = c.to = d; c.y = c.py = this.track.height(s, d); c.v = v; c.dir = dir; c.pace = BODY[kind].pace * (0.88 + this.r() * 0.26); c.yaw = c.pyaw = 0; c.side = 0; c.mood = mood; c.t = 0; c.blink = 0; c.gap = 9; c.beside = false; c.touched = 0; c.vs = c.vd = c.vy = c.roll = c.spin = c.rollV = c.spinV = 0; c.phi = 0; c.boost = 0; c.down = 0; c.done = 0; c.lean = 0; c.plan = 0; c.honk = 0; c.drop = 0; c.cruise = v; c.who = 0; return c;
  }
  prop(kind: PropKind, s: number, d: number, yaw = 0, y = 0): Prop | null { const p = this.free(this.props); if (!p) return null; p.on = true; p.kind = kind; p.id = this.nid++; p.s = p.ps = s; p.d = p.pd = d; p.h = y; p.y = this.track.height(s, d) + y; p.vs = p.vd = 0; p.yaw = yaw; p.seed = this.r(); p.gone = -1; p.fly = false; return p; }
  person(kind: FolkKind, s: number, d: number, vs = 0, vd = 0): Folk | null { const p = this.free(this.folk); if (!p) return null; p.on = true; p.kind = kind; p.id = this.nid++; p.s = p.ps = s; p.d = p.pd = d; p.vs = vs; p.vd = vd; p.yaw = Math.atan2(vd, vs); p.seed = this.r(); p.leap = 0; p.leapD = 0; p.wave = 0; p.walk = p.seed * 6; p.mind = 0; p.near = false; return p; }
  patch(kind: Patch['kind'], s: number, d: number, l: number, w: number, h: number) { const p = this.free(this.patches); if (!p) return null; p.on = true; p.kind = kind; p.s = s; p.d = d; p.l = l; p.w = w; p.h = h; p.id = this.nid++; return p; }

  // ------------------------------------------------------------------ the street is dressed as it comes
  /** Fills [a, b] at the start; then a chunk at a time, far ahead. */
  private fill(a: number, b: number) { for (let i = 0; i < 26; i++) this.traffic(a + 34 + this.r() * (b - a - 34)); while (this.chunkAt < b) this.dress(); }
  private dress() {
    const s0 = this.chunkAt, T = this.track; this.chunkAt += 24; if (s0 > T.len - 60) return; const z = T.zoneAt(s0 + 12), r = this.r; if (T.crossAt(s0) || T.crossAt(s0 + 24)) { if (r() < 0.3 * this.chaos) this.eventAt = Math.max(this.eventAt, s0 + 40); return; }
    const ch = Math.min(1.3, this.chaos);
    // the pavements: goods to go through
    for (const sg of [1, -1]) {
      const walk = sg > 0 ? z.walkR : z.walkL; if (walk < 1.5) continue; const n = z.id === 'marche' ? 4 : z.id === 'vdn' ? 1 : 2;
      for (let i = 0; i < n; i++) { if (r() > (z.id === 'marche' ? 0.85 : 0.5)) continue; const s = s0 + (i + r() * 0.8) * 24 / n, d = sg * (z.half + 0.9 + r() * (walk - 1.6)), k = r();
        if (z.id === 'marche') { if (k < 0.3) this.prop('stall', s, sg * (z.half + 1.7), sg * Math.PI / 2); else if (k < 0.55) { this.prop('table', s, d, sg * Math.PI / 2); this.prop('parasol', s + 0.6, d + sg * 0.3); } else if (k < 0.8) { this.prop('basket', s, d); this.prop('basket', s + 0.9, d + sg * 0.2); this.prop('basket', s + 0.45, d - sg * 0.4); } else { this.prop('crate', s, d, r()); this.prop('crate', s, d, r(), 0.6); this.prop('crate', s + 0.8, d, r()); } }
        else if (k < 0.3) { this.prop('crate', s, d, r()); this.prop('crate', s + 0.75, d, r()); if (r() < 0.6) this.prop('crate', s + 0.3, d, r(), 0.6); } else if (k < 0.5) { this.prop('chair', s, d, r() * 6); this.prop('chair', s + 1, d + 0.2, r() * 6); } else if (k < 0.65) this.prop('gas', s, d); else if (k < 0.8) { this.prop('table', s, d, sg * Math.PI / 2); this.prop('parasol', s + 0.6, d); } else this.prop('tyre', s, d); }
    }
    // people on the pavement
    for (let i = 0; i < (z.id === 'marche' ? 3 : z.id === 'vdn' ? 0 : 1 + (r() < 0.5 ? 1 : 0)); i++) { const sg = z.walkL > 1.5 && r() < 0.5 ? -1 : 1, w = r() < 0.5 ? 1 : -1; this.person(r() < 0.5 ? 'woman' : r() < 0.8 ? 'man' : 'kid', s0 + r() * 24, sg * (z.half + 0.8 + r() * ((sg > 0 ? z.walkR : z.walkL) - 1.3)), w * (0.9 + r() * 0.6), 0); }
    // the beach: another way through, with its own prizes
    if (z.beach) { const e = -(z.half + z.walkL); if (r() < 0.34) this.prop('pirogue', s0 + 6 + r() * 10, e - 11 - r() * 10, r() * 0.5 - 0.25); if (r() < 0.4) { const s = s0 + r() * 16, d = e - 9 - r() * 9; this.prop('parasol', s, d); this.prop('chair', s + 0.9, d + 0.8, r() * 6); this.prop('chair', s - 0.9, d + 0.7, r() * 6); } if (r() < 0.5) this.coins(s0 + 2, e - 8 - r() * 8, 6, 3.2, (r() - 0.5) * 5); if (r() < 0.25) this.person('kid', s0 + r() * 20, e - 10 - r() * 8, 0, (r() - 0.5) * 2); }
    else if (r() < 0.32) { const sg = r() < 0.5 ? 1 : -1; this.coins(s0 + 3, r() < 0.5 ? sg * (z.half + 0.9) : z.lanes[Math.floor(r() * z.lanes.length)].d, 6, 3, 0); }
    if (r() < 0.12 && z.id !== 'vdn' && z.id !== 'corniche') this.patch('bump', s0 + 12, 0, 1.5, z.half - 0.1, 0.12);
    // a parked car at the kerb
    if (r() < (z.half > 6 ? 0.22 : 0.1) && z.id !== 'vdn' && z.id !== 'marche') { const c = this.car(r() < 0.4 ? 'taxi' : r() < 0.7 ? 'sedan' : 'pickup', s0 + 12, z.half + 0.2, 1, 0, 'jam'); if (c) c.cruise = 0; }
    if (s0 >= this.eventAt && this.rules.mode !== 'course' || s0 >= this.eventAt + 20) { this.eventAt = s0 + lerp(105, 50, clamp((ch - 0.4) / 0.8, 0, 1)) + r() * 26; if (!(this.gate.on && Math.abs(s0 - this.gate.s) < 40) && !(this.to && Math.abs(s0 - this.to) < 26)) this.event(s0 + 6, z); }
  }
  private coins(s: number, d: number, n: number, gap: number, swing: number) { for (let i = 0; i < n; i++) this.prop('coin', s + i * gap, d + Math.sin(i / n * Math.PI) * swing); }
  private traffic(s: number) {
    const T = this.track; if (s > T.len - 90 || s < this.bike.s + 26 && s > this.bike.s - 26) return; const z = T.zoneAt(s), r = this.r, ln = z.lanes[Math.floor(r() * z.lanes.length)]; if (T.crossAt(s) || (this.gate.on && Math.abs(s - this.gate.s) < 26 && ln.dir > 0)) return;
    for (const c of this.cars) if (c.on && Math.abs(c.s - s) < 13 && Math.abs(c.to - ln.d) < 1.6) return;
    const k = r(), big = z.half > 6; const kind: CarKind = k < 0.27 ? 'taxi' : k < 0.4 ? 'sedan' : k < 0.5 ? 'sedan2' : k < 0.6 ? 'suv' : k < 0.67 ? 'pickup' : k < 0.77 ? (r() < 0.5 ? 'rapide' : 'rapide2') : k < 0.88 ? 'moto' : k < 0.94 ? (big ? 'bus' : 'taxi') : big ? 'truck' : 'moto';
    this.car(kind, s, ln.d, ln.dir, z.pace * BODY[kind].pace * 0.9);
  }

  // ------------------------------------------------------------------ the chaos director: one scene of the street at a time
  event(s: number, z: Zone, force?: EventId) {
    const r = this.r, ok = (e: EventId) => e !== this.lastEvent && (e === 'jam' ? z.half > 6 : e === 'pirogue' ? z.beach > 0 : e === 'melons' ? z.id === 'vdn' || z.id === 'corniche' || z.id === 'plateau' : e === 'sheep' ? z.id !== 'plateau' && z.id !== 'vdn' : e === 'flood' ? z.id === 'pikine' || z.id === 'medina' || this.rules.rain : e === 'gust' ? z.id === 'vdn' || z.id === 'corniche' || z.id === 'yoff' : e === 'ball' ? z.id === 'medina' || z.id === 'pikine' || z.id === 'yoff' : e === 'works' || e === 'ramp' ? z.id !== 'marche' : e === 'hens' ? z.id !== 'vdn' && z.id !== 'corniche' : true);
    let e = force; if (!e) { const L = (this.rules.events ?? ALL_EVENTS).filter(ok); if (!L.length) return; e = L[Math.floor(r() * L.length)]; } this.lastEvent = e;
    const clear = (a: number, b: number, lo = -99, hi = 99) => { for (const c of this.cars) if (c.on && c.s > a && c.s < b && c.d > lo && c.d < hi && c.mood !== 'hit' && !c.who) c.on = false; };
    const side = r() < 0.5 ? 1 : -1, H = z.half, main = z.lanes.filter(l => l.dir > 0)[0].d; this.tell('event', s, 0, 0, 0, e);
    switch (e) {
      case 'sheep': { clear(s - 8, s + 14); const n = 9; for (let i = 0; i < n; i++) this.person('sheep', s + (i % 3) * 1.3 + r() * 0.6, side * (H * 0.2 + 1.2 + Math.floor(i / 3) * 1.5 + (i >= 6 ? 3 : 0)), 0, -side * 0.55); this.person('shepherd', s + 1.5, side * (H + 2.2), 0, -side * 0.55); break; }
      case 'cart': { const c = this.car('cart', s + 10, main, 1, 3.4); if (c) c.cruise = 3.4; break; }
      case 'rapide': { const c = this.car(r() < 0.5 ? 'rapide' : 'rapide2', s, main + (z.lanes.length > 2 ? 0 : 0.3), 1, z.pace); if (c) { c.t = 2 + r() * 1.5; c.drop = 1; } break; }
      case 'jam': { clear(s - 20, s + 46); const K: CarKind[] = ['taxi', 'sedan', 'rapide', 'taxi', 'bus', 'sedan2', 'suv', 'pickup', 'truck', 'rapide2']; const rows = [...z.lanes].sort((a, b) => a.d - b.d); for (let q = 0; q < rows.length; q++) { const l = rows[q], edge = q === 0 || q === rows.length - 1; if (l.dir < 0 && r() < 0.4) continue; let u = r() * 3; while (u < 40) { let k = K[Math.floor(r() * K.length)]; if (!edge && BODY[k].heavy) k = 'taxi'; const b = BODY[k];   /* two files lean apart: there is always a way between them */ u += b.l; const c = this.car(k, s + u, l.d + (q % 2 ? 0.42 : -0.42) + (r() - 0.5) * 0.2, l.dir, 0, 'jam'); if (c) c.cruise = 0.6; u += b.l + 1.4 + r() * 5; } } break; }
      case 'melons': { const c = this.car('truck', s, main, 1, 12.5); if (c) { c.cruise = 12.5; c.pace = 1; c.drop = 14; c.honk = 1.2; } break; }
      case 'ramp': { clear(s - 4, s + 30, main - 2.2, main + 2.2); this.patch('ramp', s, main, 4.6, 1.5, 1.35); this.prop('cone', s - 1, main - 1.8); this.prop('cone', s - 1, main + 1.8); const k = r(); if (k < 0.5) for (let i = 0; i < 2; i++) { const c = this.car(i ? 'taxi' : 'sedan', s + 10 + i * 5, main, 1, 0, 'jam'); if (c) c.cruise = 0; } else for (let i = 0; i < 4; i++) this.prop('stall', s + 9 + i * 2.8, main, Math.PI / 2); for (let i = 0; i < 6; i++) this.prop('coin', s + 6 + i * 2.6, main, 0, 1.6 + Math.sin((i + 1) / 7 * Math.PI) * 1.3); break; }
      case 'works': { clear(s - 4, s + 34); const open = side * (H - 1.5); for (let u = 0; u < 3; u++) for (let d = -H + 1.1; d <= H - 1; d += 2.35) if (Math.abs(d - (u === 1 ? -open : open)) > 2) this.prop('barrier', s + u * 13, d, 0); for (let i = 0; i < 5; i++) this.prop('cone', s + 3 + i * 2, side * 0.4 * (i - 2)); this.patch('ramp', s + 13 - 5, side * (H - 1.7), 4, 1.2, 1.1); this.prop('barrel', s + 6, -side * 1.5); this.prop('barrel', s + 19, side * 1.2); break; }
      case 'flood': { this.patch('flood', s, 0, 26, H + 0.2, 0); this.patch('plank', s + 3, side * H * 0.35, 21, 0.62, 0.16); this.person('kid', s + 12, side * (H + 1), 0, 0); break; }
      case 'ball': { this.prop('goal', s + 16, -side * (H + 0.9), Math.PI / 2); const b = this.prop('ball', s + 6, side * (H - 1)); if (b) b.vd = -side * 2.6; for (let i = 0; i < 5; i++) this.person('kid', s + 1 + i * 2.6, side * (H * 0.4 - i * 1.2), 0, (r() - 0.5) * 1.6); break; }
      case 'parade': { const d = side * (H - 1.6); clear(s - 6, s + 26, Math.min(0, side * 20), Math.max(0, side * 20)); for (let i = 0; i < 5; i++) this.person('drummer', s + 14 + (i % 2) * 1.2, d + (i - 2) * 0.62, -0.7, 0); for (let i = 0; i < 9; i++) this.person('dancer', s + 2 + Math.floor(i / 3) * 3 + r(), d + ((i % 3) - 1) * 1.1, -0.7, 0); for (let i = 0; i < 6; i++) this.coins(s + i * 3.2, d - side * 2.9, 1, 1, 0); break; }
      case 'gust': { this.windT = 4.2; this.windDir = -side; this.tell('gust', s, 0, this.windDir); break; }
      case 'pirogue': { clear(s - 4, s + 12); const p = this.prop('pirogue', s + 6, side * 2, Math.PI / 2); if (p) { p.vd = -side * 0.7; p.h = 1.05; } for (const q of [-3, -1, 1, 3]) this.person('carrier', s + 6 + (q % 2 ? 0.2 : -0.2), side * 2 + q, 0, -side * 0.7); this.patch('ramp', s - 3.2, main, 4.2, 1.25, 1.5); break; }
      case 'crossers': { for (let i = 0; i < 4; i++) this.person(r() < 0.5 ? 'woman' : 'man', s + i * 2.4, side * (H + 0.5 - i * 1.6), 0, -side * (1.1 + r() * 0.6)); break; }
      case 'hens': { for (let i = 0; i < 10; i++) this.person('hen', s + r() * 5, (r() - 0.5) * H * 1.2, (r() - 0.5), (r() - 0.5)); this.prop('crate', s + 2, side * (H - 0.4), 0.3); break; }
    }
  }

  // ------------------------------------------------------------------ the load
  load(id: CargoId) { this.cargo = CARGOS[id]; this.left = this.cargo.n; this.tilt = this.tiltV = this.strain = 0; this.loadT = 0; this.from = this.bike?.s ?? 0; if (this.bike) { this.tune(); this.tell('load', this.bike.s, this.bike.d, 0, 0, this.cargo.name); } }
  /** A blow on the load, 0 a pebble … 1 a wall: pieces go when it is more than they can take. */
  private jolt(k: number) { const c = this.cargo; this.joltV += k * 4; if (!c || !this.left) return; const hold = 0.4 + this.rules.ups.sangles * 0.075, x = k * (0.45 + c.frail * 0.7) - hold; if (x <= 0) return; this.lose(Math.min(this.left, x > 0.5 ? 2 + Math.floor(c.n / 4) : 1)); }
  private lose(n: number) { const c = this.cargo!; for (let i = 0; i < n && this.left > (c.n === 1 ? 1 : 0); i++) { this.left--; this.tell('lose', this.bike.s, this.bike.d, this.left, Math.sign(this.tilt) || 1, c.id); if (c.twist === 'melons') { const p = this.prop('melon', this.bike.s - 1.5, this.bike.d); if (p) { p.vs = this.bike.v * 0.6; p.vd = (this.r() - 0.5) * 5; } } } if (c.n === 1) { this.left = Math.max(0.3, this.left - 0.18 * n); this.tell('lose', this.bike.s, this.bike.d, this.left, 1, c.id); } }
  get share() { return this.cargo ? this.left / this.cargo.n : 1; }
  private carry(dt: number) {
    const c = this.cargo; if (!c) return; this.loadT += dt; const b = this.bike, strap = 1 - this.rules.ups.sangles * 0.1;
    let push = -b.gx * 0.07 * c.sway * strap - b.lean * 1.2 * c.sway * strap * (b.drift ? 0.55 : 0.25); if (c.twist === 'bleats') push += Math.sin(this.t * 2.1) * Math.sin(this.t * 0.7) * 5; if (c.twist === 'sail') push += this.wind * 1.5;
    this.tiltV += (push - 34 * this.tilt - 5.2 * this.tiltV) * dt; this.tilt = clamp(this.tilt + this.tiltV * dt, -0.62, 0.62); this.joltV *= Math.exp(-dt * 8);
    const over = Math.abs(this.tilt) - 0.36; this.strain = over > 0 ? this.strain + dt * (0.45 + over * 5) * (0.4 + c.frail * 0.6) : Math.max(0, this.strain - dt * 1.4); if (this.strain > 0.75 && this.left > (c.n === 1 ? 1 : 0)) { this.strain = 0.15; this.lose(1); }
    if (c.twist === 'bleats') { this.bleatT -= dt; if (this.bleatT < 0) { this.bleatT = 3 + this.r() * 4; this.tell('bleat'); b.knock += (this.r() - 0.5) * 3.4; } }
    if (c.twist === 'cats') { this.spill -= dt; if (this.spill < 0) { this.spill = 1.1; let n = 0; for (const f of this.folk) if (f.on && f.kind === 'cat') n++; if (n < 5) this.person('cat', b.s + 24, (this.r() < 0.5 ? 1 : -1) * (this.track.at(this.track.half, b.s) + 1), 6, 0); } }
  }

  // ------------------------------------------------------------------ the score: a chain that must be fed
  private style(kind: SaidKind, name: string, pts: number, s = this.bike.s, d = this.bike.d) {
    if (this.state !== 'ride') return; this.chain++; this.chainPts += pts; this.chainT = 3.1 + (this.cargo?.twist === 'sings' ? 2 : 0) - Math.min(0.9, this.mult * 0.08); this.mult = Math.min(12, 1 + Math.floor(this.chain / 3)); this.bestChain = Math.max(this.bestChain, this.chain);
    this.bike.gauge = Math.min(3, this.bike.gauge + pts / 1500); if (this.rules.mode === 'tournee' && kind !== 'coin') this.clock = Math.min(99, this.clock + Math.min(0.7, pts / 900)); this.tell('chain', s, d, pts, this.mult, name);
  }
  private bank() { if (!this.chain) return; const p = Math.round(this.chainPts * this.mult / 10) * 10; this.score += p; this.tell('bank', this.bike.s, this.bike.d, p, this.mult); this.chain = 0; this.chainPts = 0; this.mult = 1; this.chainT = 0; }
  private dropChain() { if (this.chain > 2) this.tell('break', this.bike.s, this.bike.d, this.chainPts); this.score += Math.round(this.chainPts * 0.25); this.chain = 0; this.chainPts = 0; this.mult = 1; this.chainT = 0; }

  // ------------------------------------------------------------------ falling, and up again
  private crash(v: number, side: number) {
    const b = this.bike; if (this.state !== 'ride' || this.safe > 0) return;
    if (b.ride.heavy) { b.v *= 0.45; this.jolt(0.8); this.dropChain(); this.tell('crash', b.s, b.d, v, side, 'heavy'); this.safe = 0.5; return; }
    this.state = 'down'; this.downT = 0; this.downV = Math.min(12, v * 0.5); this.downD = side; this.stats.crash++; this.dropChain(); b.boost = 0; b.drift = 0; b.charge = b.tier = 0; this.jolt(1); this.heat = Math.max(0, this.heat - 0.2); this.tell('crash', b.s, b.d, v, side);
  }
  /** A tap while down: up faster. */
  rouse() { if (this.state === 'down' && this.downT > 0.45) this.downT += 0.16; }
  private getUp() { const b = this.bike, T = this.track, z = T.zoneAt(b.s); let d = z.lanes.filter(l => l.dir > 0)[0].d, best = -1; for (const l of z.lanes) { let near = 60; for (const c of this.cars) if (c.on && Math.abs(c.d - l.d) < 1.7 && c.s > b.s - 6) near = Math.min(near, c.s - b.s); if (l.dir > 0) near += 6; if (near > best) { best = near; d = l.d; } } const g = b.gauge; for (const c of this.cars) if (c.on && !c.who && Math.abs(c.s - b.s) < 7 && Math.abs(c.d - d) < 2) c.on = false; b.place(b.s, d, 11); b.gauge = g; this.state = 'ride'; this.safe = 1.7; this.tell('up'); }

  // ------------------------------------------------------------------ one step
  start() { if (this.state === 'ready') this.state = 'ride'; }
  step(c: Controls) {
    const dt = STEP, b = this.bike, T = this.track; this.t += dt; const riding = this.state === 'ride';
    for (const x of this.cars) if (x.on) { x.ps = x.s; x.pd = x.d; x.py = x.y; x.pyaw = x.yaw; }
    for (const x of this.props) if (x.on) { x.ps = x.s; x.pd = x.d; } for (const x of this.folk) if (x.on) { x.ps = x.s; x.pd = x.d; }
    if (this.state === 'ready') { this.world(dt); return; }
    if (this.state !== 'over') { if (this.rules.mode === 'tournee') { this.clock -= dt; const lo = Math.ceil(this.clock); if (lo <= 8 && lo < this.lastLow && lo > 0) this.tell('low', b.s, b.d, lo); this.lastLow = lo; if (this.clock <= 0) { this.clock = 0; this.end(); } } else this.clock += dt; }
    this.safe = Math.max(0, this.safe - dt); this.hornT = Math.max(0, this.hornT - dt);

    if (riding) {
      const d0 = b.d; if (this.windT > 0) { this.windT -= dt; this.wind = this.windDir * Math.min(1, this.windT, 4.2 - this.windT) * (this.cargo?.twist === 'sail' ? 1.8 : 1); b.d += this.wind * 2.6 * dt; } else this.wind = 0;
      b.step(dt, c); const lim = T.at(T.limR, b.s), limL = T.at(T.limL, b.s), w = b.wall(-limL, lim); if (w > 0.6) { this.tell('wall', b.s, b.d, w); if (w > 3.5) { b.v *= 0.9; this.jolt(w * 0.045); } else b.v *= 1 - dt * 0.9; } void d0;
      this.listen(dt); this.carry(dt); this.touchAll(dt); if (c.horn && this.hornT <= 0) this.horn();
      if (this.chain) { this.chainT -= dt; if (this.chainT <= 0) this.bank(); }
      this.goals(); this.heatUp(dt);
      const z = T.zoneAt(b.s).id; if (z !== this.lastZone) { this.lastZone = z; this.tell('zone', b.s, b.d, 0, 0, T.zoneAt(b.s).name); }
    } else if (this.state === 'down') { this.downT += dt; b.ps = b.s; b.pd = b.d; b.py = b.y; b.pphi = b.phi; const k = Math.exp(-this.downT * 3); b.s += this.downV * k * dt; b.d = clamp(b.d + this.downD * 3 * k * dt, -T.at(T.limL, b.s) + 0.5, T.at(T.limR, b.s) - 0.5); b.y = this.ground.height(b.s, b.d); if (this.downT > 1.35) this.getUp(); }
    else { b.ps = b.s; b.pd = b.d; b.py = b.y; b.pphi = b.phi; b.v = Math.max(0, b.v - 9 * dt); b.s = Math.min(T.len - 4, b.s + b.v * dt); b.y = this.ground.height(b.s, b.d); b.lean *= 1 - 5 * dt; b.phi *= 1 - 5 * dt; b.slip *= 1 - 5 * dt; b.air = false; }
    this.world(dt);
  }
  /** The bike's own news, turned into the game's. */
  private listen(dt: number) {
    const b = this.bike, q = b.said; if (q.driftOn) { this.tell('drift', b.s, b.d, b.drift); this.driftM = 0; } if (q.hop) this.tell('hop');
    if (q.tier < 0) this.tell('tier', b.s, b.d, -q.tier); if (q.boost > 0) { this.tell('boost', b.s, b.d, q.boost, q.tier); this.stats.drift++; this.style('drift', STYLE.drift, [120, 260, 480][q.tier - 1]); }
    if (q.turbo) this.tell('turbo'); if (q.landed > 0) { this.tell('land', b.s, b.d, q.landed); if (b.trick > 0.55) { this.crash(b.v, 0); } else { if (q.landed > 4.5) this.jolt((q.landed - 4.5) * 0.075); if (this.airM > 0.42) { this.stats.air++; this.style('land', STYLE.air, Math.round(this.airM * 40) * 10); } if (this.trickDone) { this.stats.trick++; this.style('trick', STYLE.trick, 400); } } this.trickDone = false; this.airM = 0; }
    if (b.air) { this.airM += dt; if (b.trick > 0.95 && !this.trickDone) { this.trickDone = true; this.tell('trick'); } } if (b.drift) this.driftM += b.v * dt;
    const w = this.ground.water(b.s, b.d); if (w > 0.3 && !b.air && (this.t * 120 | 0) % 10 === 0) this.tell('splash', b.s, b.d, w * b.v);
    if (b.gauge < 3) b.gauge = Math.min(3, b.gauge + dt * 0.022); q.landed = 0; q.hop = false; q.boost = 0; q.turbo = false; q.tier = 0; q.driftOn = q.driftOff = false; q.wall = 0;
  }
  private horn() { const b = this.bike; this.hornT = 2.2; this.tell('horn'); for (const f of this.folk) if (f.on && f.s > b.s && f.s < b.s + 30 && Math.abs(f.d - b.d) < 5) { if (f.kind === 'sheep' || f.kind === 'hen' || f.kind === 'goat') { f.vd = (f.d > b.d ? 1 : -1) * 4.5; f.mind = 1.2; } } for (const c of this.cars) if (c.on && c.dir > 0 && c.mood === 'go' && !c.who && c.s > b.s && c.s < b.s + 26 && Math.abs(c.d - b.d) < 1.6) { const lim = this.track.at(this.track.half, c.s); c.to = clamp(c.d + (c.d >= b.d ? 1.5 : -1.5), -lim + 1, lim - 0.4); c.t = 1.6; } }

  // ------------------------------------------------------------------ what is touched
  private touchAll(dt: number) {
    const b = this.bike, R = b.ride, T = this.track, ram = b.boost > 0 && b.turboOn || this.cargo?.twist === 'ram' || R.heavy, feet = b.y - T.height(b.s, b.d); let slip = false;
    for (const c of this.cars) {
      if (!c.on || c.mood === 'hit' || c.down > 0) continue; const ds = c.s - b.s; if (ds > 14 || ds < -9) continue; const B = BODY[c.kind], cross = c.mood === 'cross', cl = cross ? B.w : B.l, cw = cross ? B.l : B.w, el = cl + R.l, ew = cw + R.w, dd = c.d - b.d, as = Math.abs(ds), ad = Math.abs(dd);
      c.touched = Math.max(0, c.touched - dt);
      if (c.dir > 0 && ds > cl && ds < 13 && ad < 1.1 && c.v > 8 && b.v > 15) slip = true;
      if (as < el) {
        if (ad >= ew) { if (!c.beside) { c.beside = true; c.gap = 9; } c.gap = Math.min(c.gap, ad - ew); continue; }
        if (feet > B.h * 0.82) { c.beside = false; c.gap = -1; continue; }                                    // over it
        if (this.safe > 0 && this.safe > 0.25) { continue; }
        const pd = ew - ad, rv = b.v * Math.cos(b.phi) - (cross ? 0 : c.v * c.dir), sg = dd >= 0 ? -1 : 1;
        const sideHit = c.beside || pd < 0.34;
        c.beside = true; c.gap = -1;
        if (sideHit) { if (c.touched <= 0) { const blow = clamp(Math.abs(b.side - c.side) * 0.5 + 1.6, 1.6, 6); b.hit(sg * blow, 0.94, 0.6); this.jolt(0.2 + blow * 0.045); this.tell('side', b.s, b.d - sg * 0.4, blow, sg); if (c.who || (ram && !B.heavy)) this.shove(c, -sg * (4 + blow), 2, b.v); else c.d -= sg * 0.12; if (this.chain && pd > 0.2) this.chainT = Math.min(this.chainT, 1); } c.touched = 0.35; b.d += sg * Math.min(pd, dt * 9); }
        else if (rv < 5) { b.v = Math.max(2, Math.min(b.v, c.v * c.dir - 1)); if (c.touched <= 0) { this.jolt(0.25); this.tell('side', b.s, b.d, 2, 0); } c.touched = 0.35; }
        else if (ram && (!B.heavy || R.heavy)) { this.shove(c, (Math.abs(dd) < 0.3 ? (this.r() < 0.5 ? -1 : 1) : -sg) * (6 + this.r() * 4), 5 + this.r() * 3, b.v * 1.05); b.v *= B.heavy ? 0.6 : 0.88; this.jolt(0.22); this.stats.punt++; this.tell('punt', c.s, c.d, 1); this.style('punt', STYLE.punt, 500, c.s, c.d); this.heat += 0.22; }
        else if (pd < 0.62 && rv < 30) { b.hit(sg * 6.5, 0.62, 1.4); this.jolt(0.62); this.tell('side', b.s, b.d, 7, sg); this.dropChain(); c.touched = 0.6; b.d += sg * pd; }
        else this.crash(rv, sg);
      } else if (c.beside) {
        c.beside = false; if (c.gap >= 0 && c.gap < 1.05 && !c.who && Math.abs(b.v - c.v * c.dir) > 6 && c.mood !== 'jam' || (c.gap >= 0 && c.gap < 0.8 && c.mood === 'jam' && b.v > 11)) { const on = c.dir < 0, u = c.gap < 0.42; this.stats.near++; if (u) this.stats.ultra++; this.tell('near', c.s, c.d, c.gap, u ? 1 : 0); this.style('near', u ? STYLE.ultra : on ? STYLE.oncoming : STYLE.near, (u ? 260 : 120) * (on ? 1.5 : 1) * (c.mood === 'jam' ? 0.7 : 1), c.s, c.d); c.honk = 0.6; if (c.mood === 'go' && this.r() < 0.5) c.phi = (c.d > b.d ? 1 : -1) * 0.12; }
        c.gap = 9;
      }
    }
    this.slip = clamp(this.slip + (slip ? dt * 1.4 : -dt * 1.2), 0, 1); this.slipT = slip ? this.slipT + dt : 0; if (this.slipT > 1.1) { this.slipT = -1; b.kick(0.7); this.style('slip', STYLE.slip, 150); this.tell('slip'); }
    for (const p of this.props) {
      if (!p.on || p.gone >= 0) continue; const ds = p.s - b.s; if (ds > 7 || ds < -7) continue; const q = PROP[p.kind], ca = Math.abs(Math.cos(p.yaw)), sa = Math.abs(Math.sin(p.yaw)), hl = q.l * ca + q.r * sa, hw = q.r * ca + q.l * sa; if (Math.abs(ds) > hl + R.l || Math.abs(p.d - b.d) > hw + R.w) continue;
      const base = p.kind === 'pirogue' && p.h > 0.5 ? 0.9 : p.h; if (p.kind === 'coin') { if (Math.abs(feet - p.h) > 1.6) continue; p.on = false; this.stats.coins++; this.coinRow = this.t - this.coinT < 0.9 ? this.coinRow + 1 : 0; this.coinT = this.t; this.money += 25; this.tell('coin', p.s, p.d, this.coinRow); this.bike.gauge = Math.min(3, this.bike.gauge + 0.03); if (this.chain) this.chainT = Math.max(this.chainT, 1.4); continue; }
      if (feet > base + q.h) continue; if (feet + 1.7 < base) continue;
      if (q.solid && !(ram && p.kind !== 'tent')) { if (this.safe > 0) continue; const over = hw + R.w - Math.abs(p.d - b.d), sg = p.d >= b.d ? -1 : 1; if (over < 0.4) { b.hit(sg * 4.5, 0.8); this.jolt(0.4); this.tell('side', b.s, b.d, 5, sg); b.d += sg * over; } else this.crash(b.v, sg); continue; }
      this.smash(p, b.v, q.pts); b.v *= R.heavy ? 1 - (1 - q.slow) * 0.4 : q.slow; if (this.safe <= 0) this.jolt(q.jolt); if (p.kind === 'ball') { this.style('ball', 'Tir !', 150, p.s, p.d); p.gone = -1; p.vs = b.v * 1.3; p.vd = clamp((p.d - b.d) * 14, -9, 9); p.hv = 4; p.fly = true; continue; }
      this.stats.smash++; this.heat += q.pts > 80 ? 0.035 : 0.015; this.style('smash', p.kind === 'melon' ? 'Pastèque !' : STYLE.smash, q.pts, p.s, p.d);
    }
    // posts and trees at the kerb
    const z = T.zoneAt(b.s), sg = b.d > 0 ? 1 : -1, pm = posts(z, sg); if (pm && this.safe <= 0 && !R.heavy && feet < 3 && !T.crossAt(b.s)) { const u = (b.s - POST.at) % POST.every, near = u > POST.every / 2 ? u - POST.every : u; if (Math.abs(near) < POST.r + 0.7) { const dd = sg * (z.half + POST.off) - b.d, ov = POST.r + R.w - Math.abs(dd); if (ov > 0) { const o = dd >= 0 ? -1 : 1; if (ov > 0.3 && b.v > 13) this.crash(b.v, o); else { b.hit(o * 3.6, 0.82); this.jolt(0.32); this.tell('side', b.s, b.d, 4, o); b.d += o * ov; } } } }
    // people always get out of the way; animals mostly
    for (const f of this.folk) {
      if (!f.on) continue; const ds = f.s - b.s; if (ds > 30 || ds < -4) continue; const dd = f.d - b.d, ad = Math.abs(dd), beast = f.kind === 'sheep' || f.kind === 'hen' || f.kind === 'goat' || f.kind === 'cat';
      if (!beast) { if (f.leap <= 0 && ds > -1 && ds < 3 + b.v * 0.42 && ad < 1.35 + (f.kind === 'carrier' ? 0 : 0.2) && feet < 2) { f.leap = 0.0001; const h = T.at(T.limR, f.s) - 0.5, l = -T.at(T.limL, f.s) + 0.5; let s2 = dd + b.side * 0.1 >= 0 ? 1 : -1; if (f.d + s2 * 2.1 > h || f.d + s2 * 2.1 < l) s2 = -s2 as 1 | -1; f.leapD = s2; f.near = true; this.tell('dodge', f.s, f.d, 0); } if (f.near && ds < 0) { f.near = false; if (ad < 2.2) this.style('dodge', STYLE.near, 90, f.s, f.d); } continue; }
      if (f.mind <= 0 && ds > 0 && ds < 9 && ad < 1.6) { f.mind = 1; f.vd = (dd >= 0 ? 1 : -1) * (f.kind === 'hen' ? 3.5 : 2.8); f.vs = f.kind === 'cat' ? 6 : 1.5; if (f.kind === 'hen' && f.leap <= 0) { f.leap = 0.0001; this.tell('hens', f.s, f.d); } }
      if (f.kind === 'sheep' && Math.abs(ds) < 1.3 && ad < 0.75 && feet < 0.9 && !f.near && this.safe <= 0) { f.near = true; f.leap = 0.0001; f.vd = (dd >= 0 ? 1 : -1) * 5; f.mind = 1.5; b.hit((dd >= 0 ? -1 : 1) * 2.2, 0.72, 1); this.jolt(0.42); this.tell('sheep', f.s, f.d); this.chainT = Math.min(this.chainT, 1.2); }
      else if (f.kind === 'sheep' && !f.near && ds < -0.5 && ad < 1.6) { f.near = true; this.style('sheep', STYLE.sheep, 110, f.s, f.d); }
    }
  }
  private coinT = -9;
  smash(p: Prop, v: number, _pts = 0) { p.gone = 0; p.hs = v; p.hd = (p.d - this.bike.d) * 6 + (this.r() - 0.5) * 5; p.hv = 3 + this.r() * 4; this.tell(p.kind === 'melon' ? 'melon' : 'smash', p.s, p.d, v, 0, p.kind); }
  /** Sends a car (or a rival) flying off the road. */
  private shove(c: Car, vd: number, vy: number, vs: number) { if (c.who > 0) { c.down = 2.2; c.v *= 0.35; c.vd = vd; this.tell('rivalhit', c.s, c.d, c.who); this.style('rival', STYLE.rival, 450, c.s, c.d); return; } if (c.kind === 'police') { this.escape(true, c); return; } c.mood = 'hit'; c.t = 0; c.vs = vs; c.vd = vd; c.vy = vy; c.spinV = (this.r() - 0.5) * 9; c.rollV = Math.sign(vd) * (3 + this.r() * 4); }

  // ------------------------------------------------------------------ where it goes
  private openGate(s: number) { const r = this.r, all = (Object.keys(CARGOS) as CargoId[]).filter(k => k !== 'passagers' && k !== this.cargo?.id), a = this.level === 0 ? 'pain' : all[Math.floor(r() * all.length)]; let b = all[Math.floor(r() * all.length)]; while (b === a) b = all[Math.floor(r() * all.length)]; const g = this.gate; g.on = true; g.s = s; const dist = 330 + Math.min(260, this.level * 34) + Math.floor(r() * 90); g.to = s + dist; const pay = (k: CargoId) => Math.round(CARGOS[k].pay * (1 + this.level * 0.12) / 50) * 50; g.a = a; g.b = b; g.pa = pay(a); g.pb = pay(b); }
  private pay = 0;
  private goals() {
    const b = this.bike, T = this.track, m = this.rules.mode;
    if (m === 'tournee') {
      const g = this.gate; if (g.on && b.s > g.s) { g.on = false; const right = b.d > (T.zoneAt(g.s).id === 'vdn' ? -0.4 : 0); const id = right ? g.b : g.a; this.pay = right ? g.pb : g.pa; this.load(id); this.to = g.to; this.from = g.s; this.tell('gate', b.s, b.d, this.pay, right ? 1 : 0, CARGOS[id].name); }
      else if (this.to && b.s > this.to) { const k = this.share, perfect = this.left >= (this.cargo?.n ?? 1), won = Math.round(this.pay * (0.25 + 0.75 * k) / 25) * 25, dist = this.to - this.from, sec = dist / (18.8 + 7.4 * (1 - Math.exp(-this.level / 4)) + this.level * 0.3) + (perfect ? 1.5 : 0); this.money += won; this.score += won + (perfect ? 1000 : 0); this.clock = Math.min(99, this.clock + sec); this.delivered++; if (perfect) this.stats.perfect++; this.level++; this.chaos = Math.min(1.45, this.rules.chaos + this.level * 0.085); this.tell('deliver', b.s, b.d, won, perfect ? 1 : 0); this.cargo = null; this.tune(); this.to = 0; this.openGate(b.s + 74); this.lastLow = 9; }
      return;
    }
    if (this.to && b.s > this.to) {
      if (m === 'course') { this.finish(); return; }
      this.delivered++; const last = this.delivered >= this.drops.length, perfect = this.left >= (this.cargo?.n ?? 1); if (perfect) this.stats.perfect++; this.tell('deliver', b.s, b.d, Math.round((this.cargo?.pay ?? 0) * this.share), perfect ? 1 : 0); if (last) { this.finish(); return; } this.to = this.drops[this.delivered]; if (this.cargo) { const id = this.cargo.id; if (id === 'pain') this.load(id); else this.from = b.s; }
    }
    if (m === 'course') { let p = 1; for (const c of this.cars) if (c.on && c.who > 0 && (c.done || c.s > b.s)) p++; if (p !== this.lastPlace) { this.tell('pass', b.s, b.d, p, p < this.lastPlace ? 1 : 0); this.lastPlace = p; } this.place = p; }
  }
  private finish() { this.bank(); this.finished = true; this.state = 'over'; this.tell('finish', this.bike.s, this.bike.d, this.place); }
  private end() { this.bank(); this.state = 'over'; this.tell('over'); }

  // ------------------------------------------------------------------ the police: noise wakes them
  private heatUp(dt: number) {
    const b = this.bike, T = this.track, pave = Math.abs(b.d) > T.at(T.half, b.s) + 0.3 && !(T.at(T.beach, b.s) > 0.5 && b.d < 0); this.heat = clamp(this.heat + (pave && b.v > 10 ? dt * 0.05 : -dt * 0.028), 0, 1.4);
    if (!this.police) { if ((this.heat >= 1 || (this.rules.police && this.t > 14 && this.policeT <= 0)) && !this.rules.rapide) { const c = this.car('police', b.s - 26, clamp(b.d * 0.5, -4, 4), 1, b.v + 4); if (c) { c.who = -1; this.police = 1; this.policeT = 16; this.bust = 0; this.tell('police', c.s, c.d); } } return; }
    this.policeT -= dt; let cop: Car | null = null; for (const c of this.cars) if (c.on && c.kind === 'police') cop = c; if (!cop) { this.police = 0; this.heat = 0.2; return; }
    if (this.policeT <= 0) { this.escape(false, cop); return; } if (cop.down <= 0 && cop.s > b.s - 4 && Math.abs(cop.d - b.d) < 1.6 && b.v < 12) { this.bust += dt; if (this.bust > 1) { this.bust = 0; this.tell('caught'); if (this.rules.mode === 'tournee') this.clock = Math.max(1, this.clock - 6); else this.clock += 6; this.money = Math.max(0, this.money - 300); cop.on = false; this.police = 0; this.heat = 0; this.policeT = 30; } } else this.bust = Math.max(0, this.bust - dt);
  }
  private escape(hit: boolean, c: Car) { if (hit) { c.mood = 'hit'; c.t = 0; c.vs = this.bike.v; c.vd = 6; c.vy = 4; c.spinV = 6; c.rollV = 5; c.who = 0; } else { c.who = 0; c.mood = 'go'; c.cruise = 6; c.on = c.s > this.bike.s - 60 && c.s < this.bike.s - 25 ? false : c.on; if (c.on) c.drop = 9; } this.police = 0; this.heat = 0; this.policeT = 26; this.stats.punt += hit ? 1 : 0; this.tell('free'); this.style('free', STYLE.police, 1200); }

  // ------------------------------------------------------------------ rivals
  private rivalAt(i: number) { const c = this.car('rival', 35 - i * 3.6, (i % 2 ? 1 : -1) * 1.5 + 0.4, 1, 0); if (c) { c.who = i + 1; c.cruise = 0; } }
  /** Where a rider would go: the clearest line ahead, near where it is. Shared by the rivals, the police and the test bot. */
  line(s: number, d: number, v: number, self: Car | null, bold: number): number {
    const T = this.track, hi = T.at(T.half, s) - 0.5, lo = -hi; let best = d, bc = 1e9; const look = 9 + v * 1.25;
    for (let k = 0; k <= 12; k++) {
      const q = lo + (hi - lo) * k / 12; let cost = Math.abs(q - d) * 0.35 + (q < 0 && T.zoneAt(s).lanes.some(l => l.dir < 0) ? 1.2 * (1 - bold) : 0) + Math.abs(q) * 0.03; const kk = T.curv(s + 12); cost -= clamp(q * kk * 60, -1.2, 1.2) * bold;
      for (const c of this.cars) { if (!c.on || c === self || c.mood === 'hit') continue; const ds = c.s - s; if (ds < -3 || ds > look) continue; const B = BODY[c.kind], rel = v - c.v * c.dir; if (rel < 1 && ds > 4) continue; const tt = Math.max(0.05, ds / Math.max(3, rel)), cd = c.d + c.side * Math.min(tt, 1), gap = Math.abs(cd - q) - B.w - 0.45; if (gap < 0.15) cost += 14 / (0.3 + tt); else if (gap < 0.6) cost += 1.6 / (0.3 + tt) * (1 - bold * 0.7); }
      for (const p of this.props) { if (!p.on || p.gone >= 0 || p.kind === 'coin') continue; const ds = p.s - s; if (ds < 0 || ds > look * 0.6) continue; if (Math.abs(p.d - q) < PROP[p.kind].r + 0.4) cost += PROP[p.kind].solid ? 9 : 0.7; }
      for (const f of this.folk) if (f.on && f.kind === 'sheep' && f.s > s && f.s < s + look * 0.7 && Math.abs(f.d + f.vd * 0.7 - q) < 0.85) cost += 3;
      if (cost < bc) { bc = cost; best = q; }
    }
    return best;
  }
  private rider(c: Car, dt: number) {
    const b = this.bike, T = this.track, cop = c.kind === 'police', R = cop ? null : RIVALS[c.who - 1];
    if (c.down > 0) { c.down -= dt; c.v *= 1 - 3 * dt; c.vd *= 1 - 3 * dt; c.d = clamp(c.d + c.vd * dt, -T.at(T.half, c.s), T.at(T.half, c.s)); c.s += c.v * dt; c.y = T.height(c.s, c.d); if (c.down <= 0) c.v = 9; return; }
    if (this.state === 'ready') return; const lead = c.s - b.s; let top: number;
    if (cop) top = lead < -14 ? 34 : lead < -5 ? b.v + 3.5 : b.v - 0.5;
    else { const k = R!.k, far = clamp(-lead / 60, -1, 1); top = lerp(20.3, 23.6, k) + far * 3.2 + this.rules.chaos * 0.9 + this.rules.ups.moteur * 0.35; if (lead > 45) top -= 3; if (c.boost > 0) { c.boost -= dt; top += 9; } else if (this.r() < dt * 0.05 * (0.6 + k) * (lead < 25 ? 1 : 0)) c.boost = 1.1; }
    if (c.done) top = 5; c.v += clamp(top - c.v, -14 * dt, 10 * dt);
    c.plan -= dt; if (c.plan <= 0) { c.plan = cop ? 0.12 : 0.16 + (1 - R!.k) * 0.12; c.to = cop && lead > -9 ? b.d + (c.d > b.d ? 1.1 : -1.1) : this.line(c.s, c.d, c.v, c, cop ? 0.6 : R!.k); }
    const want = clamp((c.to - c.d) * 2.6, -8, 8); const s0 = c.side; c.side += (want - c.side) * Math.min(1, dt * 7); c.d += c.side * dt; const kk = T.curv(c.s); c.lean += (clamp((c.side - s0) / dt * 0.05 + c.side * 0.045 + kk * c.v * c.v * 0.032, -0.75, 0.75) - c.lean) * Math.min(1, dt * 9); c.yaw = Math.atan2(c.side, Math.max(4, c.v)); c.s += c.v / Math.max(0.4, 1 - c.d * kk) * dt;
    const gy = this.ground.height(c.s, c.d); if (c.y > gy + 0.02 || c.vy > 1) { c.vy -= 21 * dt; c.y += c.vy * dt; if (c.y <= gy) { c.y = gy; c.vy = 0; } } else { const up = (gy - c.y) / dt; c.y = gy; c.vy = up > 1.5 ? Math.min(7, up) : 0; }
    // they fall too
    for (const o of this.cars) { if (!o.on || o === c || o.mood === 'hit' || o.down > 0) continue; const B = BODY[o.kind]; if (Math.abs(o.s - c.s) > B.l + 0.9 || Math.abs(o.d - c.d) > B.w + 0.36) continue; if (o.who) { const p = c.d > o.d ? 1 : -1; c.side += p * 9 * dt * 10; continue; } if (c.y > T.height(c.s, c.d) + B.h * 0.8) continue; if (c.v - o.v * o.dir < 6) { c.v = Math.min(c.v, Math.max(2, o.v)); continue; } if (Math.abs(c.s - b.s) > 90) { c.v *= 0.6; o.on = false; continue; } c.down = cop ? 3 : 1.5; c.vd = (c.d > o.d ? 1 : -1) * 4; this.tell('rivalhit', c.s, c.d, cop ? -1 : c.who, 1); if (cop) { this.policeT = Math.min(this.policeT, 2.5); } }
    if (!cop && !c.done && c.s > T.len - 70 && this.rules.mode === 'course') c.done = 1; if (c.s > T.len - 8) c.s = T.len - 8;
  }

  // ------------------------------------------------------------------ the street lives
  private world(dt: number) {
    const b = this.bike, T = this.track, r = this.r, ahead = b.s + 225;
    while (this.chunkAt < Math.min(ahead, T.len)) this.dress();
    this.carT -= dt; if (this.carT <= 0) { this.carT = 0.11; let n = 0; for (const c of this.cars) if (c.on && !c.who && c.mood !== 'jam' && c.mood !== 'hit') n++; const z = T.zoneAt(b.s + 120), want = Math.min(23, z.dense * z.lanes.length * 2.5 * (0.45 + 0.62 * this.chaos)) * (this.rules.mode === 'course' ? 0.8 : 1); if (n < want) this.traffic(b.s + 150 + r() * 70); this.crossTraffic(); }
    this.think -= dt; const plan = this.think <= 0; if (plan) this.think = 1 / 24;
    for (const c of this.cars) {
      if (!c.on) continue; if (!c.who && (c.s < b.s - 34 || c.s > b.s + 290 || c.s < 0 || c.s > T.len - 6)) { c.on = false; continue; }
      if (c.who) { this.rider(c, dt); continue; }
      if (c.mood === 'hit') { c.t += dt; c.s += c.vs * dt; c.d += c.vd * dt; c.vy -= 16 * dt; c.y += c.vy * dt; const g = T.height(c.s, c.d); if (c.y < g) { c.y = g; c.vy = Math.abs(c.vy) * 0.35; c.vs *= 0.8; c.vd *= 0.75; c.rollV *= 0.6; c.spinV *= 0.7; } c.vs *= 1 - 0.7 * dt; c.roll += c.rollV * dt; c.spin += c.spinV * dt; const lr = T.at(T.limR, c.s) - 0.8, ll = -T.at(T.limL, c.s) + 0.8; if (c.d > lr) { c.d = lr; c.vd = -Math.abs(c.vd) * 0.4; } else if (c.d < ll) { c.d = ll; c.vd = Math.abs(c.vd) * 0.4; } if (c.t > 4.5) c.on = false; continue; }
      if (c.mood === 'cross') { c.d += c.side * dt; c.y = T.height(c.s, c.d); if (Math.abs(c.d) > 30) c.on = false; continue; }
      const z = T.zoneAt(c.s); if (plan) this.drive(c, z);
      c.honk = Math.max(0, c.honk - dt); c.phi *= 1 - 2 * dt; c.s += c.v * c.dir * dt; const go = clamp((c.to + c.phi * 4 - c.d) * 1.5, -2.2, 2.2) * clamp(c.v / 5, 0, 1); c.side += (go - c.side) * Math.min(1, dt * 4); c.d += c.side * dt; c.yaw = Math.atan2(c.side, Math.max(3, c.v)) * c.dir; c.y = T.height(c.s, clamp(c.d, -z.half, z.half)) + (c.kind === 'moto' ? 0 : 0);
      if (c.drop > 1 && c.kind === 'truck') { c.honk = 0.4; c.t -= dt; if (c.t < 0 && c.s - b.s < 75) { c.t = 0.42 + r() * 0.35; c.drop--; const p = this.prop('melon', c.s - 4, c.d + (r() - 0.5) * 1.4, 0, 1.4); if (p) { p.vs = c.v * 0.55; p.vd = (r() - 0.5) * 4.5; p.fly = true; p.hv = 1; } } }
    }
    for (const p of this.props) {
      if (!p.on) continue; if (p.s < b.s - 12 || (p.gone > 2.2)) { p.on = false; continue; } if (p.gone >= 0) { p.gone += dt; continue; }
      if (p.fly) { p.hv -= 14 * dt; p.h += p.hv * dt; if (p.h <= 0) { p.h = 0; p.hv = Math.abs(p.hv) > 1.5 ? -p.hv * 0.45 : 0; if (!p.hv) p.fly = false; } }
      if (p.vs || p.vd) { p.s += p.vs * dt; p.d += p.vd * dt; if (p.kind !== 'pirogue') { p.vs *= 1 - 0.35 * dt; p.vd *= 1 - 0.25 * dt; const l = T.at(T.limR, p.s) - 0.3, m = -T.at(T.limL, p.s) + 0.3; if (p.d > l || p.d < m) { p.d = clamp(p.d, m, l); p.vd *= -0.6; } p.yaw += p.vs * dt * 1.5; if (p.kind === 'ball') for (const g of this.props) if (g.on && g.kind === 'goal' && g.gone < 0 && Math.abs(g.s - p.s) < 1.5 && Math.abs(g.d - p.d) < 1.2) { this.smash(g, 6); p.on = false; this.tell('ball', g.s, g.d, 1); this.style('ball', STYLE.ball, 900, g.s, g.d); } } p.y = T.height(p.s, p.d) + p.h; } else if (p.fly || p.h) p.y = T.height(p.s, p.d) + p.h;
    }
    for (const f of this.folk) {
      if (!f.on) continue; if (f.s < b.s - 10) { f.on = false; continue; } if (f.leap > 0) { f.leap += dt; if (f.leap < 0.5) f.d += f.leapD * 4.2 * dt; else if (f.leap > 1.5) f.leap = f.kind === 'hen' ? 0 : 1.5; }
      f.mind = Math.max(0, f.mind - dt); const beast = f.kind === 'sheep' || f.kind === 'hen' || f.kind === 'goat'; if (beast && f.mind <= 0 && Math.abs(f.vd) > 1) { f.vd *= 0.2; f.vs *= 0.2; }
      if (f.leap <= 0 || f.leap > 0.5 && beast) { f.s += f.vs * dt; f.d += f.vd * dt; f.walk += Math.hypot(f.vs, f.vd) * dt; } if (Math.abs(f.vs) + Math.abs(f.vd) > 0.2) f.yaw = Math.atan2(f.vd, f.vs);
      const R0 = T.at(T.limR, f.s) - 0.45, L0 = -T.at(T.limL, f.s) + 0.45; if (f.d > R0 || f.d < L0) { f.d = clamp(f.d, L0, R0); f.vd *= -1; } if (f.kind === 'cat') { f.vs = Math.min(16, b.v * 0.75); f.d += clamp(b.d - f.d, -2, 2) * dt; }
    }
    for (const p of this.patches) if (p.on && p.s + p.l < b.s - 8) p.on = false;
  }
  /** One car's mind, 24 times a second: the one in front, the kerb, its own whims. */
  private drive(c: Car, z: Zone) {
    const dt = 1 / 24, b = this.bike, r = this.r; if (c.mood === 'jam') { c.v = c.cruise * (Math.sin(this.t * 0.9 + c.id) > 0.3 ? 1 : 0); return; }
    // its lane in this street
    let near = 1e9, lane = c.to; if (c.t <= 0) { for (const l of z.lanes) if (l.dir === c.dir && Math.abs(l.d - c.to) < near) { near = Math.abs(l.d - c.to); lane = l.d; } if (near === 1e9) { c.on = c.s < b.s + 60 ? c.on : false; lane = c.dir > 0 ? z.half * 0.5 : -z.half - 0.5; } if (c.drop !== 2) c.to = lane; } else if (c.kind !== 'truck') c.t -= dt;
    let top = c.cruise > 0 && (c.kind === 'cart' || c.drop > 2) ? c.cruise : z.pace * c.pace, gap = 99, lv = 0; const l = BODY[c.kind].l;
    for (const o of this.cars) { if (!o.on || o === c || o.mood === 'hit' || o.who) continue; const ds = (o.s - c.s) * c.dir; if (ds < 0.1 || ds > 32) continue; if (Math.abs(o.d - c.d) > BODY[o.kind].w + BODY[c.kind].w + 0.1) continue; const q = ds - l - BODY[o.kind].l; if (q < gap) { gap = q; lv = o.v * o.dir * c.dir; } }
    if (gap < 24) top = Math.min(top, Math.max(0, lv + (gap - 2.5) * 0.7));
    // the car rapide sees a customer: it stops there, now
    if (c.drop === 1 && (c.kind === 'rapide' || c.kind === 'rapide2')) { c.blink = 1; if (c.s - b.s < 48 && c.s > b.s) { c.mood = 'stop'; c.drop = 2; c.t = 3.2; } }
    if (c.mood === 'stop') { c.t -= 0; top = 0; c.to = Math.min(z.half - 1, c.to + 0.02); c.blink = 1; if (c.t <= 0) { c.mood = 'go'; c.drop = 0; c.blink = 0; } }
    else if (c.mood === 'go' && this.chaos > 0.5 && c.dir > 0 && c.s > b.s + 14 && c.s < b.s + 70 && !c.t && r() < 0.0035 * this.chaos) { if (z.lanes.length > 3 && r() < 0.7) { const L = z.lanes.filter(q => q.dir === c.dir && Math.abs(q.d - c.to) > 1 && Math.abs(q.d - c.to) < 4); if (L.length) { c.to = L[Math.floor(r() * L.length)].d; c.blink = c.to > c.d ? 1 : -1; c.t = 1.6; } } else if (c.kind === 'taxi') { c.mood = 'stop'; c.t = 2.2; } }
    else if (c.t <= 0) c.blink = 0;
    c.v += clamp(top - c.v, -9 * dt, 3.2 * dt);
  }
  private crossDone = -1;
  /** At the crossroads between two districts something always comes from the side. */
  private crossTraffic() { const b = this.bike, T = this.track; if (this.chaos < 0.5) return; for (let i = 1; i < T.legs.length; i++) { const s = T.legs[i].s0; if (s < b.s + 42 || s > b.s + 72 || this.crossDone >= i) continue; this.crossDone = i; const n = this.r() < this.chaos * 0.7 ? (this.chaos > 0.95 ? 2 : 1) : 0; for (let k = 0; k < n; k++) { const sg = this.r() < 0.5 ? 1 : -1, kind: CarKind = this.r() < 0.5 ? 'taxi' : this.r() < 0.5 ? 'rapide' : 'sedan'; const eta = (s - b.s) / Math.max(12, b.v), v = 6.5 + this.r() * 2; const c = this.car(kind, s - 4 + k * 8, sg * (v * eta + (this.r() - 0.5) * 8), 1, 0, 'cross'); if (c) { c.side = -sg * v; c.yaw = c.pyaw = -sg * Math.PI / 2; } } } }
}

/** Zone's dusk, for the eye only. */
export const hourOf = (level: number): 'midi' | 'soir' | 'nuit' => (['midi', 'midi', 'midi', 'soir', 'soir', 'soir', 'nuit', 'nuit', 'nuit'] as const)[level % 9];
void smooth; void CROSS;
