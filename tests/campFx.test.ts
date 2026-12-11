import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CampFx } from '../src/game/campFx';

describe('the match effects', () => {
  it('is hidden when idle, one mesh per kind, never writing depth', () => {
    const g = new THREE.Group(), fx = new CampFx(g);
    expect(g.children.length).toBe(3);
    for (const m of g.children as THREE.Mesh[]) { expect(m.visible).toBe(false); expect((m.material as THREE.Material).depthWrite).toBe(false); }
    fx.update(0.016);
    expect(g.children.every(m => !m.visible)).toBe(true);
  });
  it('puffs, flashes, bursts, then goes back to nothing', () => {
    const g = new THREE.Group(), fx = new CampFx(g, 'high');
    fx.dust(1, 2, 0, 0.8); fx.impact(1, 0.2, 2, 1); fx.confetti(20, 0);
    expect(fx.dustPool.n).toBeGreaterThan(0); expect(fx.hitPool.n).toBeGreaterThan(2); expect(fx.paperPool.n).toBeGreaterThan(40);
    fx.update(0.016);
    expect(fx.dustPool.mesh.visible && fx.hitPool.mesh.visible && fx.paperPool.mesh.visible).toBe(true);
    expect(fx.dustPool.mesh.geometry.instanceCount).toBe(fx.dustPool.n);
    for (let i = 0; i < 400; i++) fx.update(0.016);
    expect(fx.alive).toBe(0);
    expect(g.children.every(m => !m.visible)).toBe(true);
  });
  it('allocates nothing new per effect: a full pool just drops the extra', () => {
    const g = new THREE.Group(), fx = new CampFx(g, 'high');
    const arr = fx.dustPool.mesh.geometry.getAttribute('iPos').array;
    for (let i = 0; i < 200; i++) fx.dust(0, 0, 0, 1);
    expect(fx.dustPool.n).toBe(fx.dustPool.cap);
    fx.update(0.016);
    expect(fx.dustPool.mesh.geometry.getAttribute('iPos').array).toBe(arr);
  });
  it('spawns fewer on low quality', () => {
    const a = new CampFx(new THREE.Group(), 'low'), b = new CampFx(new THREE.Group(), 'high');
    a.dust(0, 0, 0, 1); b.dust(0, 0, 0, 1);
    expect(a.dustPool.n).toBeLessThan(b.dustPool.n);
  });
  it('keeps dust above the ground and disposes cleanly', () => {
    const g = new THREE.Group(), fx = new CampFx(g);
    fx.dust(0, 0, 0, 1);
    for (let i = 0; i < 20; i++) fx.update(0.03);
    const p = fx.dustPool.mesh.geometry.getAttribute('iPos');
    for (let i = 0; i < fx.dustPool.n; i++) expect(p.getY(i)).toBeGreaterThanOrEqual(0.02);
    fx.dispose();
    expect(g.children.length).toBe(0);
  });
});
