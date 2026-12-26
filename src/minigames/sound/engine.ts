/**
 * An engine: loops of one real motor at rising revs, two of them heard at a time, each played at the speed that makes their strokes agree; the open throttle has its own, which take over as the hand
 * opens. So idle, pulling, flat out, letting go and turbo are five different sounds, not one sound at five speeds.
 *
 *   const e = Engine.start(lib, MOTO, o);                          // or TAXI, or RAPIDE
 *   e.ride(v, { throttle, boost, air, on });     // each frame: v = speed as a share of the top speed (1), above it in a turbo. The gears are changed in here.
 *   e.set(revs, throttle, level);                // or by hand: revs 0–1 (idle to the red), throttle 0–1
 */
import type { SoundLibrary, Loop } from './library';
export interface Motor { /** Strokes a second of each loop, lowest first. */ hz: readonly number[]; ids: readonly string[]; /** Strokes a second at revs 0 and 1. */ from: number; to: number;
  /** The open throttle's own loops. */ pull?: { hz: readonly number[]; ids: readonly string[] }; /** Speed, as a share of the top, at which each gear but the last is wrung out. */ gears: readonly number[];
  /** Its own gear change and lift-off, and how long the change takes, in seconds. */ shift?: string; lift?: string; gap?: number }
/** A small single: 15 strokes a second at idle, some 45 on a fast road, as on the street. */
export const MOTO: Motor = { hz: [15, 23, 33, 43, 74], ids: ['tiak.eng.moto.idle', 'tiak.eng.moto.low', 'tiak.eng.moto.mid', 'tiak.eng.moto.high', 'tiak.eng.moto.top'], from: 15, to: 72, pull: { hz: [33, 47], ids: ['tiak.eng.moto.pull', 'tiak.eng.moto.full'] }, gears: [0.22, 0.42, 0.63, 0.84] };
/** An old city taxi: a petrol car, higher and smoother than the moto. */
export const TAXI: Motor = { hz: [27, 49.5, 85, 125], ids: ['tiak.eng.taxi.idle', 'tiak.eng.taxi.low', 'tiak.eng.taxi.mid', 'tiak.eng.taxi.high'], from: 27, to: 150, pull: { hz: [72, 118], ids: ['tiak.eng.taxi.pull', 'tiak.eng.taxi.full'] }, gears: [0.24, 0.48, 0.76], shift: 'tiak.eng.taxi.shift', lift: 'tiak.eng.taxi.lift', gap: 0.13 };
/** A car rapide: an old diesel van, slow to change gear. Its sheet metal is a loop of its own, 'tiak.eng.rapide.rattle': 0–1 with the speed, more on a bad road. */
export const RAPIDE: Motor = { hz: [23, 42, 70], ids: ['tiak.eng.rapide.idle', 'tiak.eng.rapide.low', 'tiak.eng.rapide.high'], from: 23, to: 92, pull: { hz: [45, 72], ids: ['tiak.eng.rapide.pull', 'tiak.eng.rapide.full'] }, gears: [0.2, 0.44, 0.74], shift: 'tiak.eng.rapide.shift', lift: 'tiak.eng.rapide.lift', gap: 0.2 };
export interface Hand { /** 0–1; leave it out when the game drives by itself: the hand is then read off the speed: climbing, holding or dropping. */ throttle?: number; boost?: boolean; air?: boolean;
  /** How hard it is turning, 0–1: the hand eases off through a bend. */ turn?: number; /** False: it idles, heard (the start line, a fall). For a pause or a menu call `set(0, 0, 0)` instead: silent. */ on?: boolean }
const lerp = (a: number, b: number, x: number) => a + (b - a) * x, clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export class Engine {
  private loops: Loop[] = []; private pulls: Loop[] = []; private revs = 0; private gear = 0; private was = 0; private peak = 0; private cut = -9; private let = -9; private v0 = 0; private t0 = 0; private acc = 0; private hand = 0.7;
  private fly = 0.05; private up = 0; private ease = 0; private rest = 1.5; private lean = 0.5; private wander = 0;
  private constructor(private readonly m: Motor, private readonly lib: SoundLibrary, private readonly o: { ac: AudioContext; out: AudioNode }, private readonly tone: BiquadFilterNode, private readonly body: GainNode) {}
  static start(lib: SoundLibrary, m: Motor, o: { ac: AudioContext; out: AudioNode }, /** Where it plays, if the game gives its motor a voice of its own. */ into?: AudioNode): Engine | null {
    const tone = o.ac.createBiquadFilter(), body = o.ac.createGain(); tone.type = 'lowpass'; tone.Q.value = 0.6; tone.frequency.value = 1800; body.gain.value = 0;
    const e = new Engine(m, lib, o, tone, body); for (const [ids, to] of [[m.ids, e.loops], [m.pull?.ids ?? [], e.pulls]] as const) for (const id of ids) { const l = lib.loop(id, o, tone); if (!l) { e.stop(); return null; } to.push(l); }
    tone.connect(body).connect(into ?? lib.group('ride', o)); return e;
  }
  /**
   * The motor by the speed: gears, the blink of silence between two of them, the pipe spitting when the hand lets go. A race is mostly one long stretch at one speed, so there the hand is a rider's:
   * half open, rolled on, let go, never quite still. The revs have weight: nothing the game says, a hop or a kick, moves them at once.
   */
  ride(v: number, h: Hand) {
    const t = this.o.ac.currentTime, G = this.m.gears, N = G.length; if (h.on === false) { this.gear = 0; this.was = 0; this.peak = 0; this.fly = 0.02; this.set(0.02, 0.35, 1.25); return; }
    const dt = t - this.t0, step = dt > 0 && dt < 0.3 ? dt : 0.016; if (dt > 0.3 || dt < 0) { this.v0 = v; this.t0 = t; } else if (dt >= 0.012) { this.acc += ((v - this.v0) / dt - this.acc) * Math.min(1, dt / 0.06); this.v0 = v; this.t0 = t; }
    // pulling, holding, dropping: with a margin between them, so that a bump in the road is not a change of mind
    const a = this.acc, way = a > 0.06 ? 1 : a < -0.22 ? -1 : a > 0.03 && this.hand > 0.9 ? 1 : a < -0.08 && this.hand < 0.1 ? -1 : 0;
    // holding one speed in traffic: a while half open, then rolled on, then let go, never for the same time
    this.rest -= step; if (this.rest < 0) { this.ease = (this.ease + 1) % 3; const d = [1.1, 0.9, 0.3][this.ease]; this.rest = d + d * 1.3 * Math.random(); }
    this.wander += (Math.random() - 0.5 - this.wander) * Math.min(1, step * 2.2);
    const want = way > 0 ? 1 : way < 0 ? 0.03 : clamp([0.5, 0.86, 0.22][this.ease] + this.wander * 0.8 - 0.4 * clamp(h.turn ?? 0), 0.12, 0.9); this.hand += (want - this.hand) * Math.min(1, step / (way ? 0.04 : 0.16));
    let q = this.gear; const s = h.boost ? v / 1.25 : v; if (q < N && s > G[q]) q++; else if (q > 0 && s < G[q - 1] * 0.78) q--;
    if (q > this.gear && t - this.cut > 0.25) { this.cut = t; this.lib.play(this.m.shift ?? 'tiak.eng.shift', { k: 0.5 + 0.5 * this.hand }, this.o); } this.gear = q;
    // a gear starts at just over half its revs and is wrung out at its end; the last one is long: a fast road is not a scream, and the turbo has somewhere to go
    const lo = q ? G[q - 1] * 0.55 : 0, r = clamp((s - lo) / ((q < N ? G[q] : 1.24) - lo)), hand = h.boost ? 1 : clamp(h.throttle ?? this.hand); this.up = h.air ? this.up + step : 0;
    if (hand > 0.6) { this.peak = Math.max(this.peak * 0.98, r); } else if (way < 0 && this.was > 0.5 && this.peak > 0.5 && t - this.let > 2.5) { this.let = t; this.lib.play(this.m.lift ?? 'tiak.eng.lift', { k: this.peak }, this.o); this.peak = 0; } if (hand > 0.6 || hand < 0.25) this.was = hand;
    const gap = t - this.cut < (this.m.gap ?? 0.085), aim = (q ? 0.2 + 0.72 * r : 0.06 + 0.86 * r) + (this.up > 0.1 ? 0.12 : 0) + (h.boost ? 0.12 : 0) + 0.12 * (this.lean - 0.5) + 0.012 * this.wander; this.lean += (hand - this.lean) * Math.min(1, step / 0.35);
    this.fly += (aim - this.fly) * Math.min(1, step / (aim > this.fly ? 0.07 : 0.11)); this.set(this.fly, gap ? 0 : hand, gap ? 0.45 : h.boost ? 1.15 : 1);
  }
  set(revs: number, throttle: number, level = 1) {
    const r = clamp(revs, 0, 1.15), k = clamp(throttle); this.revs = r; const hz = this.m.from * (this.m.to / this.m.from) ** r;
    const spread = (L: Loop[], H: readonly number[], g: number) => {
      let i = 0; while (i < H.length - 2 && hz > H[i + 1]) i++; const x = clamp(Math.log(hz / H[i]) / Math.log(H[i + 1] / H[i]));
      L.forEach((l, j) => { const v = j === i ? Math.cos((x * Math.PI) / 2) : j === i + 1 ? Math.sin((x * Math.PI) / 2) : 0; l.to(v * g, 0.035); if (v || Math.abs(j - i) < 2) l.rate(hz / H[j], 0.035); });
    };
    // one throat at a time: the wide-open loops take over from the others, they are not laid on them
    const w = this.pulls.length ? clamp((k - 0.5) / 0.4) * (Math.PI / 2) : 0; spread(this.loops, this.m.hz, Math.cos(w)); if (this.pulls.length) spread(this.pulls, this.m.pull!.hz, Math.sin(w));
    // the hand opens and shuts the pipe: dull and small off the throttle, wide open on it
    const t = this.o.ac.currentTime; this.tone.frequency.setTargetAtTime(lerp(1300 + 1200 * r, 2800 + 8800 * r, k), t, 0.025); this.body.gain.setTargetAtTime(level * (0.44 + 0.12 * r + k * (0.2 + 0.36 * r)), t, 0.025);
  }
  get now() { return this.revs; }
  stop() { for (const l of [...this.loops, ...this.pulls]) l.stop(0.15); this.loops = []; this.pulls = []; const { tone, body } = this; setTimeout(() => { tone.disconnect(); body.disconnect(); }, 500); }
}
