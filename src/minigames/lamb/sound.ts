import type { Sfx } from '../sfx';
import { cue, type CueOpts } from '../cues';
import { addPacks, library } from '../sounds';
import { foldLoop, type Pack } from '../sound/index';
import blows from '../sound/packs/lamb.json';
import ring from '../sound/packs/lamb-crowd.json';

/**
 * The pit's sound: the arena's own drum loops and crowd (public/assets/audio/arena/), played through the game's sound output so the sound setting holds; blows, falls and breath made on the
 * spot. The drums are the clock: `beat()` is read from what is being heard, and slows with the slow motion.
 */
const DIR = 'assets/audio/arena/', DRUMS = { entrance: { period: 16, bpm: 120 }, bakk: { period: 14.545455, bpm: 132 }, bout: { period: 16.551724, bpm: 116 }, fete: { period: 13.913043, bpm: 138 } } as const, BEDS = { stands: 24, hype: 20, roar: 20 } as const;
export type DrumId = keyof typeof DRUMS; type BedId = keyof typeof BEDS; export type Shot = 'applause' | 'cheer1' | 'cheer2' | 'cheerBig' | 'ooh' | 'ululation' | 'whistle';
const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const get = (n: string) => { let p = bytes.get(n); if (!p) { p = fetch(`${import.meta.env.BASE_URL}${DIR}${n}.mp3`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null); bytes.set(n, p); } return p; };
/** Before the first frame: the files on their way (nothing waits for them). */
export function fetchPit() { addPacks(blows as unknown as Pack, ring as unknown as Pack); for (const d of ['entrance', 'bakk', 'bout', 'fete']) void get(`drums-${d}`); for (const b of Object.keys(BEDS)) void get(`bed-${b}`); for (const s of ['applause', 'cheer1', 'cheer2', 'cheerBig', 'ooh', 'ululation', 'whistle']) void get(`shot-${s}`); }

export class PitSound {
  private buf = new Map<string, AudioBuffer>(); private wait = new Set<string>(); private dr: { s: AudioBufferSourceNode; g: GainNode; id: DrumId; bpm: number } | null = null; private want: { id: DrumId; bpm: number } | null = null; private beds = new Map<BedId, GainNode>(); private b = 0; private rate = 1; private lastShot = 0; private heat = 0; private src: AudioBufferSourceNode[] = [];
  constructor(private readonly sfx: Sfx) {}
  private load(n: string, then: (b: AudioBuffer) => void, period = 0) { const A = this.sfx.out3(); if (!A) return; const hit = this.buf.get(n); if (hit) { then(hit); return; } if (this.wait.has(n)) return; this.wait.add(n); void get(n).then(async a => { if (!a) return; try { let d = await A.ac.decodeAudioData(a.slice(0)); if (period && d.duration > period + 0.05) d = foldLoop(d, period); this.buf.set(n, d); this.wait.delete(n); then(d); } catch { /* silent */ } }); }
  /** The drums: which phrase, how fast. Starts when the file is there and the phone lets sound out. */
  drums(id: DrumId | null, bpm = 116) { if (!id) { this.want = null; this.stopDrums(); return; } if (this.want?.id === id && this.want.bpm === bpm) return; this.want = { id, bpm }; this.tryDrums(); }
  private stopDrums() { const d = this.dr, A = this.sfx.out3(); if (d && A) { d.g.gain.setTargetAtTime(0, A.ac.currentTime, 0.12); d.s.stop(A.ac.currentTime + 0.6); } this.dr = null; }
  private tryDrums() { const w = this.want; if (!w) return; const A = this.sfx.out3(); if (!A) return; if (this.dr?.id === w.id) { this.dr.bpm = w.bpm; return; } this.load(`drums-${w.id}`, b => { if (this.want !== w || this.dr?.id === w.id) return; this.stopDrums(); const s = A.ac.createBufferSource(), g = A.ac.createGain(); s.buffer = b; s.loop = true; s.loopEnd = DRUMS[w.id].period; s.playbackRate.value = w.bpm / DRUMS[w.id].bpm; g.gain.value = 0.55; s.connect(g).connect(library.group('music', A)); s.start(); this.src.push(s); this.dr = { s, g, id: w.id, bpm: w.bpm }; this.b = 0; }, DRUMS[w.id].period); }
  /** Each frame: `slow` the time's own rate (the drums sag with it), `hype` 0–1 the crowd. Returns the beat. */
  update(dt: number, slow: number, hype: number): number {
    const A = this.sfx.out3(); if (A) { if (this.want && (!this.dr || this.dr.id !== this.want.id)) this.tryDrums(); const r = 0.55 + 0.45 * Math.min(1, slow); this.rate += (r - this.rate) * Math.min(1, dt * 12); if (this.dr) { this.dr.s.playbackRate.value = this.dr.bpm / DRUMS[this.dr.id].bpm * this.rate; this.b += dt * this.dr.bpm / 60 * this.rate; }
      this.heat += (hype - this.heat) * Math.min(1, dt * 1.5); const h = this.heat; this.bed('stands', 0.34 - 0.1 * h); this.bed('hype', Math.max(0, h - 0.15) * 0.5); this.bed('roar', Math.max(0, h - 0.55) * 0.75); }
    if (!this.dr) this.b += dt * (this.want?.bpm ?? 100) / 60 * slow; return this.b;
  }
  private bed(id: BedId, v: number) { const A = this.sfx.out3(); if (!A) return; const g = this.beds.get(id); if (g) { g.gain.setTargetAtTime(v, A.ac.currentTime, 0.3); return; } this.load(`bed-${id}`, b => { if (this.beds.has(id)) return; const s = A.ac.createBufferSource(), g2 = A.ac.createGain(); s.buffer = b; s.loop = true; s.loopEnd = BEDS[id]; g2.gain.value = 0; s.connect(g2).connect(library.group('crowd', A)); s.start(); this.src.push(s); this.beds.set(id, g2); }, BEDS[id]); }
  /** The stands answer; `name` the moment (crowd.<name>), `id` the recording there already. */
  shot(name: string, id: Shot, v = 0.6, gap = 0.25) { this.tell(`crowd.${name}`, { k: v }, () => this.shout(id, v, gap)); }
  private shout(id: Shot, v: number, gap: number) { const A = this.sfx.out3(); if (!A || A.ac.currentTime - this.lastShot < gap) return; this.lastShot = A.ac.currentTime; this.load(`shot-${id}`, b => { const s = A.ac.createBufferSource(), g = A.ac.createGain(); s.buffer = b; g.gain.value = v; s.playbackRate.value = 0.94 + Math.random() * 0.12; s.connect(g).connect(library.group('crowd', A)); s.start(); }); }
  // ---- flesh, bone, sand: each moment by its name (../cues.ts), and what is made on the spot when the library has nothing for it
  tell(id: string, o: CueOpts = {}, made?: () => void) { cue(`lamb.${id}`, o, this.sfx.out3(), made); }
  hit(id: string, k: number, o: CueOpts = {}) { this.tell(id, { k, ...o }, () => { const x = this.sfx; x.tone(170 - 60 * k, 42, 0.13 + 0.12 * k, 0.55 + 0.4 * k); x.hiss(1500 - 700 * k, 0.8, 0.05 + 0.05 * k, 0.55 + 0.35 * k); x.hiss(4200, 1.2, 0.025, 0.35 * k); if (k > 0.7) { x.tone(74, 30, 0.42, 0.7); x.hiss(500, 0.5, 0.2, 0.4, 0.01); } }); }
  block(id: string, k: number, o: CueOpts = {}) { this.tell(id, { k, ...o }, () => { this.sfx.tone(210, 90, 0.08, 0.35 + 0.25 * k); this.sfx.hiss(900, 1.4, 0.06, 0.4 + 0.2 * k); }); }
  parry(o: CueOpts = {}) { this.tell('parry', { k: 1, ...o }, () => { this.sfx.tone(330, 180, 0.09, 0.35, 'triangle'); this.sfx.hiss(3000, 1.6, 0.05, 0.6); this.sfx.hiss(1200, 1, 0.09, 0.4, 0.02); }); }
  swish(id: string, k = 0.5, o: CueOpts = {}) { this.tell(id, { k, ...o }, () => this.sfx.hiss(700 + 900 * k, 0.9, 0.16, 0.16 + 0.14 * k, 0, 0.05)); }
  grab(id: string, k = 1, o: CueOpts = {}) { this.tell(id, { k, ...o }, () => { this.sfx.hiss(700, 1, 0.08, 0.6); this.sfx.tone(140, 70, 0.14, 0.45); this.sfx.hiss(1800, 1.2, 0.05, 0.35, 0.05); }); }
  step(id: string, k: number, o: CueOpts = {}) { this.tell(id, { k, ...o }, () => this.sfx.hiss(420 + 260 * Math.random(), 0.7, 0.1 + 0.06 * k, 0.05 + 0.12 * k, 0, 0.012)); }
  breath(id: string, k: number, o: CueOpts = {}) { this.tell(id, { k: Math.min(1, k), ...o }, () => this.sfx.hiss(950, 0.8, 0.34, 0.06 + 0.12 * k, 0, 0.12)); }
  grunt(id: string, k: number, low = 1, o: CueOpts = {}) { this.tell(id, { k, low, ...o }, () => { const f = (118 + 30 * Math.random()) * low; this.sfx.tone(f * 1.25, f * 0.72, 0.16 + 0.14 * k, 0.2 + 0.2 * k, 'sawtooth'); this.sfx.hiss(620 * low, 2.2, 0.16 + 0.12 * k, 0.24 * k); }); }
  strain(id: string, low = 1, o: CueOpts = {}) { this.tell(id, { k: 0.6, low, ...o }, () => { const f = 96 * low; this.sfx.tone(f, f * 1.2, 0.34, 0.14, 'sawtooth'); this.sfx.hiss(500 * low, 2.6, 0.3, 0.12, 0, 0.08); }); }
  fall(id: string, o: CueOpts = {}) { this.tell(id, { k: 1, ...o }, () => { this.sfx.tone(96, 24, 0.7, 1); this.sfx.hiss(260, 0.5, 0.55, 0.9); this.sfx.hiss(1100, 0.6, 0.3, 0.4, 0.03); }); }
  heart(o: CueOpts = {}) { this.tell('teeter.heart', { k: 1, ...o }, () => { this.sfx.tone(62, 40, 0.13, 0.55); this.sfx.tone(54, 36, 0.13, 0.4, 'sine', 0.17); }); }
  dispose() { this.want = null; for (const s of this.src) { try { s.stop(); } catch { /* ended */ } } this.src.length = 0; this.dr = null; this.beds.clear(); }
}
