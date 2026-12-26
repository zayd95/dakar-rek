import { REST, T, throwScore, type Fight, type Habit, type Intent, type Man, type V2 } from './rules';

/** How a rival fights. Weights are what he likes to do; `read` how often he answers what he sees; `react` how fast; `learn` how quickly he gets used to you; `wait` between two ideas (s). */
export interface Nature { jab: number; hook: number; heavy: number; grab: number; feint: number; guard: number; press: number; read: number; react: number; learn: number; wait: number; chain: number; patience: number; clinch: { push: number; side: number; bait: number; punch: number; regrip: number; throwAt: number; anchor: number } }

/** The rival's head: it makes the same six wishes as the player's thumbs, no more. */
export class Brain {
  private i: Intent = { ...REST }; private next = 0.8; private plan: 'none' | 'heavy' | 'feint' | 'chain' = 'none'; private pt = 0; private hold = 0; private left = 0; private seen: string = ''; private answer: { at: number; what: 'guard' | 'slip' | 'jab' | 'grab' | 'none' } | null = null;
  private walk = 0; private round = 0; private wt = 0; private pull: V2 = { x: 0, y: 0 }; private pullT = 0; private guardT = 0; private anchorT = 0; bites = 0;
  constructor(private readonly f: Fight, private readonly me: Man, readonly n: Nature) {}
  private freq(h: Habit) { const H = this.f.other(this.me).habit; let s = 0.8; for (const k in H) s += H[k as Habit]; return H[h] / s; }
  /** How likely he is to answer this kind of thing: his eye, plus what you did too often. */
  private knows(h: Habit) { return Math.min(0.93, this.n.read * (0.62 + this.n.learn * 1.5 * this.freq(h)) * (this.me.breath < 15 ? 0.6 : 1)); }
  think(dt: number): Intent {
    const f = this.f, me = this.me, o = f.other(me), i = this.i, r = f.r; i.strike = i.grab = i.slip = i.cock = false; this.pt += dt; this.wt -= dt;
    if (f.phase === 'teeter') { const e = f.tee!; if (e.who === me.id) { const k = 0.35 + 0.6 * this.n.read; i.x = -e.dir.x * k * 1.2; i.y = -e.dir.y * k * 1.2; if (f.pt < 0.28 - 0.12 * this.n.read) i.x = i.y = 0; i.guard = false; } else { i.x = -e.dir.x * 0.6; i.y = e.dir.y * 0.6; } return i; }
    if (f.phase === 'clinch') return this.grapple(dt, o); i.guard = this.guardT > 0; this.guardT -= dt; if (f.phase !== 'stand') { i.x = i.y = 0; return i; }
    // ---- where he stands
    if (this.wt <= 0) { this.wt = 0.5 + r() * 0.9; const want = me.breath < 28 ? 2.5 : 1.25 + (1 - this.n.press) * 0.9 + (r() - 0.5) * 0.5; this.walk = want; this.round = (r() - 0.5) * 1.5; } i.x = Math.max(-1, Math.min(1, (f.dist - this.walk) * 2.2)); i.y = this.round;
    // ---- what he sees: your wind-ups, after his own reaction time
    const see = o.act === 'cock' ? 'heavy' : o.act === 'grab' ? 'grab' : (o.act === 'jab' || o.act === 'hook') ? 'jab' : ''; const key = see ? `${see}${Math.round((f.t - o.t) * 20)}` : '';
    if (key && key !== this.seen) {
      this.seen = key; this.answer = null;
      if (f.dist < 2.1 && r() < this.knows(see as Habit)) { const what = see === 'grab' ? (r() < 0.55 ? 'jab' : r() < 0.7 ? 'slip' : 'grab') : see === 'heavy' ? (r() < 0.6 ? 'slip' : r() < 0.6 ? 'jab' : 'guard') : (r() < 0.75 ? 'guard' : 'slip'); this.answer = { at: f.t + this.n.react * (0.85 + 0.3 * r()), what }; if (see === 'heavy') this.bites++; }
    }
    if (this.answer && f.t >= this.answer.at) { const w = this.answer.what; this.answer = null; if (this.plan === 'none' || me.act === 'free') { this.plan = 'none'; if (w === 'guard') { i.guard = true; this.guardT = 0.35 + r() * 0.3; } else if (w === 'slip') { i.y = r() < 0.5 ? 1 : -1; i.x = 0; i.slip = true; } else if (w === 'jab') i.strike = true; else if (w === 'grab') i.grab = true; return i; } }
    if (me.iron > 1.3 && me.act === 'free' && f.dist < 1.9) { this.guardT = 0; i.guard = false; this.next = f.t + 0.8; if (r() < 0.5) i.grab = true; else { this.plan = 'heavy'; this.hold = 0.34; i.cock = i.strike = true; } return i; }
    // ---- a plan under way
    if (this.plan === 'heavy' || this.plan === 'feint') {
      if (me.act !== 'cock') { this.plan = 'none'; return i; }
      if (this.plan === 'feint' && me.t > this.hold) { i.guard = true; this.plan = 'none'; this.next = f.t + 0.12 + r() * 0.2; this.guardT = 0; return i; }
      // the big one goes on the beat
      if (me.t > this.hold && (f.onBeat(T.heavy.wind) || me.t > this.hold + 0.45)) { this.plan = 'none'; i.strike = false; this.next = f.t + this.n.wait * (0.6 + r()); return i; } i.strike = true; i.x = f.dist > 1.35 ? 1 : 0; return i;
    }
    if (this.plan === 'chain') { if (me.act === 'free' || me.act === 'recover') { if (this.left > 0 && f.dist < 1.6) { if (!me.last.strike) { i.strike = true; this.left--; } } else this.plan = 'none'; } if (me.act === 'hurt' || me.act === 'parried') this.plan = 'none'; return i; }
    if (me.act !== 'free' || f.t < this.next || me.stun > 0) return i;
    // ---- an opening: he takes it
    if ((o.open > 0.15 || o.act === 'gasp' || o.act === 'groggy') && f.dist < 1.9 && r() < 0.35 + this.n.read) { if (f.dist < 1.45) { if (r() < this.n.grab / (this.n.grab + this.n.jab + this.n.hook) || o.act === 'groggy') i.grab = true; else { this.plan = 'chain'; this.left = 2; i.strike = true; } this.next = f.t + 0.3; } else i.x = 1; return i; }
    if (me.breath < 22) { i.guard = r() < 0.5; this.guardT = 0.5; this.next = f.t + 0.5; this.walk = 2.6; return i; }
    if (f.dist > 1.75) { if (r() < dt * 2 * this.n.press) this.walk = 1.2; return i; }
    // ---- an idea of his own: the drum decides when
    if (!f.onBeat(0.02)) return i;
    const N = this.n, guardy = this.freq('guard'), slippy = this.freq('slip'), hitty = this.freq('jab'), L = N.learn, w = { jab: N.jab * (1 - 0.5 * L * guardy), hook: N.hook, heavy: N.heavy * (1 + L * guardy - 0.6 * L * slippy), grab: N.grab * (1 + 2.2 * L * guardy - 0.8 * L * hitty), feint: N.feint * (1 + 2.5 * L * slippy + L * guardy), guard: N.guard * (1 + 1.4 * L * hitty) };
    let s = w.jab + w.hook + w.heavy + w.grab + w.feint + w.guard, u = r() * s; s = 0; const pick = (Object.keys(w) as (keyof typeof w)[]).find(k => (s += w[k]) >= u) ?? 'jab'; this.next = f.t + N.wait * (0.55 + 0.9 * r());
    if (pick === 'guard') { this.guardT = 0.6 + r() * 0.7; i.guard = true; } else if (pick === 'grab') { i.grab = true; } else if (pick === 'heavy' || pick === 'feint') { this.plan = pick; this.hold = pick === 'feint' ? 0.34 : 0.32 + 0.16 * me.tell; i.cock = i.strike = true; } else { this.plan = 'chain'; this.left = pick === 'hook' ? 0 : Math.floor(r() * N.chain); if (pick === 'hook') i.y = r() < 0.5 ? 1 : -1; i.strike = true; } return i;
  }
  private grapple(dt: number, o: Man): Intent {
    const f = this.f, me = this.me, i = this.i, r = f.r, C = this.n.clinch; this.pullT -= dt; this.anchorT -= dt; i.guard = this.anchorT > 0; this.plan = 'none'; this.answer = null;
    // ---- your throw is coming: he sinks, or gives his weight the other way
    if (o.grip === 'throw') { const key = `t${Math.round((f.t - o.gt) * 20)}`; if (key !== this.seen) { this.seen = key; const h: Habit = Math.abs(o.dir.y) > Math.abs(o.dir.x) ? 'side' : o.dir.x > 0 ? 'push' : 'pull'; if (r() < C.anchor * (0.6 + this.n.learn * this.freq(h) * 1.6)) this.anchorT = 0.4; } }
    // ---- his push and pull: he leans on you one way, then takes you the other
    if (this.pullT <= 0) { this.pullT = 0.55 + r() * 0.8; const u = r(); const weak = Math.hypot(o.bal.x, o.bal.y) > 0.3 && r() < 0.12 + 0.85 * this.n.read ? { x: -o.bal.x, y: o.bal.y } : null; if (weak) { const l = Math.hypot(weak.x, weak.y); this.pull = { x: weak.x / l, y: weak.y / l }; } else if (u < C.push) this.pull = { x: 1, y: (r() - 0.5) * 0.6 }; else if (u < C.push + C.side) this.pull = { x: 0.2, y: r() < 0.5 ? 1 : -1 }; else if (u < C.push + C.side + C.bait) this.pull = { x: -1, y: 0 }; else this.pull = r() < 0.6 ? { x: 0.6, y: r() < 0.5 ? 0.8 : -0.8 } : { x: 0, y: 0 }; }
    let mx = this.pull.x, my = this.pull.y; const k = Math.hypot(me.bal.x, me.bal.y); if (k > 0.55 + 0.25 * (1 - this.n.read)) { mx = -me.bal.x / k; my = -me.bal.y / k; } const tired = me.breath < 20 ? 0.35 : 0.86; i.x = mx * tired; i.y = my * tired;
    if (me.grip || me.exposed > 0 || f.pt < 0.55 || f.t < this.next) return i;
    // ---- the throw, where you lean
    let best = -9, dir: V2 = { x: 0, y: 0 }; for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }, { x: 0, y: 0 }]) { const s = throwScore(me, o, d) + (d.x === 0 && d.y === 0 && me.hold < 0.66 ? -1 : 0); if (s > best) { best = s; dir = d; } }
    if (best > C.throwAt + (o.exposed > 0 ? -0.1 : 0) - 0.05 * Math.max(0, f.pt - 2) && me.breath > 18) { i.x = dir.x; i.y = dir.y; i.grab = true; i.guard = false; this.next = f.t + 0.9 + r() * this.n.wait; return i; }
    const u = r(); if (u < dt * 1.5 * C.punch) { i.strike = true; this.next = f.t + 0.3; } else if (u < dt * (1.5 * C.punch + 1.5 * C.regrip) && me.hold < 0.95) { i.slip = true; this.next = f.t + 0.35; } return i;
  }
}
