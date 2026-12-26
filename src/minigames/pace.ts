/**
 * A steady picture before a sharp one. Every second the middle frame of the last ones is looked at (never one late frame): too slow, the picture loses a little sharpness; and when that did not
 * help, the step is given back, because the phone is not short of power, it is held to 30 pictures a second (an iPhone saving its battery). (Two steps at once the first time: a screen shows a picture in whole beats, and one small step may change nothing.) Then only less than 28 a second counts as slow.
 */
export const STEPS = [1, 0.85, 0.72, 0.6] as const;
export class Pace {
  level = 0; /** Held to 30 a second by the phone itself. */ held = false;
  private n = 0; private seen = new Float32Array(48); private wait = 0; private before = 0; private well = 0;
  /** One frame's length (s); true when the sharpness has just changed. */
  frame(dt: number): boolean {
    if (dt <= 0 || dt > 0.25) return false; if (this.wait > 0) { this.wait -= dt; return false; }
    this.seen[this.n++] = dt; if (this.n < 24 || (this.n < 48 && dt * this.n < 0.9)) return false;
    const a = this.seen.slice(0, this.n).sort(), mid = a[this.n >> 1]; this.n = 0; const was = this.level;
    if (this.before && this.level > 0) { const b = this.before; this.before = 0; if (mid > b * 0.9 && b < 0.0365) { this.held = true; this.level = 0; this.wait = 0.4; return true; } }
    if (mid > (this.held ? 0.0365 : 0.0205)) { this.well = 0; if (this.level < STEPS.length - 1) { if (this.level === 0 && !this.held) { this.before = mid; this.level = 2; } else this.level++; } }
    else { this.well++; if (this.level > 0 && this.well > 25 && mid < (this.held ? 0.034 : 0.0172)) { this.level--; this.well = 0; } }
    if (this.level !== was) { this.wait = 0.4; return true; } return false;
  }
  get sharp() { return STEPS[this.level]; }
  /** How often the shadows are drawn again. */
  get shadowEvery() { return this.level === 0 && !this.held ? 1 : this.level < 3 ? 2 : 3; }
}
