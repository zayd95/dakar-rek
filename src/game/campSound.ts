import { isMuted } from '../core/audioSettings';

/**
 * Grand Camp 2: the pitch's sounds, all made here (Web Audio synthesis, no recordings, nothing to download): the foot on the ball, a tackle, the
 * post, the net, the whistle, the touchline's crowd (a murmur while the match is played, the « oooh » of a save or a near miss, the roar of a goal
 * with a burst of sabar drums). Silent when the game's sound is off (phone › Réglages), and until the first touch of the page lets audio start.
 */
export class CampSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private bed: { g: GainNode; src: AudioBufferSourceNode } | null = null;
  private lastTap = 0;
  /** Sounds asked for, by name (the checks read it; counted even when muted). */
  readonly played: Record<string, number> = {};

  private ac(): AudioContext | null {
    if (isMuted() || typeof window === 'undefined') return null;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      try { this.ctx = new AC(); } catch { return null; }
      this.out = this.ctx.createGain(); this.out.gain.value = 0.55; this.out.connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) | 0; d[i] = (s >>> 8) / 8388608 - 1; }
      this.noise = b;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => { /* not yet allowed */ });
    return this.ctx.state === 'running' ? this.ctx : null;
  }
  private count(name: string) { this.played[name] = (this.played[name] ?? 0) + 1; }
  /** A membrane hit: a sine that falls from `f0` to `f1` in `len` s (the ball, a drum). */
  private thump(f0: number, f1: number, len: number, gain: number, at = 0) {
    const c = this.ac(); if (!c || !this.out) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  /** A burst of filtered noise (the net, the crowd, a slap). */
  private hiss(freq: number, q: number, len: number, gain: number, at = 0, attack = 0.01, type: BiquadFilterType = 'bandpass') {
    const c = this.ac(); if (!c || !this.out || !this.noise) return;
    const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + len + 0.05);
  }

  /** The foot on the ball: `power` 0…1 (a dribbling touch is a tap; never more than a dozen taps a second). */
  kick(power: number) {
    this.count(power < 0.2 ? 'tap' : 'kick');
    const now = performance.now();
    if (power < 0.2) { if (now - this.lastTap < 80) return; this.lastTap = now; this.thump(190, 90, 0.05, 0.12); return; }
    this.thump(150 + 60 * power, 45, 0.09 + 0.05 * power, 0.35 + 0.5 * power);
    this.hiss(1800, 0.7, 0.05, 0.1 + 0.2 * power);
  }
  tackle() { this.count('tackle'); this.thump(110, 50, 0.1, 0.5); this.hiss(900, 0.8, 0.07, 0.2); }
  post() { this.count('post'); const c = this.ac(); if (!c || !this.out) return; for (const f of [820, 1370, 2210]) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.55); } }
  net() { this.count('net'); this.hiss(2600, 0.5, 0.35, 0.35, 0, 0.02); this.hiss(700, 0.6, 0.25, 0.2, 0.03); }
  /** The referee's whistle: `n` blasts (one for a restart, two at half time, three at the end). */
  whistle(n = 1) {
    this.count('whistle');
    const c = this.ac(); if (!c || !this.out) return;
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.32, len = i === n - 1 && n > 1 ? 0.6 : 0.22;
      const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'square'; o.frequency.value = 2750; l.frequency.value = 38; lg.gain.value = 190;
      l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.015); g.gain.setValueAtTime(0.11, t + len - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(this.out); o.start(t); l.start(t); o.stop(t + len + 0.02); l.stop(t + len + 0.02);
    }
  }
  /** The touchline: « oooh » (a save, the post), or the roar of a goal with the sabar. */
  crowd(kind: 'ooh' | 'goal' | 'clap') {
    this.count(kind);
    if (kind === 'ooh') { this.hiss(520, 1.4, 0.9, 0.3, 0, 0.12); this.hiss(1100, 1.2, 0.7, 0.14, 0.05, 0.15); return; }
    if (kind === 'clap') { for (let i = 0; i < 5; i++) this.hiss(1900, 0.9, 0.05, 0.16, i * 0.11 + Math.random() * 0.02); return; }
    this.hiss(700, 0.8, 3.2, 0.55, 0, 0.18); this.hiss(1500, 0.9, 2.6, 0.32, 0.05, 0.25); this.hiss(320, 0.9, 2.8, 0.3, 0, 0.2);
    // sabar: a quick call on a high and a low drum
    const pat: [number, number][] = [[0, 1], [0.12, 1], [0.24, 0], [0.42, 1], [0.54, 1], [0.6, 1], [0.78, 0], [0.96, 1], [1.08, 0], [1.2, 1], [1.26, 1], [1.44, 0]];
    for (const [t, hi] of pat) { this.thump(hi ? 420 : 170, hi ? 240 : 80, hi ? 0.09 : 0.16, hi ? 0.4 : 0.55, 0.25 + t); if (hi) this.hiss(3200, 1.2, 0.03, 0.12, 0.25 + t, 0.002); }
  }
  /** The murmur of the people round the pitch while a match is played. */
  murmur(on: boolean) {
    const c = on ? this.ac() : this.ctx;
    if (!on || !c || !this.out || !this.noise) {
      if (this.bed && c) { const b = this.bed; this.bed = null; b.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.3); try { b.src.stop(c.currentTime + 1.2); } catch { /* stopped */ } }
      return;
    }
    if (this.bed) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 480; f.Q.value = 0.5;
    g.gain.value = 0.0001; g.gain.setTargetAtTime(0.035, c.currentTime, 0.8);
    s.connect(f); f.connect(g); g.connect(this.out); s.start();
    this.bed = { g, src: s };
  }
}
