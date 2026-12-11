import { PITCH } from '../../src/game/footballSim';
import { BODY, CampEngine, NEUTRAL, ST, type EOptions, type EPlayer, type ESpec } from '../../src/multiplayer/campEngine';
import { attachAi } from '../../src/multiplayer/campAi';

/**
 * Grand Camp 2, for the tests of the engine (tests/campEngine.test.ts, campAi.test.ts, campMatch.test.ts):
 * - `scene`: a small engine built by hand — the bodies and the ball put where a test needs them, play on, nobody thinking unless asked (`ai`);
 * - `CampWatch`: what must hold at every step of any match (finite numbers, the curb, speeds, bodies apart, no phase that stalls), counted.
 */
export interface SceneBody extends ESpec { x: number; z: number; f?: number }
export const FACE = (team: 0 | 1) => (team === 0 ? Math.PI / 2 : -Math.PI / 2);
/**
 * An engine in open play with these bodies standing where they are put (facing the goal they attack unless said), the ball at rest on the centre
 * spot. A scene tests one thing: no offside unless asked (`offside: true`), every player of the same NEUTRAL attributes unless given his own.
 */
export function scene(bodies: readonly SceneBody[], o: EOptions & { ai?: boolean } = {}): CampEngine {
  const e = new CampEngine({ seed: 1, offside: false, ...o });
  for (const b of bodies) e.add({ human: !b.keeper, at: NEUTRAL, ...b });
  if (o.ai) attachAi(e);
  e.start();
  e.phase = 'play'; e.phaseT = 0; e.taker = -1;
  for (const b of bodies) { const p = e.get(b.id)!; p.x = b.x; p.z = b.z; p.f = b.f ?? FACE(b.team); p.aim = p.f; p.vx = p.vz = 0; p.rest = 0; }
  e.events.length = 0;
  return e;
}
/** Puts the ball (at rest on the grass unless given a velocity); `last`: the body that played it last (none: nobody's ball). */
export function putBall(e: CampEngine, x: number, z: number, v: { vx?: number; vz?: number; vh?: number; h?: number } = {}, last: number | null = null) {
  Object.assign(e.ball, { x, z, h: v.h ?? 0.11, vx: v.vx ?? 0, vz: v.vz ?? 0, vh: v.vh ?? 0, net: 0 });
  const p = last === null ? null : e.get(last);
  e.last = p ? p.id : -1; e.lastTeam = p ? p.team : null; e.owner = -1; e.pass = null;
}
/** The ball a step ahead of `id`'s foot, his (he dribbles it). */
export function giveBall(e: CampEngine, id: number, ahead = 0.55) {
  const p = e.get(id)!;
  putBall(e, p.x + Math.sin(p.f) * ahead, p.z + Math.cos(p.f) * ahead, {}, id);
  e.owner = id; p.touchAt = e.t; p.touchF = p.f;
}
/** Steps the engine `s` seconds (or until `stop` says so); returns the events of those steps (the engine's list is emptied). */
export function run(e: CampEngine, s: number, each?: (e: CampEngine) => boolean | void) {
  const out = e.events.splice(0), n = Math.round(s * 60);
  for (let i = 0; i < n && e.phase !== 'over'; i++) { e.step(); out.push(...e.events.splice(0)); if (each?.(e) === true) break; }
  return out;
}
export const ballSpeed = (e: CampEngine) => Math.hypot(e.ball.vx, e.ball.vz);
export const footGap = (e: CampEngine, p: EPlayer) => { const f = e.foot(p, { x: 0, z: 0 }); return Math.hypot(e.ball.x - f.x, e.ball.z - f.z); };

const LUNGING = new Set<number>([ST.tackle, ST.slide, ST.dive, ST.down, ST.stun]);
export class CampWatch {
  /** Steps seen; numbers that were not finite; body samples past the curb (in open play — the furthest then, m — and in all, the furthest ever); the ball past the curb. */
  steps = 0; nan = 0; out = 0; outPlayMax = 0; outAll = 0; outMax = 0; ballOut = 0;
  /** The fastest body (m/s); samples of a body on its feet, no lunge of its own in the last half second, faster than its pace allows (× 1.2); body samples in all. */
  top = 0; fast = 0; samples = 0;
  /** Pairs of bodies nearer than one radius (through each other); the nearest two ever were (m). */
  through = 0; nearest = Infinity;
  /** The longest a phase other than play lasted (s), which; the longest a keeper held the ball (s); the longest a body stayed in one state other than free (s), by state. */
  stall = 0; stalled = ''; held = 0; stuck: Record<number, number> = {};
  /** Steps in play; of them, by how many outfield players of one team were within 4 m of the ball (both teams counted); steps each team had the ball. */
  play = 0; crowd: number[] = [0, 0, 0, 0, 0, 0, 0, 0]; has: [number, number] = [0, 0];
  private lunge = new Map<number, number>(); private phase = ''; private phaseAt = 0; private holdAt = -1; private playAt = 0;
  constructor(readonly e: CampEngine) {}
  /** After every engine step. */
  sample() {
    const e = this.e, b = e.ball, X = PITCH.ex - 0.3 + 1e-9, Z = PITCH.ez - 0.3 + 1e-9;
    this.steps++;
    if (![b.x, b.z, b.h, b.vx, b.vz, b.vh, e.clock, e.t].every(Number.isFinite)) this.nan++;
    if (Math.abs(b.x) > PITCH.ex + 0.05 || Math.abs(b.z) > PITCH.ez + 0.05) this.ballOut++;
    if (e.phase !== this.phase) { this.phase = e.phase; this.phaseAt = e.t; if (e.phase === 'play') this.playAt = e.t; }
    else if (e.phase !== 'play' && e.phase !== 'over' && e.t - this.phaseAt > this.stall) { this.stall = e.t - this.phaseAt; this.stalled = e.phase; }
    let holding = false;
    for (const p of e.players) {
      if (![p.x, p.z, p.vx, p.vz, p.f, p.t].every(Number.isFinite)) this.nan++;
      this.samples++;
      const past = Math.max(Math.abs(p.x) - X, Math.abs(p.z) - Z);
      if (past > 0) { this.outAll++; this.outMax = Math.max(this.outMax, past); if (e.phase === 'play' && e.t - this.playAt > 0.1) { this.out++; this.outPlayMax = Math.max(this.outPlayMax, past); } }
      const v = Math.hypot(p.vx, p.vz);
      this.top = Math.max(this.top, v);
      if (LUNGING.has(p.st)) this.lunge.set(p.id, e.t);
      else if (e.t - (this.lunge.get(p.id) ?? -9) > 0.5 && v > p.pace * 1.2 + 1e-9) this.fast++;
      if (p.st !== ST.free && p.st !== ST.cheer) this.stuck[p.st] = Math.max(this.stuck[p.st] ?? 0, p.t);
      if (p.st === ST.hold) holding = true;
    }
    if (holding) { if (this.holdAt < 0) this.holdAt = e.t; this.held = Math.max(this.held, e.t - this.holdAt); } else this.holdAt = -1;
    const L = e.players;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const d = Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z);
      if (d < this.nearest) this.nearest = d;
      if (d < BODY.radius) this.through++;
    }
    if (e.phase !== 'play') return;
    this.play++;
    for (const t of [0, 1]) { let c = 0; for (const p of L) if (p.team === t && !p.keeper && Math.hypot(p.x - b.x, p.z - b.z) < 4) c++; this.crowd[Math.min(c, this.crowd.length - 1)]++; }
    const ot = e.ownerTeam(); if (ot !== null) this.has[ot]++;
  }
  /** The mean number of outfield players of a team within 4 m of the ball, and the share of the time there were more than `n`. */
  get crowdMean() { let s = 0, n = 0; this.crowd.forEach((c, i) => { s += c * i; n += c; }); return n ? s / n : 0; }
  crowdOver(n: number) { let s = 0, all = 0; this.crowd.forEach((c, i) => { all += c; if (i > n) s += c; }); return all ? s / all : 0; }
}
