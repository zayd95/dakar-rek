import type { GoodId } from './goods';
/**
 * The market, pure: nobody stops any more at Sandaga, so the goods go to them. People cross the street in three lanes with a basin on the head or a basket in the arms, a sign over them says what they want;
 * you throw, ahead of where they are. In the basket it pays, more and more without a miss; on the ground the goat eats it. A car rapide hides the far lane for a moment, and its apprentice holds out a
 * hand; at the end school is out. Metres and seconds; x along the street, lanes in depth.
 */
export const M = { time: 75, rush: 52, flight: 0.52, reach: 0.46, mid: 0.17, par: 110000 } as const;
export const LANES = [-1.6, -3.5, -6.0] as const;
export const WARES: readonly { id: GoodId; price: number }[] = [{ id: 'tomates', price: 300 }, { id: 'mangues', price: 500 }, { id: 'citrons', price: 200 }, { id: 'oignons', price: 300 }, { id: 'poisson', price: 700 }];
export type Who = 'dame' | 'gars' | 'enfant' | 'patronne';
export interface Passer { id: number; who: Who; lane: 0 | 1 | 2; x: number; v: number; pace: number; ware: number; want: number; got: number; clean: boolean; stop: number; stopAt: number; done: number; }
export interface Throw { id: number; ware: number; t: number; x: number; lane: 0 | 1 | 2; }
export interface Car { x: number; v: number; hand: boolean; }
export type Ev = { k: 'enter'; p: number } | { k: 'throw'; id: number } | { k: 'catch'; id: number; p: number; mid: boolean; pay: number; full: boolean; tip: number } | { k: 'wrong'; id: number; p: number } | { k: 'miss'; id: number; x: number; lane: 0 | 1 | 2 } | { k: 'left'; p: number; got: boolean } | { k: 'horn' } | { k: 'apprentice'; id: number; pay: number } | { k: 'roof'; id: number } | { k: 'rush' } | { k: 'over' };
const HEIGHT: Record<Who, number> = { dame: 1.98, patronne: 2.02, gars: 1.22, enfant: 1.32 };
export const heightOf = (w: Who) => HEIGHT[w];
export const SPEED = [1.05, 1.25, 1.45] as const;

export class Market {
  t = 0; people: Passer[] = []; air: Throw[] = []; car: Car | null = null; money = 0; combo = 0; best = 0; served = 0; caught = 0; missed = 0; mids = 0; lost = 0; over = false; rush = false; ev: Ev[] = []; /** Half the street that is seen in each lane, and how fast people go: a phone held upright sees less of it. */ edges: [number, number, number] = [4.4, 5.6, 7.4]; tempo = 1;
  private ids = 1; private next = 0.2; private carT = 17; private seen = 0;
  constructor(private readonly r: () => number) {}
  get mult() { return 1 + Math.min(15, this.combo) * 0.1; }
  private enter() {
    const h = Math.min(1, this.t / 50), who: Who = this.rush ? (this.r() < 0.75 ? 'enfant' : 'gars') : this.seen < 2 ? 'dame' : this.r() < 0.5 ? 'dame' : this.r() < 0.7 ? 'gars' : this.t > 22 && !this.people.some(p => p.who === 'patronne') ? 'patronne' : 'dame';
    const lane = (this.seen === 0 ? 0 : this.seen === 1 ? 1 : Math.floor(this.r() * 3)) as 0 | 1 | 2, dir = this.r() < 0.5 ? 1 : -1, n = this.seen < 4 ? 3 : WARES.length, want = who === 'patronne' ? 5 : who === 'enfant' ? 1 : this.seen < 2 ? 1 : 1 + Math.floor(this.r() * (1.4 + 1.4 * h)), v = SPEED[lane] * (who === 'enfant' ? 2 : who === 'patronne' ? 0.72 : 1) * (0.85 + 0.35 * h + 0.2 * this.r()) * this.tempo, edge = this.edges[lane];
    const stops = who !== 'enfant' && (this.seen < 2 || this.r() < 0.55); const p: Passer = { id: this.ids++, who, lane, x: -dir * (edge + 0.6), v: dir * v, pace: 1, ware: Math.floor(this.r() * n), want, got: 0, clean: true, stop: stops ? (this.seen < 2 ? 2.6 : 1 + this.r() * 1.1) + (who === 'patronne' ? 1.2 : 0) : 0, stopAt: (this.r() - 0.5) * edge * 0.9, done: 0 }; this.seen++; this.people.push(p); this.ev.push({ k: 'enter', p: p.id });
  }
  /** Lets a ware go toward a point of a lane. */
  throw(ware: number, x: number, lane: 0 | 1 | 2): number { if (this.over) return 0; const id = this.ids++; this.air.push({ id, ware, t: 0, x, lane }); this.ev.push({ k: 'throw', id }); return id; }
  step(dt: number) {
    if (this.over) return; this.t += dt; if (!this.rush && this.t >= M.rush) { this.rush = true; this.next = 0.6; this.ev.push({ k: 'rush' }); }
    this.next -= dt; const cap = this.rush ? 7 : this.t < 8 ? 2 : this.t < 24 ? 3 : 4; if (this.next <= 0 && this.people.filter(p => !p.done).length < cap && this.t < M.time - 2.5) { this.enter(); this.next = this.rush ? 0.42 + this.r() * 0.35 : (this.t < 8 ? 2.2 : 1.5) * (0.7 + this.r() * 0.6); }
    for (const p of this.people) {
      const before = p.x; if (p.done) p.done += dt; const stopping = p.stop > 0 && !p.done && Math.sign(p.stopAt - p.x) !== Math.sign(p.v) && Math.abs(p.x) < this.edges[p.lane]; if (stopping) p.stop -= dt; p.pace += ((stopping ? 0 : p.done ? 1.5 : 1) - p.pace) * Math.min(1, dt * 6); p.x += p.v * p.pace * dt; void before;
    }
    this.people = this.people.filter(p => { if (Math.abs(p.x) <= this.edges[p.lane] + 1 || Math.sign(p.x) !== Math.sign(p.v)) return true; if (!p.done) { this.lost++; this.ev.push({ k: 'left', p: p.id, got: p.got > 0 }); } return false; });
    // the car rapide: a horn, then it slows in the crowd and hides the far lane
    this.carT -= dt; if (!this.car && this.carT <= 0) { this.car = { x: -(this.edges[2] + 5), v: 5.6, hand: true }; this.carT = 24; this.ev.push({ k: 'horn' }); } if (this.car) { const want = Math.abs(this.car.x + 1) < 2.6 ? 1.9 : 5.6; this.car.v += (want - this.car.v) * Math.min(1, dt * 3.5); this.car.x += this.car.v * dt; if (this.car.x > this.edges[2] + 6.5) this.car = null; }
    for (const a of this.air) a.t += dt; const down = this.air.filter(a => a.t >= M.flight); if (down.length) { this.air = this.air.filter(a => a.t < M.flight); for (const a of down) this.land(a); }
    if (this.t >= M.time && !this.air.length) { this.over = true; this.ev.push({ k: 'over' }); }
  }
  /** Where the car stops what is thrown behind it, and the hand at its back. */
  static readonly CAR = { half: 2.6, hand: -2.95, z: -4.75 } as const;
  private land(a: Throw) {
    if (this.car && a.lane === 2) { const d = a.x - this.car.x; if (this.car.hand && Math.abs(d - Market.CAR.hand) < 0.62) { this.car.hand = false; const pay = 1000; this.combo++; this.best = Math.max(this.best, this.combo); this.money += pay; this.caught++; this.ev.push({ k: 'apprentice', id: a.id, pay }); return; } if (Math.abs(d) < Market.CAR.half) { this.combo = 0; this.missed++; this.ev.push({ k: 'roof', id: a.id }); return; } }
    let b: Passer | null = null, g: number = M.reach; for (const p of this.people) { const reach = M.reach * (p.who === 'enfant' ? 0.9 : p.who === 'patronne' ? 1.3 : 1), e = Math.abs(p.x - a.x); if (p.lane === a.lane && !p.done && e < reach && e < g + 0.15) { g = e; b = p; } }
    if (!b) { this.combo = 0; this.missed++; this.ev.push({ k: 'miss', id: a.id, x: a.x, lane: a.lane }); return; }
    if (b.ware !== a.ware) { this.combo = 0; b.clean = false; this.ev.push({ k: 'wrong', id: a.id, p: b.id }); return; }
    const mid = g < M.mid; b.got++; this.caught++; if (mid) this.mids++; this.combo++; this.best = Math.max(this.best, this.combo); const base = WARES[a.ware].price * (b.who === 'enfant' ? 1.6 : 1), pay = Math.round(base * this.mult * (mid ? 1.5 : 1) / 25) * 25, full = b.got >= b.want, tip = full ? Math.round(base * b.want * (b.clean ? 0.5 : 0.2) * this.mult / 25) * 25 : 0; this.money += pay + tip; if (full) { b.done = 0.001; this.served++; } this.ev.push({ k: 'catch', id: a.id, p: b.id, mid, pay, full, tip });
  }
  get left() { return Math.max(0, M.time - this.t); }
  get score() { return Math.max(0, Math.min(1, this.money / M.par)); }
}
/** Someone who can throw, for the tests and the demo: `lead` how well he leads a walker, `err` metres of shake, `every` seconds between two throws. */
export function thrower(m: Market, r: () => number, err = 0.16, every = 0.62, lead = 1) {
  let wait = 0.6; return (dt: number): { ware: number; x: number; lane: 0 | 1 | 2 } | null => {
    wait -= dt; if (wait > 0) return null; const C = m.people.filter(p => !p.done && Math.abs(p.x) < m.edges[p.lane] * 0.9 && p.got + m.air.filter(a => a.lane === p.lane && a.ware === p.ware && Math.abs(a.x - p.x) < 1.2).length < p.want).filter(p => !(m.car && p.lane === 2 && Math.abs(p.x - m.car.x) < 4.2)).sort((a, b) => (Math.sign(b.v) * b.x) - (Math.sign(a.v) * a.x)); const p = C[0]; if (!p) return null;
    wait = every * (0.8 + 0.4 * r()); return { ware: p.ware, x: p.x + p.v * p.pace * M.flight * lead + (r() + r() - 1) * err * 1.6, lane: p.lane };
  };
}
