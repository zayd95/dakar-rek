import { describe, expect, it } from 'vitest';
import { PITCH } from '../src/game/footballSim';
import { CAMP_AI_SID, CAMP_KEEPER_SID, CampMatch, campSingleWinner, isAiSid } from '../src/multiplayer/campMatch';
import { SKILL_KINDS, ST } from '../src/multiplayer/campEngine';
import { CAMP_BODY, CAMP_CURB, CAMP_MATCH, type CampEvent } from '../src/multiplayer/campProtocol';
import { CampBot, STILL, STRONG, WEAK, type BotStyle } from './helpers/campBot';
import { CampWatch } from './helpers/campWatch';

/**
 * Grand Camp 2: one match as the server runs it (src/multiplayer/campMatch.ts) — people in the seats, the AI in every other place and in both goals.
 * Whole matches played by scripted players through the same stick frames a client sends; the set pieces; the clock; who plays a body when its
 * player drops; « Un seul gagnant ». The football itself is tests/campEngine.test.ts, the AI tests/campAi.test.ts.
 */
const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ sid: i + 1, team: (i < n / 2 ? 0 : 1) as 0 | 1 }));
function game(n: number, a: BotStyle, b: BotStyle, o: { seconds?: number; seed?: number; until?: (m: CampMatch) => boolean; each?: (m: CampMatch) => void } = {}) {
  const seats = seatsOf(n), m = new CampMatch(seats, { seed: o.seed ?? 1, seconds: o.seconds });
  const bots = seats.map(s => new CampBot(s.sid, s.team, s.team === 0 ? a : b, o.seed ?? 1));
  const teamOf = (sid: number) => m.cast.find(c => c.sid === sid)?.team ?? null;
  let ticks = 0, slowest = 0; const t0 = performance.now();
  while (m.stage !== 'over' && ticks < 20 * 400 && !(o.until?.(m))) {
    const snap = m.snapshot();
    for (const bot of bots) { const x = bot.think(snap, teamOf, ticks / 20); m.input(bot.sid, ticks + 1, x.mx, x.mz, x.f, x.a, x.p); }
    const s = performance.now(); m.step(); slowest = Math.max(slowest, performance.now() - s);
    o.each?.(m); ticks++;
  }
  return { m, bots, ticks, ms: (performance.now() - t0) / Math.max(1, ticks), slowest };
}
const kinds = (e: CampEvent[]) => e.map(x => x.k);
const body = (m: CampMatch, sid: number) => m.snapshot().players.find(p => p.sid === sid)!;
/** Steps `s` seconds of ticks (or until `stop`); the events of those ticks. */
function play(m: CampMatch, s: number, stop?: (m: CampMatch) => boolean): CampEvent[] {
  const out: CampEvent[] = [];
  for (let i = 0; i < Math.round(s * m.hz) && m.stage !== 'over' && !stop?.(m); i++) out.push(...m.step());
  return out;
}
/** The kick-off of a match of people taken by its taker (a touch forward); the stick frames count from `from`. */
function kickOff(m: CampMatch, from = 1) {
  const taker = m.snapshot().taker, d = m.seats.get(taker)!.team === 0 ? 1 : -1;
  for (let i = 0; i < 40 && m.phase === 'kickoff'; i++) { m.input(taker, from + i, 0.4 * d, 0, d > 0 ? Math.PI / 2 : -Math.PI / 2); m.step(); }
  expect(m.phase).toBe('play');
  return taker;
}

describe('Grand Camp match: whole matches', () => {
  it('5 a side, scripted players: first to the goals of the match, every event numbered in order, a kick-off by the conceding team after each goal', () => {
    const { m, bots } = game(10, STRONG, WEAK);
    expect(m.stage).toBe('over');
    expect(m.winner).toBe(0);
    expect(m.score[0]).toBe(CAMP_MATCH.goals); expect(m.goals).toBe(CAMP_MATCH.goals);
    const ev = m.events;
    expect(ev.map(e => e.n)).toEqual(ev.map((_, i) => i + 1));
    expect(ev[0]).toMatchObject({ k: 'kickoff', team: 0 });
    expect(ev[ev.length - 1]).toMatchObject({ k: 'full', sc: m.score });
    expect(ev.filter(e => e.k === 'full').length).toBe(1);
    for (let i = 1; i < ev.length; i++) expect(ev[i].c).toBeGreaterThanOrEqual(ev[i - 1].c);       // the clock never runs back
    const goals = ev.filter(e => e.k === 'goal');
    expect(goals.length).toBe(m.score[0] + m.score[1]);
    let s = [0, 0];
    for (const g of goals) { s = [...s]; s[g.team!]++; expect(g.sc).toEqual(s); }
    // after every goal but the last, the next kick-off is the conceding team's
    goals.slice(0, -1).forEach(g => expect(ev.slice(ev.indexOf(g) + 1).find(e => e.k === 'kickoff')?.team).toBe(1 - g.team!));
    expect(ev.slice(ev.indexOf(goals[goals.length - 1])).some(e => e.k === 'kickoff')).toBe(false);
    expect(m.goalLog.length).toBe(goals.length);
    expect(m.goalLog.map(g => g.team)).toEqual(goals.map(g => g.team));
    expect(m.sim.stats.shots).toBeGreaterThan(0); expect(m.sim.stats.touches).toBeGreaterThan(50);
    expect(bots.reduce((n, b) => n + b.asked.shot, 0)).toBeGreaterThan(0);
    expect(m.stats.inputs).toBeGreaterThan(1000);
    // the people's goals are theirs by pitch number; the AI in goal never scores
    for (const g of m.goalLog) if (!g.own) expect(g.sid).toBeLessThan(CAMP_KEEPER_SID);
  });
  it('the same players and the same sticks give the same match, event for event', () => {
    const a = game(10, STRONG, WEAK, { seed: 3 }).m, b = game(10, STRONG, WEAK, { seed: 3 }).m;
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
    expect(a.snapshot()).toEqual(b.snapshot());
    const c = game(10, STRONG, WEAK, { seed: 4 }).m;
    expect(JSON.stringify(c.events)).not.toBe(JSON.stringify(a.events));
  });
  it('a draw at full time: nobody playing, nobody scoring — the clock runs out, `full` with 0–0, no winner', () => {
    const { m, ticks } = game(6, STILL, STILL, { seconds: 40 });
    expect(m.stage).toBe('over'); expect(m.winner).toBeNull(); expect(m.score).toEqual([0, 0]);
    const ev = m.events;
    expect(ev[0]).toMatchObject({ k: 'kickoff', team: 0, c: 0 });
    expect(ev[ev.length - 1]).toMatchObject({ k: 'full', sc: [0, 0] });
    expect(ev[ev.length - 1].c).toBeGreaterThanOrEqual(400); expect(ev[ev.length - 1].c).toBeLessThanOrEqual(420);
    expect(kinds(ev).filter(k => k === 'goal')).toEqual([]);
    expect(m.goalLog).toEqual([]);
    expect(ticks).toBeLessThan(20 * 80);                                             // the waits of two unplayed kick-offs at most: it ends
    expect(play(m, 1)).toEqual([]);                                                   // over is over: no tick, no event after it
    expect(m.snapshot().phase).toBe('over');
  });
  // SUSPECTED BUG (src/multiplayer/campEngine.ts `rules`, the block « a taker who waits too long », and `touched`): when a KICK-OFF is played for an
  // idle taker, the ball is sent back toward a teammate THROUGH the taker's own feet (he stands on it, the mate is behind him): `control()` has him
  // trap it at once, so the ball stops at his foot (owner = taker) — and `this.pass` stays set for good, because `touched()` only clears a pass when
  // someone other than its passer plays the ball. Seen with 6 idle people, seed 1: at t = 7.15 s owner = 3, pass = {from: 3, to: 1}; at full time
  // the ball is still at (−0.2, 0.3), pass still set. While `pass` is set the half-time whistle cannot come (`!this.pass` in its condition): the
  // match's events are [kickoff, full] — no `half`, team 1 never kicks off — and ownerTeam() says team 0 has the ball for 40 s.
  // Un-skip once fixed (e.g. clear the pass when its passer touches the ball again / do not let the taker trap the ball played for him).
  it('half time comes at the middle of the clock even when nobody plays (and the other team kicks off the second half)', () => {
    const { m } = game(6, STILL, STILL, { seconds: 40 });
    expect(kinds(m.events).filter(k => k === 'kickoff' || k === 'half' || k === 'full')).toEqual(['kickoff', 'half', 'kickoff', 'full']);
    expect(m.events.filter(e => e.k === 'kickoff')[1]).toMatchObject({ team: 1 });
    expect(m.half).toBe(2);
  });
  it('7 a side is played on the 40 × 30 m pitch (14 people, a keeper in each goal): goals, and a tick costs little', () => {
    const r = game(14, STRONG, WEAK, { seed: 4 });
    expect(r.m.stage).toBe('over'); expect(r.m.winner).toBe(0); expect(r.m.score[0]).toBe(CAMP_MATCH.goals);
    expect(r.m.perSide).toBe(7);
    expect(r.m.snapshot().players.length).toBe(16);
    expect(r.m.cast.filter(c => c.ai).map(c => c.sid)).toEqual([CAMP_KEEPER_SID, CAMP_KEEPER_SID + 1]);   // every outfield place is a person's
    expect(r.ms).toBeLessThan(2.5);                                                 // a 50 ms tick budget: measured average on this machine
  });
});

describe('Grand Camp match: bodies and set pieces', () => {
  it('every tick: no body faster than its top speed (a lunge and a slide apart), none past the curb in open play, none through another', () => {
    let w: CampWatch | null = null, wide = 0, ticks = 0;
    game(10, STRONG, STRONG, { seed: 5, each: m => {
      w ??= new CampWatch(m.sim); w.sample(); ticks++;
      for (const p of m.snapshot().players) if (Math.abs(p.x) > CAMP_CURB.x + 1.5 || Math.abs(p.z) > CAMP_CURB.z + 1.5) wide++;
    } });
    const r = w!;
    expect(ticks).toBeGreaterThan(400);
    expect(r.nan).toBe(0);
    // a slide starts under 11 m/s and a tackle's lunge is slower; nothing else is quicker than the run with its short burst
    expect(r.top).toBeLessThan(11);
    // on its feet, half a second after any lunge of its own: within its pace (× 1.2 for the burst after a skill) — but for a shoulder from a lunging
    // body now and then (the bump passes on some of its speed): a handful of samples in a match, never the rule
    expect(r.fast / r.samples).toBeLessThan(0.002);
    // (a keeper shouldered on his line can be a few centimetres past the curb for a tick or two: never more, never for long)
    expect(r.outPlayMax).toBeLessThan(0.15); expect(r.out / r.samples).toBeLessThan(0.0005); expect(wide).toBe(0);
    // never in the same place: shoulders keep two bodies a body apart (a lunge into a man a little less, for an instant)
    expect(r.nearest).toBeGreaterThan(CAMP_BODY.radius * 0.5); expect(r.through / r.steps).toBeLessThan(0.002);
    expect(r.ballOut).toBe(0);
  });
  it('kick-off: everyone in line; the other team kept out of the centre circle and its half even when it runs at the ball; only the taker starts play', () => {
    const m = new CampMatch(seatsOf(10), { seed: 2 });
    const s0 = m.snapshot();
    expect(s0.phase).toBe('kickoff'); expect(s0.taker).toBe(5); expect(s0.ball).toMatchObject({ x: 0, z: 0 });
    expect(Math.hypot(body(m, 5).x, body(m, 5).z)).toBeLessThan(1);                    // the centre forward on the ball
    for (const p of s0.players) {
      const team = m.cast.find(c => c.sid === p.sid)!.team, d = team === 0 ? 1 : -1;
      if (p.sid !== 5) expect(p.x * d, `sid ${p.sid}`).toBeLessThan(0);                // each team in its own half
      expect(Math.sin(p.f) * d).toBeCloseTo(1, 6);                                     // facing the goal it attacks
      expect(Math.hypot(p.vx, p.vz)).toBe(0);
    }
    for (const sid of [6, 7, 8, 9, 10]) m.input(sid, 1, -1, 0, -Math.PI / 2);          // team 1 charges at the ball
    m.input(1, 1, 1, 0, Math.PI / 2);                                                  // and a team-0 player too
    const seen = play(m, 2);
    const s = m.snapshot();
    for (const p of s.players) {
      if (p.sid >= 6 && p.sid <= 10) { expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(3.2 - 1e-6); expect(p.x).toBeGreaterThanOrEqual(0.2 - 1e-6); }
      else if (p.sid < 5) expect(p.x).toBeLessThanOrEqual(-0.2 + 1e-6);
    }
    expect(body(m, 6).x).toBeLessThan(6);                                              // (it did run up to the line it may not cross)
    expect(s.phase).toBe('kickoff'); expect(s.ball).toMatchObject({ x: 0, z: 0 }); expect(m.clock).toBe(0);
    expect(seen).toMatchObject([{ n: 1, k: 'kickoff', team: 0, c: 0 }]);               // (the kick-off's own event comes with the first tick) — nothing else happened
    // an action asked by anyone but the taker does nothing to the ball
    m.input(6, 2, -1, 0, -Math.PI / 2, 'shot', 1); m.input(1, 2, 1, 0, Math.PI / 2, 'pass', 1); play(m, 0.5);
    expect(m.phase).toBe('kickoff'); expect(m.snapshot().ball).toMatchObject({ x: 0, z: 0 });
    for (let i = 0; i < 30 && m.phase === 'kickoff'; i++) { m.input(5, 2 + i, 1, 0, Math.PI / 2); m.step(); }
    expect(m.phase).toBe('play');
    expect(m.sim.last).toBe(5);
    expect(m.snapshot().taker).toBe(-1);
  });
  it('the taker waits too long: after a wait of some seconds the ball is played for him, and the match goes on', () => {
    // one person a side, the rest the AI's: the person is the centre forward, so the first kick-off is hers — and she does nothing
    // (both people do nothing at all here: the change of player by itself would hand them the AI's pressers — off, so the AI plays on round them)
    const m = new CampMatch([{ sid: 1, team: 0 }, { sid: 2, team: 1 }], { seed: 2, perSide: 3, autoSwitch: false });
    expect(m.snapshot().taker).toBe(1);
    const early = play(m, CAMP_MATCH.takerWait - 1.5);
    expect(m.phase).toBe('kickoff'); expect(kinds(early)).toEqual(['kickoff']); expect(m.snapshot().ball).toMatchObject({ x: 0, z: 0 });
    play(m, 4, x => x.phase !== 'kickoff');
    expect(m.phase).toBe('play');                                                      // within a few seconds of CAMP_MATCH.takerWait, not for ever
    expect(m.sim.t).toBeLessThan(CAMP_MATCH.takerWait + 2.5);
    expect(m.sim.last).toBe(1);                                                        // played in her name
    expect(m.snapshot().taker).toBe(-1);
    expect(Math.hypot(m.sim.ball.vx, m.sim.ball.vz)).toBeGreaterThan(1);
    expect(body(m, 1).st).toBe(ST.free); expect(m.seats.get(1)!.on).toBe(true);        // she was not dropped for it: still hers to play
    // the others play on round her: the ball changes feet, the clock runs
    const later = play(m, 10);
    expect(m.clock).toBeGreaterThan(5);
    expect(later.some(e => (e.k === 'pass' || e.k === 'tackle' || e.k === 'shot') && e.who !== 1)).toBe(true);
  });
  it('a ball over the touchline: a kick-in for the other team, the ball on its spot at rest, the nearest player of that team takes it, the others kept away', () => {
    const m = new CampMatch(seatsOf(6), { seed: 1 });
    kickOff(m);
    // team 0's touch sends the ball toward the touchline
    Object.assign(m.sim.ball, { x: 6, z: 13.5, h: 0.11, vx: 0, vz: 8, vh: 0 }); m.sim.last = 3; m.sim.lastTeam = 0; m.sim.pass = null; m.sim.owner = -1;
    const seen = play(m, 2, x => x.snapshot().taker >= 0);
    expect(seen.find(e => e.k === 'out')).toMatchObject({ team: 1, d: 'kick-in' });
    const s = m.snapshot();
    expect(s.phase).toBe('restart');
    expect(s.ball.z).toBeGreaterThan(PITCH.hz - 1); expect(s.ball.z).toBeLessThanOrEqual(PITCH.hz);   // on the line, where it went out
    expect(Math.abs(s.ball.x - 6)).toBeLessThan(1.5); expect(Math.hypot(s.ball.vx, s.ball.vz)).toBe(0);
    const t1 = s.players.filter(p => p.sid >= 4 && p.sid <= 6).sort((a, b) => Math.hypot(a.x - s.ball.x, a.z - s.ball.z) - Math.hypot(b.x - s.ball.x, b.z - s.ball.z))[0];
    expect(s.taker).toBe(t1.sid);
    // a team-0 player runs at the ball: kept away from it, never touches it
    const bx = s.ball.x, bz = s.ball.z;
    for (let i = 0; i < 60; i++) { const me = body(m, 1), dx = bx - me.x, dz = bz - me.z, l = Math.hypot(dx, dz) || 1; m.input(1, 100 + i, dx / l, dz / l, Math.atan2(dx, dz), i % 10 === 5 ? 'dribble' : undefined, 0.6, 1); m.step(); }   // (sprinting at it)
    const p1 = body(m, 1);
    expect(Math.hypot(p1.x - bx, p1.z - bz)).toBeGreaterThanOrEqual(3 - 0.05); expect(Math.hypot(p1.x - bx, p1.z - bz)).toBeLessThan(5);
    expect(m.phase).toBe('restart'); expect(m.sim.last).toBe(3);
    expect(Math.hypot(m.snapshot().ball.x - bx, m.snapshot().ball.z - bz)).toBeLessThan(0.6);   // (in the taker's hands, or still on its spot)
    // the taker walks into it: play again
    for (let i = 0; i < 300 && m.phase === 'restart'; i++) {
      const me = body(m, t1.sid), dx = bx - me.x, dz = bz - me.z, l = Math.hypot(dx, dz) || 1, k = l > 2 ? 1 : 0.4;
      m.input(t1.sid, 200 + i, (dx / l) * k, (dz / l) * k, Math.atan2(0, -Math.sign(bz))); m.step();
    }
    expect(m.phase).toBe('play'); expect(m.sim.last).toBe(t1.sid);
  });
  it('« Dribbler »: with the ball at the foot it is a skill move picked from the stick; without it, a tackle', () => {
    const m = new CampMatch(seatsOf(6), { seed: 1 });
    kickOff(m);
    expect(m.snapshot().own).toBe(3);                                                  // the kick-off's touch: the ball is hers
    // the stick across her run: a leg-over and a cut that way
    const a = (() => { m.input(3, 100, 0, 1, Math.PI / 2, 'dribble'); return play(m, 0.1); })();
    expect(a.filter(e => e.k === 'skill')).toMatchObject([{ who: 3, team: 0, d: 'stepover' }]);
    expect(body(m, 3)).toMatchObject({ st: ST.skill, k: SKILL_KINDS.indexOf('stepover') });
    play(m, 1.2);
    // the stick at rest, nobody in front: the ball knocked ahead to run onto
    m.input(3, 101, 0, 0, body(m, 3).f);
    play(m, 0.3);
    if (m.snapshot().own === 3) {
      m.input(3, 102, 0, 0, body(m, 3).f, 'dribble');
      const k = play(m, 0.1).filter(e => e.k === 'skill');
      expect(k.length).toBe(1); expect(['knock', 'nutmeg']).toContain(k[0].d);
    }
    // an opponent without the ball, close to her: the same button is a standing tackle
    m.sim.owner = 3; m.sim.last = 3; m.sim.lastTeam = 0; m.sim.pass = null;
    const her = m.sim.get(3)!, him = m.sim.get(4)!;
    Object.assign(m.sim.ball, { x: her.x + Math.sin(her.f) * 0.6, z: her.z + Math.cos(her.f) * 0.6, h: 0.11, vx: 0, vz: 0, vh: 0 });
    Object.assign(him, { x: her.x + Math.sin(her.f) * 2.2, z: her.z + Math.cos(her.f) * 2.2, vx: 0, vz: 0, st: ST.free });
    const tackles = m.sim.stats.tackles;
    m.input(4, 1, 0, 0, him.f, 'dribble');
    expect(body(m, 4).st).toBe(ST.tackle);
    expect(m.sim.stats.tackles).toBe(tackles + 1);
    const t = play(m, 1.2);
    expect(t.some(e => e.k === 'skill' && e.who === 4)).toBe(false);
    expect(body(m, 4).st === ST.free || body(m, 4).st === ST.stun).toBe(true);         // the lunge is over: on his feet or still off balance, never stuck in it
  });
});

describe('Grand Camp match: the people, the AI, and players who drop or leave', () => {
  it('the people take the forward places of their team; the AI fills every other place and both goals — 3, 5 and 7 a side', () => {
    for (const perSide of [3, 5, 7]) {
      const m = new CampMatch([{ sid: 2, team: 0 }, { sid: 1, team: 0 }, { sid: 3, team: 1 }], { seed: 9, perSide });
      expect(m.perSide).toBe(perSide);
      expect(m.cast.length).toBe(2 * (perSide + 1)); expect(m.snapshot().players.length).toBe(2 * (perSide + 1));
      expect(new Set(m.cast.map(c => c.sid)).size).toBe(m.cast.length);
      for (const t of [0, 1] as const) {
        const side = m.cast.filter(c => c.team === t), out = m.sim.players.filter(p => p.team === t && !p.keeper), people = t === 0 ? [1, 2] : [3];
        expect(side.length).toBe(perSide + 1);
        expect(side.filter(c => c.keeper).map(c => c.sid)).toEqual([CAMP_KEEPER_SID + t]);
        expect(side.filter(c => !c.ai).map(c => c.sid).sort()).toEqual(people);
        expect(side.filter(c => c.ai && !c.keeper).every(c => c.sid >= CAMP_AI_SID && c.sid < CAMP_KEEPER_SID && isAiSid(c.sid))).toBe(true);
        // one body per place of the shape; the people's are the last ones (the forward places), in the order of their pitch numbers
        expect(out.map(p => p.slot).sort((a, b) => a - b)).toEqual(Array.from({ length: perSide }, (_, i) => i));
        expect(out.filter(p => p.human).sort((a, b) => a.slot - b.slot).map(p => [p.id, p.slot])).toEqual(people.map((sid, i) => [sid, perSide - people.length + i]));
        expect(out.filter(p => !p.human).every(p => p.slot < perSide - people.length)).toBe(true);
        const keeper = m.sim.get(CAMP_KEEPER_SID + t)!;
        expect(keeper).toMatchObject({ keeper: true, human: false });
        expect(Math.abs(keeper.x)).toBeGreaterThan(PITCH.hx - 2); expect(Math.sign(keeper.x)).toBe(t === 0 ? -1 : 1);
      }
      expect(m.seats.size).toBe(3); expect(m.onPitch).toBe(3);
      expect(m.snapshot().taker).toBe(2);                                              // the kick-off is the centre forward's: a person when there is one
    }
    // nobody seated at all: the AI plays both sides (no seat, no person on the pitch)
    const none = new CampMatch([], { perSide: 5, seed: 1 });
    expect(none.cast.length).toBe(12); expect(none.cast.every(c => c.ai)).toBe(true); expect(none.onPitch).toBe(0);
    // no size given: as many a side as the larger team of people
    expect(new CampMatch(seatsOf(6)).perSide).toBe(3);
  });
  it('a stick frame older than the last one applied is ignored; so is a frame for a place nobody holds', () => {
    const m = new CampMatch([{ sid: 1, team: 0 }, { sid: 2, team: 1 }], { seed: 3, perSide: 3 });
    m.input(2, 5, 1, 0, 0);
    expect(m.sim.get(2)).toMatchObject({ mx: 1, mz: 0 }); expect(m.seats.get(2)!.seq).toBe(5);
    m.input(2, 3, 0, -1, 0);                                                           // late: a frame from before
    expect(m.sim.get(2)).toMatchObject({ mx: 1, mz: 0 }); expect(m.seats.get(2)!.seq).toBe(5);
    expect(m.stats.inputs).toBe(1);
    m.input(2, 6, 0, -0.5, 0);
    expect(m.sim.get(2)).toMatchObject({ mx: 0, mz: -0.5 }); expect(m.snapshot().players.find(p => p.sid === 2)!.seq).toBe(6);
    const ai = m.cast.find(c => c.ai && !c.keeper)!.sid, was = { ...m.sim.get(ai)! };
    m.input(ai, 1, 1, 0, 0, 'shot', 1); m.input(CAMP_KEEPER_SID, 1, 1, 0, 0); m.input(77, 1, 1, 0, 0);
    expect(m.stats.inputs).toBe(2);
    expect(m.sim.get(ai)).toMatchObject({ mx: was.mx, mz: was.mz, st: was.st });
    // the stick at rest: the facing asked for is where an action is aimed
    m.input(2, 7, 0, 0, 1.25);
    expect(m.sim.get(2)!.aim).toBeCloseTo(1.25, 9);
    m.input(2, 8, 0, 1, 2.5);                                                          // the stick moved: its own way
    expect(m.sim.get(2)!.aim).toBeCloseTo(0, 9);
  });
  it('a dropped player is not taken off: the AI plays their body (it moves, it plays the ball) until they are back; one gone stays on the roster to the end', () => {
    const m = new CampMatch(seatsOf(10), { seed: 1 });
    play(m, 0.5);
    expect(m.snapshot().taker).toBe(5);
    m.drop(5);                                                                         // the centre forward, at her own kick-off
    expect(m.snapshot().players.length).toBe(12); expect(m.snapshot().players.map(p => p.sid)).toContain(5);
    expect(m.seats.get(5)).toMatchObject({ on: false, gone: false, team: 0 }); expect(m.sim.get(5)!.human).toBe(false); expect(m.onPitch).toBe(9);
    const inputs = m.stats.inputs;
    m.input(5, 999, -1, 0, 0);                                                         // a late frame of the lost connection: not hers any more
    expect(m.stats.inputs).toBe(inputs);
    // the AI takes her kick-off — long before the wait of an idle taker — and then runs her body
    const seen = play(m, 3, x => x.phase === 'play');
    expect(m.phase).toBe('play'); expect(m.sim.t).toBeLessThan(CAMP_MATCH.takerWait - 1);
    expect(seen.find(e => e.k === 'pass')).toMatchObject({ who: 5, team: 0 });
    const at = { x: body(m, 5).x, z: body(m, 5).z };
    let far = 0; play(m, 4, x => { far = Math.max(far, Math.hypot(body(x, 5).x - at.x, body(x, 5).z - at.z)); return false; });
    expect(far).toBeGreaterThan(1.5);
    // back: the body is hers again where the AI left it, her sticks count from 1 again
    m.back(5);
    expect(m.seats.get(5)).toMatchObject({ on: true, seq: 0 }); expect(m.sim.get(5)).toMatchObject({ human: true, mx: 0, mz: 0 }); expect(m.onPitch).toBe(10);
    const p = body(m, 5);
    play(m, 1);
    expect(Math.hypot(body(m, 5).vx, body(m, 5).vz)).toBeLessThan(0.5);                // nobody steers it: it stands (a bump apart)
    m.input(5, 1, 0, 1, 0); play(m, 1);
    expect(body(m, 5).z - p.z).toBeGreaterThan(3); expect(body(m, 5).seq).toBe(1);
    m.back(5);                                                                         // (already back: nothing)
    // gone is for good: the AI keeps the body, the seat stays
    m.gone(7); m.back(7); m.gone(7);
    expect(m.seats.get(7)).toMatchObject({ on: false, gone: true, team: 1 }); expect(m.sim.get(7)!.human).toBe(false);
    expect(m.snapshot().players.map(q => q.sid)).toContain(7);
    expect(m.events.filter(e => e.k === 'drop' || e.k === 'back' || e.k === 'gone').map(e => [e.k, e.who, e.team])).toEqual([['drop', 5, 0], ['back', 5, 0], ['gone', 7, 1]]);
    m.drop(3);
    expect(kinds(m.step())).toContain('drop');                                        // between two ticks: handed over by the next one
    expect(m.step().filter(e => e.k === 'drop')).toEqual([]);                         // once
    m.gone(3);                                                                         // dropped, then not back in time
    expect(m.events.filter(e => e.who === 3 && (e.k === 'drop' || e.k === 'gone')).map(e => e.k)).toEqual(['drop', 'gone']);
    expect(m.events.map(e => e.n)).toEqual(m.events.map((_, i) => i + 1));
  });
  it('a reload mid-match (a new client counts its sticks from 1 again): its sticks move the body at once, after a drop or with the old socket still open', () => {
    // the review's C2 (proof p2): 90 s of play left the seat's counter at 1 800, and the reloaded page's frames (s = 1 …) were all dropped
    for (const how of ['drop', 'replaced'] as const) {
      const g = new CampMatch(seatsOf(6), { seed: 7 });
      for (let s = 1; s <= 1800; s++) { g.input(1, s, 0, 0.5, 0); g.step(); }
      expect(g.seats.get(1)!.seq).toBe(1800);
      expect(g.stage).toBe('play');
      if (how === 'drop') { g.drop(1); g.back(1); } else g.rebase(1);             // a new socket for the seat: back from a drop, or replacing the old one
      expect(g.sim.get(1)).toMatchObject({ human: true, mx: 0, mz: 0 });               // the old page's stick is let go
      const at = { x: g.sim.get(1)!.x, z: g.sim.get(1)!.z }, inputs = g.stats.inputs;
      for (let k = 1; k <= 200; k++) { g.input(1, k, 0, -1, Math.PI, k % 20 === 0 ? 'shot' : undefined); g.step(); }   // (away from the curb the old stick ran it to)
      const seat = g.seats.get(1)!, now = g.sim.get(1)!;
      expect(seat.seq, how).toBe(200);
      expect(Math.hypot(now.x - at.x, now.z - at.z), how).toBeGreaterThan(5);
      expect(g.stats.inputs - inputs, how).toBe(200);                                    // every frame of the new page applied, its actions included
      expect(g.snapshot().players.find(p => p.sid === 1)!.seq).toBe(200);
    }
  });
  it('a team whose people have all dropped still plays: the AI takes its kick-off in their bodies, and gives them back to whoever returns', () => {
    const m = new CampMatch(seatsOf(6), { seed: 1, kick: 1 });
    expect(m.snapshot().taker).toBe(6);
    for (const sid of [4, 5, 6]) m.drop(sid);
    expect(m.onPitch).toBe(3); expect(m.snapshot().players.length).toBe(8);
    const seen = play(m, 4, x => x.phase === 'play');
    expect(m.phase).toBe('play');
    expect(seen.filter(e => e.k === 'kickoff')).toMatchObject([{ team: 1 }]);
    expect(seen.find(e => e.k === 'pass')).toMatchObject({ who: 6, team: 1 });
    // the three of them play on by themselves against three people who stand still: they move, the ball is played
    const at = [4, 5, 6].map(sid => ({ x: body(m, sid).x, z: body(m, sid).z })), touches = m.sim.stats.touches;
    const far = [0, 0, 0];
    const later = play(m, 8, x => { [4, 5, 6].forEach((sid, i) => { far[i] = Math.max(far[i], Math.hypot(x.sim.get(sid)!.x - at[i].x, x.sim.get(sid)!.z - at[i].z)); }); return false; });
    expect(far.filter(d => d > 1).length).toBeGreaterThanOrEqual(2);
    expect(later.some(e => e.who !== undefined && e.who >= 4 && e.who <= 6)).toBe(true);
    expect(m.sim.stats.touches).toBeGreaterThan(touches);
    m.back(4);
    expect(m.sim.get(4)!.human).toBe(true); expect(m.sim.get(5)!.human).toBe(false); expect(m.onPitch).toBe(4);
    m.stop();
    expect(m.stage).toBe('over');
    m.back(5);                                                                         // too late: the match is over
    expect(m.seats.get(5)!.on).toBe(false);
  });
});

describe('Grand Camp: « Un seul gagnant » (one function, the owner to confirm)', () => {
  it('the top scorer of the winning team; level: the one who scored first; own goals count for no player; none: the first to have joined', () => {
    const g = (sid: number, team: 0 | 1, own = false) => ({ sid, team, clock: 0, own });
    expect(campSingleWinner([g(2, 0), g(3, 0), g(3, 0), g(7, 1)], 0, [1, 2, 3])).toBe(3);
    expect(campSingleWinner([g(2, 0), g(3, 0), g(3, 0), g(2, 0)], 0, [1, 2, 3])).toBe(2);   // 2-2: player 2 scored first
    expect(campSingleWinner([g(4, 0, true), g(5, 0, true), g(1, 0)], 0, [1, 2, 3])).toBe(1);
    expect(campSingleWinner([g(4, 0, true)], 0, [2, 1, 3])).toBe(2);
    expect(campSingleWinner([g(9, 0)], 0, [1, 2, 3])).toBe(1);                      // a goal by someone not on that team: not counted
  });
  it('Grand Camp 2: the AI’s goals count for the team, never for a player — a person with one goal beats an AI teammate with four', () => {
    const g = (sid: number, team: 0 | 1, own = false) => ({ sid, team, clock: 0, own });
    const ai = CAMP_AI_SID, people = [3, 1, 2];
    expect(campSingleWinner([g(ai, 0), g(ai, 0), g(ai, 0), g(ai, 0), g(2, 0)], 0, people)).toBe(2);
    expect(campSingleWinner([g(ai, 0), g(ai + 1, 0), g(CAMP_KEEPER_SID, 0)], 0, people)).toBe(3);        // only the AI scored: the first of the people to have joined
    expect(campSingleWinner([g(ai, 0), g(1, 0), g(ai, 0), g(2, 0), g(ai, 0)], 0, people)).toBe(1);        // level between people: the first of them to score
    expect(campSingleWinner([g(-1, 0, true), g(ai, 0)], 0, people)).toBe(3);
    expect(campSingleWinner([g(ai, 0)], 0, [])).toBe(-1);                              // nobody of that team is a person (a friendly's other side): no one
    // in a real match: the goal log names the AI's bodies by their pitch numbers, which are nobody's seat
    const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 4, perSide: 3, seconds: 60 });
    m.drop(1);
    while (m.stage !== 'over') m.step();
    for (const x of m.goalLog) if (!x.own && x.sid !== 1) expect(x.sid === -1 || isAiSid(x.sid)).toBe(true);   // (a body no person steered: nobody's)
    expect(campSingleWinner(m.goalLog.filter(x => x.sid !== 1), 0, [1])).toBe(1);
  });
});
