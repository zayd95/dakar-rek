import { describe, expect, it } from 'vitest';
import { CROWD_COUNT, clearSpot, crowdSlots } from '../src/game/campCrowd';

describe('Grand Camp: the people round the pitch', () => {
  const wall = { x0: -10, z0: 17.5, x1: 10, z1: 19.5, h: 2 };
  it('stand off the grass, never on a wall, a bench or a tree, facing the pitch; both touchlines, children and old men at the ends', () => {
    const s = crowdSlots({ hub: 'pikine', cx: 0, cz: 0, colliders: [wall], ground: 0.1 }, CROWD_COUNT.high);
    expect(s.length).toBeGreaterThan(24);
    for (const p of s) {
      expect(Math.abs(p.x) > 22 || Math.abs(p.z) > 17.5).toBe(true);                     // off the grass and its run
      expect(clearSpot(p.x, p.z, [wall])).toBe(true);
      const toward = Math.atan2(-p.x, -p.z), off = Math.abs(Math.atan2(Math.sin(p.yaw - toward), Math.cos(p.yaw - toward)));
      expect(off).toBeLessThan(1.2);                                                         // roughly at the pitch
    }
    const tags = new Set(s.flatMap(p => p.tags ?? []));
    for (const t of ['s0', 's1', 'kids']) expect(tags.has(t)).toBe(true);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) expect(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z)).toBeGreaterThanOrEqual(0.75);
  });
  it('fewer on a phone’s low quality', () => {
    expect(crowdSlots({ hub: 'mermoz', cx: 5, cz: -3, colliders: [], ground: 0.1 }, CROWD_COUNT.low).length).toBe(CROWD_COUNT.low);
  });
});
