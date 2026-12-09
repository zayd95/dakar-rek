import { describe, expect, it } from 'vitest';
import { CampMatch } from '../src/multiplayer/campMatch';
import { FORMATS, FORMATIONS, PITCHES } from '../src/multiplayer/campFormats';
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
      expect(e.players.length).toBe(2 * F.perSide + 2);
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
});
