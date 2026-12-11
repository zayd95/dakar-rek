/**
 * The 30 images/s fallback of a Grand Camp match (src/main.ts `frame`): a phone that cannot hold 60 is better at a steady 30 than wavering between
 * 35 and 60 (the stick and the ball then judder). While a match is drawn:
 * - at the full rate, the time between frames is followed; if it stays over 19.5 ms (under ~51 images/s) for SLOW_S, the match goes to 30;
 * - at 30, the game's own work a frame is followed (the CPU part: script, layout, the draw calls issued); with room to spare for TRY_S, 60 is
 *   tried again — and if that fails again soon, the next try waits twice as long (up to a minute).
 * Pure: it is told the times; it says whether this vsync draws.
 */
export const PACE = { slowMs: 19.5, slowS: 1.5, roomMs: 7, tryS: 5, failS: 10, backoffMaxS: 60, frame30: 1000 / 30 } as const;

export class FramePace {
  /** At 30 images/s now. */
  capped = false;
  private lastVsync = -1; private lastDraw = -1;
  private ema = 16.7; private slowFor = 0; private roomFor = 0; private wait: number = PACE.tryS; private triedAt = -1e9;
  /** Times we went to 30 (for the measure and the tests). */
  drops = 0;
  /**
   * A vsync at `now` (ms): whether to draw it. `active`: a match is drawn (else the full rate, always). `workMs`: the last drawn frame's own work.
   */
  vsync(now: number, active: boolean, workMs: number): boolean {
    const gap = this.lastVsync < 0 ? 16.7 : now - this.lastVsync; this.lastVsync = now;
    if (!active) { this.capped = false; this.slowFor = 0; this.roomFor = 0; this.lastDraw = now; return true; }
    if (!this.capped) {
      this.ema += (Math.min(gap, 100) - this.ema) * 0.1;
      this.slowFor = this.ema > PACE.slowMs ? this.slowFor + gap / 1000 : 0;
      if (this.slowFor >= PACE.slowS) {
        this.capped = true; this.drops++; this.slowFor = 0; this.roomFor = 0;
        // fell back soon after a try: the next one waits longer
        if (now - this.triedAt < PACE.failS * 1000) this.wait = Math.min(PACE.backoffMaxS, this.wait * 2);
      }
      this.lastDraw = now; return true;
    }
    // at 30: every other vsync of a 60 Hz screen (whatever the screen's rate: a frame when 1/30 s has gone by, with a little slack)
    if (now - this.lastDraw < PACE.frame30 - 4) return false;
    this.roomFor = workMs < PACE.roomMs ? this.roomFor + (now - this.lastDraw) / 1000 : 0;
    this.lastDraw = now;
    if (this.roomFor >= this.wait) { this.capped = false; this.roomFor = 0; this.ema = 16.7; this.triedAt = now; }
    return true;
  }
}
