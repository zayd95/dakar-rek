import { describe, expect, it } from 'vitest';
import { PITCH } from '../src/game/footballSim';
import { ENGINE_DT, ST } from '../src/multiplayer/campEngine';
import { CAMP_AI_SID, CAMP_KEEPER_SID } from '../src/multiplayer/campMatch';
import { CAMP_MATCH, type CampEvent } from '../src/multiplayer/campProtocol';
import { CAMP_AI_NAMES, LOCAL_SID, LocalCamp, campAiPlayer, isAiSid, type CampFeed, type LocalOptions } from '../src/online/campLocal';

/**
 * Grand Camp 2: « Match solo » (src/online/campLocal.ts) — the same match object the server runs, stepped on the device by the frame's dt, behind the
 * `CampFeed` the world draws a match through. One person, the AI everywhere else; no server, no money.
 */
const solo = (o: Partial<LocalOptions> = {}) => new LocalCamp({ hub: 'corniche', perSide: 3, level: 1, team: 0, name: 'Awa', look: 4, seed: 21, ...o });
/** `s` seconds of frames at 60 a second. */
const frames = (c: LocalCamp, s: number, each?: () => void) => { for (let i = 0; i < Math.round(s * 60); i++) { c.step(1 / 60); each?.(); } };

describe('Grand Camp solo: a match on the device', () => {
  it('me and the AI: 2 × (a side + a keeper) bodies for 3, 5 and 7 a side, each with a name and a look; mine are my own', () => {
    for (const perSide of [3, 5, 7] as const) for (const team of [0, 1] as const) {
      const c: CampFeed = solo({ perSide, team, app: 'maillot' });
      expect(c.kind).toBe('local'); expect(c.hub).toBe('corniche'); expect(c.me()).toBe(LOCAL_SID);
      expect(c.teams()).toEqual(['Rouge', 'Jaune']);
      const cast = c.cast(), v = c.view()!;
      expect(cast.length).toBe(2 * (perSide + 1)); expect(v.players.length).toBe(2 * (perSide + 1));
      expect(cast.filter(p => !p.ai)).toEqual([{ sid: LOCAL_SID, team, keeper: false, ai: false, name: 'Awa', look: 4, app: 'maillot' }]);
      expect(cast.filter(p => p.keeper).map(p => [p.sid, p.team])).toEqual([[CAMP_KEEPER_SID, 0], [CAMP_KEEPER_SID + 1, 1]]);
      for (const t of [0, 1]) expect(cast.filter(p => p.team === t).length).toBe(perSide + 1);
      for (const p of cast.filter(x => x.ai)) {
        expect(isAiSid(p.sid)).toBe(true); expect(p.sid).toBeGreaterThanOrEqual(CAMP_AI_SID);
        expect(CAMP_AI_NAMES).toContain(p.name); expect(Number.isInteger(p.look) && p.look >= 0).toBe(true);
      }
      expect(new Set(cast.filter(p => p.ai).map(p => p.name)).size).toBe(cast.length - 1);          // no two of them with the same name
      // the view: every body with its team and its state, mine among them and as `me`
      expect(v.players.map(p => p.sid).sort((a, b) => a - b)).toEqual(cast.map(p => p.sid).sort((a, b) => a - b));
      for (const p of v.players) { expect(p.team).toBe(cast.find(x => x.sid === p.sid)!.team); expect(p.st).toBe(ST.free); expect([p.x, p.z, p.f, p.t, p.d, p.lx, p.lz].every(Number.isFinite)).toBe(true); }
      const mine = v.players.find(p => p.sid === LOCAL_SID)!;
      expect(v.me).toEqual({ x: mine.x, z: mine.z, vx: mine.vx, vz: mine.vz, f: mine.f });
      expect(v).toMatchObject({ phase: 'kickoff', clock: 0, half: 1, score: [0, 0], own: -1, ownTeam: -1 });
      expect(v.taker).toBe(team === 0 ? LOCAL_SID : v.taker); expect(v.taker).toBeGreaterThanOrEqual(0);   // the first kick-off is team 0's centre forward's: me when I play there
      expect(v.ball).toMatchObject({ x: 0, z: 0 });
    }
    expect(solo({ teams: ['Médina', 'Fass'] }).teams()).toEqual(['Médina', 'Fass']);
    expect(solo({ level: 2 }).match.sim.level).toBe(2); expect(solo().match).toMatchObject({ goals: CAMP_MATCH.goals, seconds: CAMP_MATCH.seconds, hz: 60, sub: 1 });
  });
  it('it steps with the frame’s dt at the engine’s own rate: 60 steps for a second of frames however they are cut, a quarter of a second at most for one long frame', () => {
    const a = solo(), b = solo(), c = solo();
    frames(a, 2);
    for (let i = 0; i < 48; i++) b.step(1 / 24);                                          // slower frames, the same two seconds
    for (let i = 0; i < 288; i++) c.step(1 / 144);
    expect(a.match.sim.tick).toBe(120);
    expect(Math.abs(b.match.sim.tick - 120)).toBeLessThanOrEqual(1); expect(Math.abs(c.match.sim.tick - 120)).toBeLessThanOrEqual(1);
    const d = solo();
    d.step(5);                                                                            // a tab that slept: not caught up
    expect(d.match.sim.tick).toBe(Math.round(0.25 / ENGINE_DT));
    d.step(0); d.step(-1);
    expect(d.match.sim.tick).toBeLessThanOrEqual(Math.round(0.25 / ENGINE_DT));
    // the same seed and the same frames: the same match
    const e = solo(), f = solo(), g = solo({ seed: 22 });
    for (const x of [e, f, g]) { for (let i = 0; i < 600; i++) { x.input(Math.sin(i / 40), Math.cos(i / 40), 0, i % 90 === 30 ? 'pass' : i % 90 === 60 ? 'dribble' : undefined); x.step(1 / 60); } }
    expect(JSON.stringify(f.view())).toBe(JSON.stringify(e.view()));
    expect(JSON.stringify(g.view())).not.toBe(JSON.stringify(e.view()));
  });
  it('my stick moves the body I steer, my actions are mine to ask; the view is drawn between two steps (no jump from frame to frame, a change of body apart)', () => {
    const c = solo({ team: 1, perSide: 5 });                                              // (team 1: the AI kicks off)
    frames(c, 2.5);
    expect(c.view()!.phase).toBe('play');
    // Grand Camp 3: `me()` is the body I steer now — it changes (a teammate on the ball, a loose ball nearer another): each is followed while it is mine
    let jump = 0, top = 0, ran = 0, sid = c.me(), was = { ...c.view()!.me! };
    const mine = new Set([sid]);
    for (let i = 0; i < 150; i++) {
      c.input(0, 1, 0);
      c.step(1 / 144 + (i % 3) * 0.004);                                                  // uneven frames
      const v = c.view()!, me = v.me!, now = c.me();
      expect(c.match.bodyOf(LOCAL_SID)).toBe(now); expect(v.ctl).toEqual([[LOCAL_SID, now]]);
      const row = v.players.find(p => p.sid === now)!;
      expect(me).toEqual({ x: row.x, z: row.z, vx: row.vx, vz: row.vz, f: row.f });       // `me` is that body's row
      expect(c.match.sim.get(now)).toMatchObject({ human: true, team: 1, keeper: false });
      if (now === sid) { jump = Math.max(jump, Math.hypot(me.x - was.x, me.z - was.z)); ran += me.z - was.z; }
      top = Math.max(top, Math.hypot(me.vx, me.vz)); was = { ...me }; sid = now; mine.add(now);
    }
    expect(ran).toBeGreaterThan(4);                                                       // up the pitch where the stick points, whichever body it was
    expect(jump).toBeLessThan(0.35);                                                      // a frame's worth of running at most (a lunge apart)
    expect(top).toBeGreaterThan(5);
    const now = c.view()!.me!;
    expect(Math.abs(now.x)).toBeLessThanOrEqual(PITCH.ex); expect(Math.abs(now.z)).toBeLessThanOrEqual(PITCH.ez);
    // only ever one body of mine at a time: the ones I left are the AI's again
    const sim = c.match.sim;
    expect(sim.players.filter(p => p.human).map(p => p.id)).toEqual([c.me()]);
    for (const id of mine) expect(c.cast().find(p => p.sid === id)).toMatchObject({ team: 1, keeper: false });
    // « tackle » without the ball: my body goes into a tackle when the ball is in reach, waits for it otherwise — never a kick (the same engine, the same rules)
    if (sim.ownerTeam() === 0) {
      const body = sim.get(c.me())!;
      c.input(0, 1, 0, 'tackle');
      expect(c.me()).toBe(body.id);
      expect(body.st === ST.tackle || body.st === ST.slide || body.tkl > sim.t).toBe(true);
    }
    // the stick is counted like a client's: every frame applied, in order
    expect(c.match.seats.get(LOCAL_SID)!.seq).toBeGreaterThanOrEqual(150); expect(c.match.stats.inputs).toBe(c.match.seats.get(LOCAL_SID)!.seq);
  });
  it('events reach the listeners as they happen, numbered in order; a listener can leave, and one that throws stops nobody', () => {
    const c = solo({ seconds: 20, team: 1 });
    const heard: CampEvent[] = [], other: number[] = [];
    const off = c.onEvent(e => heard.push(e));
    c.onEvent(() => { throw new Error('a listener of its own'); });
    const off2 = c.onEvent(e => other.push(e.n));
    frames(c, 6);
    expect(heard.length).toBeGreaterThan(2);
    expect(heard.map(e => e.n)).toEqual(heard.map((_, i) => heard[0].n + i));
    expect(other).toEqual(heard.map(e => e.n));
    expect(heard.some(e => e.k === 'pass')).toBe(true);                                   // the AI's kick-off
    expect(c.match.events.slice(-heard.length)).toEqual(heard);
    off();
    const n = heard.length;
    let i = 0;
    frames(c, 6, () => c.input(1, 0, Math.PI / 2, i++ % 40 === 0 ? 'pass' : undefined));  // (I play on: a body of mine standing still on the ball stops the game)
    expect(heard.length).toBe(n); expect(other.length).toBeGreaterThan(n);
    off2();
  });
  it('`over` after full time: half time on the way, a `full` event last, then nothing more — the score stays', () => {
    const c = solo({ seconds: 16, team: 1, seed: 5 });
    const heard: CampEvent[] = [];
    c.onEvent(e => heard.push(e));
    expect(c.over).toBe(false);
    let n = 0;
    while (!c.over && n++ < 60 * 90) c.step(1 / 60);
    expect(c.over).toBe(true);
    expect(heard[heard.length - 1]).toMatchObject({ k: 'full', sc: c.match.score });
    expect(heard.filter(e => e.k === 'half').length).toBe(1);
    const v = c.view()!;
    expect(v.phase).toBe('over'); expect(v.clock).toBeGreaterThanOrEqual(16); expect(v.half).toBe(2); expect(v.score).toEqual(c.match.score);
    expect(v.taker).toBe(-1);
    const tick = c.match.sim.tick, count = heard.length;
    frames(c, 1); c.input(1, 0, 0, 'shot', 1);
    expect(c.match.sim.tick).toBe(tick); expect(heard.length).toBe(count);
    expect(c.view()!.players.length).toBe(8);                                             // still there to be drawn under the result
  });
  it('first to the goals asked for ends it before the clock (a solo match to one goal, the AI playing my body too)', () => {
    const c = solo({ goals: 1, seed: 9, perSide: 5 });
    c.match.drop(LOCAL_SID);                                                              // (the AI plays for me: a goal comes without a script)
    let n = 0;
    while (!c.over && n++ < 60 * 300) c.step(1 / 60);
    expect(c.over).toBe(true);
    expect(Math.max(...c.match.score)).toBeLessThanOrEqual(1);
    if (Math.max(...c.match.score) === 1) { expect(c.match.clock).toBeLessThan(CAMP_MATCH.seconds); expect(c.match.winner).not.toBeNull(); }
    else expect(c.match.clock).toBeGreaterThanOrEqual(CAMP_MATCH.seconds);
  });
});

describe('Grand Camp solo: the AI’s names and looks', () => {
  it('`campAiPlayer` is stable for the same (seed, pitch number) — every device of a match names the same bodies the same — and varies with either', () => {
    for (const seed of [1, 7, 123456789, -5, 0]) for (const sid of [CAMP_AI_SID, CAMP_AI_SID + 6, CAMP_KEEPER_SID, CAMP_KEEPER_SID + 1]) {
      const a = campAiPlayer(seed, sid), b = campAiPlayer(seed, sid);
      expect(b).toEqual(a);
      expect(CAMP_AI_NAMES).toContain(a.name);
      expect(Number.isInteger(a.look)).toBe(true); expect(a.look).toBeGreaterThanOrEqual(0); expect(a.look).toBeLessThan(12);
    }
    const names = (seed: number) => Array.from({ length: 12 }, (_, i) => campAiPlayer(seed, CAMP_AI_SID + i).name);
    expect(new Set(names(3)).size).toBeGreaterThan(4);                                    // by pitch number
    expect(names(3)).not.toEqual(names(4));                                               // by seed
    expect(new Set(Array.from({ length: 40 }, (_, i) => campAiPlayer(i + 1, CAMP_AI_SID).look)).size).toBeGreaterThan(4);
    expect(new Set(CAMP_AI_NAMES).size).toBe(CAMP_AI_NAMES.length);
    // a solo match's cast is the same again for the same seed
    const cast = (seed: number) => new LocalCamp({ hub: 'corniche', perSide: 5, level: 1, team: 0, name: 'Awa', look: 1, seed }).cast().map(p => `${p.sid}:${p.name}:${p.look}`);
    expect(cast(77)).toEqual(cast(77)); expect(cast(77)).not.toEqual(cast(78));
  });
});
