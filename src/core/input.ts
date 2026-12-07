export class Input {
  keys = new Set<string>();
  joy = { x: 0, y: 0 };
  /** accumulated camera yaw/pitch delta from drags */
  dragYaw = 0; dragPitch = 0;
  actionPressed = false;
  menuPressed = false;
  /** Does the game take the player's controls? Off behind a sheet, the phone, an activity. `onEnable` runs when it comes back on (src/ui/hud.ts: a thumb already down takes the stick). */
  get enabled() { return this.on; }
  set enabled(v: boolean) { const was = this.on; this.on = v; if (v && !was) this.onEnable?.(); }
  private on = true;
  onEnable: (() => void) | null = null;
  private mouseDragging = false;

  constructor(el: HTMLElement) {
    addEventListener('keydown', e => {
      if (e.code !== 'Escape' && e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') this.actionPressed = true;
      if (e.code === 'Escape' || e.code === 'KeyM') this.menuPressed = true;
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); });
    addEventListener('blur', () => this.reset());
    addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
    addEventListener('focusin', e => { if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable="true"]')) this.reset(); });
    // Mouse drag rotates the camera.
    el.addEventListener('mousedown', e => { if (e.button !== 0 || !this.enabled) return; this.mouseDragging = true; e.preventDefault(); });
    addEventListener('mouseup', () => (this.mouseDragging = false));
    addEventListener('mousemove', e => { if (this.mouseDragging) { this.dragYaw -= e.movementX * 0.005; this.dragPitch += e.movementY * 0.003; } });
  }

  reset() {
    this.keys.clear(); this.joy = { x: 0, y: 0 }; this.mouseDragging = false;
    this.dragYaw = this.dragPitch = 0; this.actionPressed = this.menuPressed = false;
  }

  /** Movement vector in screen space: x right, y forward. Magnitude <= 1. */
  move(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = this.joy.x, y = this.joy.y;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    // a controller's left stick (Grand Camp 2: the pitch is played with one too), past a small dead zone
    const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null;
    if (pads) for (const g of pads) { if (!g || !g.connected || g.axes.length < 2) continue; const gx = g.axes[0], gy = -g.axes[1]; if (Math.hypot(gx, gy) > 0.18) { x += gx; y += gy; } break; }
    const l = Math.hypot(x, y);
    return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  rotateKey(): number { return (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyR') ? 1 : 0); }
  /** Camera drag sensitivity (phone › Réglages): scales mouse and touch drags. */
  sensitivity = 1;
  takeDrag() { const d = { yaw: this.dragYaw * this.sensitivity, pitch: this.dragPitch * this.sensitivity }; this.dragYaw = 0; this.dragPitch = 0; return d; }
  takeAction() { const a = this.actionPressed; this.actionPressed = false; return a; }
  takeMenu() { const a = this.menuPressed; this.menuPressed = false; return a; }
}
