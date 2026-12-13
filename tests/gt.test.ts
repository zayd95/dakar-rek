import { expect, it } from 'vitest';
import { GameState } from '../src/core/state';
import { advance, DUEL, FREE, finish, rivalPose, inTow } from '../src/coast/duel';
import { accept, current, K, tick, paid, jobs } from '../src/coast/contracts';
import { newDriveState, driveSteps } from '../src/transport/drive';
import { gtDrive, loadAt } from '../src/transport/gt';
import { GT_SOUND, PROFILES } from '../src/transport/vehicleAudio';
import { DriveControls } from '../src/transport/controls';
const original = {
  maxSpeed: 24,
  boostSpeed: 56,
  accel: 7,
  brake: 12,
  turnRadius: 5.2,
  grip: 14.5,
  steer: 4.8,
  halfWidth: 1,
  halfLength: 2.5,
  reverseSpeed: 4,
};
const cmd = { fwd: 1, brake: false, steer: 0, boost: false };
it('launches harder on identical input, carries lateral velocity through a brake turn, then grips again', () => {
  const sprint = (gt: boolean) => {
    const st = newDriveState(0, 0, 0),
      ctl = new DriveControls();
    for (let i = 0; i < 40; i++) {
      const d = gt ? gtDrive(original, cmd, st.speed, false) : original;
      driveSteps(st, ctl.update(0.05, cmd, st.speed, d, true), d, 0.05, () => false);
    }
    return st;
  };
  const car = sprint(true),
    old = sprint(false);
  console.log('2s W, km/h', old.speed * 3.6, car.speed * 3.6, 'metres', old.z, car.z);
  expect(car.speed).toBeGreaterThan(old.speed * 1.4);
  const d = gtDrive(original, { ...cmd, steer: 1, brake: true }, car.speed, false);
  for (let i = 0; i < 8; i++)
    driveSteps(car, { throttle: -1, target: 0, braking: true, steer: 1, slide: true }, d, 0.05, () => false);
  expect(car.slip).toBeGreaterThan(0.28);
  expect(car.yaw).toBeLessThan(-0.5);
  for (let i = 0; i < 20; i++) driveSteps(car, { throttle: 1, target: 23, steer: 0 }, d, 0.05, () => false);
  expect(car.slip).toBeLessThan(0.01);
});
it('quiets steady cruising and limits high frequency engine noise', () => {
  expect(GT_SOUND.drive * GT_SOUND.level).toBeLessThan(PROFILES.luxury.drive * PROFILES.luxury.level * 0.4);
  expect(GT_SOUND.lpTop).toBeLessThan(1800);
  expect(loadAt(0, 1, 22)).toBeLessThan(loadAt(8, 1, 12));
  expect(loadAt(0, 0, 0)).toBe(0);
});
it('rival drives on the grid through every gate in order, in both districts', () => {
  let r = { speed: 0, distance: 10 },
    gate = 0;
  for (let i = 0; i < 1400 && r.distance < finish; i++) {
    r = advance(r.distance, r.speed, 0.05);
    const p = rivalPose(r.distance);
    expect(Math.min(...[p.x, p.z].map((n) => Math.abs(n - Math.round(n / 60) * 60)))).toBeLessThan(5);
    const q = jobs[DUEL].path[gate];
    if (q && q.hub === p.hub && Math.hypot(q.x - p.x, q.z - p.z) < 13) gate++;
  }
  expect(r.distance).toBe(finish);
  expect(gate).toBe(jobs[DUEL].path.length);
});
it('draft requires same road, lane and direction', () => {
  const r = rivalPose(25),
    car = { ...r, z: r.z - 9, speed: 14 };
  expect(inTow(car, r)).toBe(true);
  expect(inTow({ ...car, x: car.x + 4 }, r)).toBe(false);
  expect(inTow({ ...car, hub: 'corniche' }, r)).toBe(false);
});
it('duel waits for throttle, can be lost, retried, won and replayed without paying twice', () => {
  const s = new GameState(),
    c = s.data.counters,
    start = s.wallet;
  accept(s, DUEL, 1000);
  const car = { ...rivalPose(4), speed: 0 };
  tick(s, car, 1100, 0.05);
  expect(c[K.elapsed]).toBe(0);
  for (let n = 0; n < 800; n++) tick(s, { ...car, speed: 1 }, 1200 + n * 100, 0.1);
  expect(c[K.failed]).toBe(4);
  expect(s.wallet).toBe(start);
  for (let n = 0; n < 2; n++) {
    expect(accept(s, DUEL, 100000)).toBe(true);
    for (const p of jobs[DUEL].path) tick(s, { ...p, speed: 11 }, 101000, 0.1);
    expect(current(s)).toBeNull();
    expect(c[paid(DUEL)]).toBe(1);
    expect(s.wallet).toBe(start + 15000);
  }
});
it('cargo damage fails before the payout and free roam has no delivery triggers', () => {
  const s = new GameState();
  accept(s, 0, 0);
  s.data.counters[K.damage] = 2;
  tick(s, { ...jobs[0].path[0], speed: 0 }, 1, 0.1);
  expect(current(s)).toBeNull();
  accept(s, FREE, 2);
  tick(s, { ...jobs[0].path[1], speed: 0 }, 3, 0.1);
  expect(current(s)?.id).toBe(FREE);
  expect(s.data.ledger).toHaveLength(0);
});
