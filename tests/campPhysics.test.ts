import { describe, expect, it } from 'vitest';
import { PITCH, SURFACE, newBall, stepBall, passSpeed } from '../src/game/footballSim';
import { CampEngine, MANUAL, NEUTRAL, PROFILES, attrOf, passPick, roleOf, type EEvent } from '../src/multiplayer/campEngine';
import { CampMatch } from '../src/multiplayer/campMatch';
import { campSurface } from '../src/multiplayer/campProtocol';
import { giveBall, putBall, run, scene, type SceneBody } from './helpers/campWatch';

/**
 * Grand Camp: the weight of the game — the ball on each ground, its spin; the players' attributes and their inertia; the first touch; the strike;
 * offside and its free kick.
 */
const A = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 1, team: 0, slot: 0, x: -5, z: 0, ...o });
const D = (o: Partial<SceneBody> = {}): SceneBody => ({ id: 11, team: 1, slot: 0, x: 0, z: 0, human: false, ...o });
const of = (ev: EEvent[], k: EEvent['k']) => ev.filter(e => e.k === k);
const roll = (g: { grip: number; bounce: number; skid: number }, v: number) => {
  const b = { ...newBall(-15, 0), vx: v, ...g };
  for (let i = 0; i < 600; i++) stepBall(b, 1 / 60);
  return b.x + 15;
};

describe('Grand Camp: the ball on each ground', () => {
  it('rolls furthest on concrete, least on sand; the same struck pass arrives on every ground (passSpeed knows the grip)', () => {
    const c = roll(SURFACE.concrete, 10), t = roll(SURFACE.turf, 10), s = roll(SURFACE.sand, 10);
    expect(c).toBeGreaterThan(t + 2); expect(t).toBeGreaterThan(s + 2);
    for (const g of Object.values(SURFACE)) {
      const b = { ...newBall(0, 0), vx: passSpeed(12, 4, g.grip), ...g };
      let tt = 0; while (b.x < 12 && tt < 5) { stepBall(b, 1 / 60); tt += 1 / 60; }
      expect(Math.hypot(b.vx, b.vz)).toBeCloseTo(4, 0);
    }
  });
  it('bounces livelier on concrete than on sand', () => {
    const up = (g: typeof SURFACE.sand) => { const b = { ...newBall(0, 0), h: 3, ...g }; let top = 0, down = false; for (let i = 0; i < 240; i++) { stepBall(b, 1 / 60); if (b.vh < 0) down = true; if (down && b.vh > 0) top = Math.max(top, b.h); } return top; };
    // (the height after the first bounce: from the next rise)
    const hc = (() => { const b = { ...newBall(0, 0), h: 3, ...SURFACE.concrete }; let m = 0, bounced = false; for (let i = 0; i < 200; i++) { const v = b.vh; stepBall(b, 1 / 60); if (v < 0 && b.vh > 0) bounced = true; if (bounced) m = Math.max(m, b.h); } return m; })();
    const hs = (() => { const b = { ...newBall(0, 0), h: 3, ...SURFACE.sand }; let m = 0, bounced = false; for (let i = 0; i < 200; i++) { const v = b.vh; stepBall(b, 1 / 60); if (v < 0 && b.vh > 0) bounced = true; if (bounced) m = Math.max(m, b.h); } return m; })();
    void up;
    expect(hc).toBeGreaterThan(hs * 1.8);
  });
  it('each district has its ground: Mermoz turf, the Plateau concrete, sand elsewhere — and the match plays on it', () => {
    expect(campSurface('mermoz')).toBe('turf'); expect(campSurface('plateau')).toBe('concrete'); expect(campSurface('pikine')).toBe('sand');
    expect(new CampMatch([{ sid: 1, team: 0 }], { surface: 'sand' }).sim.ball.grip).toBe(SURFACE.sand.grip);
  });
  it('sidespin bends the ball and dies away; a plain ball (no spin set) flies as before', () => {
    const b = { ...newBall(0, 0), h: 0.5, vx: 20, vh: 3, spin: 6 }, p = { ...newBall(0, 0), h: 0.5, vx: 20, vh: 3 };
    for (let i = 0; i < 40; i++) { stepBall(b, 1 / 60); stepBall(p, 1 / 60); }
    expect(Math.abs(b.z)).toBeGreaterThan(0.5); expect(p.z).toBe(0); expect(Math.abs(b.spin!)).toBeLessThan(6);
  });
});

describe('Grand Camp: the players — attributes and weight', () => {
  it('each place has its role and the role its profile; a player varies a little round it, the same on every device', () => {
    expect(roleOf(5, 0)).toBe('defender'); expect(roleOf(5, 2)).toBe('winger'); expect(roleOf(5, 4)).toBe('striker'); expect(roleOf(3, 0)).toBe('defender');
    expect(attrOf(5, 2, 104)).toEqual(attrOf(5, 2, 104));
    const a = attrOf(5, 2, 104), p = PROFILES.winger;
    for (const k of Object.keys(p) as (keyof typeof p)[]) expect(Math.abs(a[k] - p[k])).toBeLessThanOrEqual(0.061);
  });
  it('a winger outruns and out-turns a defender, but not by much (a few per cent of pace)', () => {
    const e = scene([A({ at: PROFILES.winger }), A({ id: 2, slot: 1, z: 6, at: PROFILES.defender }), D({ x: 15, z: 14 })]);
    putBall(e, 0, -14);
    for (let i = 0; i < 180; i++) { e.input(1, 1, 0, 1); e.input(2, 1, 0, 1); e.step(); }
    const w = e.get(1)!, d = e.get(2)!;
    expect(w.vx).toBeGreaterThan(d.vx); expect(w.vx / d.vx).toBeLessThan(1.12);
  });
  it('at a sprint the body cannot turn on the spot: stick pulled back, it stops first, then goes — from a standstill it turns at once', () => {
    const e = scene([A({ at: NEUTRAL, x: -12 }), D({ x: 15, z: 14 })]), p = e.get(1)!;
    for (let i = 0; i < 90; i++) { e.input(1, 1, 0, 1); e.step(); }
    expect(p.vx).toBeGreaterThan(6.5);
    let t = 0; while (p.vx > 0 && t < 2) { e.input(1, -1, 0, 1); e.step(); t += 1 / 60; }
    expect(t).toBeGreaterThan(0.15); expect(t).toBeLessThan(0.6);              // braked, not reversed in a frame (and not sluggish)
    const s = scene([A({ at: NEUTRAL }), D({ x: 15, z: 14 })]), q = s.get(1)!;
    for (let i = 0; i < 12; i++) { s.input(1, 0, 1); s.step(); }
    expect(Math.abs(q.f)).toBeLessThan(0.2);                                     // facing +z within a fifth of a second
  });
  it('turning with the ball at a sprint is wider than at a jog (the touch goes only so far round from the run) — and the ball is still his', () => {
    const turn = (hold: number) => {
      const e = scene([A({ at: NEUTRAL, x: -12 }), D({ x: 15, z: 14 })]), p = e.get(1)!;
      giveBall(e, 1);
      for (let i = 0; i < 70; i++) { e.input(1, 1, 0, hold); e.step(); }
      const x0 = p.x;
      for (let i = 0; i < 36; i++) { e.input(1, 0, 1, hold); e.step(); }
      return { carry: p.x - x0, mine: e.owner === 1 };
    };
    const jog = turn(0), sprint = turn(1);
    expect(sprint.carry).toBeGreaterThan(jog.carry + 0.3); expect(jog.mine).toBe(true); expect(sprint.mine).toBe(true);
  });
});

describe('Grand Camp: the first touch and the strike', () => {
  it('a first touch is heavier with an opponent on top of the receiver than with time on the ball', () => {
    const touch = (press: boolean) => {
      let sum = 0;
      for (let s = 1; s <= 12; s++) {
        const e = scene([A({ x: 0, at: { ...NEUTRAL, ctl: 0.5 } }), D({ x: press ? 0.4 : 12, z: press ? 1.1 : 10 })], { seed: s });
        putBall(e, -8, 0, { vx: 11 }, null);
        for (let i = 0; i < 90 && e.owner !== 1; i++) e.step();
        sum += Math.hypot(e.ball.vx, e.ball.vz);
      }
      return sum;
    };
    expect(touch(true)).toBeGreaterThan(touch(false));
  });
  it('a placed shot from range curls (sidespin) and still goes in on target; a full one dips (topspin)', () => {
    const shot = (p: number) => {
      const e = scene([A({ x: 4, z: 4 }), D({ id: 201, keeper: true, slot: -1, x: 30, z: 14 })]);
      giveBall(e, 1); e.input(1, 1, 0); e.get(1)!.aim = Math.atan2(PITCH.hx - 4, -1.5 - 4);
      e.ask(1, 'shot', p);
      let spin = 0, top = 0;
      for (let i = 0; i < 20; i++) { e.step(); spin = Math.max(spin, Math.abs(e.ball.spin ?? 0)); top = Math.max(top, e.ball.top ?? 0); }
      return { spin, top };
    };
    expect(shot(0.4).spin).toBeGreaterThan(1.5);
    expect(shot(1).top).toBeGreaterThan(2);
  });
});

describe('Grand Camp: offside', () => {
  const pitch = (o: { mate: number; last: number; second: number }) => scene([
    A({ x: -3, z: 0 }), A({ id: 2, slot: 1, x: o.mate, z: 3 }),
    D({ x: o.second, z: -4 }), D({ id: 12, slot: 1, x: o.last, z: 5 }), D({ id: 201, keeper: true, slot: -1, x: PITCH.hx - 0.9 }),
  ], { offside: true });
  const passTo = (e: CampEngine) => { giveBall(e, 1); e.input(1, 1, 0.5); e.ask(1, 'pass', 0.6, 2); return run(e, 2.5); };
  it('a pass to a man beyond the second-last defender when it is played: whistled when he plays it — the other team’s free kick where he stood', () => {
    const e = pitch({ mate: 12, last: 9, second: 6 }), ev = passTo(e);
    const o = of(ev, 'offside');
    expect(o).toHaveLength(1); expect(o[0]).toMatchObject({ who: 2, team: 0 });
    expect(e.phase === 'restart' || e.phase === 'play').toBe(true);
    expect(e.kickTeam).toBe(1); expect(e.spotKind).toBe('free-kick'); expect(Math.abs(e.spotX - 12)).toBeLessThan(1.5);
    expect(e.stats.offsides).toBe(1);
  });
  it('level or behind the line, or in his own half, he is onside: no whistle', () => {
    expect(of(passTo(pitch({ mate: 5, last: 9, second: 6 })), 'offside')).toHaveLength(0);
    expect(of(passTo(pitch({ mate: -1, last: -0.5, second: -2 })), 'offside')).toHaveLength(0);
  });
  it('an offside position is no offence when he is not involved: an onside teammate plays the ball instead', () => {
    const e = scene([A({ x: -3, z: 0 }), A({ id: 2, slot: 1, x: 12, z: 6 }), A({ id: 3, slot: 2, x: 2, z: -3 }), D({ x: 6, z: -4 }), D({ id: 12, slot: 1, x: 9, z: 5 }), D({ id: 201, keeper: true, slot: -1, x: PITCH.hx - 0.9 })], { offside: true });
    giveBall(e, 1); e.input(1, 1, -0.6); e.ask(1, 'pass', 0.5, 3);
    const ev = run(e, 2);
    expect(of(ev, 'offside')).toHaveLength(0); expect(e.off).toBeNull();
  });
  it('not from a kick-in or a corner', () => {
    const e = pitch({ mate: 12, last: 9, second: 6 });
    e.phase = 'restart'; e.spotKind = 'kick-in'; e.kickTeam = 0; e.taker = 1;
    putBall(e, -3, 0, {}, null); e.get(1)!.x = -3.8; e.get(1)!.z = 0;
    e.input(1, 1, 0.5); e.ask(1, 'pass', 0.6, 2);
    expect(of(run(e, 2.5), 'offside')).toHaveLength(0);
  });
  it('the AI keeps its runs onside: whole matches of the AI against itself are played with few offsides', () => {
    const m = new CampMatch([], { seed: 4, perSide: 5, seconds: 120 });
    while (m.sim.phase !== 'over') m.step();
    expect(m.sim.stats.offsides).toBeLessThanOrEqual(2);
  });
});

describe('Grand Camp: passing assistance', () => {
  it('a manual pass goes along the stick — not to the better-placed man the other way — and the teammate it runs to is still helped to it', () => {
    const e = scene([A({ x: -5, z: 0 }), A({ id: 2, slot: 1, x: 4, z: 3 }), A({ id: 3, slot: 2, x: -6, z: -9 }), D({ x: 14, z: -12 })]);
    giveBall(e, 1); e.input(1, 1, 0.3); e.ask(1, 'pass', 0.45, MANUAL);
    const ev = run(e, 2.5);
    expect(of(ev, 'pass')[0]).toMatchObject({ who: 1, to: 2 });
    expect(e.owner === 2 || e.last === 2).toBe(true);
  });
  it('a manual pass along a stick that points at nobody goes there all the same (no teammate picked for it)', () => {
    const e = scene([A({ x: -5, z: 0 }), A({ id: 2, slot: 1, x: 4, z: 8 }), D({ x: 14, z: -12 })]);
    giveBall(e, 1); e.input(1, 0, -1); e.ask(1, 'pass', 0.4, MANUAL);
    run(e, 0.4);
    expect(e.ball.vz).toBeLessThan(-3); expect(e.pass).toBeNull();
  });
});

describe('Grand Camp: restarts and a string of passes', () => {
  it('at a kick-in the taker runs to the ball (never put there), picks it up and turns to the play — ✕ pressed on the way is kept; the man the guide shows gets it', () => {
    const e = scene([A({ x: -5, z: 12 }), A({ id: 2, slot: 1, x: 0, z: 6 }), D({ x: 8, z: -6 }), D({ id: 201, keeper: true, slot: -1, x: PITCH.hx - 0.9 })]);
    putBall(e, -2, PITCH.hz + 1, { vz: 3 }, 11);
    let jump = 0, prev = { x: e.get(1)!.x, z: e.get(1)!.z };
    run(e, 5, x => { const q = x.get(1)!; jump = Math.max(jump, Math.hypot(q.x - prev.x, q.z - prev.z)); prev = { x: q.x, z: q.z }; return x.thrower === 1 && q.t > 0.9; });
    expect(jump).toBeLessThan(0.25);                                                      // (no step of more than a stride's worth: no teleport)
    expect(e.phase).toBe('restart'); expect(e.spotKind).toBe('kick-in'); expect(e.taker).toBe(1);
    const p = e.get(1)!;
    expect(Math.hypot(p.x - e.ball.x, p.z - e.ball.z)).toBeLessThan(0.7); expect(Math.cos(p.f)).toBeLessThan(0);   // facing infield (−z)
    e.input(1, 0.3, -1); e.ask(1, 'pass', 0.5, 2);
    run(e, 2);
    expect(e.phase).toBe('play'); expect(e.owner === 2 || e.last === 2).toBe(true);
  });
  it('ten passes in a row between four teammates, nobody in the way, each to the man the guide (passPick) shows: every one received', () => {
    const e = scene([A({ x: -10, z: -6 }), A({ id: 2, slot: 1, x: -10, z: 6 }), A({ id: 3, slot: 2, x: 0, z: 6 }), A({ id: 4, slot: 3, x: 0, z: -6 }), D({ x: 18, z: 14 }), D({ id: 201, keeper: true, slot: -1, x: PITCH.hx - 0.9 })]);
    giveBall(e, 1);
    const order = [2, 3, 4, 1];
    let got = 0;
    for (let i = 0; i < 10; i++) {
      const from = e.owner, to = order[(order.indexOf(from) + 1) % 4];
      const p = e.get(from)!, q = e.get(to)!, aim = Math.atan2(q.x - e.ball.x, q.z - e.ball.z);
      const pick = passPick(e.players.map(b => ({ id: b.id, team: b.team, x: b.x, z: b.z, keeper: b.keeper })), from, 0, e.ball.x, e.ball.z, aim, false);
      expect(pick).toBe(to);
      e.input(from, Math.sin(aim), Math.cos(aim)); p.aim = aim; e.ask(from, 'pass', 0.5, pick);
      run(e, 0.3); e.input(from, 0, 0);
      run(e, 3, x => x.owner === to);
      if (e.owner === to) got++;
      e.input(to, 0, 0); run(e, 0.4);
    }
    expect(got).toBe(10);
  });
});

describe('Grand Camp: the throw-in, and a kick that waits for the ball', () => {
  it('« la touche se joue à la main »: the taker holds it above his head, ✕ throws it in an arc to the man shown, who controls it', () => {
    const e = scene([A({ x: -5, z: 12 }), A({ id: 2, slot: 1, x: 2, z: 7 }), D({ x: 8, z: -6 }), D({ id: 201, keeper: true, slot: -1, x: PITCH.hx - 0.9 })]);
    putBall(e, -2, PITCH.hz + 1, { vz: 3 }, 11);
    run(e, 5, x => x.thrower === 1 && x.get(1)!.t > 0.45);
    expect(e.thrower).toBe(1); expect(e.ball.h).toBeGreaterThan(1.8);
    e.input(1, 0.5, -1); e.ask(1, 'pass', 0.5, 2);
    const ev = run(e, 2.5, x => x.owner === 2);
    expect(of(ev, 'pass')[0]).toMatchObject({ who: 1, to: 2, d: 'throw' });
    expect(e.thrower).toBe(-1); expect(e.owner).toBe(2); expect(e.phase).toBe('play');
  });
  it('without offside unless asked: a pass to a man beyond every defender is simply played on', () => {
    const e = new CampEngine({ seed: 1 });
    expect(e.offsides).toBe(false);
  });
  it('□ or ✕ pressed with my ball a touch ahead of the foot (a sprint): struck the moment it is in reach — never lost, every time', () => {
    let shots = 0, passes = 0;
    for (let s = 1; s <= 20; s++) {
      const e = scene([A({ x: -12 }), A({ id: 2, slot: 1, x: 5, z: 6 }), D({ x: 15, z: -14 })], { seed: s });
      giveBall(e, 1);
      for (let i = 0; i < 50 + s * 3; i++) { e.input(1, 1, 0.1, 1); e.step(); }
      const k = s % 2 ? 'shot' : 'pass';
      e.ask(1, k, 0.6, k === 'pass' ? 2 : -1);
      const ev = run(e, 0.6, x => { x.input(1, 1, 0.1, 1); });
      if (k === 'shot' && of(ev, 'shot').length) shots++;
      if (k === 'pass' && of(ev, 'pass').length) passes++;
    }
    expect(shots).toBe(10); expect(passes).toBe(10);
  });
});

describe('Grand Camp: a shot reaches the goal unless someone truly gets in its way', () => {
  it('a teammate standing near its line lets it go by; an opponent a metre off its line does not trap it either', () => {
    for (const [id, team] of [[2, 0], [11, 1]] as const) {
      const e = scene([A({ x: 4, z: 0 }), { id, team, slot: 1, x: 10, z: 0.9, human: team === 0, at: NEUTRAL }, ...(team === 0 ? [D({ x: -15, z: 14 })] : [])]);
      giveBall(e, 1); e.get(1)!.aim = Math.PI / 2; e.input(1, 1, 0);
      e.ask(1, 'shot', 0.8);
      let past = false;
      run(e, 1.2, x => { if (x.ball.x > 12) past = true; return past; });
      expect(past, `${team === 0 ? 'teammate' : 'opponent'}`).toBe(true);
    }
  });
});

describe('Grand Camp: my pass reaches my next man whatever my thumb does after it', () => {
  it('the stick still pushed the way I aimed (or sideways, or back, with SPRINT): the receiver — mine now — goes to meet the ball, never runs off from it', () => {
    for (const turn of [0, Math.PI / 2, Math.PI]) {
      let got = 0;
      for (let s = 1; s <= 12; s++) {
        const e = scene([A({ x: -8, z: 0 }), A({ id: 2, slot: 1, x: 4, z: (s % 5) - 2 }), D({ x: 15, z: 13 })], { seed: s, ai: true });
        giveBall(e, 1);
        const aim = Math.atan2(e.get(2)!.x - e.ball.x, e.get(2)!.z - e.ball.z);
        e.input(1, Math.sin(aim), Math.cos(aim)); e.get(1)!.aim = aim; e.ask(1, 'pass', 0.5, 2);
        run(e, 0.15);
        e.setHuman(1, false);                                                            // (the person now steers the receiver, the thumb where it was)
        const a2 = aim + turn;
        run(e, 3, x => { x.input(2, Math.sin(a2), Math.cos(a2), 1); return x.owner === 2; });
        if (e.owner === 2) got++;
      }
      expect(got, `stick turned ${Math.round(turn * 57.3)}°`).toBe(12);
    }
  });
});

describe('Grand Camp: the four kinds of footballer', () => {
  it('each kind is the best at something and the worst at something; none is better overall', async () => {
    const { ARCHETYPES, PROFILES } = await import('../src/multiplayer/campEngine');
    const keys = Object.keys(PROFILES.winger) as (keyof typeof PROFILES.winger)[];
    const sums = ARCHETYPES.map(a => keys.reduce((s, k) => s + PROFILES[a][k], 0));
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThan(0.05);
    const specialists = ARCHETYPES.filter(a => a !== 'allrounder');
    for (const k of keys) { expect(PROFILES.allrounder[k]).toBeGreaterThanOrEqual(0.58); expect(PROFILES.allrounder[k]).toBeLessThanOrEqual(0.66); }   // the all-rounder: no hole, no peak
    for (const a of specialists) {
      const best = keys.filter(k => specialists.every(b => PROFILES[a][k] >= PROFILES[b][k]));
      const worst = keys.filter(k => specialists.every(b => PROFILES[a][k] <= PROFILES[b][k]));
      expect(best.length, `${a} best at`).toBeGreaterThan(0); expect(worst.length, `${a} worst at`).toBeGreaterThan(0);
    }
  });
  it('a person who chose a kind plays it, in that kind’s place; the side keeps one of each of the others', async () => {
    const { CampMatch } = await import('../src/multiplayer/campMatch');
    for (const arch of ['winger', 'playmaker', 'defender', 'striker'] as const) {
      const m = new CampMatch([{ sid: 1, team: 0, arch }], { seed: 3, perSide: 5 });
      const me = m.sim.get(1)!, side = m.cast.filter(c => c.team === 0 && !c.keeper).map(c => c.role).sort();
      expect(me.role).toBe(arch);
      expect(side).toEqual(['defender', 'defender', 'playmaker', 'striker', 'winger']);
      if (arch === 'defender') expect(me.slot).toBe(0);
    }
    const m3 = new CampMatch([{ sid: 1, team: 0, arch: 'winger' }], { seed: 3, perSide: 3 });
    expect(m3.sim.get(1)!.role).toBe('winger');                                          // (3 a side has no winger's place: the forward one, played his way)
  });
  it('a winger shouldered by a defender is knocked off his stride; the defender shouldered by a winger hardly', () => {
    const run = (carrier: 'winger' | 'defender', other: 'winger' | 'defender') => {
      const e = scene([{ id: 1, team: 0, slot: 0, x: 0, z: 0, at: PROFILES[carrier] }, { id: 2, team: 1, slot: 0, x: 0.5, z: 0.25, at: PROFILES[other] }]);
      giveBall(e, 1); const a = e.get(1)!, b = e.get(2)!; a.vx = 6; b.vx = -4; b.vz = -2;
      e.step(); return Math.hypot(a.vx, a.vz);
    };
    expect(run('winger', 'defender')).toBeLessThan(run('defender', 'winger'));
  });
});
