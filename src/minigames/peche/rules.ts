/**
 * The line, pure: one man, one hand line, and what swims off Soumbédioune. Shadows pass under the surface; the bait is thrown in front of one; it nibbles, it takes, he strikes. Then the two pull:
 * lean against its run and it tires, give line when it goes wild or the line parts, let go when it leaps. The longer the evening, the bigger what passes; at the end, the sailfish.
 * Places are polar from the man: `a` (rad, + to his right), `d` (metres). Time in seconds. A phone, a bot or a second player can drive it (`step`, `cast`, `strike`).
 */
export type Kind = 'yaboy' | 'sompat' | 'thiof' | 'barracuda' | 'espadon';
export const KIND: Record<Kind, { name: string; kg: readonly [number, number]; force: number; speed: number; nib: readonly [number, number] }> = {
  yaboy: { name: 'Yaboy', kg: [1, 3], force: 0.12, speed: 1.7, nib: [0, 1] }, sompat: { name: 'Sompat', kg: [4, 9], force: 0.34, speed: 1.4, nib: [0, 2] }, thiof: { name: 'Thiof', kg: [10, 22], force: 0.58, speed: 1.15, nib: [1, 3] },
  barracuda: { name: 'Barracuda', kg: [18, 34], force: 0.76, speed: 2.3, nib: [0, 1] }, espadon: { name: 'Espadon', kg: [55, 80], force: 1, speed: 2.6, nib: [0, 0] } };
export const L = { time: 90, extra: 20, near: 2.4, far: 19, wide: 0.72, bite: 0.75, perfect: 0.3, giant: 58, par: 170 } as const;
export interface Shade { id: number; kind: Kind; kg: number; a: number; d: number; way: number; turn: number; gone: number }
export type Mode = 'run' | 'rest' | 'wild' | 'leap';
export interface Hooked { kind: Kind; kg: number; a: number; d: number; from: number; st: number; mode: Mode; mt: number; dur: number; run: -1 | 0 | 1; warn: number; perfect: boolean; let: number }
export type Phase = 'aim' | 'fly' | 'soak' | 'bite' | 'fight' | 'land';
export type Ev = { k: 'cast' } | { k: 'splash' } | { k: 'comes'; id: number } | { k: 'nibble' } | { k: 'bite' } | { k: 'hook'; q: 'perfect' | 'good' } | { k: 'early' } | { k: 'missed' } | { k: 'run'; dir: -1 | 1 } | { k: 'rest' } | { k: 'warn' } | { k: 'wild' }
  | { k: 'leap' } | { k: 'bow' } | { k: 'snap' } | { k: 'slip' } | { k: 'land'; kind: Kind; kg: number; q: boolean } | { k: 'giant' } | { k: 'over' };
export interface Pull { hold: boolean; x: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Line {
  /** How far to each side the water is played: narrower on a phone held upright. */ wide: number = L.wide; t = 0; phase: Phase = 'aim'; pt = 0; shades: Shade[] = []; bob = { a: 0, d: 7 }; fish: Hooked | null = null; tension = 0; strain = 0; slack = 0; kg = 0; caught: { kind: Kind; kg: number }[] = []; lost = 0; over = false; best = 0; row = 0; ev: Ev[] = [];
  private ids = 0; private who: Shade | null = null; private nib = 0; private nt = 0; private giant = false; private last: Mode = 'rest';
  constructor(private readonly r: () => number) { for (let i = 0; i < 5; i++) this.spawn(i === 0 ? 'yaboy' : undefined, true); this.shades[0].a = 0.05; this.shades[0].d = 6.5; }
  private span(a: number, b: number) { return a + (b - a) * this.r(); }
  private spawn(kind?: Kind, inside = false) {
    const u = this.t / L.time, x = this.r(), k: Kind = kind ?? (u < 0.2 ? (x < 0.62 ? 'yaboy' : 'sompat') : u < 0.5 ? (x < 0.25 ? 'yaboy' : x < 0.6 ? 'sompat' : x < 0.9 ? 'thiof' : 'barracuda') : x < 0.1 ? 'yaboy' : x < 0.35 ? 'sompat' : x < 0.7 ? 'thiof' : 'barracuda');
    const way = this.r() < 0.5 ? -1 : 1, K = KIND[k]; this.shades.push({ id: this.ids++, kind: k, kg: Math.round(this.span(K.kg[0], K.kg[1])), a: inside ? this.span(-0.8, 0.8) * this.wide : -way * (this.wide + 0.2), d: this.span(4.8, 10.5), way, turn: this.r() * 6, gone: 0 });
  }
  /** Throws the bait to a point of the water. */
  cast(a: number, d: number) { if (this.phase !== 'aim' || this.over) return; this.bob = { a: clamp(a, -this.wide, this.wide), d: clamp(d, 3.6, 13.5) }; this.go('fly'); this.ev.push({ k: 'cast' }); }
  /** A sharp pull: sets the hook if it is there. */
  strike() {
    if (this.phase === 'bite') { const w = this.who!, K = KIND[w.kind], q = this.pt <= L.perfect; this.shades = this.shades.filter(s => s !== w); this.fish = { kind: w.kind, kg: w.kg, a: this.bob.a, d: this.bob.d, from: this.bob.d, st: q ? 0.8 : 1, mode: 'run', mt: 0, dur: 1.2 + 0.5 * K.force, run: this.bob.a > 0 ? 1 : -1, warn: 0, perfect: q, let: 0 }; this.who = null; this.tension = 0.5; this.strain = this.slack = 0; this.last = 'run'; this.go('fight'); this.ev.push({ k: 'hook', q: q ? 'perfect' : 'good' }, { k: 'run', dir: this.fish.run as -1 | 1 }); }
    else if (this.phase === 'soak' && this.pt > 0.25) { const w = this.who; if (w && this.nib >= 0 && this.close(w)) { w.gone = 1; this.ev.push({ k: 'early' }); } this.who = null; this.go('aim'); }
  }
  private go(p: Phase) { this.phase = p; this.pt = 0; }
  private gap(s: Shade) { const x = Math.sin(s.a) * s.d - Math.sin(this.bob.a) * this.bob.d, z = Math.cos(s.a) * s.d - Math.cos(this.bob.a) * this.bob.d; return Math.hypot(x, z); }
  private close(s: Shade) { return this.gap(s) < 0.75; }
  step(dt: number, p: Pull) {
    if (this.over) return; this.t += dt; this.pt += dt;
    if (!this.giant && this.t > L.giant) { this.giant = true; this.spawn('espadon'); const g = this.shades[this.shades.length - 1]; g.d = 9; this.ev.push({ k: 'giant' }); }
    this.swim(dt);
    if (this.phase === 'fly' && this.pt >= 0.62) { this.go('soak'); this.ev.push({ k: 'splash' }); this.who = null; this.nib = -1; }
    else if (this.phase === 'soak') this.soak(dt);
    else if (this.phase === 'bite') { if (this.pt > L.bite) { const w = this.who; if (w) w.gone = 1; this.who = null; this.ev.push({ k: 'missed' }); this.row = 0; this.go('aim'); } }
    else if (this.phase === 'fight') this.fight(dt, p);
    else if (this.phase === 'land' && this.pt > 0.95) { this.fish = null; this.go('aim'); }
    if (this.phase !== 'fight') this.tension += (0 - this.tension) * Math.min(1, dt * 6);
    if (this.t >= L.time && (this.phase !== 'fight' || this.t >= L.time + L.extra) && this.phase !== 'land') { this.over = true; this.ev.push({ k: 'over' }); }
  }
  private swim(dt: number) {
    for (const s of this.shades) {
      const K = KIND[s.kind]; s.turn += dt; if (s === this.who) { const tx = Math.sin(this.bob.a) * this.bob.d, tz = Math.cos(this.bob.a) * this.bob.d, x = Math.sin(s.a) * s.d, z = Math.cos(s.a) * s.d, g = Math.hypot(tx - x, tz - z), v = Math.min(g, dt * K.speed * (g > 1.2 ? 1.9 : 0.9)); if (g > 0.35) { const nx = x + (tx - x) / g * v, nz = z + (tz - z) / g * v; s.way = nx > x ? 1 : -1; s.a = Math.atan2(nx, nz); s.d = Math.hypot(nx, nz); } continue; }
      const v = K.speed * (s.gone ? 3.2 : 0.55); s.a += s.way * v * dt / s.d; s.d += (Math.sin(s.turn * 0.7 + s.id) * 0.35 + (s.gone ? 1.6 : 0)) * dt; s.d = clamp(s.d, 4.2, s.gone ? 15 : 11);
      if (Math.abs(s.a) > this.wide && !s.gone && Math.sign(s.a) === s.way) { if (this.r() < 0.6) s.way = -s.way; else s.gone = 2; }
    }
    const n = this.shades.length; this.shades = this.shades.filter(s => !(s.gone && Math.abs(s.a) > this.wide + 0.4)); void n; while (this.shades.length < 5) this.spawn();
  }
  private soak(dt: number) {
    if (!this.who) { if (this.pt < 0.15) return; const reach = 2.6 + this.pt * 1.6; let b: Shade | null = null, g = reach; for (const s of this.shades) { const e = this.gap(s); if (!s.gone && e < g) { g = e; b = s; } } if (b) { this.who = b; this.ev.push({ k: 'comes', id: b.id }); this.nib = -1; } return; }
    if (this.nib < 0) { if (this.gap(this.who) < 0.45) { const K = KIND[this.who.kind]; this.nib = Math.round(this.span(K.nib[0], K.nib[1])); this.nt = 0.35 + this.r() * 0.4; } return; }
    this.nt -= dt; if (this.nt <= 0) { if (this.nib > 0) { this.nib--; this.nt = 0.4 + this.r() * 0.45; this.ev.push({ k: 'nibble' }); } else { this.go('bite'); this.ev.push({ k: 'bite' }); } }
  }
  private turn(f: Hooked, m: Mode) {
    const F = KIND[f.kind].force; f.mode = m; f.mt = 0; f.warn = 0; f.let = 0; this.last = m; f.dur = m === 'run' ? 1.1 + this.r() * 0.8 + 0.5 * F : m === 'rest' ? 0.7 + this.r() * 0.6 + (1 - f.st) * 0.5 : m === 'wild' ? 0.7 + 0.35 * F : 0.95;
    if (m === 'run') { const d = f.a > 0.45 ? -1 : f.a < -0.45 ? 1 : this.r() < 0.72 && f.run ? -f.run as -1 | 1 : this.r() < 0.5 ? -1 : 1; f.run = d as -1 | 1; this.ev.push({ k: 'run', dir: f.run as -1 | 1 }); } else this.ev.push({ k: m });
  }
  private fight(dt: number, p: Pull) {
    const f = this.fish!, F = KIND[f.kind].force, x = clamp(p.x, -1, 1); f.mt += dt;
    if (f.mt >= f.dur) {
      if (f.mode === 'leap' && f.let > 0.5) { f.st = Math.max(0.12, f.st - 0.2); this.ev.push({ k: 'bow' }); }
      const u = this.r(), wild = F > 0.25 && this.last !== 'wild' && u < 0.24 + 0.2 * F && f.st > 0.2; if (wild && f.warn === 0 && f.mode !== 'leap') { f.warn = 0.55; f.dur = f.mt + 0.55; this.ev.push({ k: 'warn' }); }
      else if (f.warn > 0) this.turn(f, 'wild'); else if (F > 0.25 && this.last !== 'leap' && u > 0.86 - 0.16 * F) this.turn(f, 'leap'); else this.turn(f, this.last === 'rest' || (this.last !== 'run' && u < 0.6) ? 'run' : 'rest');
    }
    const run = f.mode === 'run' ? f.run : 0, along = run ? -run * x : 0, h = p.hold ? 1 : 0;
    const reel = h * 2.3 * (f.mode === 'rest' ? 1.55 : f.mode === 'run' ? 0.5 + 0.85 * Math.max(0, along) : f.mode === 'leap' ? 0.25 : 0) * (1 - 0.5 * F * f.st), out = (f.mode === 'run' ? (0.35 + 1.5 * F) * f.st * (1 - 0.6 * Math.max(0, along) * h) : f.mode === 'wild' ? 1.4 + 3.4 * F : f.mode === 'leap' ? 0.5 : 0.1) * (h ? 1 : 1.2);
    f.d += (out - reel) * dt; f.a += (run * 0.26 * (0.4 + 0.6 * f.st) * (1 - 0.55 * Math.max(0, along) * h) + h * x * 0.1) * dt; if (Math.abs(f.a) > this.wide) { f.a = Math.sign(f.a) * this.wide; if (f.mode === 'run' && f.run === Math.sign(f.a)) f.mt = Math.max(f.mt, f.dur - 0.05); }
    // what the line feels: the wrong side is dear, a wild fish is dearer
    const want = h ? (f.mode === 'rest' ? 0.4 : f.mode === 'run' ? 0.6 + 0.2 * F - 0.18 * Math.max(0, along) + 0.34 * F * Math.max(0, -along) : f.mode === 'wild' ? 1.25 + 0.3 * F : 0.95 + 0.25 * F) : f.mode === 'wild' ? 0.42 : 0.1; this.tension += (want - this.tension) * Math.min(1, dt * (want > this.tension ? 6.5 : 9));
    if (h) f.st = Math.max(0.1, f.st - dt * (0.05 + 0.17 * Math.max(0, along) + (f.mode === 'rest' ? 0.07 : 0)) / (0.45 + 1.35 * F)); if (f.mode === 'leap' && !h) f.let += dt / f.dur;
    this.strain = clamp(this.strain + dt * (this.tension > 0.97 ? 2.3 * (this.tension - 0.62) / 0.4 : -0.9), 0, 1); if (this.strain >= 1 || f.d > L.far + 3) { this.lose('snap'); return; }
    this.slack = clamp(this.slack + dt * (this.tension < 0.22 && f.mode !== 'wild' && f.mode !== 'leap' ? 0.62 : -1.4), 0, 1); if (this.slack >= 1) { this.lose('slip'); return; }
    if (f.d <= L.near) { this.kg += f.kg; this.row++; this.best = Math.max(this.best, f.kg); this.caught.push({ kind: f.kind, kg: f.kg }); this.ev.push({ k: 'land', kind: f.kind, kg: f.kg, q: f.perfect }); this.go('land'); }
  }
  private lose(k: 'snap' | 'slip') { this.lost++; this.row = 0; this.fish = null; this.strain = this.slack = 0; this.ev.push({ k }); this.go('aim'); }
  get left() { return Math.max(0, L.time - this.t); }
  get score() { return clamp(this.kg / L.par, 0, 1); }
}
/** Someone who can fish, for the tests and the demo: `eye` seconds to react, `err` how often he pulls the wrong way. */
export function fisher(l: Line, r: () => number, eye = 0.24, err = 0.08) {
  let mode = '', mt = 0, bad = false, wait = 0.4;
  return (dt: number): Pull => {
    const f = l.fish; if (l.phase === 'aim') { wait -= dt; if (wait <= 0) { wait = 0.5 + r() * 0.4; const c = l.shades.filter(s => !s.gone && Math.abs(s.a) < l.wide * 0.85 && s.d > 4.5).sort((a, b) => KIND[b.kind].force - KIND[a.kind].force)[0]; if (c) l.cast(c.a + c.way * 0.09, c.d); } return { hold: false, x: 0 }; }
    if (l.phase === 'bite') { if (l.pt > eye) l.strike(); return { hold: true, x: 0 }; } if (!f || l.phase !== 'fight') return { hold: false, x: 0 };
    const m = `${f.mode}${f.run}${f.warn > 0 ? 'w' : ''}`; if (m !== mode) { mode = m; mt = 0; bad = r() < err; } mt += dt; const seen = mt > eye; if (f.warn > 0 || f.mode === 'wild') return { hold: !seen !== bad ? true : false, x: 0 }; if (f.mode === 'leap') return { hold: !seen || bad, x: 0 };
    return { hold: true, x: f.mode === 'run' ? (seen ? (bad ? f.run : -f.run) : 0) : 0 };
  };
}
