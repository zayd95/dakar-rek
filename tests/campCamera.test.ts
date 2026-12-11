import { describe, expect, it } from 'vitest';
import { camClean, camDefaults, camRig, stickYaw } from '../src/game/campCamera';

describe('camera presets', () => {
  it('defaults: Petit Camp street, Grand Camp broadcast', () => {
    expect(camDefaults('petit').preset).toBe('street');
    expect(camDefaults('grand').preset).toBe('broadcast');
  });
  it('cleans stored values (bad preset, out of range)', () => {
    expect(camClean({ preset: 'drone', height: 5, zoom: -9, fx: 'x' }, 'grand')).toEqual({ preset: 'broadcast', height: 1, zoom: -1, fx: true });
    expect(camClean(null, 'petit')).toEqual(camDefaults('petit'));
  });
  it('orders the presets by distance and height on every pitch', () => {
    for (const hx of [20, 30, 50]) {
      const r = (preset: 'street' | 'broadcast' | 'tactique' | 'pro') => camRig({ preset, height: 0, zoom: 0, fx: true }, hx);
      expect(r('street').el).toBeGreaterThan(r('pro').el);
      expect(r('broadcast').dist).toBeLessThan(r('tactique').dist);
      expect(r('tactique').el).toBeGreaterThan(r('broadcast').el);
      expect(r('pro').dist).toBeLessThan(r('street').dist);
    }
  });
  it('scales with the pitch and follows height and zoom', () => {
    const p = { preset: 'broadcast' as const, height: 0, zoom: 0, fx: true };
    expect(camRig(p, 50).dist).toBeGreaterThan(camRig(p, 20).dist * 1.4);
    expect(camRig({ ...p, zoom: 1 }, 20).dist).toBeLessThan(camRig(p, 20).dist);
    expect(camRig({ ...p, height: 1 }, 20).el).toBeGreaterThan(camRig(p, 20).el);
  });
  it('turns the stick with the camera: up is away from it', () => {
    expect(stickYaw('broadcast', 1, 1)).toBeCloseTo(Math.PI);
    expect(stickYaw('street', -1, 1)).toBe(Math.PI / 2);
    expect(stickYaw('broadcast', -1, 1)).toBe(0);
    expect(stickYaw('pro', 1, 1)).toBeCloseTo(Math.PI / 2);   // looking toward +x: up on the stick runs toward the goal attacked
    expect(stickYaw('pro', 1, -1)).toBeCloseTo(-Math.PI / 2);
  });
});
