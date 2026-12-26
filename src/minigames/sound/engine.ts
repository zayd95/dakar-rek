/**
 * An engine: loops of one motor at rising revs, two of them heard at a time, each played at the speed that makes their strokes agree. So it climbs without the cartoon whine of one recording
 * stretched too far. `set` each frame: revs 0–1 (idle to the red), throttle 0–1 (open: brighter and louder; closed: it drops back, dull).
 */
import type { SoundLibrary, Loop } from './library';
export interface Motor { /** Strokes a second of each loop, lowest first. */ hz: readonly number[]; ids: readonly string[]; /** Strokes a second at revs 0 and 1. */ from: number; to: number }
export const MOTO: Motor = { hz: [21, 38, 62, 96], ids: ['tiak.eng.moto.idle', 'tiak.eng.moto.low', 'tiak.eng.moto.mid', 'tiak.eng.moto.high'], from: 21, to: 118 };
export const RAPIDE: Motor = { hz: [16, 27, 46], ids: ['tiak.eng.rapide.idle', 'tiak.eng.rapide.low', 'tiak.eng.rapide.high'], from: 16, to: 54 };
export class Engine {
  private loops: Loop[] = []; private tone: BiquadFilterNode; private body: GainNode; private revs = 0;
  private constructor(private readonly m: Motor, private readonly ac: AudioContext, tone: BiquadFilterNode, body: GainNode) { this.tone = tone; this.body = body; }
  static start(lib: SoundLibrary, m: Motor, o: { ac: AudioContext; out: AudioNode }): Engine | null {
    const tone = o.ac.createBiquadFilter(), body = o.ac.createGain(); tone.type = 'lowpass'; tone.Q.value = 0.5; tone.frequency.value = 1800; body.gain.value = 0;
    const e = new Engine(m, o.ac, tone, body); for (const id of m.ids) { const l = lib.loop(id, o, tone); if (!l) { e.stop(); return null; } e.loops.push(l); }
    tone.connect(body).connect(lib.group('fx', o)); return e;
  }
  set(revs: number, throttle: number, level = 1) {
    const r = Math.max(0, Math.min(1.15, revs)), k = Math.max(0, Math.min(1, throttle)); this.revs = r; const hz = this.m.from * (this.m.to / this.m.from) ** r, H = this.m.hz; let i = 0; while (i < H.length - 2 && hz > H[i + 1]) i++;
    const x = Math.max(0, Math.min(1, Math.log(hz / H[i]) / Math.log(H[i + 1] / H[i])));
    this.loops.forEach((l, j) => { const v = j === i ? Math.cos((x * Math.PI) / 2) : j === i + 1 ? Math.sin((x * Math.PI) / 2) : 0; l.to(v, 0.05); if (v || Math.abs(j - i) < 2) l.rate(hz / H[j], 0.05); });
    const t = this.ac.currentTime; this.tone.frequency.setTargetAtTime(700 + 1800 * r + k * (2500 + 6500 * r), t, 0.04); this.body.gain.setTargetAtTime(level * (0.42 + 0.22 * r + 0.36 * k), t, 0.04);
  }
  get now() { return this.revs; }
  stop() { for (const l of this.loops) l.stop(0.15); this.loops = []; const { tone, body } = this; setTimeout(() => { tone.disconnect(); body.disconnect(); }, 500); }
}
