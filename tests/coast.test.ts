import { expect, it } from 'vitest';
import { GameState } from '../src/core/state';
import { accept, cancel, current, jobs, K, tick } from '../src/coast/contracts';

it.each([0, 1, 2])('finishes contract %i with reload and a single payout', (id) => {
  let s = new GameState();
  const start = s.wallet;
  for (let lap = 0; lap < 2; lap++) {
    expect(accept(s, id, 1000)).toBe(true);
    expect(accept(s, id, 1000)).toBe(false);
    for (const [i, p] of jobs[id].path.entries()) {
      expect(current(s)?.stage).toBe(i);
      const car = { ...p, speed: 0 };
      tick(s, null, 1100, 0.1);
      if (p.stop) expect(tick(s, { ...car, speed: 5 }, 1100, 0.1)).toBeUndefined();
      if (p.pickup) expect(tick(s, car, 1100, 0.1)).toBeUndefined();
      expect(tick(s, car, 1200, 0.1, true)).toBeTruthy();
      if (p.pickup) {
        expect(s.data.counters[K.heat]).toBe(2);
        for (let j = 0; j < 245; j++) tick(s, car, 1300 + j * 100, 0.1);
      }
      s = new GameState(JSON.parse(JSON.stringify(s.data)));
    }
    expect(current(s)).toBeNull();
    expect(s.wallet).toEqual(start + jobs[id].fee);
    expect(s.data.ledger).toHaveLength(1);
  }
});
it('supports cancellation, expiry after reload, retry, and invalid coordinates', () => {
  const s = new GameState();
  accept(s, 1, 1);
  cancel(s);
  expect(current(s)).toBeNull();
  accept(s, 1, 1);
  tick(s, null, 300000, 0);
  expect(s.data.counters[K.failed]).toBe(2);
  expect(accept(s, 1, 300001)).toBe(true);
  tick(s, { hub: 'almadies', x: 5000, z: 0, speed: 0 }, 300002, 0.1);
  expect(current(s)).toBeNull();
  expect(s.data.ledger).toHaveLength(0);
});
