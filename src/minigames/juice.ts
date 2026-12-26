import type { Sfx } from './sfx';

/**
 * What makes a hit felt, shared by every mini game (docs/minigames/JUICE.md): time that holds its breath on an impact, a camera that takes the blow, a short buzz in
 * the hand, words that jump out. Games call it, nobody else does; the host runs its clock (`tick`) and hands each stage its already slowed `dt`.
 */
export class Juice {
  private stop = 0; private slowK = 1; private slowT = 0; private slowDur = 1; private trauma = 0; private t = 0;
  private px = 0; private pz = 0; private vx = 0; private vz = 0; private fovV = 0; fovK = 0;
  /** The screen the words are written on. */
  constructor(private readonly ui: () => HTMLElement | null, readonly sfx: () => Sfx | null) {}

  /** The world holds still: 0.04 a tap, 0.08 a hit, 0.14 the hit that decides. Never adds up past 0.2 s. */
  hitStop(s: number) { this.stop = Math.min(0.2, Math.max(this.stop, s)); }
  /** Time runs at `k` for `s` real seconds, then eases back (the fall, the near miss). */
  slow(k: number, s: number) { this.slowK = k; this.slowT = this.slowDur = s; }
  /** 0–1. A knock is 0.25, a crash 0.6, the end of the world 1. It adds up and fades by itself; the camera moves with its square. */
  shake(k: number) { this.trauma = Math.min(1, this.trauma + k); }
  /** The camera thrown toward (x, z) metres and springing back: a blow has a direction. */
  punch(x: number, z = 0) { this.vx += x * 14; this.vz += z * 14; }
  /** The lens opens (speed, a boost) or tightens (the moment before): a few degrees, springing back. */
  zoom(deg: number) { this.fovV += deg * 12; }
  /** A buzz in the hand: Android vibrates; an iPhone has only the tick of a switch, so one tick whatever the strength. */
  buzz(kind: 'tick' | 'hit' | 'big' = 'tick') { haptic(kind); }
  private said: { x: number; y: number; w: number; h: number; till: number }[] = [];
  /** A word jumping out at a point of the screen (px), or in its upper middle: « Parfait ! », « +120 ». `cls`: good, bad, big. */
  word(text: string, o: { x?: number; y?: number; cls?: string } = {}) {
    const ui = this.ui(); if (!ui) return; const e = document.createElement('b'); e.className = `mg-word ${o.cls ?? ''}`; e.textContent = text; ui.appendChild(e);
    // whole on the screen, and never over another word or an announcement
    if (e.offsetWidth > innerWidth * 0.86) e.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(e).fontSize) * innerWidth * 0.86 / e.offsetWidth)}px`; const w = e.offsetWidth * 0.56 + 8, h = e.offsetHeight, x = Math.max(w, Math.min(innerWidth - w, o.x ?? innerWidth / 2)), now = performance.now(); let y = o.y ?? innerHeight * 0.3; this.said = this.said.filter(q => q.till > now);
    const busy = [...this.said]; for (const q of ui.querySelectorAll<HTMLElement>('[data-announce]:not([hidden])')) { const r = q.getBoundingClientRect(); if (r.width && q.textContent) busy.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width / 2, h: r.height, till: 0 }); }
    for (let n = 0; n < 5; n++) { const q = busy.find(q => Math.abs(q.x - x) < q.w + w - 8 && Math.abs(q.y - y) < (q.h + h) / 2); if (!q) break; y = q.y + (q.h + h) / 2 + 3; }
    if (y > innerHeight - h) y = innerHeight - h; this.said.push({ x, y, w, h, till: now + 620 }); e.style.left = `${Math.round(x)}px`; e.style.top = `${Math.round(y)}px`; setTimeout(() => e.remove(), 900);
  }
  /** The whole screen lit for an instant (a colour with its alpha): a hit taken, a record. */
  flash(color: string) { const ui = this.ui(); if (!ui) return; const e = document.createElement('i'); e.className = 'mg-flash'; e.style.background = color; ui.appendChild(e); setTimeout(() => e.remove(), 260); }

  /** How fast the game's time runs now (1 as usual), and the real dt of this frame: for a sound or a camera that must not stop with the blow. */
  rate = 1; real = 1 / 60;
  /** Host: the game's own dt out of the real one. */
  tick(dt: number): number { const d = this.run(dt); this.real = dt; this.rate = dt > 0 ? d / dt : 1; return d; }
  private run(dt: number): number {
    this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const k = 170, c = 19; this.vx += (-k * this.px - c * this.vx) * dt; this.vz += (-k * this.pz - c * this.vz) * dt; this.px += this.vx * dt; this.pz += this.vz * dt; this.fovV += (-150 * this.fovK - 17 * this.fovV) * dt; this.fovK += this.fovV * dt;
    if (this.stop > 0) { this.stop -= dt; return dt * 0.02; }
    if (this.slowT > 0) { this.slowT -= dt; const u = 1 - Math.max(0, this.slowT) / this.slowDur; return dt * (this.slowK + (1 - this.slowK) * Math.max(0, (u - 0.7) / 0.3) ** 2); }
    return dt;
  }
  /** What to add to the camera this frame, metres in its own right / up / forward, and a roll (rad). Set3.frame does it; a camera of your own adds it itself. */
  offset(): { x: number; y: number; z: number; roll: number; fov: number } {
    const s = this.trauma * this.trauma, n = (a: number, b: number) => Math.sin(this.t * a + b) * 0.6 + Math.sin(this.t * a * 1.7 + b * 2.3) * 0.4;
    return { x: this.px + n(37, 0) * 0.16 * s, y: n(43, 1.7) * 0.13 * s, z: this.pz, roll: n(31, 4) * 0.045 * s, fov: this.fovK };
  }
  reset() { this.stop = this.slowT = this.trauma = this.px = this.pz = this.vx = this.vz = this.fovK = this.fovV = 0; }
}

let sw: HTMLLabelElement | null = null;
export function haptic(kind: 'tick' | 'hit' | 'big') {
  try {
    if (navigator.vibrate) { navigator.vibrate(kind === 'tick' ? 8 : kind === 'hit' ? 22 : [30, 30, 60]); return; }
    // Safari on iPhone has no vibrate(): flipping a switch control gives the system's own tick (iOS 17.4 and later; nothing happens elsewhere)
    if (!sw) { sw = document.createElement('label'); sw.style.cssText = 'position:fixed;left:-99px;top:-99px;opacity:0;pointer-events:none'; sw.innerHTML = '<input type="checkbox" switch>'; sw.setAttribute('aria-hidden', 'true'); document.body.appendChild(sw); }
    sw.click();
  } catch { /* no buzz */ }
}
