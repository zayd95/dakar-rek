import { describe, expect, it } from 'vitest';
import { CampMatch } from '../src/multiplayer/campMatch';
import { smallGoal, FORMATS, FORMATIONS, PITCHES } from '../src/multiplayer/campFormats';
import { newBall, stepBall } from '../src/game/footballSim';

describe('Football 2.0: four formats on one engine', () => {
  it('every Grand Camp shape has one place a side per outfield player, all on the pitch, the back line behind the front', () => {
    for (const f of [FORMATS.grand7, FORMATS.grand11]) for (const name of f.formations) {
      const F = FORMATIONS[name];
      expect(F.pos.length, name).toBe(f.perSide); expect(F.roles.length, name).toBe(f.perSide);
      for (const [x, z] of F.pos) { expect(Math.abs(x)).toBeLessThan(1); expect(Math.abs(z)).toBeLessThan(1); }
      expect(F.pos[0][0]).toBeLessThan(F.pos[F.pos.length - 1][0]);
      expect(F.roles).toContain('striker'); expect(F.roles).toContain('defender');
    }
  });
  it('a format sets the pitch, the sides, offside and the shapes; kick-off places are in each half, out of the centre circle', () => {
    for (const id of ['petit3', 'petit5', 'grand7', 'grand11'] as const) {
      const F = FORMATS[id], m = new CampMatch([{ sid: 1, team: 0 }], { format: id, seed: 4 }), e = m.sim;
      expect(e.P).toEqual(F.pitch); expect(e.perSide).toBe(F.perSide); expect(e.offsides).toBe(F.offside);
      expect(e.players.length).toBe(2 * F.perSide + (F.keepers ? 2 : 0));           // (Petit Camp's small goals have no keeper)
      expect(e.players.some(p => p.keeper)).toBe(F.keepers);
      if (F.formations.length) expect(e.formations[0]).toBe(F.formations[0]);
      const s = m.snapshot();
      for (const p of s.players) { const t = m.cast.find(c => c.sid === p.sid)!.team, d = t === 0 ? 1 : -1; if (p.sid !== e.taker) expect(p.x * d).toBeLessThanOrEqual(0.01); expect(Math.abs(p.z)).toBeLessThan(F.pitch.hz); }
    }
  });
  it('each side its own shape; the people in it take the place of their kind', () => {
    const m = new CampMatch([{ sid: 1, team: 0, arch: 'defender' }], { format: 'grand11', formation: ['4-4-2', '4-2-3-1'], seed: 2 });
    expect(m.sim.formations).toEqual(['4-4-2', '4-2-3-1']);
    expect(m.sim.get(1)!.role).toBe('defender');
    expect(m.cast.filter(c => c.team === 1 && !c.keeper).map(c => c.role).sort()).toEqual([...FORMATIONS['4-2-3-1'].roles].sort());
  });
  it('the ball knows its pitch: a shot inside a 7-a-side post is a goal, one just inside the street goal’s post but outside the smaller one is not', () => {
    const shoot = (z: number, dims?: typeof PITCHES.seven) => {
      const P = dims ?? PITCHES.street, b = { ...newBall(P.hx - 3, z), vx: 20, dims }, ev: { kind: string }[] = [];
      for (let i = 0; i < 60 && !b.net; i++) stepBall(b, 1 / 60, ev as never);
      return !!b.net;
    };
    expect(shoot(2.7)).toBe(true);                                                     // (inside the street goal's 3 m post)
    expect(shoot(2.7, PITCHES.seven)).toBe(false);                                    // (outside the 7-a-side goal's 2.5 m)
    expect(shoot(1.5, PITCHES.seven)).toBe(true);
  });
  it('whole AI matches at 7 and 11 a side are football: goals, passes, nobody stuck, offside held to', () => {
    for (const id of ['grand7', 'grand11'] as const) {
      const m = new CampMatch([], { format: id, seed: 9, seconds: 120 }); let n = 0;
      while (m.sim.phase !== 'over' && n++ < 120 * 60 * 3) m.step();
      const s = m.sim.stats;
      expect(m.sim.phase, id).toBe('over');
      expect(s.passes, id).toBeGreaterThan(40); expect(s.completed / s.passes).toBeGreaterThan(0.75);
      expect(s.shots, id).toBeGreaterThan(0);
      expect(s.offsides, id).toBeLessThan(4);
    }
  });
  it('Petit Camp: small goals (1.8 × 0.9 m), nobody in goal, a pitch sized to the players; Grand Camp keeps its goals and keepers', () => {
    for (const id of ['petit3', 'petit5'] as const) {
      const P = FORMATS[id].pitch;
      expect(smallGoal(P)).toBe(true); expect(2 * P.post).toBeCloseTo(1.8); expect(P.bar).toBeCloseTo(0.9); expect(FORMATS[id].keepers).toBe(false);
      const perPlayer = (4 * P.hx * P.hz) / (2 * FORMATS[id].perSide);
      expect(perPlayer).toBeGreaterThan(55); expect(perPlayer).toBeLessThan(90);
    }
    expect(FORMATS.petit3.pitch.hx).toBeLessThan(FORMATS.petit5.pitch.hx);
    for (const id of ['grand7', 'grand11'] as const) { expect(smallGoal(FORMATS[id].pitch)).toBe(false); expect(FORMATS[id].keepers).toBe(true); }
    expect(FORMATS.grand11.pitch.post).toBeCloseTo(3.66); expect(FORMATS.grand11.pitch.bar).toBeCloseTo(2.44);
  });
  it('Petit Camp is played and scored in with the AI alone: goals go in under the small bar, shots are not all goals', () => {
    let goals = 0, shots = 0;
    for (const seed of [3, 7, 11]) {
      const m = new CampMatch([], { format: 'petit5', seed, level: 1 }), e = m.sim;
      for (let i = 0; i < 60 * 240 * 2 && e.phase !== 'over'; i++) {
        m.step();
        if (e.ball.net) { expect(e.ball.h).toBeLessThan(e.P.bar); expect(Math.abs(e.ball.z)).toBeLessThan(e.P.post); }
      }
      goals += e.score[0] + e.score[1]; shots += e.stats.shots;
    }
    expect(goals).toBeGreaterThan(2); expect(shots).toBeGreaterThan(goals);
  });
});
