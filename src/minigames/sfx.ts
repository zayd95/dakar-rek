import { cue, type CueOpts } from './cues';
import { Lasting, soundGone, soundWoke } from './sounds';
import { isMuted, onMuteChange } from '../core/audioSettings';

/**
 * The mini games' sounds, made on the spot (Web Audio, no file): a sabar's hand and stick, a kora's string, wood, water, a coin. One context, created on
 * the player's first tap, silent when the game is muted.
 */
export class Sfx {
  private ac: AudioContext | null = null; private out: GainNode | null = null; private noiseBuf: AudioBuffer | null = null;
  private off = onMuteChange(m => { if (this.out) this.out.gain.value = m ? 0 : 0.5; });
  private bed: { stop(): void } | null = null; private wait = 0;
  /** Call from a tap: a phone only lets sound start there. */
  wake() {
    if (!this.ac) { try { this.ac = new AudioContext(); } catch { return; } this.out = this.ac.createGain(); this.out.gain.value = isMuted() ? 0 : 0.5; const c = this.ac.createDynamicsCompressor(); this.out.connect(c).connect(this.ac.destination); soundWoke(this.ac); }
    if (this.ac.state === 'suspended') void this.ac.resume();
  }
  /** The context and the output, for a game that plays its own files through them (null until the first tap, or with no sound). */
  out3(): { ac: AudioContext; out: GainNode } | null { return this.ac && this.out && this.ac.state === 'running' ? { ac: this.ac, out: this.out } : null; }
  private noise() { const a = this.ac!; if (!this.noiseBuf) { this.noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = a.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; return s; }
  private env(g: GainNode, t: number, peak: number, dur: number, atk = 0.004) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  /** A moment by its name (cues.ts): the library's recording when there is one, else `made`. */
  cue(id: string, o: CueOpts, made?: () => void) { cue(id, o, this.out3(), made); }
  /** A tone that falls from f0 to f1. */
  tone(f0: number, f1: number, dur: number, vol = 0.4, type: OscillatorType = 'sine', at = 0) {
    const a = this.ac; if (!a || !this.out) return; const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); this.env(g, t, vol, dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  }
  /** Filtered noise: water, a slap, a brush. */
  hiss(freq: number, q: number, dur: number, vol = 0.3, at = 0, atk = 0.004, type: BiquadFilterType = 'bandpass') {
    const a = this.ac; if (!a || !this.out) return; const t = a.currentTime + at, s = this.noise(), f = a.createBiquadFilter(), g = a.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q; this.env(g, t, vol, dur, atk); s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + dur + 0.02);
  }
  /** The sabar: the open hand (low), the stick (a crack). */
  gin(at = 0, v = 1) { this.tone(150, 62, 0.28, 0.55 * v, 'sine', at); this.hiss(300, 1, 0.07, 0.25 * v, at); }
  tan(at = 0, v = 1) { this.tone(420, 260, 0.08, 0.22 * v, 'triangle', at); this.hiss(2400, 1.4, 0.06, 0.4 * v, at); }
  /** A plucked string: the kora's (a pentatonic degree from the tonic). */
  kora(deg: number, at = 0, v = 1) { const S = [0, 2, 4, 7, 9], f = 220 * 2 ** ((S[((deg % 5) + 5) % 5] + 12 * Math.floor(deg / 5)) / 12); this.tone(f, f * 0.998, 0.9, 0.24 * v, 'triangle', at); this.tone(f * 2, f * 1.996, 0.4, 0.1 * v, 'sine', at); this.hiss(f * 6, 3, 0.03, 0.1 * v, at); }
  good(step = 0) { this.kora(5 + step); this.kora(7 + step, 0.07); }
  bad() { this.tone(170, 90, 0.28, 0.3, 'sawtooth'); }
  coin() { this.tone(1480, 1470, 0.09, 0.16, 'square'); this.tone(1980, 1970, 0.28, 0.14, 'square', 0.07); }
  splash(v = 1) { this.hiss(900, 0.6, 0.5, 0.5 * v, 0, 0.02, 'lowpass'); this.hiss(3200, 0.8, 0.35, 0.18 * v, 0.04, 0.03); }
  wood(v = 1) { this.tone(520, 380, 0.05, 0.3 * v, 'square'); this.hiss(1300, 2, 0.04, 0.3 * v); }
  steel(v = 1) { this.tone(2100, 2060, 0.16, 0.12 * v, 'square'); this.tone(3170, 3140, 0.1, 0.08 * v, 'square'); }
  /** A sound that lasts, by its name; `to(0..1)` from the game's own loop. */
  lasting(id: string) { return new Lasting(id, () => this.out3()); }
  /** The place a game is in, recorded; until the recording is there, `made`. */
  place(id: string, v: number, made: () => void) {
    this.quiet(); const l = this.lasting(id); l.to(v, 1.5); if (l.on) { this.bed = l; return; } made(); const soft = this.bed; let n = 0; clearInterval(this.wait);
    this.wait = window.setInterval(() => { if (this.bed !== soft || ++n > 40) { clearInterval(this.wait); return; } l.to(v, 1.5); if (l.on) { soft?.stop(); this.bed = l; clearInterval(this.wait); } }, 500);
  }
  /** The bed under a game: the ocean, a market's murmur. Until `quiet`. */
  ocean(vol = 0.16) {
    this.quiet(); const a = this.ac; if (!a || !this.out) return; const s = this.noise(), f = a.createBiquadFilter(), g = a.createGain(), l = a.createOscillator(), lg = a.createGain();
    f.type = 'lowpass'; f.frequency.value = 520; g.gain.value = vol * 0.6; l.frequency.value = 0.13; lg.gain.value = vol * 0.4; l.connect(lg).connect(g.gain); s.connect(f).connect(g).connect(this.out); s.start(); l.start();
    this.bed = { stop: () => { s.stop(); l.stop(); g.disconnect(); } };
  }
  murmur(vol = 0.1) {
    this.quiet(); const a = this.ac; if (!a || !this.out) return; const s = this.noise(), g = a.createGain(); g.gain.value = vol; const F: OscillatorNode[] = [];
    for (const [fq, r] of [[320, 2.1], [560, 3.3], [900, 2.7]] as const) { const f = a.createBiquadFilter(), fg = a.createGain(), l = a.createOscillator(), lg = a.createGain(); f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = 4; fg.gain.value = 0.5; l.frequency.value = r; lg.gain.value = 0.35; l.connect(lg).connect(fg.gain); s.connect(f).connect(fg).connect(g); l.start(); F.push(l); }
    g.connect(this.out); s.start(); this.bed = { stop: () => { s.stop(); F.forEach(o => o.stop()); g.disconnect(); } };
  }
  /** Three bars of sabar: a game opens. */
  roll() { [0, 0.18, 0.27, 0.45, 0.54, 0.63].forEach((t, i) => (i % 3 === 0 ? this.gin(t, 0.8) : this.tan(t, 0.7))); }
  /** The end, by how many cowries. */
  fanfare(n: number) { const D = [[0, 2, 1], [0, 2, 4], [0, 2, 4, 5], [0, 2, 4, 5, 7, 9]][n]; D.forEach((d, i) => this.kora(d, i * 0.13)); if (n > 1) this.roll(); }
  quiet() { clearInterval(this.wait); try { this.bed?.stop(); } catch { /* ended */ } this.bed = null; }
  dispose() { this.quiet(); this.off(); if (this.ac) soundGone(this.ac); void this.ac?.close(); this.ac = null; }
}
