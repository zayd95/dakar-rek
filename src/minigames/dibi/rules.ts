/**
 * The dibi, pure (no picture, no sound): a fire with six places that are never equally hot, meat with two sides, a block to chop on, a queue that will not wait, a cat. Everything is one finger:
 * touch a place and the right thing happens there. The pleasure is in the last instant: a side turned when it is just golden pays double, a side left too long is lost.
 */
export const G = { time: 85, rush: 52, spots: 6, gold: 0.82, late: 1.16, burnt: 1.5, cook: 5.6, chops: 5, keep: 4, rare: 0.45 } as const;
export type Tone = 'raw' | 'gold' | 'dark' | 'burnt';
export interface Piece { id: number; side: 0 | 1; c: [number, number]; air: number; perfect: number; }
export interface Spot { heat: number; base: number; piece: Piece | null; flare: number; }
export interface Client { id: number; slot: number; want: number; got: number; patience: number; full: number; hurry: boolean }
export type Ev =
  | { k: 'lay'; spot: number } | { k: 'flip'; spot: number; q: 'early' | 'good' | 'perfect' | 'late' } | { k: 'gold'; spot: number } | { k: 'burn'; spot: number } | { k: 'take'; spot: number; q: 'raw' | 'good' | 'perfect' | 'late' }
  | { k: 'flare'; spot: number } | { k: 'fan'; spot: number; out: boolean } | { k: 'chop'; n: number; done: boolean } | { k: 'air' } | { k: 'serve'; client: number; slot: number; done: boolean; pay: number; tip: number }
  | { k: 'client'; client: number; slot: number } | { k: 'leave'; client: number; slot: number } | { k: 'cat' } | { k: 'steal'; spot: number } | { k: 'shoo'; near: boolean } | { k: 'rush' } | { k: 'full' } | { k: 'over' };
export const toneOf = (c: number): Tone => (c < G.gold ? 'raw' : c < G.late ? 'gold' : c < G.burnt ? 'dark' : 'burnt');

export class Fire {
  t = 0; readonly spots: Spot[]; readonly clients: (Client | null)[] = [null, null, null]; readonly block: { q: number }[] = []; chops = 0; plates: number[] = []; money = 0; combo = 0; best = 0; served = 0; lost = 0; burnt = 0; perfect = 0; ev: Ev[] = [];
  cat: { t: number; to: number; flee: number } | null = null; private nextCat = 24; private nextFlare = 9; private nextClient = 0.6; private n = 0; over = false;
  constructor(readonly r: () => number) { this.spots = Array.from({ length: G.spots }, (_, i) => { const base = [0.85, 1.2, 0.95, 0.8, 1.08, 0.9][i] * (0.92 + 0.16 * r()); return { heat: base, base, piece: null, flare: 0 }; }); }
  get rush() { return this.t >= G.rush && !this.over; }
  get hard() { return Math.min(1, this.t / 60); }
  mult() { return (1 + Math.min(10, this.combo) * 0.1) * (this.rush ? 2 : 1); }

  update(dt: number) {
    if (this.over) return; const was = this.t; this.t += dt; if (was < G.rush && this.t >= G.rush) this.ev.push({ k: 'rush' }); if (this.t >= G.time) { this.over = true; this.ev.push({ k: 'over' }); return; }
    for (const [i, s] of this.spots.entries()) {
      s.heat = s.base * (1 + 0.16 * Math.sin(this.t * 0.35 + i * 2.1)) * (1 + 0.22 * this.hard) * (s.flare > 0 ? 2.6 : 1); const p = s.piece; if (!p) continue;
      if (p.air > 0) { p.air -= dt; continue; } const a = p.c[p.side], b = p.c[p.side] = a + dt * s.heat / G.cook; if (a < G.gold && b >= G.gold) this.ev.push({ k: 'gold', spot: i });
      if (a < G.burnt && b >= G.burnt) { this.burnt++; this.combo = 0; this.ev.push({ k: 'burn', spot: i }); }
    }
    // ---- fat falls: a flame jumps
    this.nextFlare -= dt; if (this.nextFlare <= 0) { this.nextFlare = 9 - 4.5 * this.hard + 3 * this.r(); const c = this.spots.map((s, i) => ({ s, i })).filter(x => x.s.piece && x.s.flare <= 0 && x.s.piece.c[x.s.piece.side] > 0.25); if (c.length && this.t > 8) { const x = c[Math.floor(this.r() * c.length)]; x.s.flare = 2; this.ev.push({ k: 'flare', spot: x.i }); } }
    // ---- the queue
    this.nextClient -= dt; const free = [1, 0, 2].filter(i => !this.clients[i]), max = this.t < 9 ? 1 : this.t < 22 ? 2 : 3; if (this.nextClient <= 0 && free.length && 3 - free.length < max) {
      const slot = free[0], want = this.t < 9 ? 1 : 1 + Math.floor(this.r() * (1.5 + 1.2 * this.hard)), hurry = this.t > 25 && this.r() < 0.22, full = (17 + want * 5.5 - 5 * this.hard) * (hurry ? 0.72 : 1); const c: Client = { id: ++this.n, slot, want, got: 0, patience: full, full, hurry }; this.clients[slot] = c; this.ev.push({ k: 'client', client: c.id, slot }); this.nextClient = (this.rush ? 0.9 : 2.6 - 1.2 * this.hard); }
    for (const [i, c] of this.clients.entries()) if (c) { c.patience -= dt; if (c.patience <= 0) { this.clients[i] = null; this.lost++; this.combo = 0; this.ev.push({ k: 'leave', client: c.id, slot: i }); } }
    this.give();
    // ---- the cat: it comes for the best piece, along the edge
    if (this.cat) { const c = this.cat; if (c.flee > 0) { c.flee -= dt; if (c.flee <= 0) this.cat = null; } else { c.t += dt / 3.4; if (c.t >= 1) { const s = this.spots[c.to]; if (s.piece) { s.piece = null; this.combo = 0; this.ev.push({ k: 'steal', spot: c.to }); } c.flee = 0.9; } } }
    else if ((this.nextCat -= dt) <= 0) { const c = this.spots.map((s, i) => ({ v: s.piece ? s.piece.c[0] + s.piece.c[1] : -1, i })).sort((a, b) => b.v - a.v)[0]; if (c.v > 0.7) { this.cat = { t: 0, to: c.i, flee: 0 }; this.nextCat = 15 + 8 * this.r(); this.ev.push({ k: 'cat' }); } else this.nextCat = 1.5; }
  }
  /** A finger on a place of the fire. */
  tap(i: number) {
    if (this.over) return; const s = this.spots[i]; if (!s) return;
    if (s.flare > 0) { s.flare--; this.ev.push({ k: 'fan', spot: i, out: s.flare <= 0 }); if (s.flare <= 0) this.money += 50; return; }
    const p = s.piece; if (!p) { s.piece = { id: ++this.n, side: 0, c: [0, 0], air: 0, perfect: 0 }; this.ev.push({ k: 'lay', spot: i }); return; }
    if (p.air > 0) return; const q = p.c[p.side], other = p.c[1 - p.side as 0 | 1], tone = toneOf(q);
    // both sides done (or lost): off the fire
    if (tone === 'burnt' || other >= G.burnt) { s.piece = null; this.ev.push({ k: 'take', spot: i, q: 'raw' }); return; }
    if (q >= G.gold && other >= G.gold) { if (this.block.length >= G.keep) { this.ev.push({ k: 'full' }); return; } const good = q < G.gold + 0.17 ? 'perfect' : q < G.late ? 'good' : 'late'; if (good === 'perfect') { p.perfect++; this.up(); } else if (good === 'late') this.combo = 0; s.piece = null; this.block.push({ q: p.perfect }); this.ev.push({ k: 'take', spot: i, q: good }); return; }
    // the first side: turn it. A side nearly raw goes back up raw, and will have to be done again
    const f = q < G.gold ? 'early' : q < G.gold + 0.17 ? 'perfect' : q < G.late ? 'good' : 'late'; if (f === 'early' && q < G.rare) { this.ev.push({ k: 'flip', spot: i, q: 'early' }); p.air = 0.3; return; }
    if (f === 'perfect') { p.perfect++; this.perfect++; this.up(); } else if (f !== 'good') this.combo = 0; p.side = (1 - p.side) as 0 | 1; p.air = 0.42; this.ev.push({ k: 'flip', spot: i, q: f });
  }
  private up() { this.combo++; this.best = Math.max(this.best, this.combo); }
  /** A finger on the block: the cleaver comes down. */
  chop() { if (this.over) return; const b = this.block[0]; if (!b) { this.ev.push({ k: 'air' }); return; } this.chops++; const done = this.chops >= G.chops; this.ev.push({ k: 'chop', n: this.chops, done }); if (done) { this.chops = 0; this.block.shift(); this.plates.push(b.q); this.give(); } }
  /** What is ready goes to whoever has waited longest. */
  private give() {
    while (this.plates.length) { const c = this.clients.filter((x): x is Client => !!x && x.patience < x.full - 0.7).sort((a, b) => a.patience - b.patience)[0]; if (!c) return; const q = this.plates.shift()!; c.got++; const done = c.got >= c.want, k = Math.max(0, c.patience / c.full);
      const pay = Math.round((1000 + 250 * q) * this.mult() / 50) * 50, tip = done ? Math.round(700 * k * this.mult() / 50) * 50 : 0; this.money += pay + tip; if (done) { this.clients[c.slot] = null; this.served++; } else c.patience = Math.min(c.full, c.patience + 4); this.ev.push({ k: 'serve', client: c.id, slot: c.slot, done, pay, tip }); }
  }
  shoo() { const c = this.cat; if (!c || c.flee > 0) return; const near = c.t > 0.72; c.flee = 0.9; this.money += near ? 300 : 100; this.ev.push({ k: 'shoo', near }); }
}
/** A cook who does the next right thing, `react` seconds late (checks, and the picture behind the poster). */
export function cook(f: Fire, react = 0.35, miss = 0): () => { do: 'tap'; i: number } | { do: 'chop' | 'shoo' } | null {
  let wait = 0, last = 0; return () => { const dt = f.t - last; last = f.t; if ((wait -= dt) > 0) return null; const act = <T>(x: T, w = react) => { wait = w * (0.7 + 0.6 * f.r()); return x; };
    if (f.cat && f.cat.flee <= 0 && f.cat.t > 0.35) return act({ do: 'shoo' }); const fl = f.spots.findIndex(s => s.flare > 0); if (fl >= 0) return act({ do: 'tap', i: fl }, 0.16);
    const late = f.spots.map((s, i) => ({ i, p: s.piece })).filter(x => x.p && x.p.air <= 0 && x.p.c[x.p.side] >= G.gold + (miss ? miss * f.r() : 0)).sort((a, b) => b.p!.c[b.p!.side] - a.p!.c[a.p!.side])[0]; if (late && !(late.p!.c[0] >= G.gold && late.p!.c[1] >= G.gold && f.block.length >= G.keep && late.p!.c[late.p!.side] < G.burnt)) return act({ do: 'tap', i: late.i });
    if (f.block.length) return act({ do: 'chop' }, 0.15); const need = f.clients.reduce((n, c) => n + (c ? c.want - c.got : 0), 1), have = f.block.length + f.plates.length + f.spots.filter(s => s.piece).length; const e = f.spots.findIndex(s => !s.piece); if (e >= 0 && have < Math.min(6, need + 1)) return act({ do: 'tap', i: e }); return null; };
}
