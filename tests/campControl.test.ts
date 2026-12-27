import { describe, expect, it } from 'vitest';
import { ATTR_K } from '../src/game/footballSim';
import { rng } from '../src/core/rng';
import { BODY, JOG_GRAND, RUN_EASY, SPRINT, ST, type EEvent } from '../src/multiplayer/campEngine';
import { CAMP_KEEPER_SID, CampMatch, type CampSeatIn } from '../src/multiplayer/campMatch';
import { CAMP_VERSION, decodeSnap, encodeSnap, parseCampClient, parseCampServer, type CampAction, type CampEvent } from '../src/multiplayer/campProtocol';
import { giveBall, putBall, run, scene, type SceneBody } from './helpers/campWatch';

/**
 * Grand Camp 3: team control (src/multiplayer/campMatch.ts « whose body »). A person — a seat, a pitch number — steers a BODY that changes during
 * the match: the receiver of their pass, a teammate who has the ball, a better-placed one at a loose ball (not more often than its cooldown),
 * the next best placed at CHANGER; never a keeper, never a body another person steers. With it, the pad's new actions as the engine plays them:
 * « tackle » that is only ever a tackle, SPRINT held, the through ball.
 *
 * The scenes are a real match put where the test needs it: play on, the AI's thinking switched off (`still`) so nobody moves but as the test says.
 */
const of = <E extends { k: string }>(ev: readonly E[], k: string) => ev.filter(e => e.k === k);
/** A match in open play, everyone standing; `still`: the AI thinks nothing (its bodies stand where they are put). */
/** A match for a test of the pad (`auto`: the change of player by itself in defence; off unless asked, so CHANGER is looked at alone). */
function match(seats: CampSeatIn[], o: { perSide?: number; seed?: number; still?: boolean; auto?: boolean } = {}) {
  const m = new CampMatch(seats, { seed: o.seed ?? 1, perSide: o.perSide ?? 5, hz: 60, autoSwitch: o.auto ?? false }), e = m.sim;
  if (o.still !== false) e.brain = null;
  e.phase = 'play'; e.phaseT = 0; e.taker = -1;
  for (const p of e.players) { p.vx = p.vz = 0; p.rest = 0; }
  m.step();                                                                            // (the first kick-off's event, the ball's path)
  return m;
}
const put = (m: CampMatch, id: number, x: number, z: number, f?: number) => { const p = m.sim.get(id)!; p.x = x; p.z = z; p.vx = p.vz = 0; if (f !== undefined) { p.f = f; p.aim = f; } };
/** The AI's outfield bodies of a team, in pitch-number order. */
const ais = (m: CampMatch, team: 0 | 1) => m.cast.filter(c => c.team === team && c.ai && !c.keeper).map(c => c.sid);
let seq = 1000;
/** One stick frame of `sid` (its counter always newer than the last). */
const send = (m: CampMatch, sid: number, a?: CampAction, mx = 0, mz = 0, hold = 0) => m.input(sid, ++seq, mx, mz, Math.hypot(mx, mz) > 0 ? Math.atan2(mx, mz) : 0, a, 0.6, hold);
/** Steps `s` seconds (60 a second), or until `stop`; the events told. */
function play(m: CampMatch, s: number, stop?: (m: CampMatch) => boolean | void): CampEvent[] {
  const out: CampEvent[] = [];
  for (let i = 0; i < Math.round(s * 60) && m.stage !== 'over'; i++) { out.push(...m.step()); if (stop?.(m) === true) break; }
  return out;
}
/** What must hold of « whose body is whose » at any moment. */
function sound(m: CampMatch, why = '') {
  const ctl = m.snapshot().ctl, bodies = ctl.map(c => c[1]);
  expect(new Set(bodies).size, `${why}: one person a body`).toBe(bodies.length);
  expect(ctl.map(c => c[0]), why).toEqual([...m.seats.values()].filter(s => s.on).map(s => s.sid));
  for (const [sid, body] of ctl) {
    const p = m.sim.get(body)!, seat = m.seats.get(sid)!;
    expect(m.bodyOf(sid), why).toBe(body);
    expect({ team: p.team, keeper: p.keeper, human: p.human }, `${why}: ${sid} → ${body}`).toEqual({ team: seat.team, keeper: false, human: true });
  }
  // and nobody else is a person's: the bodies left behind are the AI's again
  expect(m.sim.players.filter(p => p.human).map(p => p.id).sort((a, b) => a - b), why).toEqual([...bodies].sort((a, b) => a - b));
}

describe('Grand Camp control: the body follows the ball', () => {
  it('at kick-off everyone steers their own body (`bodyOf`, the snapshot’s `ctl`); a pitch number that is nobody’s steers nothing', () => {
    const m = new CampMatch([{ sid: 1, team: 0 }, { sid: 2, team: 0 }, { sid: 3, team: 1 }], { seed: 2, perSide: 5 });
    expect([1, 2, 3].map(sid => m.bodyOf(sid))).toEqual([1, 2, 3]);
    expect(m.snapshot().ctl).toEqual([[1, 1], [2, 2], [3, 3]]);
    expect(m.bodyOf(9)).toBe(-1); expect(m.bodyOf(ais(m, 0)[0])).toBe(-1); expect(m.bodyOf(CAMP_KEEPER_SID)).toBe(-1);
    sound(m);
    expect(new CampMatch([], { seed: 2 }).snapshot().ctl).toEqual([]);                  // the AI alone: nobody steers anything
  });
  it('after a person’s pass the receiver is theirs: the stick moves him now, the body they left is the AI’s, the snapshot says so', () => {
    const m = match([{ sid: 1, team: 0 }]), e = m.sim, [a, b] = ais(m, 0);
    put(m, 1, -6, 0, Math.PI / 2); put(m, a, 2, 1.5); put(m, b, -14, -8);
    for (const id of ais(m, 1)) put(m, id, 15, 10);
    giveBall(e, 1);
    send(m, 1, 'pass', 1, 0);
    expect(m.bodyOf(1)).toBe(1);                                                        // not before the ball is struck
    const ev = play(m, 1, x => x.bodyOf(1) !== 1);
    expect(of(ev, 'pass')).toMatchObject([{ who: 1, to: a, team: 0 }]);
    expect(m.bodyOf(1)).toBe(a);
    expect(e.get(a)!.human).toBe(true); expect(e.get(1)!.human).toBe(false);
    const s = m.snapshot();
    expect(s.ctl).toEqual([[1, a]]);
    // the row of the body I steer carries my stick counter (what a client's prediction replays from); the one I left, none
    expect(s.players.find(p => p.sid === a)!.seq).toBe(m.seats.get(1)!.seq); expect(s.players.find(p => p.sid === 1)!.seq).toBe(0);
    sound(m);
    // my stick is the receiver's now — and only his (with the ball on its way to him he goes to meet it whatever the stick: then it is all mine)
    play(m, 2, x => x.sim.owner === a);
    expect(e.owner).toBe(a);
    const at = { x: e.get(a)!.x, z: e.get(a)!.z }, old = { x: e.get(1)!.x, z: e.get(1)!.z };
    for (let i = 0; i < 30; i++) { send(m, 1, undefined, 0, -1); m.step(); }
    expect(e.get(a)!.z - at.z).toBeLessThan(-1.5);
    expect(Math.hypot(e.get(1)!.x - old.x, e.get(1)!.z - old.z)).toBeLessThan(0.5);     // (the AI's again, and the AI is switched off here)
    expect(m.bodyOf(1)).toBe(a);
  });
  it('a teammate of the AI on the ball is the nearest person’s to play — the other person keeps their own body', () => {
    const m = match([{ sid: 1, team: 0 }, { sid: 2, team: 0 }, { sid: 3, team: 1 }]), e = m.sim, [a] = ais(m, 0);
    put(m, a, 0, 0, Math.PI / 2); put(m, 1, -12, 6); put(m, 2, -3, -2); put(m, 3, 14, 9);
    for (const id of ais(m, 1)) put(m, id, 15, -10);
    giveBall(e, a);
    play(m, 0.1);
    expect(m.bodyOf(2)).toBe(a); expect(m.bodyOf(1)).toBe(1); expect(m.bodyOf(3)).toBe(3);
    expect(e.get(2)!.human).toBe(false);
    sound(m);
    // the keeper with the ball in his hands is never a person's
    const k = match([{ sid: 1, team: 0 }]);
    put(k, 1, -15, 2); giveBall(k.sim, CAMP_KEEPER_SID);
    play(k, 0.3);
    expect(k.bodyOf(1)).toBe(1); expect(k.sim.get(CAMP_KEEPER_SID)!.human).toBe(false);
  });
  it('a pass to a body another person steers leaves both where they are', () => {
    const m = match([{ sid: 1, team: 0 }, { sid: 2, team: 0 }], { perSide: 3 }), e = m.sim, [a] = ais(m, 0);
    put(m, 1, -6, 0, Math.PI / 2); put(m, 2, 1, 0.5); put(m, a, -15, 9);
    for (const id of ais(m, 1)) put(m, id, 16, -10);
    giveBall(e, 1);
    send(m, 1, 'pass', 1, 0);
    const ev = play(m, 0.6);
    expect(of(ev, 'pass')).toMatchObject([{ who: 1, to: 2 }]);
    expect([m.bodyOf(1), m.bodyOf(2)]).toEqual([1, 2]);
    sound(m);
  });
});

describe('Grand Camp control: CHANGER', () => {
  /** Five a side, me (1) far from the play, an opponent standing on the ball at (−5, 0); my four teammates where the test puts them. */
  function defending() {
    const m = match([{ sid: 1, team: 0 }]), e = m.sim, mates = ais(m, 0), opp = ais(m, 1);
    put(m, 1, 12, -8);
    put(m, mates[0], -7, 0.5);                                                          // goal-side of the ball, 2 m from it
    put(m, mates[1], -2, 0);                                                            // 3 m from it — but upfield of it: beaten
    put(m, mates[2], -10, 2);                                                           // goal-side, 5 m
    put(m, mates[3], 10, 8);                                                            // far
    put(m, opp[0], -5, 0, -Math.PI / 2); opp.slice(1).forEach((id, i) => put(m, id, 14, -10 + i * 5));
    giveBall(e, opp[0], 0.4);
    m.step();
    expect(e.ownerTeam()).toBe(1); expect(m.bodyOf(1)).toBe(1);
    return { m, e, mates, opp };
  }
  it('« switch » while the opponents have the ball gives me the teammate best placed for it — the nearest goal-side of the ball; pressed again, the next one, and round again', () => {
    const { m, e, mates } = defending();
    send(m, 1, 'switch');
    expect(m.bodyOf(1)).toBe(mates[0]);
    expect(e.get(mates[0])!.human).toBe(true); expect(e.get(1)!.human).toBe(false);
    sound(m, 'first press');
    const seen = [m.bodyOf(1)];
    for (let i = 0; i < 4; i++) { send(m, 1, 'switch'); seen.push(m.bodyOf(1)); sound(m, `press ${i + 2}`); }
    // a man goal-side before a nearer one caught upfield; the far one last; my own body is not offered back before the others were; then round again
    expect(seen).toEqual([mates[0], mates[2], mates[1], mates[3], mates[0]]);
    expect(m.sim.stats.passes).toBe(0); expect(e.owner).toBe(ais(m, 1)[0]);            // (nothing was played: only the body changed)
  });
  it('by itself in defence: far from their man on the ball, I am given the teammate best placed to stop him — no CHANGER needed', () => {
    const m = match([{ sid: 1, team: 0 }], { auto: true }), e = m.sim, mates = ais(m, 0), opp = ais(m, 1);
    put(m, 1, 12, -8); put(m, mates[0], -7, 0.5); put(m, mates[1], -2, 0); put(m, mates[2], -10, 2); put(m, mates[3], 10, 8);
    put(m, opp[0], -5, 0, -Math.PI / 2); opp.slice(1).forEach((id, i) => put(m, id, 14, -10 + i * 5));
    giveBall(e, opp[0], 0.4);
    m.step();
    expect(m.bodyOf(1)).toBe(mates[0]);                                                // goal-side of the ball, 2 m from it
  });
  it('by itself, never while I close their man down myself (within 3 m of him)', () => {
    const m = match([{ sid: 1, team: 0 }], { auto: true }), e = m.sim, mates = ais(m, 0), opp = ais(m, 1);
    put(m, 1, -2.6, 0.5); put(m, mates[0], -7, 0.5); mates.slice(1).forEach((id, i) => put(m, id, 10, -8 + i * 6));
    put(m, opp[0], -5, 0, -Math.PI / 2); opp.slice(1).forEach((id, i) => put(m, id, 14, -10 + i * 5));
    giveBall(e, opp[0], 0.4);
    play(m, 2);
    expect(m.bodyOf(1)).toBe(1);
  });
  it('by itself on their pass: as it is struck, I am given the teammate best placed to get to the man it is for', () => {
    const m = match([{ sid: 1, team: 0 }], { auto: true }), e = m.sim, mates = ais(m, 0), opp = ais(m, 1);
    put(m, 1, -3, -2); put(m, mates[0], 6, 9); mates.slice(1).forEach((id, i) => put(m, id, -14, -8 + i * 6));
    put(m, opp[0], -1, -1, -Math.PI / 2); put(m, opp[1], 7, 11); opp.slice(2).forEach((id, i) => put(m, id, 16, -10 + i * 5));
    giveBall(e, opp[0], 0.4);
    const o = e.get(opp[0])!; o.aim = Math.atan2(7 - o.x, 11 - o.z);
    e.ask(opp[0], 'pass', 0.5, opp[1]);
    play(m, 0.4);
    expect(m.bodyOf(1)).toBe(mates[0]);
  });
  it('« switch » long after the last one starts from the best placed again (not the next in the round)', () => {
    const { m, mates } = defending();
    send(m, 1, 'switch'); send(m, 1, 'switch');
    expect(m.bodyOf(1)).toBe(mates[2]);
    play(m, 2.6);                                                                       // (the opponent stands on the ball: nothing changes by itself)
    expect(m.bodyOf(1)).toBe(mates[2]);
    send(m, 1, 'switch');
    expect(m.bodyOf(1)).toBe(mates[0]);
  });
  it('Grand Camp 4: « ✕ » without the ball while the opponents have it is no change of player (CHANGER is its own button: ✕ held is contain); with my team on the ball it is a call, and my body stays mine', () => {
    const { m, e, mates, opp } = defending();
    send(m, 1, 'pass');
    expect(m.bodyOf(1)).toBe(1); expect(m.bodyOf(1)).not.toBe(mates[0]);
    expect(e.get(mates[0])!.call).toBeLessThanOrEqual(e.t);
    // my team's ball (a teammate of another person... here: a pass of ours on its way to nobody of mine): « pass » calls for it
    const n = match([{ sid: 1, team: 0 }, { sid: 2, team: 0 }], { perSide: 3 });
    put(n, 1, -8, 6); put(n, 2, 0, 0, Math.PI / 2); for (const id of ais(n, 1)) put(n, id, 15, 10);
    giveBall(n.sim, 2); n.step();
    send(n, 1, 'pass');
    expect(n.bodyOf(1)).toBe(1); expect(n.sim.get(1)!.call).toBeGreaterThan(n.sim.t);
    expect(opp.length).toBe(5);
  });
  it('the stick and SPRINT held go with me to the new body; the old one is let go', () => {
    const { m, e, mates } = defending();
    send(m, 1, undefined, 0, 1, 1);
    expect(e.get(1)).toMatchObject({ ix: 0, iz: 1, sprint: true });
    send(m, 1, 'switch', 0, 1, 1);
    expect(e.get(mates[0])).toMatchObject({ human: true, ix: 0, iz: 1, sprint: true });
    expect(e.get(1)).toMatchObject({ human: false, ix: 0, iz: 0, sprint: false });
  });
  it('two people in a team: « switch » never gives one the other’s body, however often it is pressed — nor does anything else in a whole match', () => {
    const m = match([{ sid: 1, team: 0 }, { sid: 2, team: 0 }, { sid: 3, team: 1 }], { perSide: 3 }), e = m.sim, [a] = ais(m, 0), opp = ais(m, 1);
    // the opponent on the ball; the other person right beside it (the best placed by far), the one AI teammate far, me further
    put(m, opp[0], -5, 0, -Math.PI / 2); put(m, opp[1], 15, 10); put(m, 3, 15, -10);
    put(m, 2, -6.5, 0.3); put(m, a, 6, 6); put(m, 1, 12, -8);
    giveBall(e, opp[0], 0.4); m.step();
    const mine: number[] = [];
    for (let i = 0; i < 8; i++) { send(m, 1, 'switch'); mine.push(m.bodyOf(1)); expect(m.bodyOf(2)).toBe(2); expect(e.get(2)!.human).toBe(true); sound(m, `press ${i + 1}`); }
    expect(mine).toEqual([a, 1, a, 1, a, 1, a, 1]);                                     // the one free teammate and my own body, turn about
    // and she cannot take mine
    for (let i = 0; i < 4; i++) { send(m, 2, 'switch'); expect(m.bodyOf(2)).not.toBe(m.bodyOf(1)); sound(m, `her press ${i + 1}`); }
    // a whole stretch of a real match (the AI thinking), four people pressing everything at random: the same holds at every tick
    const g = new CampMatch([{ sid: 1, team: 0 }, { sid: 2, team: 0 }, { sid: 3, team: 1 }, { sid: 4, team: 1 }], { seed: 9, perSide: 5 }), r = rng(31);
    const acts: (CampAction | undefined)[] = ['pass', 'through', 'shot', 'dribble', 'switch', 'tackle'];
    let changes = 0, was = g.snapshot().ctl.map(c => c[1]);
    for (let i = 0; i < 20 * 60 && g.stage !== 'over'; i++) {
      for (const sid of [1, 2, 3, 4]) {
        const me = g.sim.get(g.bodyOf(sid))!, b = g.sim.ball, dx = b.x - me.x, dz = b.z - me.z, l = Math.hypot(dx, dz) || 1, roll = r();
        g.input(sid, i + 1, dx / l, dz / l, Math.atan2(dx, dz), roll < 0.12 ? acts[Math.floor(r() * acts.length)] : undefined, r(), r() < 0.5 ? 1 : 0);
      }
      g.step();
      sound(g, `tick ${i}`);
      const now = g.snapshot().ctl.map(c => c[1]);
      changes += now.filter((x, k) => x !== was[k]).length; was = now;
    }
    expect(changes).toBeGreaterThan(20);                                                // (bodies did change hands: the rule was tried)
  });
  it('a person who dropped: the body they had is the AI’s (off the snapshot’s `ctl`); back, it is theirs again — or a free one, when a teammate took it meanwhile', () => {
    const { m, e, mates } = defending();
    send(m, 1, 'switch');
    m.drop(1);
    expect(e.get(mates[0])!.human).toBe(false); expect(m.snapshot().ctl).toEqual([]);
    send(m, 1, 'switch'); expect(m.bodyOf(1)).toBe(mates[0]);                           // (a dropped seat's frames are not played)
    m.back(1);
    expect(m.bodyOf(1)).toBe(mates[0]); expect(e.get(mates[0])!.human).toBe(true); expect(m.snapshot().ctl).toEqual([[1, mates[0]]]);
    sound(m);
    m.gone(1);
    expect(e.get(mates[0])!.human).toBe(false); expect(m.snapshot().ctl).toEqual([]);
    expect(e.players.some(p => p.human)).toBe(false);
    // two people: she drops while steering the AI's body, he takes it; back, she has another one (her own, free again)
    const t = match([{ sid: 1, team: 0 }, { sid: 2, team: 0 }, { sid: 3, team: 1 }], { perSide: 3 }), [a] = ais(t, 0), opp = ais(t, 1);
    put(t, opp[0], -5, 0, -Math.PI / 2); put(t, opp[1], 15, 10); put(t, 3, 15, -10);
    put(t, a, -6.5, 0.3); put(t, 1, 12, -8); put(t, 2, 10, 8);
    giveBall(t.sim, opp[0], 0.4); t.step();
    send(t, 2, 'switch'); expect(t.bodyOf(2)).toBe(a);
    t.drop(2);
    send(t, 1, 'switch'); expect(t.bodyOf(1)).toBe(a);
    t.back(2);
    expect(t.bodyOf(1)).toBe(a); expect(t.bodyOf(2)).not.toBe(a); expect(t.sim.get(t.bodyOf(2))).toMatchObject({ team: 0, keeper: false, human: true });
    sound(t);
  });
});

describe('Grand Camp control: the change by itself at a loose ball', () => {
  it('a loose ball far from me and near a teammate: he is mine — and not again before the cooldown, however the ball moves', () => {
    const m = match([{ sid: 1, team: 0 }]), e = m.sim, [a, b, c] = ais(m, 0);
    put(m, 1, 14, -9); put(m, a, -8, 4); put(m, b, 6, 8); put(m, c, -15, -9);
    for (const id of ais(m, 1)) put(m, id, 17, 12);
    const COOLDOWN = 0.9;
    putBall(e, -8, 1.5);                                                                // at rest, 2.5 m from `a`: nobody is on it, nobody touches it
    play(m, 0.1);
    expect(m.bodyOf(1)).toBe(a);
    const first = m.seats.get(1)!.at;
    sound(m);
    // the ball is somewhere else at once, by a teammate better placed by far: not before the cooldown is over
    putBall(e, 6, 5.5);
    const ev = play(m, 2, x => x.bodyOf(1) !== a);
    expect(m.bodyOf(1)).toBe(b);
    expect(e.t - first).toBeGreaterThan(COOLDOWN); expect(e.t - first).toBeLessThan(COOLDOWN + 0.1);
    expect(ev.filter(x => x.k !== 'kickoff')).toEqual([]);                              // (nothing was played: the change was the loose ball's)
    // and again
    const second = m.seats.get(1)!.at;
    expect(second).toBeCloseTo(e.t, 6);
    putBall(e, -8, 1.5);
    play(m, 2, x => x.bodyOf(1) !== b);
    expect(m.bodyOf(1)).toBe(a); expect(e.t - second).toBeGreaterThan(COOLDOWN);
  });
  it('not for a little: a teammate barely better placed than me does not take my stick away', () => {
    const m = match([{ sid: 1, team: 0 }]), e = m.sim, [a] = ais(m, 0);
    for (const id of [...ais(m, 0), ...ais(m, 1)]) put(m, id, 16, 12 - (id % 10) * 2);
    put(m, 1, -8, -2); put(m, a, -8, 4);                                               // me 3.5 m from the ball, him 2.5 m
    putBall(e, -8, 1.5);
    play(m, 2);
    expect(m.bodyOf(1)).toBe(1);
  });
  it('in a whole match no two changes by themselves at a loose ball come closer together than the cooldown', () => {
    // a person who runs after the ball and never plays it (so every change of body is the match’s own doing), over several seeds (the keeper rolls the ball out to feet now: loose balls are rarer)
    let autos = 0;
    for (const seed of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) {
      const m = new CampMatch([{ sid: 1, team: 0 }], { seed, perSide: 5, hz: 60 }), e = m.sim;
      let body = m.bodyOf(1), last = -9;
      for (let i = 0; i < 60 * 90 && m.stage !== 'over'; i++) {
        const me = e.get(body)!, dx = e.ball.x - me.x, dz = e.ball.z - me.z, l = Math.hypot(dx, dz) || 1;
        m.input(1, i + 1, (dx / l) * 0.3, (dz / l) * 0.3, Math.atan2(dx, dz));
        const ev = m.step(), now = m.bodyOf(1);
        if (now !== body) {
          // by itself at a loose ball: nobody has it, no pass is on its way, none was struck this step
          const auto = e.owner !== now && e.ownerTeam() === null && !ev.some(x => x.k === 'pass');
          if (auto) { autos++; expect(e.t - last, `seed ${seed} at ${e.t.toFixed(2)} s`).toBeGreaterThan(0.9 - 1e-9); }
          last = e.t; body = now;
        }
        sound(m, `seed ${seed} step ${i}`);
      }
    }
    expect(autos).toBeGreaterThan(0);
  });
});

describe('Grand Camp control: the pad’s actions as the engine plays them', () => {
  const A = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 1, team: 0, slot: 0, x: -5, z: 0, ...o });        // team 0 attacks +x
  const D = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 11, team: 1, slot: 0, x: 0, z: 0, ...o });
  it('« tackle » asked again and again — before, while and just after the ball is won — never becomes a kick: no pass, no shot, no wind-up', () => {
    let won = 0, kicked = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const e = scene([A(), D({ x: 1, z: 0.3, f: -Math.PI / 2 })], { seed });
      giveBall(e, 1); e.input(1, 1, 0);
      let had = false;
      const chase = (x: typeof e) => { const p = x.get(11)!, dx = x.ball.x - p.x, dz = x.ball.z - p.z, l = Math.hypot(dx, dz) || 1; x.input(11, dx / l, dz / l); };
      const ev = run(e, 5, x => {
        const p = x.get(11)!;
        chase(x); x.ask(11, 'tackle');                                                            // a thumb that keeps hammering the button
        if (x.owner === 11) had = true;
        expect(p.st === ST.windup || p.st === ST.follow, `seed ${seed} at ${x.t.toFixed(2)}`).toBe(false);
      });
      if (had) won++;
      expect(ev.filter(x => (x.k === 'pass' || x.k === 'shot' || x.k === 'whiff') && x.who === 11), `seed ${seed}`).toEqual([]);
      expect(e.get(11)!.ask).toBeNull();                                                // nor kept for later
      // the same thumb on « tir »: the moment the ball is his, it is struck (what « tackle » is there to avoid)
      const f = scene([A(), D({ x: 1, z: 0.3, f: -Math.PI / 2 })], { seed });
      giveBall(f, 1); f.input(1, 1, 0);
      const fv = run(f, 5, x => { chase(x); x.ask(11, 'shot'); });
      if (fv.some(x => (x.k === 'pass' || x.k === 'shot') && x.who === 11)) kicked++;
    }
    expect(won).toBeGreaterThan(8);                                                     // (he did win it in many of them: the rule was tried)
    expect(kicked).toBeGreaterThan(8);
    // with the ball at my own foot, or a teammate's: nothing at all
    const mine = scene([A(), A({ id: 2, slot: 1, x: 3, z: 4 }), D({ x: 9 })], { seed: 2 });
    giveBall(mine, 1);
    mine.ask(1, 'tackle'); mine.ask(2, 'tackle');
    expect(run(mine, 0.5)).toEqual([]);
    expect(mine.get(1)).toMatchObject({ st: ST.free, tkl: 0 }); expect(mine.get(2)).toMatchObject({ st: ST.free, tkl: 0 });
    expect(mine.owner).toBe(1); expect(mine.stats).toMatchObject({ tackles: 0, slides: 0, passes: 0, shots: 0 });
  });
  it('through the match too: the frame’s « tackle » on the ball I just won plays nothing', () => {
    const m = match([{ sid: 1, team: 0 }], { perSide: 3 }), e = m.sim;
    for (const id of [...ais(m, 0), ...ais(m, 1)]) put(m, id, 15, 10 - (id % 10) * 3);
    put(m, 1, -5, 0, Math.PI / 2); giveBall(e, 1);
    send(m, 1, 'tackle', 1, 0);
    const ev = play(m, 0.5, x => { send(x, 1, 'tackle', 1, 0); });
    expect(ev.filter(x => x.k !== 'kickoff')).toEqual([]);
    expect(e.owner).toBe(1); expect(e.stats).toMatchObject({ passes: 0, shots: 0, tackles: 0, slides: 0 });
  });
  it('SPRINT held (hold bit 1) is over the plain pace (Grand Camp: SPRINT), without it a person jogs (JOG_GRAND) — a real gap between the two, on the stick alone and with the ball', () => {
    const top = (hold: number, ball: boolean) => {
      const e = scene([A({ x: -15 })], { seed: 1 });
      if (ball) giveBall(e, 1);
      e.input(1, 1, 0, hold);
      let v = 0; const x0 = e.get(1)!.x;
      run(e, 2, x => { v = Math.max(v, Math.hypot(x.get(1)!.vx, x.get(1)!.vz)); });
      return { v, ran: e.get(1)!.x - x0, e };
    };
    const easy = top(0, false), fast = top(1, false);
    expect(fast.v).toBeCloseTo(BODY.run * SPRINT, 6); expect(easy.v).toBeCloseTo(BODY.run * JOG_GRAND, 6);
    expect(fast.v / easy.v).toBeGreaterThan(1.4);                                       // a meaningful change of pace
    expect(fast.ran).toBeGreaterThan(easy.ran + 1.5);
    expect(JOG_GRAND).toBeLessThan(1); expect(JOG_GRAND).toBeGreaterThan(0.6);
    expect(top(2, false).v).toBeCloseTo(easy.v, 6);                                    // (bit 2 is the keeper's call, not a sprint)
    expect(top(3, false).v).toBeCloseTo(fast.v, 6);
    // with the ball at the foot: the same share of the dribbling pace, the ball still his
    const dEasy = top(0, true), dFast = top(1, true);
    expect(dFast.v).toBeLessThanOrEqual(BODY.ballRun * SPRINT + 1e-9); expect(dFast.v).toBeGreaterThan(BODY.ballRun * SPRINT * 0.97);
    expect(dFast.v).toBeGreaterThan(BODY.run);                                         // a person sprinting with the ball is quicker than a defender's plain pace: he can get away
    expect(dEasy.v).toBeLessThanOrEqual(BODY.ballRun * JOG_GRAND + 1e-9); expect(dEasy.v).toBeGreaterThan(BODY.ballRun * JOG_GRAND * 0.97);
    expect(dFast.ran).toBeGreaterThan(dEasy.ran + 1);
    expect(dEasy.e.owner).toBe(1); expect(dFast.e.owner).toBe(1);
    // the AI's bodies have no button: their pace is their own
    const ai = scene([A({ x: -15, human: false })], { seed: 1 });
    ai.get(1)!.mx = 1; let v = 0;
    run(ai, 1, x => { v = Math.max(v, Math.hypot(x.get(1)!.vx, x.get(1)!.vz)); });
    expect(v).toBeCloseTo(BODY.run, 6);
  });
  it('the frame’s hold bits reach the body through the match: faster with bit 1 than without, let go the moment it is', () => {
    const ran = (hold: number) => {
      const m = match([{ sid: 1, team: 0 }], { perSide: 3 }), e = m.sim;
      for (const id of [...ais(m, 0), ...ais(m, 1)]) put(m, id, 15, 10 - (id % 10) * 3);
      put(m, 1, -15, 0, Math.PI / 2); giveBall(e, 1);                                   // (my ball: SPRINT is a sprint, not the pressing help)
      const x0 = e.get(1)!.x;
      play(m, 1.5, x => { send(x, 1, undefined, 1, 0, hold); });
      return { m, e, d: e.get(1)!.x - x0 };
    };
    const easy = ran(0), fast = ran(1);
    expect(fast.d).toBeGreaterThan(easy.d + 0.8);
    expect(fast.e.get(1)!.sprint).toBe(true); expect(easy.e.get(1)!.sprint).toBe(false);
    send(fast.m, 1, undefined, 1, 0, 0);
    expect(fast.e.get(1)!.sprint).toBe(false);
    play(fast.m, 0.5, x => { send(x, 1, undefined, 1, 0, 0); });
    expect(Math.hypot(fast.e.get(1)!.vx, fast.e.get(1)!.vz)).toBeLessThanOrEqual(BODY.ballRun * RUN_EASY * (1 + ATTR_K.spd * (fast.e.get(1)!.at.spd - 0.6)) + 1e-9);
  });
  it('« through » with the ball: a pass event `d: through`, for the teammate running ahead, played into the space in front of him', () => {
    /** Where the struck ball's line crosses the runner's lane (his z): the x it is played to. */
    const struck = (k: 'through' | 'pass') => {
      const x = scene([A(), A({ id: 2, slot: 1, x: 3, z: 3 }), A({ id: 3, slot: 2, x: -9, z: -4 }), D({ x: 14, z: -8 })], { seed: 1 });
      giveBall(x, 1); x.input(1, 1, 0.4);
      x.ask(1, k);
      const ev: EEvent[] = run(x, 1, y => y.stats.passes > 0);
      const b = x.ball;
      return { e: x, ev, at: b.x + (3 - b.z) * (b.vx / b.vz), speed: Math.hypot(b.vx, b.vz) };
    };
    const thr = struck('through'), e = thr.e;
    expect(of(thr.ev, 'pass')).toMatchObject([{ who: 1, team: 0, to: 2, d: 'through' }]);
    expect(e.stats.passes).toBe(1); expect(e.pass).toMatchObject({ from: 1, to: 2, team: 0 });
    expect(thr.speed).toBeGreaterThan(7);
    // an ordinary pass the same way says so, and is to his feet: the through ball is played well ahead of him, toward the goal
    const feet = struck('pass');
    expect(of(feet.ev, 'pass')).toMatchObject([{ who: 1, to: 2, d: 'pass' }]);
    expect(Math.abs(feet.at - 3)).toBeLessThan(1.5);
    // (the through ball's spot — carried on the event — is well ahead of him on his way to goal, and the ball is struck toward it)
    const spot = of(thr.ev, 'pass')[0].at!;
    expect(spot[0]).toBeGreaterThan(3 + 3); expect(spot[0]).toBeGreaterThan(feet.at + 2.5);
    expect(Math.abs(Math.atan2(spot[0] - e.ball.x, spot[1] - e.ball.z) - Math.atan2(e.ball.vx, e.ball.vz))).toBeLessThan(0.2);
    // nobody that way: still a through ball, for nobody
    const g = scene([A(), D({ x: 14, z: -8 })], { seed: 1 });
    giveBall(g, 1); g.input(1, 1, 0); g.ask(1, 'through');
    const alone = of(run(g, 1), 'pass');
    expect(alone).toMatchObject([{ who: 1, d: 'through' }]); expect(alone[0].to).toBeUndefined();
  });
  it('« through » in a frame: the match tells the same event (`d: through`), and the runner is mine', () => {
    const m = match([{ sid: 1, team: 0 }]), e = m.sim, [a, b] = ais(m, 0);
    put(m, 1, -6, 0, Math.PI / 2); put(m, a, 2, 2); put(m, b, -14, -8);
    for (const id of ais(m, 1)) put(m, id, 16, 11);
    giveBall(e, 1);
    send(m, 1, 'through', 1, 0.3);
    const ev = play(m, 1, x => x.bodyOf(1) !== 1);
    expect(of(ev, 'pass')).toMatchObject([{ k: 'pass', who: 1, to: a, team: 0, d: 'through' }]);
    expect(m.bodyOf(1)).toBe(a);
    sound(m);
  });
  it('a person’s pass goes where the stick points: nobody that way, it is played into the space there — never to a teammate behind him he did not mean; the stick at rest, it finds the best placed teammate', () => {
    for (const stick of [true, false]) {
      const e = scene([A(), A({ id: 2, slot: 1, x: -12, z: 3 }), D({ x: 14, z: -8 })], { seed: 1 });
      giveBall(e, 1); e.input(1, stick ? 1 : 0, 0);                                     // the stick up the pitch (or at rest), the only teammate behind
      e.ask(1, 'pass');
      const p = of(run(e, 0.3), 'pass');
      expect(p.length, `stick ${stick}`).toBe(1);
      if (stick) { expect(p[0].to).toBeUndefined(); expect(e.ball.vx).toBeGreaterThan(8); expect(Math.abs(e.ball.vz)).toBeLessThan(2); }
      else expect(p[0]).toMatchObject({ who: 1, to: 2 });
    }
  });
  it('the pass is still helped: a teammate up to about 60° off the stick gets it; a shot aimed wide goes wide; the stick bends a shot after it is struck', () => {
    const HX = 20;                                                                      // (the scene's pitch: footballSim PITCH)
    const e = scene([A(), A({ id: 2, slot: 1, x: 4, z: 8 }), D({ x: 16, z: -12 })], { seed: 1 });
    giveBall(e, 1); e.input(1, 1, 0); e.ask(1, 'pass');
    expect(of(run(e, 0.3), 'pass')[0]).toMatchObject({ who: 1, to: 2 });
    // a shot from 14 m aimed 6 m wide of the centre: it stays wide (posts at ±3)
    const s = scene([A({ x: HX - 14 }), D({ x: -10, z: 10 })], { seed: 2 }), a = s.get(1)!;
    a.f = Math.atan2(14, 6); a.aim = a.f; giveBall(s, 1); s.input(1, Math.sin(a.f), Math.cos(a.f)); s.ask(1, 'shot', 0.6); run(s, 0.25);
    const T = (HX - s.ball.x) / s.ball.vx; expect(s.ball.z + s.ball.vz * T).toBeGreaterThan(4.5);
    // aftertouch: the same straight shot, the stick pushed across after the strike — it ends well to that side
    const cross = (sz: number) => { const x = scene([A({ x: HX - 19 }), D({ x: -10, z: 10 })], { seed: 3 }); giveBall(x, 1); x.input(1, 1, 0); x.ask(1, 'shot', 0.6); let z = NaN; run(x, 2, y => { if (y.events.some(v => v.k === 'shot') || y.last === 1 && y.owner < 0) y.input(1, 0, sz); if (isNaN(z) && y.ball.x > HX - 0.5) z = y.ball.z; return !isNaN(z); }); return z; };
    const none = cross(0), right = cross(1), left = cross(-1);
    expect(right).toBeGreaterThan(none + 0.8); expect(left).toBeLessThan(none - 0.8);
  });
});

describe('Grand Camp control: on the wire', () => {
  it('a real match’s `ctl` survives the wire as it changes; the client accepts the frame; version 3', () => {
    expect(CAMP_VERSION).toBe(9);
    const m = match([{ sid: 1, team: 0 }, { sid: 7, team: 1 }]), e = m.sim, [a] = ais(m, 0), opp = ais(m, 1);
    put(m, 1, 12, -8); put(m, a, -6.5, 0.4); put(m, opp[0], -5, 0, -Math.PI / 2); put(m, 7, 15, 10);
    giveBall(e, opp[0], 0.4); m.step();
    const before = encodeSnap(m.snapshot());
    expect(before.ct).toEqual([[1, 1], [7, opp[0]]]);                                   // (her teammate on the ball is hers to play)
    send(m, 1, 'switch');
    const s = m.snapshot(), w = encodeSnap(s), back = decodeSnap(JSON.parse(JSON.stringify(w)) as typeof w);
    expect(s.ctl).toEqual([[1, a], [7, opp[0]]]);
    expect(w.ct).toEqual([[1, a], [7, opp[0]]]); expect(back.ctl).toEqual(s.ctl);
    expect(parseCampServer(JSON.parse(JSON.stringify(w)))).not.toBeNull();
    m.drop(7);
    expect(decodeSnap(encodeSnap(m.snapshot())).ctl).toEqual([[1, a]]);
  });
  it('the frames of the pad: every action and the hold bits are accepted as sent; an action the protocol does not know is refused whole', () => {
    const ok = (v: unknown) => { const r = parseCampClient(v); return r.ok ? r.msg : null; };
    const acts: CampAction[] = ['pass', 'through', 'lob', 'shot', 'dribble', 'switch', 'tackle', 'slide'];
    for (const a of acts) for (const h of [0, 1, 2, 3, 4, 5, 7]) {
      const sent = { type: 'in', s: 3, mx: 0.6, mz: -0.8, f: 1, a, p: 0.5, ...(h ? { h } : {}) };
      expect(ok(JSON.parse(JSON.stringify(sent))), `${a} ${h}`).toEqual(sent);
    }
    expect(ok({ type: 'in', s: 3, mx: 0, mz: 0, f: 0, h: 1 })).toEqual({ type: 'in', s: 3, mx: 0, mz: 0, f: 0, h: 1 });
    for (const a of ['cross', 'skill', 'sprint', 'change', 'SWITCH', 'through ', '', 5, null, {}, ['switch']]) {
      const r = parseCampClient({ type: 'in', s: 3, mx: 0, mz: 0, f: 0, a });
      expect(r, JSON.stringify(a)).toEqual({ ok: false, reason: 'invalid' });
    }
    for (const h of [8, 16, -1, 0.5, '1', null]) expect(ok({ type: 'in', s: 3, mx: 0, mz: 0, f: 0, h }), JSON.stringify(h)).toBeNull();
  });
});
