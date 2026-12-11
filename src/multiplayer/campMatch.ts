import { TACTICS, type Tactic } from './campTactics';
import { rng } from '../core/rng';
import { FORMATS, pitchFor, type CampFormat } from './campFormats';
import { BODY, CampEngine, ENGINE_HZ, type Archetype, type EEvent, type EPlayer, type Role } from './campEngine';
import { attachAi } from './campAi';
import type { Surface } from '../game/footballSim';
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
/** A person in the match: their pitch number, their side, and the kind of footballer they chose (none: the place the side gives them). */
export interface CampSeatIn { sid: number; team: 0 | 1; arch?: Archetype }
interface Seat {
  sid: number; team: 0 | 1; on: boolean; gone: boolean; seq: number;
  /** The body this person steers now (their own at kick-off: `sid`), when they last changed it (engine s), the bodies CHANGER offered lately (so a second press goes on to the next). */
  body: number; at: number; tried: number[];
}
export interface CampMatchOptions { seed?: number; seconds?: number; goals?: number; kick?: 0 | 1; hz?: number; perSide?: number; level?: 0 | 1 | 2; surface?: Surface; autoSwitch?: boolean;
  /** Petit Camp 3/5 a side or Grand Camp 7/11 a side (src/multiplayer/campFormats.ts): the pitch, the sides, the rules, the length — each overridable above. */
  format?: CampFormat;
  /** Each side's shape (a name from FORMATIONS; one for both, or [ours, theirs]); a Grand Camp format's first when unset. */
  formation?: string | readonly [string, string];
  /** Grand Camp: each side's way of playing (src/multiplayer/campTactics.ts); unset: possession for a side with people in it, the seed's pick for an AI side. */
  tactic?: Tactic | readonly [Tactic | null, Tactic | null];
  /**
   * Seconds the match is held before its first kick-off (a server's Grand Camp match: every player is shown the teams' entrance, and the
   * ball is kicked off for all of them at the same moment — src/game/campEntrance.ts). Nothing moves and no button counts until then; the
   * first kick-off's event says how long (« intro:9 »). Unset: none (a solo match waits on the device itself).
   */
  intro?: number;
  offside?: boolean;
  /** A keeper in each goal (the format's say when unset; true without a format). */
  keepers?: boolean;
  /** The court played on (a district's id: src/multiplayer/campFormats.ts COURTS) — a Petit Camp cage has walls. */
  court?: string; walls?: boolean }
export interface CampGoal { sid: number; team: 0 | 1; clock: number; own: boolean }
/** The AI's pitch numbers: outfield from CAMP_AI_SID, the two keepers CAMP_KEEPER_SID + team. */
export const CAMP_AI_SID = 100, CAMP_KEEPER_SID = 200;
export const isAiSid = (sid: number) => sid >= CAMP_AI_SID;

const EVENTS_KEPT = 600;
const ACTION: Record<Exclude<CampAction, 'switch'>, 'pass' | 'through' | 'lob' | 'shot' | 'skill' | 'tackle' | 'slide' | 'doff'> = { doff: 'doff', pass: 'pass', through: 'through', lob: 'lob', shot: 'shot', dribble: 'skill', tackle: 'tackle', slide: 'slide' };
/** Changing body: not twice within this long by itself (s); CHANGER pressed again within `again` s goes on to the next best. */
const SWITCH = { auto: 0.9, again: 2.5, margin: 0.4 } as const;
const hyp = Math.hypot;

export class CampMatch {
  readonly sim: CampEngine;
  readonly hz: number; readonly sub: number;
  readonly seconds: number; readonly goals: number; readonly firstKick: 0 | 1; readonly perSide: number;
  readonly seats = new Map<number, Seat>();
  /** The format played (null: the street's, by count, as before formats). */
  readonly format: CampFormat | null;
  /** Everyone on the pitch, people and AI: pitch numbers to teams. */
  readonly cast: { sid: number; team: 0 | 1; keeper: boolean; ai: boolean; role: Role }[] = [];
  tick = 0;
  readonly goalLog: CampGoal[] = [];
  /** The match's events (the last EVENTS_KEPT: what a player back from a drop is sent). */
  readonly events: CampEvent[] = [];
  readonly stats = { inputs: 0 };
  private n = 0; private fresh: CampEvent[] = [];
  /** The change of player by itself in defence (their pass, their dribbler past mine): on unless a test turns it off to look at CHANGER alone. */
  readonly autoSwitch: boolean;

  constructor(seats: readonly CampSeatIn[], o: CampMatchOptions = {}) {
    this.autoSwitch = o.autoSwitch ?? true;
    this.hz = o.hz ?? CAMP_TICK_HZ; this.sub = Math.max(1, Math.round(ENGINE_HZ / this.hz));
    const F = o.format ? FORMATS[o.format] : null;
    this.format = o.format ?? null;
    this.seconds = o.seconds ?? F?.seconds ?? CAMP_MATCH.seconds; this.goals = o.goals ?? F?.goals ?? CAMP_MATCH.goals; this.firstKick = o.kick ?? 0;
    const count = [0, 0];
    for (const s of seats) count[s.team]++;
    this.perSide = Math.max(1, Math.min(10, o.perSide ?? F?.perSide ?? Math.max(count[0], count[1], 1)));
    const formation = o.formation ?? F?.formations[0];
    const e = this.sim = new CampEngine({ seed: o.seed ?? 1, seconds: this.seconds, goals: this.goals, kick: this.firstKick, perSide: this.perSide, level: o.level ?? 1, surface: o.surface,
      pitch: o.format ? pitchFor(o.format, o.court, { walls: o.walls, keepers: F?.experience === 'petit' ? !!o.keepers : undefined }) : undefined, offside: o.offside ?? F?.offside, formation });
    if (F?.experience === 'grand') {
      // (an AI side's way of playing is this match's own: drawn from the seed, apart from the engine's stream)
      const pick = rng(((o.seed ?? 1) | 0) * 613 + 7), asked = typeof o.tactic === 'string' ? [o.tactic, null] : o.tactic ?? [null, null];
      for (const t of [0, 1] as const) { const draw = TACTICS[Math.floor(pick() * TACTICS.length)]; e.setTactic(t, asked[t] ?? (seats.some(s => s.team === t) ? 'possession' : draw)); }
    }
    let ai = CAMP_AI_SID;
    for (const t of [0, 1] as const) {
      // people forward (the last places of the shape), the AI behind them
      const people = seats.filter(s => s.team === t).sort((a, b) => a.sid - b.sid).slice(0, this.perSide);
      // the AI of a side with people in it plays at the middle level; a side of its own, at the match's
      const mates = people.length > 0, lv = o.level ?? 1, pace = BODY.run * 0.96, noKeeper = !(o.keepers ?? F?.keepers ?? true);
      // (Petit Camp, no keepers: a person's teammates play at the match's level too, a touch above the other side — else they win it alone)
      const skill = mates ? (noKeeper ? [0.32, 0.42, 0.56][lv] : 0.78) : noKeeper ? [0.36, 0.56, 0.82][lv] : [0.26, 0.36, 0.52][lv];   // (the level is the AI's head — its reading, its timing — never its legs)
      // the places: a person who chose a kind of footballer takes the place of that kind (or, if the side has none, the most forward free one,
      // playing it his way); the others take the most forward free places (in their order); the AI the rest — each side keeps one of every kind it has
      const L = e.lineups[t].filter((r): r is Archetype => r !== 'keeper'), taken: (Archetype | null)[] = L.map(() => null), place = new Map<number, number>();
      const take = (i: number, sid: number, as: Archetype) => { taken[i] = as; place.set(sid, i); };
      const fwd = () => { for (let i = L.length - 1; i >= 0; i--) if (!taken[i]) return i; return -1; };
      for (const s of people) if (s.arch) { const i = L.findIndex((r, k) => r === s.arch && !taken[k]); take(i >= 0 ? i : fwd(), s.sid, s.arch); }
      const rest = people.filter(s => !place.has(s.sid)), open = L.map((_, i) => i).filter(i => !taken[i]).slice(-rest.length || L.length);
      rest.forEach((s, k) => take(open[k], s.sid, L[open[k]]));
      for (let slot = 0; slot < L.length; slot++) {
        if (taken[slot]) continue;
        const sid = ai++; e.add({ id: sid, team: t, slot, role: L[slot], pace: pace * (0.97 + 0.03 * ((sid * 7) % 3) / 2), skill: skill + 0.08 * (((sid * 5) % 3) - 1) }); this.cast.push({ sid, team: t, keeper: false, ai: true, role: L[slot] });
      }
      people.forEach(s => {
        const slot = place.get(s.sid)!, role = taken[slot]!;
        e.add({ id: s.sid, team: t, slot, human: true, role });
        this.seats.set(s.sid, { sid: s.sid, team: t, on: true, gone: false, seq: 0, body: s.sid, at: -9, tried: [] });
        this.cast.push({ sid: s.sid, team: t, keeper: false, ai: false, role });
      });
      if (!(o.keepers ?? F?.keepers ?? true)) continue;
      e.add({ id: CAMP_KEEPER_SID + t, team: t, slot: -1, keeper: true, skill: mates ? 0.72 : [0.05, 0.24, 0.6][lv] });
      this.cast.push({ sid: CAMP_KEEPER_SID + t, team: t, keeper: true, ai: true, role: 'keeper' });
    }
    if (o.intro && o.intro > 0) { this.introLen = Math.min(15, Math.round(o.intro * 10) / 10); this.introLeft = this.introLen; }
    attachAi(e);
    e.start();
    this.pump();
    e.crown();
  }

  // ------------------------------------------------------------------ the players' side
  /**
   * A stick frame (already validated: src/multiplayer/campProtocol.ts parseInput). Older than the last one applied: ignored. `hold`: the buttons held
   * (1 SPRINT, 2 « Sortie gardien »). The frame steers the body the person has now; « switch » (CHANGER) gives them the best-placed teammate.
   */
  input(sid: number, s: number, mx: number, mz: number, f: number, act?: CampAction, p = 0.6, hold = 0, to = -1) {
    const seat = this.seats.get(sid); if (!seat || !seat.on || s < seat.seq) return;
    seat.seq = s;
    const e = this.sim;
    if (act === 'switch') { this.change(seat, true); act = undefined; }
    const b = e.get(seat.body); if (!b) return;
    e.input(seat.body, mx, mz, hold);
    if (Math.hypot(mx, mz) <= 0.15) b.aim = wrapAngle(f);
    if (act && this.introLeft <= 0) e.ask(seat.body, ACTION[act], p, act === 'pass' || act === 'lob' ? to : -1);
    this.stats.inputs++;
  }

  // ------------------------------------------------------------------ whose body
  /** The body a person steers now. */
  bodyOf(sid: number) { return this.seats.get(sid)?.body ?? -1; }
  /** The person steering a body (null: the AI). */
  private holder(body: number): Seat | null { for (const s of this.seats.values()) if (s.on && s.body === body) return s; return null; }
  /** Gives `seat` the body `to` (a teammate nobody steers; never a keeper, never another person's): the AI takes the one they leave. */
  private give(seat: Seat, to: number): boolean {
    const e = this.sim, q = e.get(to);
    if (!q || q.keeper || q.team !== seat.team || to === seat.body || this.holder(to)) return false;
    const old = e.get(seat.body);
    if (old && seat.on) { const hold = old.sprint ? 1 : 0, ix = old.ix, iz = old.iz; e.setHuman(seat.body, false); e.setHuman(to, true); e.input(to, ix, iz, hold); }
    seat.body = to; seat.at = e.t;
    return true;
  }
  /**
   * CHANGER (`asked`), or the help at a loose ball: the teammate best placed for the ball — the soonest on it, a man goal-side of it first while
   * the other team has it. Pressed again soon after, it goes on to the next one.
   */
  private change(seat: Seat, asked: boolean, to?: { x: number; z: number }, margin = 0.55): boolean {
    const e = this.sim, b = e.ball, d = e.dir(seat.team), own = -d * 20;
    if (e.t - seat.at > SWITCH.again) seat.tried = [];
    const at = to ?? e.ballAt(0.35, { x: 0, z: 0, h: 0 }), theirs = e.ownerTeam() === ((1 - seat.team) as 0 | 1);
    let best = -1, bs = Infinity;
    for (const q of e.players) {
      if (q.team !== seat.team || q.keeper || q.id === seat.body || this.holder(q.id) || (asked && seat.tried.includes(q.id))) continue;
      // seconds to the ball, a man caught upfield of it counted late
      let sc = hyp(at.x - q.x, at.z - q.z) / q.pace + (q.st !== 0 ? 0.5 : 0);
      if (theirs && Math.abs(q.x - own) > Math.abs(b.x - own) + 1) sc += 0.7;
      if (sc < bs) { bs = sc; best = q.id; }
    }
    if (best < 0) { if (asked && seat.tried.length) { seat.tried = []; return this.change(seat, true); } return false; }
    if (!asked) {
      // by itself only when clearly better placed than the body they have
      const me = e.get(seat.body);
      if (me) {
        // (my man beaten — the ball goal-side of him while they have it — counts him late, as for the others)
        const beaten = theirs && Math.abs(me.x - own) > Math.abs(b.x - own) + 1 ? 0.7 : 0;
        if (hyp(at.x - me.x, at.z - me.z) / me.pace + beaten < bs + margin) return false;
      }
    }
    seat.tried.push(seat.body);
    return this.give(seat, best);
  }
  /** After each engine step: the pass's receiver becomes the passer's body, a teammate who wins the ball becomes the nearest person's, a loose ball far from them is offered a better-placed one. */
  private follow(ev: readonly EEvent[]) {
    const e = this.sim;
    for (const x of ev) {
      if (x.k !== 'pass' || x.who === undefined || x.to === undefined) continue;
      const seat = this.holder(x.who);
      if (seat && x.d !== 'throw') this.give(seat, x.to);
      // their pass: each person defending is given, as it is struck, the teammate best placed to get to the man it is for (unless theirs already is)
      const q = e.get(x.to);
      if (q && e.phase === 'play' && this.autoSwitch) for (const s2 of this.seats.values()) {
        if (!s2.on || s2.team === q.team || e.t - s2.at < 0.3) continue;
        const me = e.get(s2.body); if (!me || me.st !== 0 || hyp(me.x - q.x, me.z - q.z) < 4) continue;
        this.change(s2, false, { x: q.x, z: q.z }, SWITCH.margin);
      }
    }
    const o = e.get(e.owner);
    for (const seat of this.seats.values()) {
      if (!seat.on || e.phase !== 'play') continue;
      const me = e.get(seat.body); if (!me) continue;
      if (o && o.team === seat.team && !o.keeper && o.id !== seat.body && !this.holder(o.id) && e.t - seat.at > 0.25) {
        // a teammate has the ball at his feet: it is the nearest person's to play
        let near = seat, nd = hyp(me.x - o.x, me.z - o.z);
        for (const s2 of this.seats.values()) { if (s2 === seat || !s2.on || s2.team !== seat.team) continue; const b2 = e.get(s2.body); if (b2 && hyp(b2.x - o.x, b2.z - o.z) < nd) { nd = hyp(b2.x - o.x, b2.z - o.z); near = s2; } }
        if (near === seat) this.give(seat, o.id);
      } else if (this.autoSwitch && o && o.team !== seat.team && !o.keeper && e.t - seat.at > SWITCH.auto && me.st === 0 && hyp(me.x - o.x, me.z - o.z) > 3) {
        // their man on the ball: the teammate best placed to stop him, by itself — when mine is beaten or clearly further (never while I close him down)
        this.change(seat, false, undefined, SWITCH.margin);
      } else if (!o && !e.pass && e.t - seat.at > SWITCH.auto && me.st === 0 && e.t >= e.loose && !(this.struck && this.struck.sid === seat.sid && e.t - this.struck.t < 1.6)) this.change(seat, false);
    }
  }
  /** The player's connection dropped: the AI plays their body until `back`. */
  drop(sid: number) {
    const seat = this.seats.get(sid); if (!seat || !seat.on) return;
    seat.on = false; this.sim.setHuman(seat.body, false);
    this.emit('drop', { who: sid, team: seat.team });
  }
  /** A new connection for this seat: a reloaded page's stick counter starts at 1 again, so it starts over here too. */
  rebase(sid: number) { const seat = this.seats.get(sid); if (seat) { seat.seq = 0; this.sim.input(seat.body, 0, 0); } }
  /** Back in time: their body is theirs again. */
  back(sid: number) {
    const seat = this.seats.get(sid); if (!seat || seat.on || seat.gone || this.stage === 'over') return;
    // their own body again, unless a teammate steers it now: then the one they had, or any free one
    seat.seq = 0;
    if (this.holder(seat.body)) { const free = this.sim.players.find(q => q.team === seat.team && !q.keeper && !this.holder(q.id)); if (free) seat.body = free.id; else return; }
    seat.on = true;
    this.sim.setHuman(seat.body, true);
    this.emit('back', { who: sid, team: seat.team });
  }
  /** Left for good (or not back in time): the AI keeps their body to the end; they stay on the roster. */
  gone(sid: number) {
    const seat = this.seats.get(sid); if (!seat || seat.gone) return;
    if (seat.on) { seat.on = false; this.sim.setHuman(seat.body, false); }
    seat.gone = true;
    this.emit('gone', { who: sid, team: seat.team });
  }
  /** People playing now. */
  get onPitch() { let n = 0; for (const s of this.seats.values()) if (s.on) n++; return n; }

  // ------------------------------------------------------------------ time
  /** One tick (`sub` engine steps); returns the events since the last call. */
  /** What is left of the hold before the first kick-off (s). */
  introLeft = 0; private introLen = 0;
  step(): CampEvent[] {
    if (this.introLeft > 0 && this.stage !== 'over') { this.introLeft = Math.max(0, this.introLeft - this.sub / 60); this.pump(); return this.flush(); }
    if (this.stage !== 'over') { this.tick++; for (let i = 0; i < this.sub; i++) { this.sim.step(); this.pump(); } }
    this.pump();
    return this.flush();
  }
  /** One engine step (a solo match on the device runs at the engine's own rate). */
  stepOnce(): CampEvent[] { if (this.stage !== 'over') { this.sim.step(); this.tick = Math.floor(this.sim.tick / this.sub); } this.pump(); return this.flush(); }
  /** The last shot a person struck (the body, whose it was then): its goal is theirs even if they steer another body when it goes in. */
  private struck: { body: number; sid: number; t: number } | null = null;
  private flush() { const out = this.fresh; this.fresh = []; return out; }
  private pump() {
    const ev = this.sim.events.splice(0);
    // (a goal is the person's who steered the scorer then: the AI's goals count for the team only)
    for (const e of ev) { this.relay(e); if (e.k === 'shot' && e.who !== undefined) { const h = this.holder(e.who); this.struck = h ? { body: e.who, sid: h.sid, t: this.sim.t } : null; } }
    const g = this.sim.goalLog;
    while (this.goalLog.length < g.length) { const x = g[this.goalLog.length]; this.goalLog.push({ sid: (this.struck && this.struck.body === x.who && this.sim.t - this.struck.t < 6 ? this.struck.sid : this.holder(x.who)?.sid) ?? -1, team: x.team, clock: x.clock, own: x.own }); }
    this.follow(ev);
  }
  private relay(e: EEvent) {
    const o: Partial<CampEvent> = {};
    if (e.team !== undefined) o.team = e.team;
    if (e.who !== undefined && e.who >= 0) o.who = e.who;
    if (e.to !== undefined && e.to >= 0) o.to = e.to;
    if (e.own) o.own = true;
    if (e.d) o.d = e.d;
    if (e.k === 'kickoff' && this.n === 0 && this.introLen > 0) o.d = `intro:${this.introLen}`;
    if (e.sc) o.sc = [e.sc[0], e.sc[1]];
    if (e.at) o.at = [e.at[0], e.at[1]];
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
    const players: CampSnapshot['players'] = sim.players.map(p => row(p, this.holder(p.id)?.seq ?? 0));
    const ctl: [number, number][] = []; for (const s of this.seats.values()) if (s.on) ctl.push([s.sid, s.body]);
    const own = sim.owner, ot = sim.ownerTeam();
    return { k: this.tick, clock: sim.clock, half: sim.half, phase: this.phase, score: this.score, ball: { x: b.x, z: b.z, h: b.h, vx: b.vx, vz: b.vz, vh: b.vh }, players, own, ownTeam: ot ?? -1, taker: sim.setPiece() ? sim.taker : -1, ctl };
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
