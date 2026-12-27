import { PITCH } from '../../src/game/footballSim';
import { rng } from '../../src/core/rng';
import { CAMP_KEEPER_SID } from '../../src/multiplayer/campMatch';
import type { CampAction, CampSnapshot } from '../../src/multiplayer/campProtocol';

/**
 * Grand Camp 2: a scripted player for the tests and scripts/check-grand-camp.mjs. It reads only what a client gets (the decoded snapshot) and
 * answers only what a client may send (a stick frame: a move vector, a facing, maybe an action with a power), so a match it plays goes through the
 * same path as a person's thumb.
 *
 * - With the ball at its foot (the snapshot's `own`): it runs at the goal it attacks — the engine plays the ball in touches along the run — shoots in
 *   range (the stick at a point inside a post), now and then passes (the stick at a teammate ahead) or asks « dribble » (a skill move).
 * - Without it: the nearest outfield player of its team goes for the ball (the taker at a set piece, who passes it); close to an opponent on the ball
 *   it asks « dribble » now and then (a tackle). The others hold a shape that follows the ball.
 * - Grand Camp 3: its body is the one the snapshot says it steers now (`ctl`: a pass's receiver, a teammate on the ball, a loose ball nearer another).
 * - The team's AI bodies count as teammates (`teamOf` knows them from the roster; none known: only the people), the keepers never chase.
 */
export interface BotStyle {
  /** Share of the full run (0…1); shooting range (m from the goal; 0: never shoots); chances per decision to pass and to ask « dribble »; shot power. `still`: stands, never touches. */
  speed: number; shootFrom: number; pass: number; push: number; power: number; still?: boolean;
}
export const STRONG: BotStyle = { speed: 1, shootFrom: 13, pass: 0.15, push: 0.12, power: 0.75 };
export const WEAK: BotStyle = { speed: 0.45, shootFrom: 7, pass: 0.35, push: 0, power: 0.5 };
export const STILL: BotStyle = { speed: 0, shootFrom: 0, pass: 0, push: 0, power: 0, still: true };
/** A warm-up: goes for the ball, passes and dribbles, never shoots — but a pass toward the goal it attacks can still score. */
export const WARM: BotStyle = { speed: 0.55, shootFrom: 0, pass: 0.45, push: 0.25, power: 0.5 };
export interface BotOut { mx: number; mz: number; f: number; a?: CampAction; p?: number }

const hyp = Math.hypot;
export class CampBot {
  private next = 0;
  private side = 1;
  private rnd: () => number;
  /** Actions this bot asked for, by kind. */
  readonly asked = { pass: 0, shot: 0, dribble: 0 };
  constructor(readonly sid: number, readonly team: 0 | 1, public style: BotStyle, seed = 1) { this.rnd = rng(seed * 7919 + sid); }

  /** The stick for this snapshot; `teamOf`: every pitch number's team; `t`: the bot's own clock (s), for its decision cadence. */
  think(s: CampSnapshot, teamOf: (sid: number) => 0 | 1 | null, t: number): BotOut {
    // Grand Camp 3: the body I steer now is the snapshot's word (`ctl`): my own pitch number until it says otherwise
    const body = s.ctl?.find(c => c[0] === this.sid)?.[1] ?? this.sid;
    const me = s.players.find(p => p.sid === body);
    if (!me || this.style.still) return { mx: 0, mz: 0, f: me?.f ?? 0 };
    const d = this.team === 0 ? 1 : -1, gx = d * PITCH.hx, b = s.ball, st = this.style;
    /** The stick toward a point: easing in on arrival. */
    const toward = (x: number, z: number, speed: number): BotOut => {
      const dx = x - me.x, dz = z - me.z, l = hyp(dx, dz);
      const k = l < 0.05 ? 0 : Math.min(1, l / 0.6) * speed;
      return { mx: l > 1e-6 ? (dx / l) * k : 0, mz: l > 1e-6 ? (dz / l) * k : 0, f: l > 0.3 ? Math.atan2(dx, dz) : Math.atan2(b.x - me.x, b.z - me.z) };
    };
    /** The stick along a way (an action's aim is the stick's). */
    const along = (dx: number, dz: number, speed: number): BotOut => { const l = hyp(dx, dz) || 1; return { mx: (dx / l) * speed, mz: (dz / l) * speed, f: Math.atan2(dx, dz) }; };
    const mine = s.players.filter(p => teamOf(p.sid) === this.team && p.sid < CAMP_KEEPER_SID);
    const slot = mine.map(p => p.sid).sort((a, c) => a - c).indexOf(body), n = Math.max(1, mine.length);
    const home = () => {
      const lane = n === 1 ? 0 : (slot / (n - 1) - 0.5) * 2 * (PITCH.hz - 4);
      const depth = slot % 2 === 0 ? -6 : 2;
      return toward(clamp(b.x * 0.6 + depth * d, -PITCH.hx + 2, PITCH.hx - 2), clamp(lane * 0.8 + b.z * 0.3, -PITCH.hz + 1.5, PITCH.hz - 1.5), st.speed * 0.7);
    };
    if (s.phase === 'goal' || s.phase === 'half' || s.phase === 'over') return home();
    const set = s.phase === 'kickoff' || s.phase === 'restart';
    if (set && s.taker !== body) return home();
    const mates = mine.filter(p => p.sid !== body);
    const db = hyp(b.x - me.x, b.z - me.z);
    if (set) {
      // my set piece: to the ball, then a pass to the nearest teammate (none: a touch forward starts play)
      if (db > 1.1) return toward(b.x, b.z, Math.max(0.5, st.speed));
      if (t < this.next) return { mx: 0, mz: 0, f: me.f };
      this.next = t + 0.5;
      const mate = mates.sort((a, c) => hyp(a.x - b.x, a.z - b.z) - hyp(c.x - b.x, c.z - b.z))[0];
      this.asked.pass++;
      return { ...(mate ? along(mate.x - b.x, mate.z - b.z, 0.5) : along(d, 0, 0.5)), a: 'pass', p: 0.5 };
    }
    if (s.own === body) {
      // on the ball: toward the goal, a little inside the posts
      const tz = clamp(b.z, -1, 1) * (PITCH.post - 0.8), gxz = { x: gx - b.x, z: tz - b.z }, dg = hyp(gx - b.x, b.z);
      if (t >= this.next) {
        if (st.shootFrom > 0 && dg < st.shootFrom) {
          this.next = t + 0.6; this.asked.shot++; this.side = this.rnd() < 0.5 ? 1 : -1;
          return { ...along(gx - b.x, this.side * (PITCH.post - 0.7) - b.z, st.speed), a: 'shot', p: st.power };
        }
        const mate = mates.filter(p => (p.x - me.x) * d > 2).sort((a, c) => hyp(a.x - me.x, a.z - me.z) - hyp(c.x - me.x, c.z - me.z))[0];
        if (mate && this.rnd() < st.pass) { this.next = t + 0.9; this.asked.pass++; return { ...along(mate.x - b.x, mate.z - b.z, st.speed * 0.6), a: 'pass', p: 0.55 }; }
        if (this.rnd() < st.push) { this.next = t + 0.9; this.asked.dribble++; return { ...along(gxz.x, gxz.z, st.speed), a: 'dribble', p: 0.3 }; }
        this.next = t + 0.3;
      }
      return along(gxz.x, gxz.z, st.speed);
    }
    // off the ball: the nearest of the team goes (a teammate on it, or nearer: the shape)
    if (s.own >= 0 && teamOf(s.own) === this.team) return home();
    let chaser = body, cd = db;
    for (const p of mates) { const e = hyp(p.x - b.x, p.z - b.z); if (e < cd || (e === cd && p.sid < chaser)) { cd = e; chaser = p.sid; } }
    if (chaser !== body) return home();
    // where the ball will be when I get there (it slows down: half its way)
    const lead = Math.min(0.8, db / 9), bx = clamp(b.x + b.vx * lead * 0.5, -PITCH.hx, PITCH.hx), bz = clamp(b.z + b.vz * lead * 0.5, -PITCH.hz, PITCH.hz);
    const out = toward(bx, bz, st.speed);
    if (s.own >= 0 && teamOf(s.own) !== this.team && db < 1.9 && t >= this.next && s.phase === 'play') {
      this.next = t + 0.7;
      if (st.push > 0 && this.rnd() < 0.35 + st.push) { this.asked.dribble++; return { ...out, a: 'dribble', p: 0.5 }; }
    }
    return out;
  }
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
