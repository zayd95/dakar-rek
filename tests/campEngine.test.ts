import { describe, expect, it } from 'vitest';
import { PITCH } from '../src/game/footballSim';
import { attachAi } from '../src/multiplayer/campAi';
import { BODY, CTL, CampEngine, ENGINE_DT, ENGINE_HZ, FOOT, FORMATION, JOG_GRAND, KEEP, KICK_KINDS, SKILL_KINDS, SPRINT, ST, TACKLE_SET, ctlTouch, kickoffSpot, streetShape, wrap, type EEvent } from '../src/multiplayer/campEngine';
import { CampMatch } from '../src/multiplayer/campMatch';
import { encodeSnap } from '../src/multiplayer/campProtocol';
import { rng } from '../src/core/rng';
import { FACE, ballSpeed, footGap, giveBall, putBall, run, scene, type SceneBody } from './helpers/campWatch';

/**
 * Grand Camp 2: the match engine (src/multiplayer/campEngine.ts), on small scenes built by hand — a few bodies and the ball put where the test needs
 * them, nobody thinking unless the test says so (tests/helpers/campWatch.ts `scene`). Kicks, close control, tackles, skill moves, the keeper's
 * hands, the laws. Whole matches of the AI are tests/campAi.test.ts; the match with its seats, tests/campMatch.test.ts.
 *
 * Where an outcome is drawn from the engine's random stream (a tackle's fifty-fifty, a save) the test counts it over fixed seeds and asks for a
 * clear majority, with a margin: tuning the odds a little does not break it; turning the rule round does.
 */
const HX = PITCH.hx, HZ = PITCH.hz, K1 = 201;
const A = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 1, team: 0, slot: 0, x: -5, z: 0, ...o });        // team 0 attacks +x
const D = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 11, team: 1, slot: 0, x: 0, z: 0, ...o });
const keeper1 = (o: Partial<SceneBody> = {}): SceneBody => ({ id: K1, team: 1, slot: -1, keeper: true, x: HX - 0.9, z: 0, ...o });
const of = (ev: EEvent[], k: EEvent['k']) => ev.filter(e => e.k === k);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** How many of `n` seeded tries of a scene end as `test` says. */
const count = (n: number, test: (seed: number) => boolean) => seeds(n).filter(test).length;

describe('Grand Camp engine: one deterministic match', () => {
  /** A match of two people and the AI, the people's sticks drawn from their own seeded stream; the wire frame of every tick. */
  function frames(seed: number, ticks: number, sticks = 7): string[] {
    const m = new CampMatch([{ sid: 1, team: 0 }, { sid: 2, team: 1 }], { seed, perSide: 5 }), r = rng(sticks), out: string[] = [];
    for (let i = 0; i < ticks; i++) {
      for (const sid of [1, 2]) { const a = r() * 6.283, k = r(), act = r(); m.input(sid, i + 1, Math.sin(a) * k, Math.cos(a) * k, a, act < 0.04 ? 'pass' : act < 0.07 ? 'shot' : act < 0.1 ? 'dribble' : undefined, r()); }
      m.step();
      out.push(JSON.stringify(encodeSnap(m.snapshot())));
    }
    out.push(JSON.stringify(m.events));
    return out;
  }
  it('the same seed and the same sticks give byte-identical snapshots, tick after tick, and the same events; another seed, or another stick, another match', () => {
    const a = frames(11, 20 * 40), b = frames(11, 20 * 40);
    expect(a.length).toBe(20 * 40 + 1);
    expect(b).toEqual(a);
    const c = frames(12, 20 * 40);
    expect(c[c.length - 2]).not.toBe(a[a.length - 2]); expect(c[c.length - 1]).not.toBe(a[a.length - 1]);
    const d = frames(11, 20 * 40, 8);
    expect(d[d.length - 2]).not.toBe(a[a.length - 2]);
    // the match was a match: the ball moved, things happened
    expect(new Set(a.slice(0, -1).map(f => JSON.stringify((JSON.parse(f) as { b: number[] }).b))).size).toBeGreaterThan(200);
    expect((JSON.parse(a[a.length - 1]) as unknown[]).length).toBeGreaterThan(10);
  });
  it('the engine alone: two engines with the same seed and the AI step the same numbers exactly; its clock is 60 steps a second', () => {
    const make = (seed: number) => {
      const e = new CampEngine({ seed, perSide: 3, seconds: 60 });
      for (const t of [0, 1] as const) { for (let s = 0; s < 3; s++) e.add({ id: 100 + t * 10 + s, team: t, slot: s }); e.add({ id: 200 + t, team: t, slot: -1, keeper: true }); }
      attachAi(e); e.start();
      return e;
    };
    const dump = (e: CampEngine) => JSON.stringify([e.t, e.clock, e.phase, e.score, e.ball, e.owner, e.players.map(p => [p.x, p.z, p.vx, p.vz, p.f, p.st, p.t])]);
    const a = make(5), b = make(5), c = make(6);
    expect(ENGINE_DT).toBe(1 / ENGINE_HZ); expect(ENGINE_HZ).toBe(60);
    let differs = false;
    for (let i = 0; i < 60 * 25; i++) { a.step(); b.step(); c.step(); if (i % 60 === 59) { expect(dump(b)).toBe(dump(a)); differs ||= dump(c) !== dump(a); } }
    expect(a.tick).toBe(60 * 25); expect(a.t).toBeCloseTo(25, 6);
    expect(JSON.stringify(b.events)).toBe(JSON.stringify(a.events));
    expect(differs).toBe(true);
    expect(a.events.length).toBeGreaterThan(5);
  });
  it('the shapes: one place per outfield player for 1 to 7 a side, the last one the centre forward; kick-off places in the own half, the taker on the ball', () => {
    for (let n = 1; n <= 7; n++) {
      expect(FORMATION[n].length).toBe(n);
      expect(Math.max(...FORMATION[n].map(s => s[0]))).toBe(FORMATION[n][n - 1][0]);     // nobody further up than the last place
      for (const team of [0, 1] as const) for (const kicking of [true, false]) for (let slot = 0; slot < n; slot++) {
        const taker = kicking && slot === n - 1, k = kickoffSpot(streetShape(n), team, slot, kicking, taker), d = team === 0 ? 1 : -1;
        expect(k.x * d).toBeLessThan(0);
        expect(Math.abs(k.x)).toBeLessThan(PITCH.hx); expect(Math.abs(k.z)).toBeLessThan(PITCH.hz);
        expect(Math.sin(k.f) * d).toBeCloseTo(1, 9);
        if (taker) expect(Math.hypot(k.x, k.z)).toBeLessThan(1);
        if (!kicking) expect(Math.hypot(k.x, k.z)).toBeGreaterThan(3.2);
      }
    }
  });
});

describe('Grand Camp engine: kicks', () => {
  it('a pass asked with the stick toward a teammate goes to him (`pass` … `to`) and reaches his feet — not the teammate the other way', () => {
    for (const [tx, tz, to] of [[9, 6, 2], [9, -6, 3], [-7, 5, 4]] as const) for (const seed of seeds(6)) {
      const e = scene([A({ x: -4 }), A({ id: 2, slot: 1, x: 5, z: 6 }), A({ id: 3, slot: 2, x: 5, z: -6 }), A({ id: 4, slot: 3, x: -11, z: 5 })], { seed });
      giveBall(e, 1);
      e.input(1, tx, tz); e.ask(1, 'pass', 0.5);
      expect(e.get(1)!.st).toBe(ST.windup);                                            // struck at the end of a short wind-up, not at once
      expect(e.events.length).toBe(0);
      const ev = run(e, 2.5, x => x.owner === to);
      expect(of(ev, 'pass'), `to ${to}, seed ${seed}`).toMatchObject([{ who: 1, team: 0, to, d: 'pass' }]);
      expect(e.owner).toBe(to); expect(e.last).toBe(to);
      expect(footGap(e, e.get(to)!)).toBeLessThan(KEEP);
      expect(e.stats).toMatchObject({ passes: 1, completed: 1, steals: 0 });
      expect(e.pass).toBeNull();
    }
  });
  it('a stronger pass over a long way is lofted (a lob); an opponent who gets to a pass first has stolen it (`steal`)', () => {
    const e = scene([A({ x: -12 }), A({ id: 2, slot: 1, x: 6, z: 0 })], { seed: 2 });
    giveBall(e, 1); e.input(1, 1, 0); e.ask(1, 'pass', 0.95);
    let high = 0;
    const ev = run(e, 1.2, x => { high = Math.max(high, x.ball.h); });
    expect(of(ev, 'pass')).toMatchObject([{ who: 1, to: 2, d: 'lob' }]);
    expect(high).toBeGreaterThan(1.2);
    const f = scene([A({ x: -12 }), A({ id: 2, slot: 1, x: 6, z: 0 })], { seed: 2 });
    giveBall(f, 1); f.input(1, 1, 0); f.ask(1, 'pass', 0.3);
    let low = 0; run(f, 1.2, x => { low = Math.max(low, x.ball.h); });
    expect(low).toBeLessThan(0.5);
    // a defender standing on the line of a pass along the ground, well away from the passer
    const g = scene([A({ x: -12 }), A({ id: 2, slot: 1, x: 6, z: 0 }), D({ x: -1, z: 0, f: -Math.PI / 2 })], { seed: 2 });
    giveBall(g, 1); g.input(1, 1, 0); g.ask(1, 'pass', 0.3);
    const gv = run(g, 2.5, x => x.last === 11);
    expect(g.last).toBe(11);
    expect(of(gv, 'steal').length + of(gv, 'block').length).toBeGreaterThanOrEqual(1);
    expect(g.stats.completed).toBe(0);
  });
  it('a shot toward goal from 10 m with nobody in goal scores; the scorer is named, the score counted, the conceding team kicks off', () => {
    for (const seed of seeds(8)) {
      const e = scene([A({ x: HX - 10.5 }), D({ x: -6, z: 4 })], { seed });
      giveBall(e, 1); e.input(1, 1, 0); e.ask(1, 'shot', 0.6);
      const ev = run(e, 2.5, x => x.phase !== 'play');
      expect(of(ev, 'shot')).toMatchObject([{ who: 1, team: 0 }]);
      expect(of(ev, 'goal'), `seed ${seed}`).toMatchObject([{ team: 0, who: 1, sc: [1, 0] }]);
      expect(e.score).toEqual([1, 0]); expect(e.phase).toBe('goal');
      expect(e.goalLog).toMatchObject([{ who: 1, team: 0, own: false }]);
      expect(e.celebrating).toBe(1);
      const next = run(e, 6, x => x.phase === 'kickoff');
      expect(of(next, 'kickoff')).toMatchObject([{ team: 1, sc: [1, 0] }]);
      expect(e.ball).toMatchObject({ x: 0, z: 0 }); expect(e.taker).toBe(11);
    }
  });
  it('the power of a shot is the ball’s speed: harder goes faster, and higher', () => {
    const shot = (power: number) => {
      const e = scene([A({ x: -2 })], { seed: 4 });
      giveBall(e, 1); e.input(1, 1, 0); e.ask(1, 'shot', power);
      let v = 0, h = 0, wind = 0;
      run(e, 1, x => { if (x.get(1)!.st === ST.windup) wind = x.t; v = Math.max(v, ballSpeed(x)); h = Math.max(h, x.ball.h); });
      return { v, h, wind };
    };
    const soft = shot(0.1), mid = shot(0.55), hard = shot(1);
    expect(mid.v).toBeGreaterThan(soft.v + 2); expect(hard.v).toBeGreaterThan(mid.v + 2);
    expect(soft.v).toBeGreaterThan(8); expect(hard.v).toBeLessThan(32);
    expect(hard.h).toBeGreaterThan(soft.h);
    expect(hard.wind).toBeGreaterThan(soft.wind);                                      // and takes longer to wind up
    // a power outside 0…1 is clamped, not believed
    expect(shot(7).v).toBeCloseTo(hard.v, 6); expect(shot(-3).v).toBeLessThanOrEqual(soft.v);
  });
  it('a shot aimed just wide of a post is helped inside the posts; one aimed well away from the goal is not', () => {
    const shoot = (aimZ: number, seed: number) => {
      const e = scene([A({ x: HX - 10.5 })], { seed });
      giveBall(e, 1);
      const b = e.ball, aim = Math.atan2(HX - b.x, aimZ - b.z);
      e.input(1, HX - b.x, aimZ - b.z); e.ask(1, 'shot', 0.5);
      let dir = NaN;
      const ev = run(e, 2.5, x => { if (Number.isNaN(dir) && ballSpeed(x) > 8) dir = Math.atan2(x.ball.vx, x.ball.vz); return x.phase !== 'play'; });
      return { goal: of(ev, 'goal').length === 1, out: of(ev, 'out')[0]?.d, off: wrap(dir - aim), aim };
    };
    for (const side of [1, -1]) {
      // 2 m outside the post: without help it misses by 2 m — with it, it is a goal, every time
      expect(count(10, s => shoot(side * (PITCH.post + 2), s).goal), `side ${side}`).toBe(10);
      const helped = shoot(side * (PITCH.post + 2), 1);
      expect(Math.abs(helped.off)).toBeGreaterThan(0.1); expect(Math.sign(helped.off)).toBe(side);        // turned toward the goal's inside
      // well wide (2 m inside the corner flag): the stick is obeyed, the ball goes out over the goal line (off the attacker: the keeper's ball)
      const wide = shoot(side * (HZ - 2), 1);
      expect(count(10, s => shoot(side * (HZ - 2), s).goal)).toBe(0);
      expect(Math.abs(wide.off)).toBeLessThan(0.1);
      expect(wide.out).toBe('goal-kick');
    }
    // straight at the middle: no help needed, none given
    expect(Math.abs(shoot(0, 3).off)).toBeLessThan(0.06);
  });
  it('a kick asked while the ball is on its way is struck first time when it arrives; asked with the ball nowhere near, it is not a kick', () => {
    const e = scene([A({ x: -10 }), A({ id: 2, slot: 1, x: HX - 9, z: 0 })], { seed: 3 });
    giveBall(e, 1); e.input(1, 1, 0); e.ask(1, 'pass', 0.4);
    run(e, 0.25, x => !!x.pass);
    expect(e.pass).toMatchObject({ from: 1, to: 2 });
    run(e, 3, x => Math.hypot(x.ball.x - x.get(2)!.x, x.ball.z - x.get(2)!.z) < 5);    // the ball half a second away
    expect(e.last).toBe(1);
    e.input(2, 1, 0); e.ask(2, 'shot', 0.7);                                           // the receiver asks for the shot before the ball is there
    expect(e.get(2)!.st).toBe(ST.free); expect(e.stats.shots).toBe(0);
    e.input(2, 0, 0);
    const ev = run(e, 3, x => x.phase !== 'play');
    expect(of(ev, 'shot')).toMatchObject([{ who: 2 }]);
    expect(of(ev, 'goal')).toMatchObject([{ who: 2, team: 0 }]);
    // nothing to kick: « tir » without the ball and with nobody on it is a slide at nothing, never a ball struck from afar
    const f = scene([A({ x: -10 })], { seed: 3 });
    putBall(f, 8, 9);
    f.ask(1, 'shot', 1);
    run(f, 1.5);
    expect(ballSpeed(f)).toBe(0); expect(f.stats.shots).toBe(0);
  });
});

describe('Grand Camp engine: close control (the ball is played in touches, never attached)', () => {
  it('a body running with the ball keeps it within reach of its foot, touch after touch — the ball rolling by itself between them', () => {
    const e = scene([A({ x: -15 })], { seed: 3 });
    giveBall(e, 1); e.input(1, 1, 0);
    const offsets: number[] = []; let near = 0, mine = 0, n = 0, fastest = 0;
    run(e, 2.5, x => { const p = x.get(1)!; n++; if (footGap(x, p) < KEEP) near++; if (x.owner === 1) mine++; offsets.push(x.ball.x - p.x); fastest = Math.max(fastest, Math.hypot(p.vx, p.vz)); });
    expect(near / n).toBeGreaterThan(0.9); expect(mine / n).toBeGreaterThan(0.9);
    // touches, not glue: several of them, and between two the ball's offset from the body keeps changing
    expect(e.stats.touches).toBeGreaterThanOrEqual(5); expect(e.stats.touches).toBeLessThan(n / 4);
    const moving = offsets.slice(30);
    expect(new Set(moving.map(o => o.toFixed(3))).size).toBeGreaterThanOrEqual(5);     // (at a steady run the touches repeat: a cycle of offsets, not one)
    let same = 0; for (let i = 1; i < moving.length; i++) if (Math.abs(moving[i] - moving[i - 1]) < 1e-9) same++;
    expect(same).toBeLessThan(moving.length / 10);
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(0.1);          // getting going, the ball is played further ahead as he speeds up
    expect(Math.max(...moving) - Math.min(...moving)).toBeGreaterThan(0.001);          // (at a steady run it stays within millimetres of one place ahead of him)
    expect(Math.min(...offsets)).toBeGreaterThan(-0.2);                                // ahead of him, never dragged behind on a straight run
    // slower with the ball than without it, and he did run: some 6 m/s for 2.5 s
    expect(fastest).toBeLessThanOrEqual(BODY.ballRun + 1e-9); expect(BODY.ballRun).toBeLessThan(BODY.run);
    expect(e.get(1)!.x).toBeGreaterThan(-15 + 2.5 * BODY.ballRun * 0.7);
    expect(Math.abs(e.ball.z)).toBeLessThan(0.5);
  });
  it('turning 90° (and back the way he came) keeps the ball: it is dragged round with the body', () => {
    for (const [mx, mz] of [[0, 1], [0, -1], [-1, 0], [0.7, 0.7]] as const) {
      const e = scene([A({ x: -10 })], { seed: 5 });
      giveBall(e, 1); e.input(1, 1, 0);
      run(e, 1);
      e.input(1, mx, mz);
      let near = 0, n = 0;
      run(e, 1.6, x => { n++; if (footGap(x, x.get(1)!) < KEEP) near++; });
      const p = e.get(1)!, way = Math.hypot(mx, mz);
      expect(e.owner, `stick ${mx},${mz}`).toBe(1);
      expect(near / n).toBeGreaterThan(0.85);
      expect(footGap(e, p)).toBeLessThan(KEEP);
      // both went the new way: the body's velocity, and the ball with it
      expect((p.vx * mx + p.vz * mz) / way).toBeGreaterThan(BODY.ballRun * 0.72);
      expect(((e.ball.x - (-10 + 0.55)) * mx + e.ball.z * mz) / way).toBeGreaterThan(mx < 0 ? -1 : 3);
    }
  });
  it('the touch model: out of reach or in the air no touch; standing, an arriving ball is trapped (its pace taken off) and a ball at rest left alone', () => {
    const still = { x: 0, z: 0, f: Math.PI / 2, vx: 0, vz: 0 }, running = { ...still, vx: 6 };
    const ball = (x: number, z: number, vx = 0, vz = 0, h = 0.11) => ({ x, z, h, vx, vz, vh: 0, spin: 0, net: 0 }) as unknown as CampEngine['ball'];
    expect(ctlTouch(running, ball(CTL.reach + FOOT.fwd + 0.3, 0), 1, 0)).toBeNull();
    expect(ctlTouch(running, ball(0.6, 0, 0, 0, FOOT.low + 0.2), 1, 0)).toBeNull();
    expect(ctlTouch(still, ball(0.7, 0), 1, 0)).toBeNull();                              // at rest at a standing foot: left alone
    const trap = ctlTouch(still, ball(0.9, 0.2, -9, -1), 1, 0)!;
    expect(trap.kind).toBe('trap'); expect(trap.speed).toBeLessThan(9 * 0.5);
    // running: a touch forward along the facing (to a point just ahead of where the body will be) — and not two touches in a row
    const t = { ...ctlTouch(running, ball(0.6, 0, 5, 0), 1, 0)! };
    expect(t.kind).toBe('touch'); expect(t.dx).toBeGreaterThan(0.95); expect(t.speed).toBeGreaterThanOrEqual(1); expect(t.speed).toBeLessThanOrEqual(10);
    expect(ctlTouch(running, ball(0.6, 0, 5, 0), 0.02, 0)).toBeNull();
    // a ball level with the body is cut round the side of the foot, forward — never through the body
    const side = { ...ctlTouch(running, ball(0, 0.5, 0, 0), 1, 0)! };
    expect(side.dx).toBeGreaterThan(0); expect(side.dz).toBeGreaterThanOrEqual(0);
  });
  it('a ball played too far ahead is nobody’s: an opponent who gets to it takes it without a tackle; close to the dribbler’s foot he cannot', () => {
    // a defender stands beside the dribbler's way, the ball rolling past within reach of his foot: it stays the dribbler's (he would need a tackle)
    const e = scene([A({ x: -5 }), D({ x: -3.6, z: 1.0, f: Math.PI })], { seed: 2 });
    giveBall(e, 1); e.input(1, 0.4, 0);
    let closest = 9;
    run(e, 1.6, x => { closest = Math.min(closest, footGap(x, x.get(11)!)); });
    expect(closest).toBeLessThan(CTL.trapReach);                                        // (it was in his reach)
    expect(e.last).toBe(1); expect(e.owner).toBe(1); expect(e.get(11)!.touchAt).toBeLessThan(0);
    // the same ball left 5 m ahead of him: the defender's first touch makes it his
    const f = scene([A({ x: -9 }), D({ x: -4, z: 2.5, f: Math.PI })], { seed: 2 });
    putBall(f, -4, 0.4, {}, 1); f.input(11, 0, -0.6);
    run(f, 1.5, x => x.owner === 11);
    expect(f.owner).toBe(11); expect(f.lastTeam).toBe(1);
    expect(of(f.events, 'tackle')).toEqual([]);
  });
});

describe('Grand Camp engine: tackles and slides', () => {
  /** A dribbler running at a defender who waits a little to one side and asks for the tackle when the ball is `reach` m from him. */
  function standing(seed: number, reach: number) {
    const e = scene([A(), D({ x: 1, z: 0.3, f: -Math.PI / 2 })], { seed });
    giveBall(e, 1); e.input(1, 1, 0, 1);                                               // (SPRINT held: the full dribbling pace, the ball played ahead)
    run(e, 0.4);
    let asked = false;
    const ev = run(e, 2.5, x => { const t = x.get(11)!; if (!asked && Math.hypot(x.ball.x - t.x, x.ball.z - t.z) < reach) { x.ask(11, 'skill'); asked = true; } });
    return { e, ev, asked, d: of(ev, 'tackle')[0]?.d ?? 'missed' };
  }
  it('a tackle asked within reach of an opponent’s dribbled ball wins it or contests it most of the time — never a foul from the front', () => {
    const N = 40, all = seeds(N).map(s => standing(s, 1.9));
    const by = (d: string) => all.filter(r => r.d === d).length;
    expect(all.every(r => r.asked)).toBe(true);
    // (statistical over 40 seeds: measured 19 won, 9 clash, 12 ridden when this was written; the rule is « mostly the tackler's »)
    expect(by('won') + by('clash')).toBeGreaterThan(N * 0.55);
    expect(by('won')).toBeGreaterThan(N * 0.25);
    expect(by('foul')).toBe(0);
    expect(by('missed')).toBeLessThan(N * 0.15);
    // a tackle won: the ball is the tackler's side's, the dribbler lost it
    const won = all.find(r => r.d === 'won')!;
    expect(of(won.ev, 'tackle')[0]).toMatchObject({ who: 11, team: 1, to: 1, d: 'won' });
    expect(won.e.stats.tacklesWon).toBe(1);
    expect(won.e.lastTeam).toBe(1);
    // ridden: the dribbler keeps it and the tackler is left off balance
    const ridden = all.find(r => r.d === 'ridden');
    if (ridden) expect(ridden.e.stats.tacklesWon).toBe(0);
    // from right on top of a ball that is off the dribbler's foot, it is simply won
    expect(count(20, s => standing(s, 1.2).d === 'won')).toBeGreaterThan(14);
  });
  it('the set before the lunge can be read: the tackler barely moves for TACKLE_SET, then lunges faster than any run', () => {
    const e = scene([A(), D({ x: -2.2, z: 0.2, f: -Math.PI / 2 })], { seed: 1 });
    giveBall(e, 1);
    e.ask(11, 'skill');
    const t = e.get(11)!;
    expect(t.st).toBe(ST.tackle); expect(t.d).toBeGreaterThan(TACKLE_SET);
    let set = 0, lunge = 0;
    run(e, 0.6, x => { const p = x.get(11)!; if (p.st !== ST.tackle) return true; const v = Math.hypot(p.vx, p.vz); if (p.t < TACKLE_SET - 1e-9) set = Math.max(set, v); else lunge = Math.max(lunge, v); });
    expect(set).toBeLessThan(BODY.run * 0.5);
    expect(lunge).toBeGreaterThan(BODY.run); expect(lunge).toBeLessThan(11);
  });
  it('from directly behind, through the man, the ball is not won cleanly: a foul — both are left off balance and the ball is nobody’s', () => {
    const N = 20;
    const tries = seeds(N).map(seed => {
      const e = scene([A(), D({ x: -6.0, z: 0, f: Math.PI / 2 })], { seed });      // right behind him, the ball on the far side of his body
      giveBall(e, 1); e.input(1, 0.25, 0);
      run(e, 0.3);
      e.ask(11, 'skill');
      let both = false;
      const ev = run(e, 1.5, x => { both ||= x.get(1)!.st === ST.stun && x.get(11)!.st === ST.stun; });
      return { e, ev, both };
    });
    const fouls = tries.filter(r => of(r.ev, 'tackle')[0]?.d === 'foul');
    expect(fouls.length).toBeGreaterThan(N * 0.8);
    expect(tries.filter(r => of(r.ev, 'tackle').some(t => t.d === 'won')).length).toBeLessThan(N * 0.1);
    for (const r of fouls) {
      expect(of(r.ev, 'tackle')[0]).toMatchObject({ who: 11, team: 1, to: 1, d: 'foul' });
      expect(r.both).toBe(true);
      expect(r.e.stats.tacklesWon).toBe(0);
    }
  });
  it('a missed tackle leaves the tackler off balance for a moment, then on his feet again', () => {
    const e = scene([D()], { seed: 1 });
    putBall(e, 12, 9);                                                                  // nothing within reach: he lunges at air
    e.ask(11, 'skill');
    const states: number[] = [], time: Record<number, number> = {};
    const ev = run(e, 2, x => { const p = x.get(11)!; if (states[states.length - 1] !== p.st) states.push(p.st); time[p.st] = (time[p.st] ?? 0) + ENGINE_DT; });
    expect(states).toEqual([ST.tackle, ST.stun, ST.free]);
    expect(time[ST.stun]).toBeGreaterThan(0.15); expect(time[ST.stun]).toBeLessThan(1);
    expect(time[ST.tackle]).toBeGreaterThan(TACKLE_SET);
    expect(of(ev, 'tackle')).toEqual([]);                                              // nothing won, nothing told
    expect(e.stats).toMatchObject({ tackles: 1, tacklesWon: 0 });
    // off balance, he cannot run: the stick does nothing until he is on his feet
    const f = scene([D()], { seed: 1 });
    putBall(f, 12, 9); f.ask(11, 'skill');
    run(f, 1, x => x.get(11)!.st === ST.stun);
    const at = { x: f.get(11)!.x, z: f.get(11)!.z };
    f.input(11, 0, 1);
    run(f, 0.2);
    expect(f.get(11)!.st).toBe(ST.stun);
    expect(Math.hypot(f.get(11)!.x - at.x, f.get(11)!.z - at.z)).toBeLessThan(0.6);
  });
  it('a slide knocks the ball away and puts the slider on the ground; he gets up again', () => {
    const N = 20;
    const tries = seeds(N).map(seed => {
      // Grand Camp 4: « ○ » without the ball is a slide, always (« □ » a standing tackle): the man coming at pace, the ball out of a standing tackle's reach
      const e = scene([A(), D({ x: 1, z: 0.5, f: -Math.PI / 2 })], { seed });
      giveBall(e, 1); e.input(1, 1, 0);                                                // (the man coming at a run)
      run(e, 0.3);
      e.ask(11, 'slide');
      const states: number[] = []; let knocked = 0, top = 0, after = -1, kept = false;
      const ev = run(e, 2.4, x => { const p = x.get(11)!; if (states[states.length - 1] !== p.st) states.push(p.st); top = Math.max(top, Math.hypot(p.vx, p.vz)); if (x.last === 11) knocked = Math.max(knocked, ballSpeed(x)); if (knocked > 6 && after < 0) after = x.t; if (after >= 0 && x.t - after < 0.4 && x.owner === 1) kept = true; });
      return { e, ev, states, knocked, top, kept };
    });
    const won = tries.filter(r => of(r.ev, 'slide')[0]?.d === 'won');
    expect(won.length).toBeGreaterThan(N * 0.7);
    for (const r of tries) {
      expect(r.states.slice(0, 2)).toEqual([ST.slide, ST.down]);                        // on the ground after it, won or not
      expect(r.states.indexOf(ST.free)).toBeGreaterThan(1);                             // and up again within the 2.4 s
      expect(r.top).toBeGreaterThan(BODY.run); expect(r.top).toBeLessThan(11);
      expect(r.e.stats.slides).toBe(1);
    }
    for (const r of won) {
      expect(r.knocked).toBeGreaterThan(6);                                            // knocked away, not kept
      expect(r.kept).toBe(false);                                                        // (he may run onto it again later: his to chase)
    }
    // the same ask with the ball within a standing tackle's reach: the foot goes in, he stays on his feet
    for (const k of ['shot', 'tackle'] as const) {
      const n = scene([A(), D({ x: -1.5, z: 0.5, f: -Math.PI / 2 })], { seed: 3 });
      giveBall(n, 1); n.input(1, 1, 0, 1); run(n, 0.3);
      n.ask(11, k);
      expect(n.get(11)!.st, k).toBe(ST.tackle); expect(n.stats).toMatchObject({ tackles: 1, slides: 0 });
    }
    // out of reach of a man who is not getting away (the easy run, coming at him): nothing yet — it waits for the ball, half a second at most
    const w = scene([A(), D({ x: 1, z: 0.5, f: -Math.PI / 2 })], { seed: 3 });
    giveBall(w, 1); w.input(1, 1, 0); run(w, 0.3);
    w.ask(11, 'tackle');
    expect(w.get(11)!.st).toBe(ST.free); expect(w.get(11)!.tkl).toBeGreaterThan(w.t);
    let waited = 0;
    run(w, 0.6, x => { if (x.get(11)!.st === ST.free) waited = x.t; return x.get(11)!.st !== ST.free; });
    expect(w.get(11)!.st).toBe(ST.tackle); expect(w.stats.slides).toBe(0);
    expect(Math.hypot(w.ball.x - w.get(11)!.x, w.ball.z - w.get(11)!.z)).toBeLessThan(4);   // (within reach a moment ahead: where the ball will be when the foot goes in)
    expect(waited).toBeGreaterThan(0.3 + 0.05);                                        // (not at once: when the ball came within reach)
    // a body on the ground does not play the ball
    const g = scene([D()], { seed: 1 });
    putBall(g, 4, 0.2, { vx: 3.5 }); g.input(11, 1, 0); run(g, 1 / 60); g.ask(11, 'slide');               // (a loose ball running away from him, out of a standing tackle's reach: a slide)
    expect(g.get(11)!.st).toBe(ST.slide);
    run(g, 2, x => x.get(11)!.st === ST.down);
    expect(g.get(11)!.st).toBe(ST.down);
    const touches = g.stats.touches;
    putBall(g, g.get(11)!.x + 0.5, g.get(11)!.z, { vx: -1 });
    run(g, 0.2);
    expect(g.stats.touches).toBe(touches);
  });
});

describe('Grand Camp engine: skill moves (« dribble » with the ball, picked from the stick)', () => {
  /** The dribbler has run a few steps with the ball; then the stick, and « dribble ». `ahead`: a defender standing that far in front of him. */
  function skill(stick: readonly [number, number], ahead: number | null, seed = 2) {
    const e = scene([A(), ...(ahead !== null ? [D({ x: 15, z: 9, f: -Math.PI / 2 })] : [])], { seed });
    giveBall(e, 1); e.input(1, 1, 0);
    run(e, 0.25);
    expect(e.owner).toBe(1);
    if (ahead !== null) { const d = e.get(11)!; d.x = e.get(1)!.x + ahead; d.z = e.get(1)!.z; }
    e.input(1, stick[0], stick[1]);
    e.ask(1, 'skill');
    const first = e.events.slice();
    return { e, first, ev: run(e, 0.7) };
  }
  it('a defender ahead and the stick at rest: a petit pont (`nutmeg`) — the ball goes through, the dribbler round him', () => {
    let through = 0;
    for (const seed of seeds(20)) {
      const { e, first } = skill([0, 0], 1.8, seed);
      expect(of(first, 'skill')).toMatchObject([{ who: 1, team: 0, d: 'nutmeg' }]);
      expect(e.stats.skills).toBe(1);
      // 0.7 s later the ball is past the defender, still the dribbler's — or the defender read it and has it
      if (e.ball.x > e.get(11)!.x) { through++; expect(e.last).toBe(1); } else expect(e.last).toBe(11);
    }
    // (statistical over 20 seeds: 9 went through a defender standing and waiting when this was written; it works, and not every time)
    expect(through).toBeGreaterThanOrEqual(3); expect(through).toBeLessThan(20);
    // with the stick forward too (it is the same « straight on »)
    expect(of(skill([1, 0], 1.8).first, 'skill')[0].d).toBe('nutmeg');
    // a defender to the side of his way, or too far to matter, is not « ahead »
    const beside = scene([A(), D({ x: -5 + 0.3, z: 2 })], { seed: 2 });
    giveBall(beside, 1); beside.ask(1, 'skill');
    expect(of(beside.events, 'skill')[0].d).toBe('knock');
    expect(of(skill([0, 0], 6).first, 'skill')[0].d).toBe('knock');
  });
  it('the stick to the side: a leg-over (`stepover`) and a cut that way; the ball is still his a moment later', () => {
    for (const side of [1, -1]) for (const ahead of [1.8, null]) {
      const { e, first } = skill([0, side], ahead);
      expect(of(first, 'skill')).toMatchObject([{ who: 1, d: 'stepover' }]);
      expect(e.get(1)!.k).toBe(SKILL_KINDS.indexOf('stepover'));
      expect(e.owner, `side ${side}`).toBe(1);
      expect(footGap(e, e.get(1)!)).toBeLessThan(KEEP + 0.3);
      expect(e.ball.z * side).toBeGreaterThan(0.5); expect(e.get(1)!.vz * side).toBeGreaterThan(2);   // both went to that side
      expect(e.get(1)!.st === ST.free || e.get(1)!.st === ST.skill).toBe(true);
    }
  });
  it('the stick back: a drag-back (`dragback`) — the ball pulled back with him', () => {
    const { e, first } = skill([-1, 0], 1.8);
    expect(of(first, 'skill')).toMatchObject([{ who: 1, d: 'dragback' }]);
    expect(e.owner).toBe(1);
    expect(e.ball.x).toBeLessThan(-5 + 0.55 + 0.25 * BODY.ballRun + 0.3);              // no further forward than where the move began
    expect(e.get(1)!.vx).toBeLessThan(0);
  });
  it('nobody ahead: a knock-on to sprint after (`knock`), with a burst of pace', () => {
    for (const stick of [[0, 0], [1, 0]] as const) {
      const { e, first } = skill(stick, null);
      expect(of(first, 'skill')).toMatchObject([{ who: 1, d: 'knock' }]);
      expect(e.get(1)!.st).toBe(ST.free);                                              // no pause in it: he just runs
    }
    const { e } = skill([1, 0], null);
    expect(e.ball.x - e.get(1)!.x).toBeGreaterThan(0.3);
    let top = 0; e.input(1, 1, 0, 1); run(e, 0.4, x => { top = Math.max(top, Math.hypot(x.get(1)!.vx, x.get(1)!.vz)); });
    expect(top).toBeGreaterThan(BODY.ballRun);                                         // quicker than a dribble: the burst, chasing the ball
    // without SPRINT the burst is on the easy run: quicker than the easy dribble, not than the full one
    const easy = skill([1, 0], null).e; let slow = 0;
    easy.input(1, 1, 0); run(easy, 0.4, x => { slow = Math.max(slow, Math.hypot(x.get(1)!.vx, x.get(1)!.vz)); });
    expect(slow).toBeGreaterThan(BODY.ballRun * JOG_GRAND); expect(slow).toBeLessThan(top);
    // a defender too close to go through (on his toes) or a keeper: no petit pont, a knock
    expect(of(skill([0, 0], 0.75).first, 'skill')[0].d).toBe('knock');
  });
  it('one move at a time: asked again at once, nothing more happens; every kind has its place in the snapshot’s row', () => {
    const { e } = skill([0, 1], null);
    expect(e.stats.skills).toBe(1);
    const f = scene([A()], { seed: 2 });
    giveBall(f, 1); f.input(1, 1, 0); run(f, 0.25);
    f.input(1, 0, 1); f.ask(1, 'skill'); f.ask(1, 'skill'); f.ask(1, 'skill');
    run(f, 0.1);
    expect(f.stats.skills).toBe(1);
    expect(SKILL_KINDS.slice(0, 4)).toEqual(['stepover', 'nutmeg', 'dragback', 'knock']); expect(SKILL_KINDS.length).toBeLessThanOrEqual(16);
    expect(KICK_KINDS.length).toBeLessThanOrEqual(8);
  });
});

describe('Grand Camp engine: without the ball', () => {
  it('« passe » calls for the ball (`call` set for a moment); a teammate’s pass with the stick at rest then goes to the caller', () => {
    const e = scene([A({ x: 0 }), A({ id: 2, slot: 1, x: -8, z: 0 }), A({ id: 3, slot: 2, x: 0, z: 9 })], { seed: 1 });
    giveBall(e, 2);
    expect(e.get(1)!.call).toBeLessThanOrEqual(e.t);
    e.ask(1, 'pass');
    const p = e.get(1)!;
    expect(p.call).toBeGreaterThan(e.t); expect(p.call).toBeLessThan(e.t + 5);
    expect(p.st).toBe(ST.free); expect(e.stats.passes).toBe(0);                          // nothing kicked, nobody tackled
    // two teammates the same way off his facing; the one who called gets it
    const at = (caller: number) => {
      const f = scene([A({ id: 2, x: -8, z: 0 }), A({ id: 1, slot: 1, x: 0, z: 5 }), A({ id: 3, slot: 2, x: 0, z: -5 })], { seed: 1 });
      giveBall(f, 2); f.ask(caller, 'pass'); f.ask(2, 'pass', 0.5);
      return of(run(f, 0.5), 'pass')[0]?.to;
    };
    expect(at(1)).toBe(1); expect(at(3)).toBe(3);
    // the call runs out
    run(e, 3);
    expect(e.get(1)!.call).toBeLessThanOrEqual(e.t);
  });
  it('« dribble » when a teammate has the ball does nothing; with the ball loose or theirs it is a tackle', () => {
    const e = scene([A({ x: 0 }), A({ id: 2, slot: 1, x: -3, z: 0 })], { seed: 1 });
    giveBall(e, 2);
    e.ask(1, 'skill');
    expect(e.get(1)!.st).toBe(ST.free); expect(e.stats.tackles).toBe(0);
    const f = scene([A({ x: 0 }), D({ x: -3, z: 0 })], { seed: 1 });
    giveBall(f, 11);
    f.ask(1, 'skill');
    expect(f.get(1)!.st).toBe(ST.tackle);
    // a keeper never takes orders
    const g = scene([keeper1()], { seed: 1 });
    g.ask(K1, 'skill'); g.ask(K1, 'shot');
    expect(g.get(K1)!.st).toBe(ST.free);
  });
});

describe('Grand Camp engine: the keeper', () => {
  it('a slow ball rolling into his area: he comes for it, picks it up (`catch`), and gives it to a teammate within a few seconds', () => {
    for (const seed of seeds(8)) {
      const e = scene([keeper1(), D({ x: 4, z: 8, human: false }), D({ id: 12, slot: 1, x: 2, z: -9, human: false }), A({ x: -2 })], { seed, ai: true });
      putBall(e, HX - 9, 1.5, { vx: 5.5, vz: -0.3 }, 1);
      let caught = -1, released = -1, inHand = 0, n = 0;
      const ev = run(e, 8, x => {
        const k = x.get(K1)!;
        if (k.st === ST.hold) { if (caught < 0) caught = x.t; n++; if (x.ball.h > 0.8 && Math.hypot(x.ball.x - k.x, x.ball.z - k.z) < 0.6) inHand++; }
        else if (caught >= 0 && released < 0) released = x.t;
        return released > 0 && x.t - released > 0.4;
      });
      expect(of(ev, 'catch'), `seed ${seed}`).toMatchObject([{ who: K1, team: 1 }]);
      expect(of(ev, 'goal')).toEqual([]);
      expect(caught).toBeGreaterThan(0); expect(caught).toBeLessThan(3);
      expect(inHand).toBe(n);                                                           // carried in his hands while he holds it
      expect(released - caught).toBeGreaterThan(0.3); expect(released - caught).toBeLessThan(4);
      const out = of(ev, 'pass').find(p => p.who === K1)!;
      expect(out).toBeDefined(); expect(['roll', 'gk-throw', 'punt']).toContain(out.d);
      if (out.d !== 'punt') expect([11, 12]).toContain(out.to);
      expect(e.get(K1)!.st).not.toBe(ST.hold);
    }
  });
  /** A striker alone in front of the keeper (the AI's), the keeper set; the shot struck toward `aimZ` on the goal line. */
  function shot(seed: number, dist: number, aimZ: number, power: number, stop = false) {
    const e = scene([keeper1({ skill: 0.8 }), A({ x: HX - dist - 0.5 })], { seed, ai: true });     // a good keeper (the hard level's is 0.72, a person's team's 0.6)
    giveBall(e, 1);
    run(e, 0.5);
    const b = e.ball;
    e.input(1, HX - b.x, aimZ - b.z); e.ask(1, 'shot', power);
    let dived = false, fastest = 0;
    // (`stop`: the striker stands where he shot from, instead of following his shot in onto the keeper)
    const ev = run(e, 2.5, x => { if (stop && x.last === 1 && x.owner < 0) x.input(1, 0, 0); dived ||= x.get(K1)!.st === ST.dive; fastest = Math.max(fastest, ballSpeed(x)); return x.phase !== 'play'; });
    return { e, ev, dived, fastest, goal: of(ev, 'goal').length > 0, save: of(ev, 'save')[0] };
  }
  it('a hard shot straight at him is saved most of the time (caught, spilled or pushed away) — over many seeds', () => {
    const N = 60, all = seeds(N).map(s => shot(s, 12, 0, 0.6));
    expect(all[0].fastest).toBeGreaterThan(18);
    // (statistical over 60 seeds; the odds of a save are tuned — the rule is « more often than not »)
    expect(all.filter(r => !r.goal).length).toBeGreaterThan(N * 0.5);
    expect(all.filter(r => r.save).length).toBeGreaterThan(N * 0.5);
    for (const r of all.filter(x => x.save)) { expect(r.save).toMatchObject({ who: K1, team: 1 }); expect(['catch', 'parry', 'spill']).toContain(r.save!.d); }
    // a ball held or pushed away is a save in the match's numbers (one that slips through his hands is not)
    expect(all.reduce((n, r) => n + r.e.stats.saves, 0)).toBe(all.reduce((n, r) => n + of(r.ev, 'save').filter(x => x.d !== 'spill').length, 0));
    // caught: it is in his hands, his to give back (the striker left where he shot from: one who runs in on the keeper can take it as he lets it go)
    const held = seeds(N).map(s => shot(s, 12, 0, 0.6, true)).find(r => r.save?.d === 'catch' && !r.goal);
    expect(held).toBeDefined();
    if (held) expect(of(held.ev, 'pass').some(x => x.who === K1) || held.e.get(K1)!.st === ST.hold).toBe(true);
    // a save is not a goal; a goal is the striker's
    for (const r of all.filter(x => x.goal)) expect(of(r.ev, 'goal')[0]).toMatchObject({ team: 0, who: 1 });
  });
  it('a hard shot into the corner from close range scores most of the time: he has not the time to get there', () => {
    const N = 30;
    for (const side of [1, -1]) {
      const all = seeds(N).map(s => shot(s, 6, side * (PITCH.post - 0.45), 0.9));
      expect(all.filter(r => r.goal).length, `side ${side}`).toBeGreaterThan(N * 0.7);
    }
    // from further out he has the time to dive for the same corner
    const far = seeds(N).map(s => shot(s, 16, PITCH.post - 0.45, 0.8));
    expect(far.filter(r => r.dived).length).toBeGreaterThan(N * 0.5);
    expect(far.filter(r => r.goal).length).toBeLessThan(seeds(N).map(s => shot(s, 6, PITCH.post - 0.45, 0.9)).filter(r => r.goal).length);
  });
  it('his hands are for his own area: a ball at an opponent’s foot is not picked up, and he never leaves his half for one', () => {
    const e = scene([keeper1(), A({ x: 2 })], { seed: 3, ai: true });
    giveBall(e, 1); e.input(1, 0, 1);                                                   // a dribble across the middle of the pitch
    let furthest: number = HX;
    const ev = run(e, 2.5, x => { furthest = Math.min(furthest, x.get(K1)!.x); });
    expect(of(ev, 'catch')).toEqual([]); expect(e.get(K1)!.st).toBe(ST.free);
    expect(furthest).toBeGreaterThan(HX - 6);
    expect(Math.abs(e.get(K1)!.z)).toBeLessThan(PITCH.post);
  });
});

describe('Grand Camp engine: the laws', () => {
  const four = () => [A({ x: 0 }), D({ x: 3, z: 5 }), D({ id: 12, slot: 1, x: -8, z: -5 }), keeper1()];
  it('over the touchline: a kick-in for the other team at the spot it went out, the nearest of that team to take it, the others kept away', () => {
    for (const side of [1, -1]) {
      const e = scene(four(), { seed: 1 });
      putBall(e, 5, side * (HZ - 1), { vz: side * 9 }, 1);
      const ev = run(e, 6, x => x.thrower >= 0 && x.get(x.thrower)!.t > 0.45);   // (the taker runs to it and lifts it)
      expect(of(ev, 'out')).toMatchObject([{ team: 1, d: 'kick-in' }]);
      expect(e.phase).toBe('restart'); expect(e.kickTeam).toBe(1); expect(e.spotKind).toBe('kick-in');
      expect(e.spotX).toBeCloseTo(5, 0); expect(e.spotZ * side).toBeGreaterThan(HZ - 1); expect(e.spotZ * side).toBeLessThanOrEqual(HZ);
      // « la touche se joue à la main »: the taker on the line, the ball in his hands above his head
      expect(Math.hypot(e.ball.x - e.spotX, e.ball.z - e.spotZ)).toBeLessThan(0.3); expect(e.ball.h).toBeGreaterThan(1.8); expect(e.ball).toMatchObject({ vx: 0, vz: 0 });
      expect(e.taker).toBe(side > 0 ? 11 : 12);                                         // the nearer of team 1
      expect(e.thrower).toBe(e.taker); expect(e.get(e.taker)!.st).toBe(ST.hold);
      expect(e.stats.restarts).toBe(1);
      // the team that put it out runs at the ball: kept away, and cannot play it
      const b = { x: e.ball.x, z: e.ball.z };
      run(e, 2.5, x => { const p = x.get(1)!; x.input(1, b.x - p.x, b.z - p.z); x.ask(1, 'pass'); });
      expect(Math.hypot(e.get(1)!.x - b.x, e.get(1)!.z - b.z)).toBeGreaterThan(3);
      expect(e.phase).toBe('restart'); expect(Math.hypot(e.ball.x - b.x, e.ball.z - b.z)).toBeLessThan(0.3);
      // the clock runs during a restart (it is not a break)
      expect(e.clock).toBeGreaterThan(3);
    }
  });
  it('a taker who waits: after some seconds the ball is played for him, and play goes on', () => {
    const e = scene(four(), { seed: 1 });
    putBall(e, 5, HZ - 1, { vz: 9 }, 1);
    run(e, 1.5, x => x.taker >= 0);
    const taker = e.taker, t0 = e.t;
    run(e, 4);
    expect(e.phase).toBe('restart'); expect(ballSpeed(e)).toBe(0);                      // not at once
    run(e, 8, x => x.phase === 'play');
    expect(e.phase).toBe('play'); expect(e.t - t0).toBeLessThan(10);
    expect(e.last).toBe(taker); expect(e.taker).toBe(-1);
    expect(ballSpeed(e)).toBeGreaterThan(2);
    expect(e.ball.vz).toBeLessThan(0.5);                                                // into the pitch, not back over the line
    run(e, 1.5);
    expect(e.phase).toBe('play');
  });
  it('over the goal line off an attacker: the keeper has it in his hands; off a defender: a corner for the attackers, at the flag on that side', () => {
    for (const side of [1, -1]) {
      const e = scene(four(), { seed: 1 });
      putBall(e, HX - 2, side * (PITCH.post + 3), { vx: 10 }, 1);                       // team 0 attacks this goal and played it last
      const ev = run(e, 2, x => x.phase === 'play' && x.owner === K1);
      expect(of(ev, 'out')).toMatchObject([{ team: 1, d: 'goal-kick' }]);
      expect(of(ev, 'goal')).toEqual([]);
      const k = e.get(K1)!;
      expect(k.st).toBe(ST.hold); expect(e.owner).toBe(K1); expect(e.phase).toBe('play');
      expect(Math.hypot(e.ball.x - k.x, e.ball.z - k.z)).toBeLessThan(0.6); expect(e.ball.h).toBeGreaterThan(0.8);
      const f = scene(four(), { seed: 1 });
      putBall(f, HX - 2, side * (PITCH.post + 3), { vx: 10 }, 11);                      // the defender's touch
      const fv = run(f, 2, x => x.taker >= 0);
      expect(of(fv, 'out')).toMatchObject([{ team: 0, d: 'corner' }]);
      expect(f.phase).toBe('restart'); expect(f.spotKind).toBe('corner'); expect(f.kickTeam).toBe(0); expect(f.taker).toBe(1);
      expect(f.spotX).toBeGreaterThan(HX - 1); expect(f.spotZ * side).toBeGreaterThan(HZ - 1);
      expect(f.ball).toMatchObject({ x: f.spotX, z: f.spotZ });
      expect(f.get(K1)!.st).toBe(ST.free);
    }
    // the same at the other end: team 1 attacks −x
    const g = scene([A({ x: 0 }), D({ x: 3, z: 5 }), { id: 200, team: 0, slot: -1, keeper: true, x: -HX + 0.9, z: 0 }], { seed: 1 });
    putBall(g, -HX + 2, PITCH.post + 3, { vx: -10 }, 11);
    expect(of(run(g, 2, x => x.owner === 200), 'out')).toMatchObject([{ team: 0, d: 'goal-kick' }]);
    expect(g.get(200)!.st).toBe(ST.hold);
  });
  it('a ball over the goal line between the posts is a goal for the team attacking that end — an own goal when its defender put it there', () => {
    const e = scene(four().slice(0, 3), { seed: 1 });
    putBall(e, HX - 2, 0.5, { vx: 12 }, 11);                                             // team 1's own touch into its own goal
    const ev = run(e, 1, x => x.phase !== 'play');
    expect(of(ev, 'goal')).toMatchObject([{ team: 0, own: true, sc: [1, 0] }]);
    expect(of(ev, 'goal')[0].who).toBeUndefined();
    expect(e.goalLog).toMatchObject([{ team: 0, own: true }]);
    expect(e.celebrating).toBe(-1);
  });
  it('half time at the middle of the clock: a pause (the clock stops), then the other team kicks off the second half', () => {
    for (const kick of [0, 1] as const) {
      const e = new CampEngine({ seed: 3 + kick, seconds: 20, perSide: 3, kick });
      for (const t of [0, 1] as const) { for (let s = 0; s < 3; s++) e.add({ id: 100 + t * 10 + s, team: t, slot: s }); e.add({ id: 200 + t, team: t, slot: -1, keeper: true }); }
      attachAi(e); e.start();
      const marks: { k: string; team?: number; clock: number; t: number; half: number }[] = [];
      for (let i = 0; i < 60 * 120 && e.phase !== 'over'; i++) { e.step(); for (const ev of e.events.splice(0)) if (ev.k === 'kickoff' || ev.k === 'half' || ev.k === 'full') marks.push({ k: ev.k, team: ev.team, clock: e.clock, t: e.t, half: e.half }); }
      expect(e.phase).toBe('over');
      expect(marks[0]).toMatchObject({ k: 'kickoff', team: kick, half: 1 });
      const hi = marks.findIndex(m => m.k === 'half'), half = marks[hi], second = marks[hi + 1], full = marks[marks.length - 1];
      expect(marks.filter(m => m.k === 'half').length).toBe(1);
      // at the middle of the clock (the whistle waits for a pass on its way or a ball in the air: a few seconds at most)
      expect(half.clock).toBeGreaterThanOrEqual(10); expect(half.clock).toBeLessThan(14);
      expect(second).toMatchObject({ k: 'kickoff', team: 1 - kick, half: 2 });
      expect(second.t - half.t).toBeGreaterThan(2); expect(second.t - half.t).toBeLessThan(8);
      expect(second.clock).toBeCloseTo(half.clock, 1);                                 // the clock stood still during the pause
      expect(full.k).toBe('full'); expect(full.clock).toBeGreaterThanOrEqual(20); expect(full.clock).toBeLessThan(24);
      expect(e.half).toBe(2);
    }
  });
  it('first to `goals` ends the match there and then: `full` a few seconds after the last goal, the winner said, nothing after', () => {
    const e = scene([A({ x: HX - 6 }), D({ x: -5, z: 5 })], { seed: 1, goals: 1, seconds: 240 });
    giveBall(e, 1); e.input(1, 1, 0); e.ask(1, 'shot', 0.5);
    const ev = run(e, 12);
    expect(ev.map(x => x.k)).toEqual(['shot', 'goal', 'full']);
    expect(ev[2]).toMatchObject({ sc: [1, 0] }); expect(ev[2].t - ev[1].t).toBeGreaterThan(1); expect(ev[2].t - ev[1].t).toBeLessThan(6);
    expect(e.phase).toBe('over'); expect(e.winner).toBe(0); expect(e.score).toEqual([1, 0]);
    expect(e.clock).toBeLessThan(5);                                                   // not the clock's doing
    const t = e.t, tick = e.tick;
    e.step(); e.ask(1, 'shot'); e.step();
    expect(e.t).toBe(t); expect(e.tick).toBe(tick); expect(e.events.length).toBe(0);
    // with more goals to play to, one goal is not the end
    const f = scene([A({ x: HX - 6 }), D({ x: -5, z: 5 })], { seed: 1, goals: 2 });
    giveBall(f, 1); f.input(1, 1, 0); f.ask(1, 'shot', 0.5);
    expect(run(f, 6).map(x => x.k)).toEqual(['shot', 'goal', 'kickoff']);
    expect(f.winner).toBe(0); expect(f.phase).toBe('kickoff');
  });
  it('the clock runs out level: a draw — `winner` is null; the clock counts play only (not a kick-off waiting to be taken)', () => {
    const e = scene([A({ x: -3 }), D({ x: 3 })], { seed: 1, seconds: 6 });
    const ev = run(e, 40);
    expect(ev.map(x => x.k)).toEqual(['half', 'kickoff', 'full']);
    expect(ev[1]).toMatchObject({ team: 1 });
    expect(e.phase).toBe('over'); expect(e.winner).toBeNull(); expect(e.score).toEqual([0, 0]);
    expect(ev[2]).toMatchObject({ sc: [0, 0] });
    expect(e.clock).toBeGreaterThanOrEqual(6); expect(e.clock).toBeLessThan(6.2);
    expect(e.t).toBeGreaterThan(e.clock + 5);                                          // the pause and the wait at the second kick-off were not counted
    expect(new CampEngine().winner).toBeNull();
  });
  it('bodies: nobody runs through anybody, the curb stops a run, and the facing follows the stick at a bounded rate', () => {
    const e = scene([A({ x: -3 }), D({ x: 3, f: -Math.PI / 2 })], { seed: 1 });
    e.input(1, 1, 0); e.input(11, -1, 0);                                              // straight at each other
    let nearest = 9;
    run(e, 2, x => { nearest = Math.min(nearest, Math.hypot(x.get(1)!.x - x.get(11)!.x, x.get(1)!.z - x.get(11)!.z)); });
    expect(nearest).toBeGreaterThan(BODY.radius * 1.5);
    expect(e.get(1)!.x).toBeLessThan(e.get(11)!.x);
    const f = scene([A({ x: PITCH.ex - 4, z: PITCH.ez - 4 })], { seed: 1 });
    f.input(1, 1, 1);
    let top = 0, turn = 0, was = f.get(1)!.f;
    run(f, 2, x => { const p = x.get(1)!; top = Math.max(top, Math.hypot(p.vx, p.vz)); turn = Math.max(turn, Math.abs(wrap(p.f - was))); was = p.f; });
    expect(f.get(1)!.x).toBeCloseTo(PITCH.ex - 0.3, 6); expect(f.get(1)!.z).toBeCloseTo(PITCH.ez - 0.3, 6);
    // (a person without SPRINT: the easy run)
    expect(top).toBeLessThanOrEqual(BODY.run * JOG_GRAND + 1e-9); expect(top).toBeGreaterThan(BODY.run * JOG_GRAND * 0.95);
    const g = scene([A({ x: -15, z: 0 })], { seed: 1 }); let full = 0;
    g.input(1, 1, 0, 1);
    run(g, 2, x => { full = Math.max(full, Math.hypot(x.get(1)!.vx, x.get(1)!.vz)); });
    expect(full).toBeLessThanOrEqual(BODY.run * SPRINT + 1e-9); expect(full).toBeGreaterThan(BODY.run * SPRINT * 0.95);          // SPRINT held: the full pace, never more
    expect(turn).toBeLessThanOrEqual(BODY.turn * ENGINE_DT + 1e-9);
    expect(f.get(1)!.f).toBeCloseTo(Math.PI / 4, 6);
    expect(FACE(0)).toBeCloseTo(Math.PI / 2, 9);
  });
});
