import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { stubCanvas } from './hubstub';
import { HUB_IDS, type HubId } from '../src/core/types';
import { Batch } from '../src/world/batch';
import { BLK, hubLayout } from '../src/world/builder';
import { PITCH_SIZE, PITCH_STYLES, buildPitch, pitchClear, type PitchKit } from '../src/world/pitches';
import { PITCH } from '../src/game/footballSim';
import { PITCH_GRASS } from '../src/game/football';
import type { HubWorld } from '../src/world/types';

stubCanvas();

/** Every district has one football pitch (src/world/pitches.ts): the same pitch for the match everywhere, each in its neighbourhood's look. */
const CENTRES: Record<HubId, { x: number; z: number }> = { corniche: { x: -90, z: 30 }, pikine: { x: 30, z: 30 }, plateau: { x: 30, z: 90 }, mermoz: { x: -30, z: 30 }, almadies: { x: -90, z: 90 } };
const B = 0.14;                                                             // the top of a block's ground slab (src/world/builder.ts)
function kit(hub: HubId) {
  const plain = new Batch(), concrete = new Batch(), leaves = new Batch(), lampPosts = new Batch(), lampBulbs = new Batch();
  const solids: { x0: number; z0: number; x1: number; z1: number; h: number }[] = [], tall: { x: number; z: number }[] = [], signs: string[] = [];
  const k: PitchKit = {
    plain, concrete, leaves, lampPosts, lampBulbs, lite: false, seats: [], hub,
    solid: (x0, z0, x1, z1, h) => solids.push({ x0, z0, x1, z1, h }), sign: t => signs.push(t), pool() {},
    tree: (x, z) => { tall.push({ x, z }); solids.push({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3, h: 2.4 }); }, palm: (x, z) => tall.push({ x, z }),
  };
  return { k, solids, tall, signs, batches: [plain, concrete, leaves, lampPosts, lampBulbs] };
}
const boxes = (b: Batch) => (b as unknown as { geos: THREE.BufferGeometry[] }).geos.map(g => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute));

describe('the pitches of the city', () => {
  it('one in every district, on a block of its grid, the Corniche\'s where it always was', () => {
    expect([PITCH_SIZE.w / 2, PITCH_SIZE.d / 2, PITCH_SIZE.w / 2 + PITCH_SIZE.run, PITCH_SIZE.d / 2 + PITCH_SIZE.run]).toEqual([PITCH.hx, PITCH.hz, PITCH.ex, PITCH.ez]);
    for (const h of HUB_IDS) {
      const ps = hubLayout(h).specials.filter(s => s.kind === 'pitch');
      expect(ps, h).toHaveLength(1);
      expect({ x: ps[0].x, z: ps[0].z }, h).toEqual(CENTRES[h]);
      expect(PITCH_STYLES[h].look).toBe(h);
    }
  });
  for (const h of HUB_IDS) it(`${h}: the surface's top is the match's ground, the goals stand on the goal lines, nothing stands or is solid inside the playing rectangle`, () => {
    const { k, solids, tall, batches } = kit(h), cx = 200, cz = -100;
    buildPitch(k, cx, cz, B, PITCH_STYLES[h]);
    const all = batches.flatMap(boxes);
    // the surface: one slab out to the run-off, its top at the match's ground
    const slab = all.find(b => b.max.x - b.min.x > 43.9 && b.max.z - b.min.z > 33.9 && b.max.y - b.min.y < 0.05)!;
    expect(slab).toBeDefined();
    expect(slab.max.y).toBeCloseTo(PITCH_GRASS, 5);
    expect([slab.min.x - cx, slab.max.x - cx, slab.min.z - cz, slab.max.z - cz].map(v => +v.toFixed(3))).toEqual([-PITCH.ex, PITCH.ex, -PITCH.ez, PITCH.ez]);
    // the goals: posts at z = ±3 on x = ±20, the bar over them
    for (const sx of [-1, 1]) {
      const bar = all.find(b => Math.abs((b.min.x + b.max.x) / 2 - (cx + sx * PITCH.hx)) < 0.01 && b.max.z - b.min.z > 5.9 && b.min.y > 2)!;
      expect(bar).toBeDefined();
      expect(bar.min.y).toBeCloseTo(B + 2.4, 5);
      for (const pz of [-PITCH.post, PITCH.post]) expect(all.some(b => Math.abs((b.min.x + b.max.x) / 2 - (cx + sx * PITCH.hx)) < 0.01 && Math.abs((b.min.z + b.max.z) / 2 - (cz + pz)) < 0.01 && b.max.y - b.min.y > 0.3 && b.max.z - b.min.z < 0.3)).toBe(true);
    }
    // inside the playing rectangle: paint, the goals and nothing else above the ankle; no collider, no tree
    const inside = (x0: number, x1: number, z0: number, z1: number) => x1 > cx - PITCH.ex + 0.01 && x0 < cx + PITCH.ex - 0.01 && z1 > cz - PITCH.ez + 0.01 && z0 < cz + PITCH.ez - 0.01;
    for (const b of all) if (inside(b.min.x, b.max.x, b.min.z, b.max.z) && b.max.y > B + 0.2) expect(Math.abs(Math.abs((b.min.x + b.max.x) / 2 - cx) - PITCH.hx) < 0.01 && Math.abs((b.min.z + b.max.z) / 2 - cz) < 3.2, JSON.stringify(b)).toBe(true);
    for (const s of solids) expect(inside(s.x0, s.x1, s.z0, s.z1), JSON.stringify(s)).toBe(false);
    for (const t of tall) expect(inside(t.x - 0.4, t.x + 0.4, t.z - 0.4, t.z + 0.4)).toBe(false);
    // everything stays on the block, and nothing taller than a sitting wall stands behind a goal (the match's camera looks down the pitch from there)
    for (const b of all) expect(b.min.x > cx - BLK / 2 - 0.01 && b.max.x < cx + BLK / 2 + 0.01 && b.min.z > cz - BLK / 2 - 0.01 && b.max.z < cz + BLK / 2 + 0.01, JSON.stringify(b)).toBe(true);
    for (const b of all) if (Math.abs((b.min.x + b.max.x) / 2 - cx) > PITCH.ex && Math.abs((b.min.z + b.max.z) / 2 - cz) < 12) expect(b.max.y, JSON.stringify(b)).toBeLessThan(B + 1.3);
    for (const t of tall) expect(Math.abs(t.x - cx) > PITCH.ex && Math.abs(t.z - cz) < 12).toBe(false);
  });
  it('each has its own look: no two surfaces, grounds or lines alike but the sand of two beaches apart', () => {
    const key = (h: HubId) => { const s = PITCH_STYLES[h]; return [s.surface, s.line, s.ground, s.kerb ?? -1, s.post.join()].join('|'); };
    expect(new Set(HUB_IDS.map(key)).size).toBe(HUB_IDS.length);
    expect(new Set(HUB_IDS.map(h => PITCH_STYLES[h].surface)).size).toBe(HUB_IDS.length);
  });
});

describe('the pitches in their districts', () => {
  const NEW = HUB_IDS.filter(h => h !== 'corniche');
  for (const h of NEW) it(`${h}: no collider, canopy or seat of the built district in the playing rectangle; it is walked onto from the street; the street dressing keeps off it`, async () => {
    const { buildHub } = await import('../src/world/builder');
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let hub: HubWorld; try { hub = buildHub(h, true); } finally { spy.mockRestore(); }
    const { x: cx, z: cz } = CENTRES[h];
    const hit = (x: number, z: number, r = 0.35) => hub.colliders.some(c => x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r);
    for (const c of hub.colliders) expect(c.x1 > cx - PITCH.ex && c.x0 < cx + PITCH.ex && c.z1 > cz - PITCH.ez && c.z0 < cz + PITCH.ez, JSON.stringify(c)).toBe(false);
    for (const c of hub.canopies ?? []) expect(Math.abs(c.x - cx) < PITCH.ex + 1 && Math.abs(c.z - cz) < PITCH.ez, JSON.stringify(c)).toBe(false);
    for (const s of hub.seats) expect(Math.abs(s.x - cx) < PITCH.ex && Math.abs(s.z - cz) < PITCH.ez, s.id).toBe(false);
    // a straight walk from the middle of each of the four streets to the pitch's edge meets nothing solid somewhere along that side (a body 0.35 m wide)
    const free = (x0: number, z0: number, x1: number, z1: number) => { for (let t = 0; t <= 1.0001; t += 0.02) if (hit(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false; return true; };
    const ways = { north: 0, south: 0, west: 0, east: 0 };
    for (let o = -20; o <= 20; o += 0.5) {
      if (Math.abs(o) <= 16 && free(cx - 30, cz + o, cx - PITCH.ex + 1, cz + o)) ways.west++;
      if (Math.abs(o) <= 16 && free(cx + 30, cz + o, cx + PITCH.ex - 1, cz + o)) ways.east++;
      if (free(cx + o, cz - 30, cx + o, cz - PITCH.ez + 1)) ways.north++;
      if (free(cx + o, cz + 30, cx + o, cz + PITCH.ez - 1)) ways.south++;
    }
    for (const [side, n] of Object.entries(ways)) expect(n, `${h} from the ${side}`).toBeGreaterThan(3);
    expect(hub.keepClear).toEqual(expect.arrayContaining(pitchClear(cx, cz)));
    expect(hub.interactables.some(i => Math.abs(i.x - cx) < BLK / 2 && Math.abs(i.z - cz) < BLK / 2)).toBe(false);   // (the pitch's directory entry is src/online/meetups.ts's)
  }, 120_000);
});
