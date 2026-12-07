import { BODY, CampEngine, ENGINE_HZ, type EEvent, type EPlayer } from './campEngine';
import { attachAi } from './campAi';
import {
  CAMP_MATCH, CAMP_TICK_HZ, wrapAngle,
  type CampAction, type CampEvent, type CampEventKind, type CampPhase, type CampSnapshot,
} from './campProtocol';

/**
 * Grand Camp 2: one match, wherever it is played — on the server (server/camp.ts runs one per match at CAMP_TICK_HZ) or on the device for a solo
 * match (src/online/campLocal.ts). Pure and deterministic: the same seats, sticks and ticks give the same match.
 *
 * - The football is src/multiplayer/campEngine.ts (one engine step is 1/60 s; a tick here is CAMP_SUB of them) and its AI, campAi.ts.
 * - The teams: `perSide` outfield players and an AI keeper each. The people take the forward places of their team; the AI fills every place nobody
 *   holds (pitch numbers from CAMP_AI_SID), so a match can be one person against the AI, friends together against it, or people on both sides.
 * - A person who drops is not taken off: the AI plays their body until they are back (`back`), or to the end if they left for good (`gone`). They
 *   stay on the roster and on the result either way.
 * - The clock: `seconds` of play in two halves, the match over when a team reaches `goals` or at the end of the clock.
 */
export interface CampSeatIn { sid: number; team: 0 | 1 }
interface Seat { sid: number; team: 0 | 1; on: boolean; gone: boolean; seq: number }
export interface CampMatchOptions { seed?: number; seconds?: number; goals?: number; kick?: 0 | 1; hz?: number; perSide?: number; level?: 0 | 1 | 2 }
export interface CampGoal { sid: number; team: 0 | 1; clock: number; own: boolean }
/** The AI's pitch numbers: outfield from CAMP_AI_SID, the two keepers CAMP_KEEPER_SID + team. */
export const CAMP_AI_SID = 100, CAMP_KEEPER_SID = 200;
export const isAiSid = (sid: number) => sid >= CAMP_AI_SID;

const EVENTS_KEPT = 600;
const ACTION: Record<CampAction, 'pass' | 'shot' | 'skill'> = { pass: 'pass', shot: 'shot', dribble: 'skill' };

export class CampMatch {
  readonly sim: CampEngine;
  readonly hz: number; readonly sub: number;
  readonly seconds: number; readonly goals: number; readonly firstKick: 0 | 1; readonly perSide: number;
  readonly seats = new Map<number, Seat>();
  /** Everyone on the pitch, people and AI: pitch numbers to teams. */
  readonly cast: { sid: number; team: 0 | 1; keeper: boolean; ai: boolean }[] = [];
  tick = 0;
  readonly goalLog: CampGoal[] = [];
  /** The match's events (the last EVENTS_KEPT: what a player back from a drop is sent). */
  readonly events: CampEvent[] = [];
  readonly stats = { inputs: 0 };
  private n = 0; private fresh: CampEvent[] = [];

  constructor(seats: readonly CampSeatIn[], o: CampMatchOptions = {}) {
    this.hz = o.hz ?? CAMP_TICK_HZ; this.sub = Math.max(1, Math.round(ENGINE_HZ / this.hz));
    this.seconds = o.seconds ?? CAMP_MATCH.seconds; this.goals = o.goals ?? CAMP_MATCH.goals; this.firstKick = o.kick ?? 0;
    const count = [0, 0];
    for (const s of seats) count[s.team]++;
    this.perSide = Math.max(1, Math.min(7, o.perSide ?? Math.max(count[0], count[1], 1)));
    const e = this.sim = new CampEngine({ seed: o.seed ?? 1, seconds: this.seconds, goals: this.goals, kick: this.firstKick, perSide: this.perSide, level: o.level ?? 1 });
    let ai = CAMP_AI_SID;
    for (const t of [0, 1] as const) {
      // people forward (the last places of the shape), the AI behind them
      const people = seats.filter(s => s.team === t).sort((a, b) => a.sid - b.sid).slice(0, this.perSide);
      const free = this.perSide - people.length;
      // the AI of a side with people in it plays at the middle level; a side of its own, at the match's
      const mates = people.length > 0, lv = o.level ?? 1, pace = BODY.run * (mates ? 0.98 : [0.86, 0.93, 1][lv]), skill = mates ? 0.72 : [0.3, 0.5, 0.8][lv];
      for (let slot = 0; slot < free; slot++) { const sid = ai++; e.add({ id: sid, team: t, slot, pace: pace * (0.97 + 0.03 * ((sid * 7) % 3) / 2), skill: skill + 0.08 * (((sid * 5) % 3) - 1) }); this.cast.push({ sid, team: t, keeper: false, ai: true }); }
      people.forEach((s, i) => {
        e.add({ id: s.sid, team: t, slot: free + i, human: true });
        this.seats.set(s.sid, { sid: s.sid, team: t, on: true, gone: false, seq: 0 });
        this.cast.push({ sid: s.sid, team: t, keeper: false, ai: false });
      });
      e.add({ id: CAMP_KEEPER_SID + t, team: t, slot: -1, keeper: true, skill: mates ? 0.6 : [0.2, 0.42, 0.72][lv] });
      this.cast.push({ sid: CAMP_KEEPER_SID + t, team: t, keeper: true, ai: true });
    }
    attachAi(e);
    e.start();
    this.pump();
  }

  // ------------------------------------------------------------------ the players' side
  /** A stick frame (already validated: src/multiplayer/campProtocol.ts parseInput). Older than the last one applied: ignored. */
  input(sid: number, s: number, mx: number, mz: number, f: number, act?: CampAction, p = 0.6) {
    const seat = this.seats.get(sid); if (!seat || !seat.on || s < seat.seq) return;
    seat.seq = s;
    const b = this.sim.get(sid); if (!b) return;
    this.sim.input(sid, mx, mz);
    if (Math.hypot(mx, mz) <= 0.15) b.aim = wrapAngle(f);
    if (act) this.sim.ask(sid, ACTION[act], p);
    this.stats.inputs++;
  }
  /** The player's connection dropped: the AI plays their body until `back`. */
  drop(sid: number) {
    const seat = this.seats.get(sid); if (!seat || !seat.on) return;
    seat.on = false; this.sim.setHuman(sid, false);
    this.emit('drop', { who: sid, team: seat.team });
  }
  /** A new connection for this seat: a reloaded page's stick counter starts at 1 again, so it starts over here too. */
  rebase(sid: number) { const seat = this.seats.get(sid); if (seat) { seat.seq = 0; this.sim.input(sid, 0, 0); } }
  /** Back in time: their body is theirs again. */
  back(sid: number) {
    const seat = this.seats.get(sid); if (!seat || seat.on || seat.gone || this.stage === 'over') return;
    seat.on = true; seat.seq = 0; this.sim.setHuman(sid, true);
    this.emit('back', { who: sid, team: seat.team });
  }
  /** Left for good (or not back in time): the AI keeps their body to the end; they stay on the roster. */
  gone(sid: number) {
    const seat = this.seats.get(sid); if (!seat || seat.gone) return;
    if (seat.on) { seat.on = false; this.sim.setHuman(sid, false); }
    seat.gone = true;
    this.emit('gone', { who: sid, team: seat.team });
  }
  /** People playing now. */
  get onPitch() { let n = 0; for (const s of this.seats.values()) if (s.on) n++; return n; }

  // ------------------------------------------------------------------ time
  /** One tick (`sub` engine steps); returns the events since the last call. */
  step(): CampEvent[] {
    if (this.stage !== 'over') { this.tick++; for (let i = 0; i < this.sub; i++) this.sim.step(); }
    this.pump();
    return this.flush();
  }
  /** One engine step (a solo match on the device runs at the engine's own rate). */
  stepOnce(): CampEvent[] { if (this.stage !== 'over') { this.sim.step(); this.tick = Math.floor(this.sim.tick / this.sub); } this.pump(); return this.flush(); }
  private flush() { const out = this.fresh; this.fresh = []; return out; }
  private pump() {
    for (const e of this.sim.events.splice(0)) this.relay(e);
    const g = this.sim.goalLog;
    while (this.goalLog.length < g.length) { const x = g[this.goalLog.length]; this.goalLog.push({ sid: x.who, team: x.team, clock: x.clock, own: x.own }); }
  }
  private relay(e: EEvent) {
    const o: Partial<CampEvent> = {};
    if (e.team !== undefined) o.team = e.team;
    if (e.who !== undefined && e.who >= 0) o.who = e.who;
    if (e.to !== undefined && e.to >= 0) o.to = e.to;
    if (e.own) o.own = true;
    if (e.d) o.d = e.d;
    if (e.sc) o.sc = [e.sc[0], e.sc[1]];
    this.emit(e.k as CampEventKind, o);
  }
  /** The server stops the match (nobody left, a fault): over now, no `full` result is drawn from it. */
  stop() { this.sim.phase = 'over'; }
  private emit(k: CampEventKind, o: Partial<CampEvent>) {
    const e: CampEvent = { n: ++this.n, k, c: Math.round(this.sim.clock * 10), ...o };
    this.events.push(e); this.fresh.push(e);
    if (this.events.length > EVENTS_KEPT) this.events.splice(0, this.events.length - EVENTS_KEPT);
  }

  // ------------------------------------------------------------------ what it shows
  get clock() { return this.sim.clock; }
  get half() { return this.sim.half; }
  get stage(): 'play' | 'half' | 'over' { return this.sim.phase === 'over' ? 'over' : this.sim.phase === 'half' ? 'half' : 'play'; }
  get score(): [number, number] { return [this.sim.score[0], this.sim.score[1]]; }
  get phase(): CampPhase { return this.sim.phase; }
  /** The winning team at the end (null: a draw). */
  get winner(): 0 | 1 | null { return this.sim.winner; }
  snapshot(): CampSnapshot {
    const sim = this.sim, b = sim.ball;
    const players: CampSnapshot['players'] = sim.players.map(p => row(p, this.seats.get(p.id)?.seq ?? 0));
    const own = sim.owner, ot = sim.ownerTeam();
    return { k: this.tick, clock: sim.clock, half: sim.half, phase: this.phase, score: this.score, ball: { x: b.x, z: b.z, h: b.h, vx: b.vx, vz: b.vz, vh: b.vh }, players, own, ownTeam: ot ?? -1, taker: sim.setPiece() ? sim.taker : -1 };
  }
}
const row = (p: EPlayer, seq: number): CampSnapshot['players'][number] => ({ sid: p.id, x: p.x, z: p.z, vx: p.vx, vz: p.vz, f: p.f, seq, st: p.st, t: p.t, d: p.d, k: p.k, side: p.side, hit: p.hit, lx: p.lx, lz: p.lz });

/**
 * « Un seul gagnant »: the top scorer among the PEOPLE of the winning team takes the pool; level scorers: the one who scored first. Own goals and the
 * AI's goals count for the team, never for a player. Nobody of the team scored: the first of its people to have joined (`order`).
 */
export function campSingleWinner(goals: readonly CampGoal[], team: 0 | 1, order: readonly number[]): number {
  const count = new Map<number, { n: number; first: number }>();
  goals.forEach((g, i) => {
    if (g.team !== team || g.own || g.sid < 0 || !order.includes(g.sid)) return;
    const c = count.get(g.sid) ?? { n: 0, first: i };
    c.n++; count.set(g.sid, c);
  });
  let best = -1, bn = 0, bf = Infinity;
  for (const [sid, c] of count) if (c.n > bn || (c.n === bn && c.first < bf)) { best = sid; bn = c.n; bf = c.first; }
  return best >= 0 ? best : order[0] ?? -1;
}
export { wrapAngle };
