import type { DriveSpec } from './spec';
import type { DriveCmd } from './controls';

// Short ratios for the 60 m street grid. Braking into a bend frees the rear axle.
export function gtDrive(base: DriveSpec, cmd: DriveCmd, speed: number, surge: boolean): DriveSpec {
  const corner = Math.min(1, Math.abs(cmd.steer) * 1.5);
  const slide = cmd.brake && speed > 7 && corner > 0.4;
  return {
    ...base,
    accel: surge ? 21 : speed < 11 ? 13 : 10.4,
    brake: slide ? 14 : 20,
    maxSpeed: surge ? 40 : 29,
    boostSpeed: surge ? 44 : 35,
    turnRadius: 4.05,
    steer: slide ? 13 : 9.5,
    grip: slide ? 46 : 22,
    halfWidth: 1.04,
    halfLength: 2.5,
  };
}
export function loadAt(accel: number, throttle: number, speed: number) {
  return throttle <= 0 ? 0 : Math.max(0, Math.min(1, accel / 9 + (speed < 3 ? 0.15 : 0.07)));
}
