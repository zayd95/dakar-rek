/**
 * Làmb, the fight itself (docs/minigames/LAMB.md): pure, stepped, seeded; tests/lambPit.test.ts. Two men obey the same rules; the rival's head is in brain.ts.
 *
 * STANDING. A strike beats a grab, a grab beats a guard, a guard beats a strike. Everything has a wind-up that shows, a cost in breath, and a price when it misses. A slip or a
 * guard raised at the last instant opens the other man. A blow that is being cocked can be let go of (the feint).
 * THE CLINCH. Each man's weight is a point that moves in a circle: his own push carries it, the other's force carries it, and it comes back by itself only if he lets it. A throw takes a
 * man where he already leans: with his weight it goes, against it it costs. « Projette-le là où il penche. »
 * THE FALL decides. Blows never end a bout: they shut an eye, empty the lungs, spoil a leg, and make the fall come.
 */
export type Side = 1 | -1;
export interface V2 { x: number; y: number }
export type Act = 'free' | 'jab' | 'hook' | 'cock' | 'heavy' | 'grab' | 'slip' | 'recover' | 'hurt' | 'groggy' | 'gasp' | 'parried';
export type Grip = 'body' | 'throw' | 'regrip' | null;
export type ThrowId = 'croc' | 'ramene' | 'hanche' | 'balai' | 'souleve';
/** What a man asks for this step. `x`: toward him (+) or away; `y`: round him (+ the player's left on the screen's depth). */
export interface Intent { x: number; y: number; strike: boolean; guard: boolean; grab: boolean; slip: boolean; /** Cocks the big one straight away (a rival's; the player's comes from holding the button). */ cock?: boolean }
export const REST: Intent = { x: 0, y: 0, strike: false, guard: false, grab: false, slip: false };

export interface Man {
  /** What he started with (a champion has more than a hundred). */ vit0: number;
  id: 0 | 1; vit: number; breath: number; guard: number;
  /** The clinch: how good his hold is (0 neck, .5 arm and neck, 1 the belt), and where his weight is: x toward the other man, y to the side; the circle's edge is 1. */
  hold: number; bal: V2; bv: V2;
  act: Act; t: number; dur: number; hand: Side; power: number; hit: boolean; chain: number; queued: number; slipTo: V2;
  guarding: boolean; guardT: number; open: number; stun: number; idle: number;
  grip: Grip; gt: number; gdur: number; dir: V2; anchor: boolean; anchorT: number; exposed: number;
  /** Wounds, 0–1. An eye that closes hides one side; ribs shorten the breath; a leg weakens the footing. */
  eye: Record<'L' | 'R', number>; ribs: number; leg: number;
  points: number; heat: number; fire: number; down: number; str: number; tell: number; speed: number; charm: Charm | null; charmOn: number; saves: number;
  /** Blows taken lately; past four he sets his teeth (`iron`, s): they still hurt, they no longer stop him. */ took: number; iron: number;
  /** Counted for his own rival's memory: what he does, newest weigh most. */
  habit: Record<Habit, number>; last: Intent;
}
export type Habit = 'jab' | 'heavy' | 'grab' | 'guard' | 'slip' | 'feint' | 'push' | 'pull' | 'side';
/** Earned before the bout, used once: the breath back, roots for one fall that should have been, or the time to see. */
export type Charm = 'souffle' | 'racine' | 'oeil';
export type Phase = 'walk' | 'stand' | 'clinch' | 'teeter' | 'fall' | 'break' | 'over';
export type Ev =
  | { k: 'swing'; by: 0 | 1; act: 'jab' | 'hook' | 'heavy'; hand: Side }
  | { k: 'hit'; by: 0 | 1; act: 'jab' | 'hook' | 'heavy' | 'body'; hand: Side; dmg: number; counter: boolean; beat: boolean; cut: boolean; where: 'L' | 'R' | 'ribs' }
  | { k: 'block'; by: 0 | 1; act: 'jab' | 'hook' | 'heavy'; broke: boolean } | { k: 'parry'; by: 0 | 1 } | { k: 'miss'; by: 0 | 1; act: string; close: boolean } | { k: 'slipped'; by: 0 | 1; perfect: boolean }
  | { k: 'feint'; by: 0 | 1 } | { k: 'cock'; by: 0 | 1 } | { k: 'reach'; by: 0 | 1 } | { k: 'stuffed'; by: 0 | 1 } | { k: 'clinch'; by: 0 | 1 | null } | { k: 'groggy'; who: 0 | 1 } | { k: 'gasp'; who: 0 | 1 }
  | { k: 'regrip'; by: 0 | 1; level: number } | { k: 'try'; by: 0 | 1; id: ThrowId; dir: V2 } | { k: 'near'; by: 0 | 1; id: ThrowId; s: number } | { k: 'countered'; by: 0 | 1; id: ThrowId }
  | { k: 'teeter'; who: 0 | 1; id: ThrowId; dir: V2 } | { k: 'saved'; who: 0 | 1; charm: boolean } | { k: 'fall'; who: 0 | 1; id: ThrowId; dir: V2 } | { k: 'break'; why: 'long' | 'out' } | { k: 'fire'; who: 0 | 1 } | { k: 'charm'; who: 0 | 1; id: Charm }
  | { k: 'wall'; who: 0 | 1 } | { k: 'iron'; who: 0 | 1 } | { k: 'time'; winner: 0 | 1 | null };

export const T = {
  jab: { wind: 0.13, rec: 0.17, dmg: 4.2, cost: 5, reach: 1.42 }, hook: { wind: 0.2, rec: 0.34, dmg: 8, cost: 8, reach: 1.38 },
  heavy: { cock: 0.3, full: 0.85, wind: 0.11, rec: 0.5, dmg: 13, more: 9, cost: 14, reach: 1.55 }, grab: { wind: 0.28, rec: 0.55, cost: 10, reach: 1.5 }, slip: { dur: 0.36, safe: [0.02, 0.27] as const, cost: 8 },
  parry: 0.17, perfect: 0.15, gap: 1.18, near: 0.92, far: 3.4, clinch: 0.61, ring: 5.2, bout: 100, walk: 1.75, body: { wind: 0.15, rec: 0.28, dmg: 3, cost: 6 }, throwWind: 0.26, throwCost: 13, regrip: 0.36, regripCost: 5, stall: 4.4, hold: 7.5, teeter: 0.72,
} as const;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), len = (v: V2) => Math.hypot(v.x, v.y);
export const man = (id: 0 | 1, o: Partial<Man> = {}): Man => ({ id, vit0: o.vit ?? 100, vit: 100, breath: 100, guard: 100, hold: 0.2, bal: { x: 0, y: 0 }, bv: { x: 0, y: 0 }, act: 'free', t: 0, dur: 0, hand: 1, power: 0, hit: false, chain: 0, queued: 0, slipTo: { x: 0, y: 0 }, guarding: false, guardT: 9, open: 0, stun: 0, idle: 0,
  grip: null, gt: 0, gdur: 0, dir: { x: 0, y: 0 }, anchor: false, anchorT: 9, exposed: 0, eye: { L: 0, R: 0 }, ribs: 0, leg: 0, points: 0, heat: 0, fire: 0, down: 0, str: 1, tell: 1, speed: 1, charm: null, charmOn: 0, saves: 0, took: 0, iron: 0,
  habit: { jab: 0, heavy: 0, grab: 0, guard: 0, slip: 0, feint: 0, push: 0, pull: 0, side: 0 }, last: { ...REST }, ...o });
export function rng(seed: number) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Which throw a direction asks for, seen from the thrower: ahead he is hooked over backward, back he is snapped down forward, to a side over the hip or swept. */
export function throwOf(dir: V2, hold: number): ThrowId { const l = len(dir); if (l < 0.35) return hold >= 0.66 ? 'souleve' : 'croc'; if (Math.abs(dir.y) > Math.abs(dir.x)) return hold >= 0.4 ? 'hanche' : 'balai'; return dir.x > 0 ? 'croc' : 'ramene'; }
/** A fresh man does not fall: blows and lost breath are what makes him light (1 whole … 0 worn out). */
export const fresh = (d: Man) => clamp(0.62 * d.vit / d.vit0 + 0.38 * d.breath / 100);
/** How well a throw would go (≥ .55 he falls, ≥ .3 he staggers): his weight that way, the hold, the thrower's breath, the footing he has left. */
export function throwScore(a: Man, d: Man, dir: V2, late = 0): number {
  const l = len(dir) || 1, free = len(dir) < 0.35, u = { x: dir.x / l, y: dir.y / l };
  // the thrower's ahead is the other man's back: his weight is written from himself
  const lean = free ? len(d.bal) * 0.55 : -d.bal.x * u.x + d.bal.y * u.y, s = lean * 0.72 + a.hold * 0.3 + (a.breath - 50) * 0.0016 + (a.str - d.str) * 0.35 + d.leg * 0.16 + (d.exposed > 0 ? 0.2 : 0) + (a.fire > 0 ? 0.12 : 0) + (d.act === 'groggy' ? 0.3 : 0) - 0.34 * fresh(d);
  return s + late - (d.anchor ? 0.26 + (d.anchorT < 0.28 ? 0.16 : 0) : 0) - (free ? 0.04 : 0);
}

export class Fight {
  readonly m: [Man, Man]; phase: Phase = 'walk'; clock: number = T.bout; t = 0; pt = 0; dist = 3; ang = 0; cx = 0; cz = 0; readonly ev: Ev[] = [];
  bpm = 100; beat = 0; winner: 0 | 1 | null = null; how: ThrowId | 'time' | null = null; tee: { who: 0 | 1; id: ThrowId; dir: V2; need: number; got: number } | null = null; slowEye = 0;
  readonly r: () => number;
  constructor(a: Partial<Man>, b: Partial<Man>, seed = 1) { this.m = [man(0, a), man(1, b)]; this.r = rng(seed); }
  other(m: Man): Man { return this.m[1 - m.id as 0 | 1]; }
  /** Seconds to the nearest beat, and whether now is on it (the drum gives a hair more force and warms the crowd). */
  onBeat(at = 0) { const f = (this.beat + at * this.bpm / 60) % 1; return Math.min(f, 1 - f) * 60 / this.bpm < 0.085; }
  private e(ev: Ev) { this.ev.push(ev); }
  private note(m: Man, h: Habit) { for (const k in m.habit) m.habit[k as Habit] *= 0.86; m.habit[h] += 1; }
  private warm(m: Man, n: number) { if (m.fire > 0) return; m.heat = clamp(m.heat + n, 0, 100); if (m.heat >= 100) { m.fire = 7; m.heat = 0; m.breath = Math.min(this.cap(m), m.breath + 30); this.e({ k: 'fire', who: m.id }); } }
  /** The later it is, the lighter everyone gets: a bout wants to end on the sand, not on the clock. */
  get late() { return 0.2 * clamp(1 - this.clock / (T.bout * 0.6)); }
  cap(m: Man) { return 100 - 38 * m.ribs; }
  private spend(m: Man, n: number) { m.breath -= n * (m.fire > 0 ? 0.55 : 1); m.idle = 0; if (m.breath <= 0) { m.breath = 0; if (this.phase === 'stand' && m.act !== 'groggy') { this.set(m, 'gasp', 1.15); m.queued = 0; this.e({ k: 'gasp', who: m.id }); } } }
  private set(m: Man, act: Act, dur: number) { m.act = act; m.t = 0; m.dur = dur; m.hit = false; }
  begin() { this.phase = 'stand'; this.pt = 0; }

  useCharm(id: 0 | 1) {
    const m = this.m[id]; if (!m.charm || m.charm === 'racine' || (this.phase !== 'stand' && this.phase !== 'clinch')) return false; const c = m.charm; m.charm = null; this.e({ k: 'charm', who: id, id: c });
    if (c === 'souffle') { m.breath = this.cap(m); m.guard = 100; if (m.act === 'gasp') this.set(m, 'free', 0); } else { this.slowEye = 4.5; m.charmOn = 4.5; } return true;
  }

  step(dt: number, ia: Intent, ib: Intent) {
    this.t += dt; this.pt += dt; this.beat += dt * this.bpm / 60; if (this.slowEye > 0) this.slowEye -= dt;
    const I = [ia, ib] as const;
    if (this.phase === 'stand' || this.phase === 'clinch') { this.clock -= dt; if (this.clock <= 0) { this.time(); return; } }
    for (const m of this.m) { m.t += dt; m.guardT += dt; m.anchorT += dt; m.open = Math.max(0, m.open - dt); m.stun = Math.max(0, m.stun - dt); m.exposed = Math.max(0, m.exposed - dt); m.idle += dt; m.fire = Math.max(0, m.fire - dt); m.charmOn = Math.max(0, m.charmOn - dt); m.heat = Math.max(0, m.heat - dt * 0.8); }
    if (this.phase === 'stand') { this.stand(dt, I); } else if (this.phase === 'clinch') { this.clinch(dt, I); } else if (this.phase === 'teeter') this.teeter(dt, I); else if (this.phase === 'break') { this.dist += (2.3 - this.dist) * Math.min(1, dt * 4); if (this.pt > 0.9) this.begin(); }
    for (let i = 0; i < 2; i++) this.m[i].last = { ...I[i] };
  }

  // ------------------------------------------------------------------ standing
  private stand(dt: number, I: readonly [Intent, Intent]) {
    let go = 0, round = 0;
    for (const m of this.m) {
      const i = I[m.id], L = m.last, o = this.other(m), press = { strike: i.strike && !L.strike, guard: i.guard && !L.guard, grab: i.grab && !L.grab, slip: i.slip && !L.slip };
      const tired = m.breath < 25 ? 0.8 : 1, walk = T.walk * m.speed * tired * (1 - 0.25 * m.leg) * (m.guarding ? 0.5 : 1);
      if (m.act === 'free' || m.act === 'cock') { const k = m.act === 'cock' ? 0.45 : 1; go += clamp(i.x, -1, 1) * walk * k; round += clamp(i.y, -1, 1) * walk * 0.75 * k * (m.id === 0 ? 1 : -1); }
      // ---- guard: held; raised at the last instant it parries
      const could = m.act === 'free' || m.act === 'cock' || (m.act === 'recover' && m.t > m.dur * 0.6);
      if (press.guard && m.act === 'cock') { this.set(m, 'free', 0); m.guardT = 9; this.note(m, 'feint'); this.e({ k: 'feint', by: m.id }); this.spend(m, 3); }
      const g = i.guard && could && m.act !== 'cock' && m.stun <= 0 && m.guard > 0; if (g && !m.guarding) { m.guardT = 0; this.note(m, 'guard'); } m.guarding = g;
      m.guard = clamp(m.guard + dt * (m.guarding ? (m.guardT > 1.2 ? -13 : 0) : 15), 0, 100); if (m.guarding && m.guard <= 0) { m.guarding = false; m.guard = 25; }
      m.took = Math.max(0, m.took - dt * 1.1); m.iron = Math.max(0, m.iron - dt);
      if (m.idle > 0.45 && m.act !== 'groggy') m.breath = clamp(m.breath + dt * (m.act === 'gasp' ? 26 : m.guarding ? 9 : 17) * (m.fire > 0 ? 1.8 : 1), 0, this.cap(m));
      // ---- acts under way
      switch (m.act) {
        case 'free':
          if (m.stun > 0) break;
          if (press.slip) { this.spend(m, T.slip.cost); if ((m.act as Act) === 'gasp') break; const away = Math.abs(i.y) < 0.35; m.slipTo = away && i.x < -0.4 ? { x: -1, y: 0 } : { x: 0, y: (Math.abs(i.y) > 0.2 ? Math.sign(i.y) : (this.r() < 0.5 ? 1 : -1)) }; this.set(m, 'slip', T.slip.dur); this.note(m, 'slip'); break; }
          if (press.grab) { this.reach(m); break; }
          if (i.cock) { this.set(m, 'cock', 9); m.hand = this.r() < 0.6 ? 1 : -1; m.power = 0; this.e({ k: 'cock', by: m.id }); break; }
          if (press.strike) { this.swing(m, i); break; }
          break;
        case 'jab': case 'hook': case 'heavy': {
          if (press.strike && m.act !== 'heavy') m.queued = this.t; if (!m.hit && m.t >= m.dur) this.land(m, o); if (m.hit && m.t >= m.dur + 0.04) { const a = m.act, spec = T[a]; const n = m.chain; this.set(m, 'recover', spec.rec * (m.power < 0 ? 1.5 : 1)); m.power = 0; if (a !== 'jab' || n >= 3) m.chain = 0; } break;
        }
        case 'cock':
          m.power = clamp((m.t - T.heavy.cock) / (T.heavy.full - T.heavy.cock)); if (press.slip) { this.set(m, 'free', 0); break; }
          if (!i.strike && m.t >= T.heavy.cock * 0.55 || m.t > 1.5) { this.set(m, 'heavy', T.heavy.wind); this.note(m, 'heavy'); this.spend(m, T.heavy.cost); if ((m.act as Act) === 'heavy') this.e({ k: 'swing', by: m.id, act: 'heavy', hand: m.hand }); } break;
        case 'grab': if (!m.hit && m.t >= m.dur) this.seize(m, o); break;
        case 'recover':
          if (press.strike) m.queued = this.t; if (m.t > 0.07 && this.t - m.queued < 0.22 && m.chain > 0 && m.chain < 3) { m.queued = -9; this.swing(m, i, true); break; }
          if (m.t >= m.dur) { this.set(m, 'free', 0); m.chain = 0; if (i.strike && m.id === 0) { /* a held button cocks the next one */ } } break;
        case 'slip': if (m.t >= m.dur) this.set(m, 'free', 0); break;
        case 'hurt': case 'parried': case 'gasp': if (m.t >= m.dur) this.set(m, 'free', 0); break;
        case 'groggy': if (m.t >= m.dur) { this.set(m, 'free', 0); m.vit = Math.max(m.vit, 34); m.breath = Math.max(m.breath, 45); } break;
      }
      // a strike still held past the jab: he cocks the big one
      if (m.act === 'recover' && i.strike && m.t > 0.05 && L.strike && this.t - m.queued > 0.2 && m.breath > T.heavy.cost) { this.set(m, 'cock', 9); m.hand = 1; m.power = 0; this.e({ k: 'cock', by: m.id }); }
      if (m.act === 'grab') go += 2.6; if (m.act === 'heavy') go += 1.9; else if (m.act === 'jab' || m.act === 'hook') go += 0.8; if (m.act === 'slip' && m.t < 0.25) { go -= m.slipTo.x < 0 ? 4.2 : 0.3; round += m.slipTo.y * 2.9 * (m.id === 0 ? 1 : -1); } if (m.act === 'hurt') go -= (0.35 + m.power) * 3.4 * Math.max(0, 1 - m.t / 0.25);
    }
    this.dist = clamp(this.dist - go * dt, T.near, T.far); this.ang += round * dt / Math.max(1, this.dist); this.keepIn(dt); this.circle(dt);
  }
  /** The ring: the pair drifts back when one man comes near the sandbags. */
  private keepIn(dt: number) { const r = Math.hypot(this.cx, this.cz); if (r > 0.01) { const k = dt * (r > 2.4 ? 1.4 : 0.25); this.cx -= this.cx * k; this.cz -= this.cz * k; } }
  private swing(m: Man, i: Intent, chained = false) {
    m.chain = chained ? m.chain + 1 : 1; const hook = m.chain === 3 || Math.abs(i.y) > 0.6, act = hook ? 'hook' as const : 'jab' as const, s = T[act];
    if (hook) { m.hand = m.chain === 3 ? (-m.hand as Side) : (i.y > 0 ? 1 : -1); } else m.hand = chained ? (-m.hand as Side) : -1; const n = m.chain; this.set(m, act, s.wind * m.tell); m.chain = n; this.note(m, 'jab'); this.spend(m, s.cost); if ((m.act as Act) === act) this.e({ k: 'swing', by: m.id, act, hand: m.hand });
  }
  /** The rival cocks and lets go by his own clock (brain.ts): same act, same rules, a longer wind-up. */
  reach(m: Man) { this.set(m, 'grab', T.grab.wind * m.tell); m.chain = 0; this.note(m, 'grab'); this.spend(m, T.grab.cost); if (m.act === 'grab') this.e({ k: 'reach', by: m.id }); }
  private safe(o: Man) { return o.act === 'slip' && o.t >= T.slip.safe[0] && o.t <= T.slip.safe[1]; }
  private land(m: Man, o: Man) {
    m.hit = true; const act = m.act as 'jab' | 'hook' | 'heavy', s = T[act], beat = this.onBeat();
    if (this.dist > s.reach) { m.power = -1; if (act !== 'jab') m.open = Math.max(m.open, 0.35); this.e({ k: 'miss', by: m.id, act, close: this.dist < s.reach + 0.35 }); return; }
    if (this.safe(o) && !(act === 'hook' && o.slipTo.y === -m.hand * 0)) { const perfect = o.t < T.perfect; m.power = -1; m.open = Math.max(m.open, act === 'heavy' ? 0.95 : 0.55); this.warm(o, perfect ? 16 : 9); o.breath = Math.min(this.cap(o), o.breath + (perfect ? 10 : 4)); if (perfect) this.set(o, 'free', 0); this.e({ k: 'slipped', by: o.id, perfect }); return; }
    if (o.guarding && o.guardT <= T.parry) { this.set(m, 'parried', act === 'heavy' ? 0.85 : 0.55); m.open = m.dur; o.guard = Math.min(100, o.guard + 18); o.breath = Math.min(this.cap(o), o.breath + 12); this.warm(o, 18); o.points++; this.e({ k: 'parry', by: o.id }); return; }
    // the shut eye does not see what comes from its side: a guard there leaks
    const face: 'L' | 'R' = m.hand > 0 ? 'L' : 'R', blind = o.eye[face], counter = o.open > 0 || o.act === 'cock' || o.act === 'grab' || o.act === 'heavy';
    let d = act === 'heavy' ? s.dmg + T.heavy.more * Math.max(0, m.power) : s.dmg; d *= m.str * (beat ? 1.15 : 1) * (counter ? 1.45 : 1) * (m.fire > 0 ? 1.25 : 1) * (m.breath < 12 ? 0.75 : 1);
    if (o.guarding) { const leak = 0.14 + 0.45 * blind; o.guard -= d * (act === 'heavy' ? 4.2 : 1.7); this.hurt(o, d * leak, face, m, 0.4); const broke = o.guard <= 0; if (broke) { o.guard = 45; o.guarding = false; this.set(o, 'hurt', 0.9); o.open = 0.9; o.power = 0.8; } o.breath = Math.max(0, o.breath - d * 0.35); this.e({ k: 'block', by: m.id, act, broke }); this.warm(m, broke ? 10 : 2); return; }
    const stuffed = o.act === 'grab'; const cut = this.hurt(o, d * (1 + 0.25 * blind), face, m, 1); m.points += act === 'jab' ? 1 : 2; this.warm(m, (beat ? 7 : 3) + d * 0.35 + (counter ? 5 : 0));
    o.took++; if (o.took > 3.4 && o.iron <= 0) { o.iron = 1.6; o.took = 0; this.e({ k: 'iron', who: o.id }); }
    // teeth set, or a big one nearly gone: a light blow does not stop him
    const holds = o.iron > 0 && act !== 'heavy' || (o.act === 'cock' && o.t > 0.42 && act === 'jab');
    if (o.act !== 'groggy' && !holds) { this.set(o, 'hurt', act === 'heavy' ? 0.62 : act === 'hook' ? 0.36 : 0.2); o.power = act === 'heavy' ? 1 : act === 'hook' ? 0.6 : 0.25; o.chain = 0; } if (stuffed) this.e({ k: 'stuffed', by: m.id });
    this.e({ k: 'hit', by: m.id, act, hand: m.hand, dmg: d, counter, beat, cut, where: face });
    if (o.vit <= 0) { this.set(o, 'groggy', 2.6); o.vit = 0; this.e({ k: 'groggy', who: o.id }); }
  }
  private hurt(o: Man, d: number, where: 'L' | 'R' | 'ribs', by: Man, k: number): boolean {
    o.vit = Math.max(0, o.vit - d); o.breath = Math.max(0, o.breath - d * 0.4 * k); void by; if (where === 'ribs') { o.ribs = clamp(o.ribs + d * 0.012); return false; }
    const was = o.eye[where]; o.eye[where] = clamp(was + d * 0.0125 * k); return was < 0.34 && o.eye[where] >= 0.34;
  }
  private seize(m: Man, o: Man) {
    m.hit = true;
    if (this.dist > T.grab.reach || this.safe(o)) { const s = this.safe(o); this.set(m, 'recover', T.grab.rec); m.open = 0.7; if (s) { const perfect = o.t < T.perfect; this.warm(o, perfect ? 16 : 10); if (perfect) this.set(o, 'free', 0); this.e({ k: 'slipped', by: o.id, perfect }); } else this.e({ k: 'miss', by: m.id, act: 'grab', close: this.dist < T.grab.reach + 0.4 }); return; }
    const both = o.act === 'grab'; this.enter(both ? null : m, o.open > 0 || o.act === 'groggy' || o.guarding ? 0.52 : 0.38);
  }
  enter(by: Man | null, hold = 0.38) {
    this.phase = 'clinch'; this.pt = 0; for (const m of this.m) { const mine = !by || by === m; m.hold = by ? (mine ? hold : 0.16) : 0.3; m.bal = { x: 0, y: 0 }; m.bv = { x: 0, y: 0 }; m.grip = null; m.gt = 0; m.anchor = m.guarding = false; m.exposed = 0; if (m.act !== 'groggy') this.set(m, 'free', 0); m.chain = 0; }
    if (by) { const o = this.other(by); o.bal.x = -0.28 - (o.act === 'groggy' ? 0.35 : 0) - (o.open > 0 ? 0.15 : 0); by.points++; } this.e({ k: 'clinch', by: by?.id ?? null });
  }

  // ------------------------------------------------------------------ the clinch
  private clinch(dt: number, I: readonly [Intent, Intent]) {
    this.dist += (T.clinch - this.dist) * Math.min(1, dt * 9); let drive = 0, turn = 0;
    const F = this.m.map((m, n) => { const i = I[n], l = Math.max(1, Math.hypot(i.x, i.y)), k = m.act === 'groggy' ? 0 : m.anchor ? 0.25 : 1; return { x: i.x / l * k, y: i.y / l * k }; });
    for (const m of this.m) {
      const i = I[m.id], L = m.last, o = this.other(m), f = F[m.id], g = F[o.id], groggy = m.act === 'groggy'; if (groggy && m.t > m.dur) { this.set(m, 'free', 0); m.vit = Math.max(m.vit, 34); m.breath = Math.max(m.breath, 45); }
      const force = (p: Man) => p.str * (0.62 + 0.38 * p.breath / 100) * (0.8 + 0.5 * p.hold) * (p.fire > 0 ? 1.25 : 1);
      // the point: the other man's push carries it back, his pull forward, his side to the side; my own weight goes where I push; and it comes home when I let it
      const own = 0.95, his = 1.12 * force(o), home = (m.anchor ? 3.4 : Math.hypot(f.x, f.y) < 0.2 ? 2.0 : 0.85) * (m.breath < 12 ? 0.6 : 1) * (1 - 0.3 * m.leg), ax = own * f.x - his * g.x, ay = own * f.y + his * g.y * -1 * -1;
      // (y is one world side for both men: his push to a side carries me that way too)
      m.bv.x += ((ax - home * m.bal.x) * 1.0 - m.bv.x) * Math.min(1, dt * 7); m.bv.y += ((ay - home * m.bal.y) * 1.0 - m.bv.y) * Math.min(1, dt * 7);
      m.bal.x += m.bv.x * dt; m.bal.y += m.bv.y * dt; const r = len(m.bal); if (r > 1) { m.bal.x /= r; m.bal.y /= r; }
      if (Math.abs(f.x) + Math.abs(f.y) > 0.3) { m.breath = Math.max(0, m.breath - dt * 3.2 * Math.hypot(f.x, f.y)); if (m.t > 0.5) { m.t = 0; this.note(m, Math.abs(f.y) > Math.abs(f.x) ? 'side' : f.x > 0 ? 'push' : 'pull'); } } else m.breath = clamp(m.breath + dt * (m.anchor ? 5 : 8), 0, this.cap(m));
      drive += f.x * force(m) * (m.id === 0 ? 1 : -1); turn += f.y * force(m);
      // ---- anchor: sunk on his legs
      const was = m.anchor; m.anchor = i.guard && !m.grip && !groggy && m.breath > 3; if (m.anchor) { if (!was) m.anchorT = 0; m.breath -= dt * 6; if (i.x < -0.6 && m.anchorT > 0.5 && m.hold >= o.hold - 0.1 && len(m.bal) < 0.5) { this.split('long', m); return; } }
      // ---- the acts
      if (m.grip) { m.gt += dt; if (m.gt >= m.gdur) { this.gripDone(m, o); if (this.phase !== 'clinch') return; } continue; }
      if (groggy || m.exposed > 0.34) continue;
      if (i.grab && !L.grab && m.breath > 4) { const d = { x: i.x, y: i.y }, l = len(d); m.dir = l < 0.35 ? { x: 0, y: 0 } : { x: d.x / l, y: d.y / l }; m.grip = 'throw'; m.gt = 0; m.gdur = T.throwWind * m.tell; this.e({ k: 'try', by: m.id, id: throwOf(m.dir, m.hold), dir: m.dir }); }
      else if (i.strike && !L.strike) { m.grip = 'body'; m.gt = 0; m.gdur = T.body.wind * (0.6 + 0.4 * m.tell); m.hand = -m.hand as Side; m.hit = false; }
      else if (i.slip && !L.slip) { m.grip = 'regrip'; m.gt = 0; m.gdur = T.regrip * (0.7 + 0.3 * m.tell); }
    }
    this.ang += -turn * 0.95 * dt; const c = Math.cos(this.ang), s = Math.sin(this.ang), v = drive * 1.9; this.cx += c * v * dt; this.cz += s * v * dt;
    this.circle(dt);
    // backed onto the sandbags: no more ground to give
    const r = Math.hypot(this.cx, this.cz); if (r > T.ring - 1.2) { const out = (this.cx * c + this.cz * s) / r, k = (T.ring - 1.2) / r; this.cx *= k; this.cz *= k; const back = out > 0.35 ? this.m[1] : out < -0.35 ? this.m[0] : null; if (back && Math.abs(v) > 0.2) { back.bal.x = Math.max(-1, back.bal.x - dt * 0.9); if (back.down <= 0) { back.down = 2; this.e({ k: 'wall', who: back.id }); } } } for (const m of this.m) m.down = Math.max(0, m.down - dt);
    if (!this.m[0].grip && !this.m[1].grip && (this.pt > T.hold || (this.pt > T.stall && len(this.m[0].bal) < 0.6 && len(this.m[1].bal) < 0.6))) this.split('long', null);
  }
  /** Near the edge they turn round each other until the open sand is on the side they are seen from (the camera never has to stand in the crowd). */
  private circle(dt: number) { const r = Math.hypot(this.cx, this.cz); if (r < 1.1) return; const to = Math.atan2(this.cx, -this.cz); let d = to - this.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); const w = Math.min(1.5, (r - 1.1) * 0.9); this.ang += Math.max(-w, Math.min(w, d * 1.6)) * dt; }
  private split(why: 'long' | 'out', by: Man | null) { this.phase = 'break'; this.pt = 0; for (const m of this.m) { m.grip = null; m.anchor = false; m.bal = { x: 0, y: 0 }; if (m.act !== 'groggy') this.set(m, 'free', 0); } if (by) by.points++; this.e({ k: 'break', why }); }
  private gripDone(m: Man, o: Man) {
    const g = m.grip; m.grip = null; m.gt = 0;
    if (g === 'body') { const beat = this.onBeat(), d = T.body.dmg * m.str * (beat ? 1.3 : 1); this.spend(m, T.body.cost); const w = this.r() < 0.72 ? 'ribs' as const : (m.hand > 0 ? 'L' as const : 'R' as const); const cut = this.hurt(o, d, w, m, 1); o.breath = Math.max(0, o.breath - 5); if (o.anchor) { o.anchorT = 9; o.breath = Math.max(0, o.breath - 6); o.hold = Math.max(0, o.hold - 0.09); } if (o.grip === 'regrip') { o.grip = null; o.exposed = 0.25; } o.bv.x -= 0.35; m.exposed = 0.3; this.warm(m, beat ? 6 : 3); this.e({ k: 'hit', by: m.id, act: 'body', hand: m.hand, dmg: d, counter: false, beat, cut, where: w }); if (o.vit <= 0 && o.act !== 'groggy') { this.set(o, 'groggy', 2.6); this.e({ k: 'groggy', who: o.id }); } return; }
    if (g === 'regrip') { this.spend(m, T.regripCost); m.hold = clamp(m.hold + (o.anchor ? 0.32 : 0.24)); o.hold = Math.max(0.05, o.hold - 0.08); this.warm(m, 3); this.e({ k: 'regrip', by: m.id, level: m.hold }); return; }
    // ---- the throw
    const s = throwScore(m, o, m.dir, this.late), id = throwOf(m.dir, m.hold), beat = this.onBeat(); this.spend(m, T.throwCost); m.points++; const S = s + (beat ? 0.05 : 0);
    // seen from him: the way his weight is taken
    const his = len(m.dir) < 0.35 ? { x: -0.4, y: 0 } : { x: -m.dir.x, y: m.dir.y };
    if (S >= 0.55) { this.warm(m, 20); this.phase = 'teeter'; this.pt = 0; this.tee = { who: o.id, id, dir: his, need: clamp((S - 0.5) * 2.6 - 0.25 * fresh(o) + 0.15, 0.12, 1.5), got: 0 }; o.bal = { x: his.x, y: his.y }; this.e({ k: 'teeter', who: o.id, id, dir: his }); return; }
    if (S >= 0.3) { this.warm(m, 7); o.bal.x = clamp(o.bal.x + his.x * 0.34, -1, 1); o.bal.y = clamp(o.bal.y + his.y * 0.34, -1, 1); o.leg = clamp(o.leg + (id === 'balai' || id === 'croc' ? 0.12 : 0.05)); o.points += 0; m.points++; m.exposed = 0.2; this.e({ k: 'near', by: m.id, id, s: S }); return; }
    // against his weight: the thrower is the one off his feet now
    m.exposed = 0.75; m.bal.x = clamp(m.bal.x + (m.dir.x >= 0 ? 0.55 : -0.55), -1, 1); m.bal.y = clamp(m.bal.y + m.dir.y * 0.4, -1, 1); m.hold = Math.max(0.05, m.hold - 0.12); o.points++; this.warm(o, 14); this.e({ k: 'countered', by: o.id, id });
  }

  // ------------------------------------------------------------------ on the edge
  /** He is going: he has an instant to throw his weight the other way. The better the throw, the less it helps. */
  private teeter(dt: number, I: readonly [Intent, Intent]) {
    const e = this.tee!, m = this.m[e.who], i = I[e.who], p = I[1 - e.who as 0 | 1], drive = clamp(-p.x * e.dir.x + p.y * e.dir.y), l = Math.hypot(i.x, i.y), against = l > 0.4 ? -(i.x * e.dir.x + i.y * e.dir.y) / l : 0;
    e.got += dt * Math.max(0, against) * (1.5 + m.breath * 0.012) * (1 - 0.4 * m.leg) * (i.guard ? 1.25 : 1); e.got = Math.max(0, e.got - dt * 0.55 * drive); m.bal.x = e.dir.x * (1 - 0.35 * clamp(e.got / e.need)); m.bal.y = e.dir.y * (1 - 0.35 * clamp(e.got / e.need));
    if (this.pt < T.teeter) return;
    const root = m.charm === 'racine'; if (e.got >= e.need || root) { if (root && e.got < e.need) { m.charm = null; this.e({ k: 'charm', who: m.id, id: 'racine' }); } m.saves++; this.phase = 'clinch'; this.pt = 0; m.bal = { x: e.dir.x * 0.3, y: e.dir.y * 0.3 }; const o = this.other(m); o.exposed = 0.6; o.bal.x = clamp(o.bal.x + 0.3, -1, 1); m.breath = Math.max(8, m.breath - 14); this.tee = null; this.warm(m, 25); this.e({ k: 'saved', who: m.id, charm: root }); return; }
    this.phase = 'fall'; this.pt = 0; this.winner = this.other(m).id; this.how = e.id; this.e({ k: 'fall', who: m.id, id: e.id, dir: e.dir });
  }
  private time() { this.phase = 'over'; const [a, b] = this.m, s = (m: Man) => m.points + m.vit * 0.12; const d = s(a) - s(b); this.winner = Math.abs(d) < 1 ? null : d > 0 ? 0 : 1; this.how = 'time'; this.e({ k: 'time', winner: this.winner }); }
}
