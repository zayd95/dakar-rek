import { describe, expect, it } from 'vitest';
import { TOUCH_SKILL, decodeTouchSkill, touchSkill } from '../src/multiplayer/campTouch';
import { CampMatch } from '../src/multiplayer/campMatch';
import { SKILL_KINDS, ST } from '../src/multiplayer/campEngine';

describe('Petit Camp mobile skill intents', () => {
  it('filters thumb jitter and distinguishes four short swipes', () => {
    expect(touchSkill(4, -6)).toBe('tap');
    expect(touchSkill(2, -24)).toBe('up');
    expect(touchSkill(-25, 6)).toBe('left');
    expect(touchSkill(25, -6)).toBe('right');
    expect(touchSkill(3, 25)).toBe('down');
    for (const k of Object.keys(TOUCH_SKILL) as (keyof typeof TOUCH_SKILL)[]) expect(decodeTouchSkill(TOUCH_SKILL[k])).toBe(k);
    expect(decodeTouchSkill(0.5)).toBeNull();
    expect(decodeTouchSkill(0.6)).toBeNull();
  });

  function setup(format: 'petit3' | 'grand7' = 'petit3') {
    const m = new CampMatch([{sid: 1, team: 0}], {seed: 5, format});
    const e = m.sim, p = e.players.find(p => p.human)!;
    for (const q of e.players) if (q !== p) { q.x = -10; q.z = (q.id % 5) - 6; }
    p.x = 0; p.z = 0; p.f = Math.PI / 2; p.st = ST.free; p.vx = 0; p.vz = 0;
    e.phase = 'play'; e.ball.x = 0.4; e.ball.z = 0; e.ball.h = 0;
    e.ball.vx = e.ball.vz = e.ball.vh = 0; e.owner = p.id; e.last = p.id; e.lastTeam = p.team;
    e.input(p.id, 1, 0);
    return { e, p };
  }
  it('selects a skill independently of the held movement direction', () => {
    for (const [gesture, expected] of [['tap','stepover'],['up','rainbow'],['left','soleroll'],['right','soleroll'],['down','dragback']] as const) {
      const {e,p} = setup();
      e.ask(p.id, 'skill', TOUCH_SKILL[gesture]);
      expect(SKILL_KINDS[p.k]).toBe(expected);
      expect(p.ix).toBe(1); expect(p.iz).toBe(0);
    }
  });
  it('keeps side swipes mirrored and preserves Grand Camp behavior', () => {
    const left = setup(), right = setup();
    left.e.ask(left.p.id, 'skill', TOUCH_SKILL.left);
    right.e.ask(right.p.id, 'skill', TOUCH_SKILL.right);
    // (the side attacking +x is filmed from behind it: the screen's right is +z — a swipe right takes the ball there)
    for (let i = 0; i < 30; i++) { left.e.step(); right.e.step(); }
    expect(left.e.ball.z).toBeLessThan(-1); expect(right.e.ball.z).toBeGreaterThan(1);
    expect(left.p.side).toBe(-right.p.side);
    const grand = setup('grand7');
    grand.e.ask(grand.p.id, 'skill', TOUCH_SKILL.down);
    expect(SKILL_KINDS[grand.p.k]).toBe('knock');
  });
  it('accepts a fully charged meter with negligible floating point error', () => {
    const {e,p} = setup();
    e.doff[0].m = 0.9; e.ask(p.id,'doff');
    expect(e.doffOn(0)).toBe(false);
    e.doff[0].m = 1 - 1e-12; e.ask(p.id,'doff');
    expect(e.doffOn(0)).toBe(true);
  });
});
