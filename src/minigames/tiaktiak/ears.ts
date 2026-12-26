import { isMuted, onMuteChange } from '../../core/audioSettings';
import { clamp } from './track';

/**
 * What is heard. The engine, horns, crash, thud and squeal are the city's own recordings (docs/audio/VEHICLE_SAMPLES.md), the drums the arena's sabar loops (docs/audio/ARENA_AND_RADIO.md):
 * the calm one under a plain ride, the feast's as the chain climbs. The rest is made on the spot. Silent until the first tap, and when the game is muted.
 */
type Shot = 'horn-moto' | 'horn-car' | 'crash' | 'thud' | 'squeal' | 'moto-idle' | 'car-idle' | 'street' | 'fete' | 'cheer' | 'ulu' | 'whistle';
const URLS: Record<Shot, string> = { 'horn-moto': 'vehicles/horn-moto', 'horn-car': 'vehicles/horn-car', crash: 'vehicles/crash', thud: 'vehicles/thud', squeal: 'vehicles/squeal', 'moto-idle': 'vehicles/moto-idle', 'car-idle': 'vehicles/car-idle', street: 'arena/drums-street', fete: 'arena/drums-fete', cheer: 'arena/shot-cheer1', ulu: 'arena/shot-ululation', whistle: 'arena/shot-whistle' };
const LOOP = { street: 17.142857, fete: 13.913043 } as const;
export class Ears {
  private ac: AudioContext | null = null; private out: GainNode | null = null; private buf = new Map<Shot, AudioBuffer>(); private noise: AudioBuffer | null = null; private off = onMuteChange(m => { if (this.out && this.ac) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ac.currentTime, 0.03); });
  private eng: { src: AudioBufferSourceNode; g: GainNode; osc: OscillatorNode; og: GainNode; f: BiquadFilterNode } | null = null; private wind: { g: GainNode; f: BiquadFilterNode } | null = null; private skid: GainNode | null = null; private siren: { g: GainNode; o: OscillatorNode } | null = null; private mus: Partial<Record<'street' | 'fete', GainNode>> = {}; private musNext = { street: 0, fete: 0 }; private raw = new Map<Shot, Promise<ArrayBuffer | null>>(); private gear = 0; private asked = 0; private heavy = false;
  constructor(private readonly base: string) {}
  /** The bytes, ahead of the first tap. */
  fetch() { if (this.raw.size || typeof fetch === 'undefined') return; for (const k of Object.keys(URLS) as Shot[]) this.raw.set(k, fetch(`${this.base}assets/audio/${URLS[k]}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)); }
  wake() {
    if (!this.ac) { const A = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext; if (!A) return; try { this.ac = new A(); } catch { return; } const a = this.ac; this.out = a.createGain(); this.out.gain.value = isMuted() ? 0 : 0.8; const c = a.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; this.out.connect(c).connect(a.destination); this.noise = a.createBuffer(1, a.sampleRate * 1.5, a.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.fetch(); for (const [k, p] of this.raw) void p.then(b => b ? a.decodeAudioData(b.slice(0)) : null).then(b => { if (b) this.buf.set(k, b); }).catch(() => undefined); }
    if (this.ac.state !== 'running') void this.ac.resume();
  }
  pause(on: boolean) { if (!this.ac) return; if (on) void this.ac.suspend(); else void this.ac.resume(); }
  private g(v: number, to: AudioNode | null = this.out) { const g = this.ac!.createGain(); g.gain.value = v; g.connect(to!); return g; }
  private shot(k: Shot, vol: number, rate = 1, pan = 0, dur = 0) { const a = this.ac, b = this.buf.get(k); if (!a || !b || !this.out) return; const s = a.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = this.g(vol, this.pan(pan)); s.connect(g); s.start(); if (dur) { g.gain.setValueAtTime(vol, a.currentTime + dur * 0.6); g.gain.linearRampToValueAtTime(0, a.currentTime + dur); s.stop(a.currentTime + dur + 0.02); } }
  private pan(p: number): AudioNode { if (!p || !this.ac!.createStereoPanner) return this.out!; const n = this.ac!.createStereoPanner(); n.pan.value = clamp(p, -1, 1); n.connect(this.out!); return n; }
  private tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0, pan = 0) { const a = this.ac; if (!a || !this.out) return; const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(this.pan(pan)); o.start(t); o.stop(t + dur + 0.02); }
  private hiss(f0: number, f1: number, q: number, dur: number, vol: number, at = 0, pan = 0, atk = 0.01) { const a = this.ac; if (!a || !this.out || !this.noise) return; const t = a.currentTime + at, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(this.pan(pan)); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
  /** A kora's string, a step of its five-note scale. */
  kora(n: number, at = 0, v = 0.2) { const S = [0, 2, 4, 7, 9], f = 262 * 2 ** ((S[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12); this.tone(f, f * 0.998, 0.6, v, 'triangle', at); this.tone(f * 2, f * 1.997, 0.25, v * 0.45, 'sine', at); }
  tap() { this.wake(); this.tone(520, 380, 0.05, 0.12, 'square'); }

  // ------------------------------------------------------------------ the ride, each frame
  ride(v: number, top: number, load: { boost: number; drift: boolean; air: boolean; throttle: number }, mult: number, on: boolean, police: boolean, heavy: boolean, water: boolean) {
    const a = this.ac; if (!a || !this.out) return; const t = a.currentTime, idle = this.buf.get(heavy ? 'car-idle' : 'moto-idle'); if (this.eng && this.heavy !== heavy) { this.eng.src.stop(); this.eng.osc.stop(); this.eng = null; } this.heavy = heavy;
    if (!this.eng && idle) { const src = a.createBufferSource(), g = this.g(0), osc = a.createOscillator(), og = a.createGain(), f = a.createBiquadFilter(); src.buffer = idle; src.loop = true; src.connect(g); osc.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 500; og.gain.value = 0; osc.connect(f).connect(og).connect(this.out); src.start(); osc.start(); this.eng = { src, g, osc, og, f }; }
    if (this.eng) { const G = [0, 7, 13, 19, 26, 60]; let q = this.gear; if (v > G[q + 1] * (load.boost ? 1.2 : 1) && q < 4) q++; else if (v < G[q] - 1.5 && q > 0) q--; this.gear = q; const lo = q ? G[q] * 0.62 : 0, r = clamp((v - lo) / (G[Math.min(5, q + 1)] - lo), 0, 1.1) * (load.air ? 1.25 : 1), rpm = 0.32 + 0.68 * r + (load.boost ? 0.16 : 0); this.eng.src.playbackRate.setTargetAtTime((heavy ? 0.8 : 0.85) + rpm * (heavy ? 0.95 : 1.35), t, 0.05); this.eng.g.gain.setTargetAtTime(on ? 0.2 + rpm * 0.16 : 0, t, 0.06); this.eng.osc.frequency.setTargetAtTime((heavy ? 38 : 58) + rpm * (heavy ? 62 : 118), t, 0.05); this.eng.f.frequency.setTargetAtTime(280 + rpm * 900 + (load.boost ? 900 : 0), t, 0.05); this.eng.og.gain.setTargetAtTime(on ? 0.025 + rpm * 0.045 + (load.boost ? 0.04 : 0) : 0, t, 0.06); }
    if (!this.wind && this.noise) { const s = a.createBufferSource(), f = a.createBiquadFilter(), g = this.g(0); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.5; f.frequency.value = 600; s.connect(f).connect(g); s.start(); this.wind = { g, f }; } if (this.wind) { this.wind.g.gain.setTargetAtTime(on ? clamp(v / top, 0, 1.6) ** 2 * 0.055 + (water ? 0.18 : 0) : 0, t, 0.1); this.wind.f.frequency.setTargetAtTime(water ? 1800 : 380 + v * 32, t, 0.1); }
    if (!this.skid && this.buf.get('squeal')) { const s = a.createBufferSource(); s.buffer = this.buf.get('squeal')!; s.loop = true; this.skid = this.g(0); s.playbackRate.value = 0.92; s.connect(this.skid); s.start(); } this.skid?.gain.setTargetAtTime(on && load.drift && !load.air ? 0.13 : 0, t, 0.04);
    if (police && !this.siren) { const o = a.createOscillator(), f = a.createBiquadFilter(), l = a.createOscillator(), lg = a.createGain(), g = this.g(0); o.type = 'square'; o.frequency.value = 640; l.type = 'square'; l.frequency.value = 1.6; lg.gain.value = 110; l.connect(lg).connect(o.frequency); f.type = 'lowpass'; f.frequency.value = 1500; o.connect(f).connect(g); o.start(); l.start(); this.siren = { g, o }; } this.siren?.g.gain.setTargetAtTime(police && on ? 0.045 : 0, t, 0.15);
    // the drums: two loops running on, one heard at a time
    const heat = clamp((mult - 2) / 4, 0, 1); for (const k of ['street', 'fete'] as const) { const b = this.buf.get(k); if (!b) continue; const g = (this.mus[k] ??= this.g(0)); g.gain.setTargetAtTime(on ? (k === 'street' ? 0.17 * (1 - heat) : 0.24 * heat) : 0, t, 0.35); if (this.musNext[k] < t + 0.4) { const s = a.createBufferSource(); s.buffer = b; s.connect(g); const w = Math.max(t + 0.02, this.musNext[k]); s.start(w); this.musNext[k] = w + LOOP[k]; } }
  }
  hush() { const a = this.ac; if (!a) return; this.ride(0, 1, { boost: 0, drift: false, air: false, throttle: 0 }, 1, false, false, this.heavy, false); }

  // ------------------------------------------------------------------ what happens
  near(ultra: boolean, pan: number) { this.hiss(700, 2600, 1.2, 0.22, ultra ? 0.5 : 0.32, 0, pan, 0.05); if (ultra) this.kora(7, 0.02, 0.16); }
  honk(pan: number, k: number) { const n = this.ac?.currentTime ?? 0; if (n - this.asked < 0.35) return; this.asked = n; this.shot('horn-car', 0.26, 0.85 + k * 0.4, pan, 0.45); }
  horn(heavy: boolean) { this.shot(heavy ? 'horn-car' : 'horn-moto', 0.42, heavy ? 0.72 : 1.05, 0, 0.6); }
  coin(row: number) { this.kora(5 + Math.min(12, row), 0, 0.13); }
  smash(k: number) { this.shot('thud', 0.34, 1.2 + Math.random() * 0.5); this.hiss(2200, 700, 1.6, 0.16, 0.3 * k); this.tone(420, 180, 0.07, 0.12, 'square'); }
  melon() { this.hiss(500, 160, 0.9, 0.24, 0.6); this.tone(170, 60, 0.12, 0.3); }
  side(v: number, pan: number) { this.shot('thud', clamp(0.2 + v * 0.06, 0.2, 0.6), 0.95, pan); this.hiss(3200, 1400, 3, 0.12, 0.16, 0, pan); }
  crash() { this.shot('crash', 0.75, 1); this.tone(120, 34, 0.5, 0.5); this.hiss(900, 200, 0.6, 0.5, 0.4); }
  punt() { this.shot('crash', 0.55, 1.25); this.tone(90, 40, 0.35, 0.5); this.kora(10, 0.05, 0.16); }
  land(v: number) { this.shot('thud', clamp(v * 0.06, 0.1, 0.5), 0.8); this.hiss(1200, 300, 0.8, 0.12, clamp(v * 0.03, 0.05, 0.25)); }
  tier(n: number) { this.kora(4 + n * 2, 0, 0.16); this.hiss(2400 + n * 900, 4200 + n * 900, 5, 0.12, 0.16); }
  boost(n: number) { this.hiss(400, 3200, 0.8, 0.5, 0.4 + n * 0.08, 0, 0, 0.04); this.tone(140, 420, 0.3, 0.16, 'sawtooth'); }
  turbo() { this.hiss(260, 4200, 0.7, 0.9, 0.55, 0, 0, 0.06); this.tone(90, 520, 0.55, 0.2, 'sawtooth'); for (let i = 0; i < 4; i++) this.kora(i * 2, i * 0.05, 0.12); }
  hop() { this.tone(230, 420, 0.09, 0.1, 'triangle'); }
  bank(n: number) { const m = Math.min(6, 2 + Math.floor(n / 2)); for (let i = 0; i < m; i++) this.kora(3 + i, i * 0.055, 0.13); }
  broke() { this.tone(300, 90, 0.3, 0.14, 'sawtooth'); }
  lose() { this.tone(520, 160, 0.16, 0.16, 'triangle'); this.hiss(1800, 700, 2, 0.12, 0.2); }
  deliver(perfect: boolean) { for (let i = 0; i < 5; i++) this.kora([0, 2, 4, 5, 7][i], i * 0.07, 0.18); this.shot('cheer', 0.4); if (perfect) this.shot('ulu', 0.5); }
  gate() { this.kora(2, 0, 0.18); this.kora(5, 0.07, 0.18); this.shot('thud', 0.3, 1.3); }
  sheep() { for (const [f, t] of [[430, 0], [400, 0.05]] as const) { const a = this.ac; if (!a || !this.out) return; const o = a.createOscillator(), l = a.createOscillator(), lg = a.createGain(), g = a.createGain(), bf = a.createBiquadFilter(), n = a.currentTime + t; o.type = 'sawtooth'; o.frequency.value = f * (0.9 + Math.random() * 0.25); l.frequency.value = 11 + Math.random() * 3; lg.gain.value = 34; l.connect(lg).connect(o.frequency); bf.type = 'bandpass'; bf.frequency.value = 1150; bf.Q.value = 1.4; g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(0.13, n + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, n + 0.6); o.connect(bf).connect(g).connect(this.out); o.start(n); l.start(n); o.stop(n + 0.65); l.stop(n + 0.65); } }
  hens() { for (let i = 0; i < 4; i++) this.tone(620 + Math.random() * 500, 380, 0.07, 0.09, 'square', i * 0.07); this.hiss(2600, 1300, 1, 0.3, 0.13); }
  splash() { this.hiss(2600, 700, 0.6, 0.3, 0.16, 0, 0, 0.03); }
  dodge(pan: number) { this.tone(340 + Math.random() * 160, 520 + Math.random() * 200, 0.13, 0.07, 'sawtooth', 0, pan); }
  low() { this.tone(980, 960, 0.09, 0.16, 'square'); }
  beat(last: boolean) { if (last) { this.tone(150, 62, 0.3, 0.6); this.shot('horn-moto', 0.35, 1.05, 0, 0.5); } else { this.tone(420, 250, 0.09, 0.3, 'triangle'); this.hiss(2400, 1800, 1.4, 0.07, 0.4); } }
  whistle() { this.shot('whistle', 0.55); }
  pass(up: boolean) { this.kora(up ? 7 : 2, 0, 0.16); this.kora(up ? 9 : 0, 0.06, 0.16); }
  gust() { this.hiss(300, 900, 0.7, 2.6, 0.4, 0, 0, 0.8); }
  end(n: number) { this.hush(); const D = [[0, 2, 1], [0, 2, 4], [0, 2, 4, 5], [0, 2, 4, 5, 7, 9]][clamp(n, 0, 3)]; D.forEach((d, i) => this.kora(d, i * 0.12, 0.2)); if (n > 0) this.shot('cheer', 0.5); }
  dispose() { this.off(); void this.ac?.close(); this.ac = null; }
}
