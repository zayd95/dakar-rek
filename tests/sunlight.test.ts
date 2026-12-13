import { expect, it } from 'vitest';
import { DirectionalLight, Vector3 } from 'three';
import { configureSun, snapLight } from '../src/world/sunlight';
it('stabilises both shadow axes without quantising depth', () => {
  const dir = new Vector3(-0.5, 0.7, 0.4).normalize(),
    target = new Vector3();
  const side = new Vector3(0, 1, 0).cross(dir).normalize(),
    up = dir.clone().cross(side);
  for (const size of [1024, 2048]) {
    const sun = new DirectionalLight();
    configureSun(sun, size);
    const pitch = (sun.shadow.camera.right * 2) / size;
    const p = new Vector3(9, 3, -52);
    snapLight(target, p, dir, pitch);
    for (const axis of [side, up]) expect(target.dot(axis) / pitch).toBeCloseTo(Math.round(p.dot(axis) / pitch), 7);
    expect(target.dot(dir)).toBeCloseTo(p.dot(dir), 7);
    snapLight(target, p, dir, 0);
    expect(target.equals(p)).toBe(true);
  }
});
