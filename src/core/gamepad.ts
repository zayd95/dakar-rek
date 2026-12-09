/**
 * The controller, read the same way everywhere (the match's buttons, the walk's stick, the menus): the one pad that is really a controller.
 *
 * A PS5 (DualSense) or PS4 controller often shows up as more than one « gamepad »: on Android its motion sensors and touchpad are separate
 * devices (no buttons that matter, six axes of accelerometer), and some browsers list a phantom of the same pad. Taking the first one in the
 * list — as before — could read the accelerometer as the stick and nothing as the buttons. The pad chosen is the one that looks like a
 * controller (standard layout, buttons, sticks, not a sensor) and, among those, the one last used. A Sony pad the browser does not map to
 * the standard layout (some desktop browsers over Bluetooth) is remapped: □ ✕ ○ △ come in another order there.
 */
export interface PadState {
  /** Buttons in the standard layout: 0 ✕/A, 1 ○/B, 2 □/X, 3 △/Y, 4 L1, 5 R1, 6 L2, 7 R2, 8 Create/Share, 9 Options, 10 L3, 11 R3,
   *  12–15 the D-pad up, down, left, right, 16 PS. */
  b: boolean[];
  /** The left stick (x right, y down, −1…1). */
  lx: number; ly: number;
  id: string;
}
const SENSOR = /motion|sensor|touch ?pad|accel|gyro/i;
const SONY = /054c|dualsense|dualshock|wireless controller|sony/i;
/** Standard index → raw index for a Sony pad the browser leaves unmapped. */
const SONY_RAW = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11];
let lastUsed = '';

function score(g: Gamepad): number {
  if (!g.connected || SENSOR.test(g.id) || g.buttons.length < 4) return -1;
  let s = 0;
  if (g.mapping === 'standard') s += 4;
  if (g.buttons.length >= 12) s += 2;
  if (g.axes.length >= 2) s += 1;
  if (g.id === lastUsed) s += 1;
  if (g.buttons.some(b => b.pressed) || Math.hypot(g.axes[0] ?? 0, g.axes[1] ?? 0) > 0.4) s += 6;          // (the one being used now)
  return s;
}
export function activePad(): Gamepad | null {
  const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null;
  if (!pads) return null;
  let best: Gamepad | null = null, bs = -1;
  for (const g of pads) { if (!g) continue; const s = score(g); if (s > bs) { bs = s; best = g; } }
  if (best && (best.buttons.some(b => b.pressed) || Math.hypot(best.axes[0] ?? 0, best.axes[1] ?? 0) > 0.4)) lastUsed = best.id;
  return best;
}
export function readPad(): PadState | null {
  const g = activePad(); if (!g) return null;
  const raw = (i: number) => !!g.buttons[i]?.pressed || (g.buttons[i]?.value ?? 0) > 0.5;
  const b: boolean[] = [];
  if (g.mapping !== 'standard' && SONY.test(g.id)) {
    for (let i = 0; i < 12; i++) b[i] = raw(SONY_RAW[i]);
    // (the D-pad of an unmapped Sony pad is a hat on axis 9: −1 up … 1 around, 3.29 at rest)
    const hat = g.axes[9];
    const at = typeof hat === 'number' && hat <= 1.01 ? Math.round((hat + 1) * 3.5) % 8 : -1;   // 0 up, 1 up-right, 2 right … 7 up-left
    b[12] = at === 7 || at === 0 || at === 1; b[13] = at >= 3 && at <= 5; b[14] = at >= 5 && at <= 7; b[15] = at >= 1 && at <= 3;
    b[16] = raw(12);
  } else for (let i = 0; i < 17; i++) b[i] = raw(i);
  return { b, lx: g.axes[0] ?? 0, ly: g.axes[1] ?? 0, id: g.id };
}
