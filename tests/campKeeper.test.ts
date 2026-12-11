import { describe, expect, it } from 'vitest';
import { PITCH } from '../src/game/footballSim';
import { ST, type EEvent } from '../src/multiplayer/campEngine';
import { giveBall, putBall, run, scene, type SceneBody } from './helpers/campWatch';

/**
 * Grand Camp: the keeper as a footballer (src/multiplayer/campEngine.ts `backPass`, `gkCommand`, `gkHand`, `gkFeet`; campAi.ts `gkChoose`,
 * `buildUp`). A teammate's deliberate pass back is played with his feet, never his hands; the ball in his hands is held, then rolled, thrown or
 * kicked to the man best placed for it — or where a person of his side says, with the buttons they already have.
 */
const HX = PITCH.hx, K1 = 201;
const A = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 1, team: 0, slot: 0, x: -5, z: 0, ...o });          // team 0 attacks +x
const D = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 11, team: 1, slot: 0, x: 0, z: 0, ...o });           // team 1 defends +x
const keeper1 = (o: Partial<SceneBody> = {}): SceneBody => ({ id: K1, team: 1, slot: -1, keeper: true, x: HX - 0.9, z: 0, ...o });
const of = (ev: EEvent[], k: EEvent['k']) => ev.filter(e => e.k === k);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('Grand Camp keeper: the back-pass law', () => {
  it('a teammate passes back to him: he plays it with his feet (never in his hands) and passes it on', () => {
    for (const seed of seeds(6)) {
      const e = scene([keeper1(), D({ x: HX - 13, z: 2, f: Math.PI / 2 }), D({ id: 12, slot: 1, x: HX - 10, z: -12, human: false }), A({ x: -10, human: false })], { seed, ai: true });
      giveBall(e, 11);
      run(e, 0.2);
      e.input(11, 1, 0); e.ask(11, 'pass', 0.5);                                         // the stick back toward his own goal: to the keeper
      let held = false, feet = false;
      const ev = run(e, 6, x => { const k = x.get(K1)!; if (k.st === ST.hold) held = true; if (x.owner === K1 && k.st !== ST.hold) feet = true; });
      const back = of(ev, 'pass').find(p => p.who === 11);
      expect(back?.to, `seed ${seed}`).toBe(K1);
      expect(of(ev, 'catch').filter(c => c.who === K1), `seed ${seed}`).toEqual([]);
      expect(held, `seed ${seed}: in his hands`).toBe(false);
      expect(feet, `seed ${seed}: at his feet`).toBe(true);
      const out = of(ev, 'pass').find(p => p.who === K1);
      expect(out, `seed ${seed}: played on`).toBeDefined();
      expect(['pass', 'lob', 'clear']).toContain(out!.d);
      expect(of(ev, 'goal')).toEqual([]);
    }
  });
  it('a ball that only comes off a teammate (not a pass) is still his to pick up', () => {
    const e = scene([keeper1(), D({ x: HX - 12, z: 0, human: false })], { seed: 3, ai: true });
    putBall(e, HX - 6, 0.3, { vx: 4.5 }, 11);                                             // last touched by a defender, never kicked to him
    const ev = run(e, 3);
    expect(of(ev, 'catch').some(c => c.who === K1)).toBe(true);
  });
  it('pressed with the ball at his feet, he does not dwell on it: it goes long, away from the man', () => {
    let clear = 0;
    for (const seed of seeds(6)) {
      const e = scene([keeper1(), D({ x: HX - 20, z: 10, human: false }), A({ x: HX - 2.8, z: 0.4, human: false, f: Math.PI / 2 })], { seed, ai: true });
      e.get(1)!.ai.think = 9;                                                             // (the presser only stands there)
      const k = e.get(K1)!; putBall(e, k.x - 0.5, k.z, {}, 11);
      e.owner = K1; (e as unknown as { deliberate: boolean }).deliberate = true;
      const ev = run(e, 2.5);
      const out = of(ev, 'pass').find(p => p.who === K1);
      if (out && (out.d === 'clear' || out.d === 'lob')) clear++;
      expect(of(ev, 'goal')).toEqual([]);
    }
    expect(clear).toBeGreaterThanOrEqual(5);
  });
});

describe('Grand Camp keeper: the ball in his hands', () => {
  /** The keeper of team 1 holding the ball, a person (11) and an AI teammate (12) out in front of him. */
  function holding(seed: number, near = 12) {
    const e = scene([keeper1(), D({ x: HX - near, z: 6 }), D({ id: 12, slot: 1, x: HX - 30, z: -8, human: false }), A({ x: -20, human: false })], { seed, ai: true });
    putBall(e, HX - 5, 0, { vx: 4 }, 1);                                                  // an attacker's ball rolling to him
    run(e, 4, x => x.get(K1)!.st === ST.hold);
    expect(e.get(K1)!.st).toBe(ST.hold);
    run(e, 0.5);
    return e;
  }
  it('with a person in his side he waits for their call (no rushed ball), but not for ever', () => {
    const e = holding(1);
    let out = -1;
    const ev = run(e, 6, x => { if (x.get(K1)!.st !== ST.hold && out < 0) out = x.t; });
    expect(out).toBeGreaterThan(0);
    expect(of(ev, 'pass').find(p => p.who === K1)).toBeDefined();
  });
  it('✕ with the stick at rest: rolled out to the person himself; ○: thrown; □: kicked long out of his hands', () => {
    for (const [k, d] of [['pass', 'roll'], ['lob', 'gk-throw'], ['shot', 'punt']] as const) {
      const e = holding(2, k === 'lob' ? 24 : 12);
      e.input(11, 0, 0); e.ask(11, k, 0.6);
      const ev = run(e, 1.5);
      const out = of(ev, 'pass').find(p => p.who === K1);
      expect(out?.d, k).toBe(d);
      if (k !== 'shot') expect(out?.to, k).toBe(11);
      expect(e.get(K1)!.st).not.toBe(ST.hold);
    }
  });
  it('the ball rolled out reaches the man it is for, on the grass, and he has it', () => {
    let got = 0;
    for (const seed of seeds(6)) {
      const e = holding(seed);
      e.input(11, 0, 0); e.ask(11, 'pass', 0.6);
      run(e, 3, x => x.owner === 11);
      if (e.owner === 11) got++;
    }
    expect(got).toBeGreaterThanOrEqual(5);
  });
  it('the AI keeper alone: a man free short gets it rolled to him, nobody free means it goes long', () => {
    let roll = 0, long = 0;
    for (const seed of seeds(6)) {
      const e = scene([keeper1(), D({ x: HX - 13, z: 7, human: false }), D({ id: 12, slot: 1, x: HX - 40, z: 0, human: false }), A({ x: -20, human: false })], { seed, ai: true });
      putBall(e, HX - 5, 0, { vx: 4 }, 1);
      const ev = run(e, 7);
      const out = of(ev, 'pass').find(p => p.who === K1);
      if (out?.d === 'roll') roll++;
      // the same with his only teammate far up the pitch: nobody short
      const f = scene([keeper1(), D({ x: HX - 45, z: 4, human: false }), A({ x: HX - 14, z: 2, human: false })], { seed, ai: true });
      putBall(f, HX - 5, 0, { vx: 4 }, 1);
      const ev2 = run(f, 7);
      const out2 = of(ev2, 'pass').find(p => p.who === K1);
      if (out2?.d === 'punt' || out2?.d === 'gk-throw') long++;
    }
    expect(roll).toBeGreaterThanOrEqual(5);
    expect(long).toBeGreaterThanOrEqual(4);
  });
});

describe('Grand Camp keeper: ○ is the medium-to-long ball', () => {
  /** The keeper of team 1 holding it; a midfielder (12) 22 m out and a forward (13) 45 m out, the person (11) near him. */
  function holding(seed: number) {
    const e = scene([keeper1(), D({ x: HX - 6, z: -8 }), D({ id: 12, slot: 1, x: HX - 22, z: 5, human: false }), D({ id: 13, slot: 2, x: HX - 45 < -HX + 2 ? -HX + 4 : HX - 45, z: -3, human: false }), A({ x: HX - 12, z: 12, human: false })], { seed });                 // (nobody thinking: the men stand where they are put)
    putBall(e, HX - 5, 0, { vx: 4 }, 1);
    run(e, 4, x => x.get(K1)!.st === ST.hold); run(e, 0.5);
    return e;
  }
  it('a short press finds the midfielder at medium range; held, the man furthest up — never the short ball', () => {
    for (const seed of seeds(4)) {
      const a = holding(seed); a.input(11, 0, 0); a.ask(11, 'lob', 0.4);
      const m = of(run(a, 1.5), 'pass').find(p => p.who === K1)!;
      expect(m.to, `seed ${seed} medium`).toBe(12); expect(['gk-throw', 'punt']).toContain(m.d);
      const b = holding(seed); b.input(11, 0, 0); b.ask(11, 'lob', 1);
      const l = of(run(b, 1.5), 'pass').find(p => p.who === K1)!;
      expect(l.to, `seed ${seed} long`).toBe(13); expect(['gk-throw', 'punt']).toContain(l.d);
    }
  });
});
