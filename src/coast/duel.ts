import { Path, openLanePath } from '../transport/route';
import type { Car } from './contracts';

export const DUEL = 3,
  FREE = 4;
// Continuous course coordinates. The two hubs meet at z=120.
const line = new Path(
  openLanePath(
    [
      [-60, 75],
      [-60, 240],
      [60, 240],
      [60, 180],
      [-60, 180],
      [-60, 71],
    ].map(([x, z]) => ({ x, z })),
    2,
    8,
  ),
);
export const finish = line.at(line.count - 1) - 9;
export function rivalPose(distance: number) {
  const p = line.sample(Math.min(finish + 3, Math.max(2, distance)), { x: 0, z: 0, yaw: 0 });
  const hub: Car['hub'] = p.z >= 120 ? 'corniche' : 'almadies';
  return { ...p, hub, z: p.z - (hub === 'corniche' ? 240 : 0) } as const;
}
export function advance(distance: number, speed: number, dt: number) {
  const bend = line.curvature(distance + 6, 9) > 0.02;
  const v = bend ? 7.6 : distance < 105 ? 22 : 14;
  speed += Math.max(-16 * dt, Math.min(10 * dt, v - speed));
  return { distance: Math.min(finish, distance + speed * dt), speed };
}
export function inTow(car: Car & { yaw: number }, other: ReturnType<typeof rivalPose>) {
  const dx = other.x - car.x,
    dz = other.z - car.z;
  const along = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw);
  return (
    car.hub === other.hub &&
    car.speed > 8 &&
    along > 4.8 &&
    along < 19 &&
    Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)) < 2.2 &&
    Math.cos(car.yaw - other.yaw) > 0.8
  );
}
