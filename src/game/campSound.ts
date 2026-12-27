import { isMuted } from '../core/audioSettings';
import { audioBus } from '../lamb/audio';
import { hasGestured, listenForGesture } from '../arena/hearing';
import { keepAlive, nudge } from '../transport/audioUnlock';
import { VoiceBank, type SayOptions } from '../audio/voiceBank';

/**
 * Grand Camp's sound: a neighbourhood match, not a stadium. The pitch's own neighbourhood under everything (Pikine's sandy street, the Plateau's
 * concrete, the Corniche's wind and sea, Mermoz's birds, the Almadies' surf), the people round the touchline murmuring and swelling when the
 * ball nears a goal, their reactions (a cheer for a dribble, laughter at a petit pont, « ooh » at the post, the eruption of a goal with a sabar
 * flourish), the players' shouts in French and Wolof, the ball, the steps on the ground, the post, the net, the whistle; now and then a
 * neighbour's sabar down the street.
 *
 * The sounds are files authored offline by scripts/audio/render-camp.mjs (public/assets/audio/camp/, ~2.6 MB, manifest.json says what each is):
 * fetched and decoded lazily, the first time the match's sound may play. A file that is missing or not yet decoded is replaced by the Web Audio
 * synthesis below (the ball, the whistle, the crowd), or stays silent (a call, a neighbourhood one-shot); nothing ever throws.
 * Everything goes through the page's shared audio context and master gain (src/lamb/audio.ts: the sound setting, phone › Réglages), and plays
 * only after the first gesture (an iPhone's context is resumed by every later gesture too: src/transport/audioUnlock.ts).
 */

export type Surface = 'sand' | 'concrete' | 'turf';
export type CampHub = 'pikine' | 'plateau' | 'corniche' | 'mermoz' | 'almadies';
export type CallKind = 'pass' | 'here' | 'shoot' | 'nice' | 'oh' | 'goal' | 'mark';
export type ReactKind = 'dribble' | 'nutmeg' | 'tackle' | 'save' | 'miss' | 'post' | 'goal' | 'win' | 'lose';

/** The files' manifest (public/assets/audio/camp/manifest.json). clips: name → [file, start s, length s]; a name ending in -N is variant N of its sound. */
export interface CampManifest {
  clips: Record<string, [string, number, number]>;
  beds: Record<string, { file: string; period: number; xfade: number }>;
  lines: Record<string, { kind: CallKind; text: string; lang: string; voices: number }>;
  hubs: Record<string, string[]>;
}

// ------------------------------------------------------------------------------------------------ pure rules (tests/campSound.test.ts)

/** Seconds between two shouts, whoever shouts. */
export const CALL_GAP = 0.9;
/** Synthetic speech (the espeak shouts, the voice bank's placeholders) only with `?voices=placeholder`: players hear no robot voices. */
export const SPEECH_DRAFT = typeof location !== 'undefined' && /[?&]voices=placeholder/.test(location.search);
/** The lines of each kind when the manifest has none (ids of manifest.lines). */
export const DEFAULT_LINES: Record<CallKind, string[]> = {
  pass: ['pass-passe', 'pass-icipasse', 'pass-joxmako'], here: ['here-ici', 'here-seul', 'here-yow'], shoot: ['shoot-tire', 'shoot-frappe', 'shoot-vasy'],
  nice: ['nice-bienjoue', 'nice-dafaneex', 'nice-waaw'], oh: ['oh-ohnon', 'oh-aie', 'oh-maisnon'], mark: ['mark-bulkobayi', 'mark-marquele'], goal: ['goal-but', 'goal-goal', 'goal-allez'],
};
/** Which line a shout says: never two shouts within CALL_GAP s, never the same line twice in a row (when the kind has another). */
export class CallPicker {
  private lastAt = -1e9;
  private last = '';
  constructor(private rand: () => number = Math.random) {}
  /** The line to say at time `now` (s), or null (too soon after the last shout, or no line). `force` skips the gap (a goal's celebration). */
  pick(lines: readonly string[], now: number, force = false): string | null {
    if (!lines.length || (!force && now - this.lastAt < CALL_GAP)) return null;
    const pool = lines.length > 1 ? lines.filter(l => l !== this.last) : lines;
    const line = pool[Math.min(pool.length - 1, Math.floor(this.rand() * pool.length))];
    this.last = line; this.lastAt = now;
    return line;
  }
}
/** Footsteps per second at `speed` m/s (none standing or shuffling; a sprint about four). */
export const stepRate = (speed: number) => (speed < 0.6 ? 0 : Math.min(4.2, 1.3 + 0.42 * speed));
/** Seconds until the neighbourhood's next one-shot (a horn, a kid, a moto): 8 to 25. */
export const nextExtraDelay = (rand: () => number = Math.random) => 8 + 17 * rand();
/** The touchline's reaction to each moment: the file and how loud (its importance). */
export const REACTIONS: Record<ReactKind, { clip: string; gain: number }> = {
  dribble: { clip: 'react-cheer', gain: 0.5 }, nutmeg: { clip: 'react-laugh', gain: 0.85 }, tackle: { clip: 'react-tackle', gain: 0.5 }, save: { clip: 'react-applause', gain: 0.75 },
  miss: { clip: 'react-groan', gain: 0.7 }, post: { clip: 'react-ooh', gain: 0.85 }, goal: { clip: 'react-goal', gain: 1 }, win: { clip: 'react-win', gain: 0.95 }, lose: { clip: 'react-lose', gain: 0.8 },
};
/** The neighbourhood's one-shots for each pitch when the manifest has none. */
const DEFAULT_EXTRAS: Record<CampHub, string[]> = {
  pikine: ['horn-taxi', 'moto', 'kid', 'sheep'], plateau: ['horn-taxi', 'horn-truck', 'moto'], corniche: ['gull', 'moto'], mermoz: ['dove', 'birds', 'dog'], almadies: ['gull', 'dog'],
};

// ------------------------------------------------------------------------------------------------ the files

const BASE = () => `${import.meta.env.BASE_URL}assets/audio/camp/`;
type Clip = { buf: AudioBuffer; start: number; dur: number };

/** The authored files: the manifest once, each file fetched and decoded the first time it is wanted; a failure stays a failure (synthesis instead). */
class CampBank {
  manifest: CampManifest | null = null;
  manifestFailed = false;
  private loading: Promise<void> | null = null;
  private groups = new Map<string, string[]>();
  private bufs = new Map<string, AudioBuffer>();
  private pending = new Set<string>();
  private failed = new Set<string>();
  constructor(private fetcher: (url: string) => Promise<ArrayBuffer | null> = url => fetch(url).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null)) {}

  load(): Promise<void> {
    this.loading ??= this.fetcher(`${BASE()}manifest.json`).then(b => {
      if (!b) { this.manifestFailed = true; return; }
      try {
        const m = JSON.parse(new TextDecoder().decode(b)) as CampManifest;
        this.manifest = { clips: m.clips ?? {}, beds: m.beds ?? {}, lines: m.lines ?? {}, hubs: m.hubs ?? {} };
        for (const name of Object.keys(this.manifest.clips)) { const g = name.replace(/-\d+$/, ''); const a = this.groups.get(g); if (a) a.push(name); else this.groups.set(g, [name]); }
      } catch { this.manifestFailed = true; }
    }).catch(() => { this.manifestFailed = true; });
    return this.loading;
  }
  /** The decoded file, or null (its fetch and decoding are started: ask again later). */
  file(ctx: BaseAudioContext, file: string): AudioBuffer | null {
    const b = this.bufs.get(file); if (b) return b;
    if (this.pending.has(file) || this.failed.has(file)) return null;
    this.pending.add(file);
    void this.fetcher(`${BASE()}${file}`).then(raw => {
      if (!raw) throw new Error('not fetched');
      return new Promise<AudioBuffer>((res, rej) => { const p = ctx.decodeAudioData(raw, res, rej); if (p && typeof p.then === 'function') p.then(res, rej); });
    }).then(buf => { this.bufs.set(file, buf); }).catch(() => { this.failed.add(file); }).finally(() => this.pending.delete(file));
    return null;
  }
  /** One variant of `name` (an exact clip, or a random one of its group), decoded; null when not (yet) there. */
  clip(ctx: BaseAudioContext, name: string, rand = Math.random()): Clip | null {
    const m = this.manifest; if (!m) { void this.load(); return null; }
    let key = name;
    if (!m.clips[key]) { const g = this.groups.get(name); if (!g) return null; key = g[Math.floor(rand * g.length) % g.length]; }
    const [file, start, dur] = m.clips[key];
    const buf = this.file(ctx, file); return buf ? { buf, start, dur } : null;
  }
  bed(ctx: BaseAudioContext, id: string): { buf: AudioBuffer; period: number; xfade: number } | null {
    const b = this.manifest?.beds[id]; if (!b) return null;
    const buf = this.file(ctx, b.file); return buf ? { buf, period: b.period, xfade: b.xfade } : null;
  }
  /** Whether `name` can never come (no manifest, not in it, or its file failed): then the synthesis plays. */
  gone(name: string): boolean {
    if (this.manifestFailed) return true;
    const m = this.manifest; if (!m) return false;
    const key = m.clips[name] ? name : this.groups.get(name)?.[0];
    const file = key ? m.clips[key][0] : m.beds[name]?.file;
    return !file || this.failed.has(file);
  }
  has(name: string) { return !!this.manifest && (!!this.manifest.clips[name] || this.groups.has(name)); }
  /** Forget a decoded file (a bed no longer heard); its bytes are fetched again if wanted. */
  drop(file: string) { this.bufs.delete(file); }
  prefetch(ctx: BaseAudioContext, files: string[]) { for (const f of files) this.file(ctx, f); }
  info() { return { manifest: !!this.manifest, decoded: [...this.bufs.keys()], failed: [...this.failed] }; }
}

/** A bed played as random stretches of its file, each faded in over the last one's fade-out, at slightly different speeds: never heard as a loop. */
interface Bed { id: string; out: GainNode; nextAt: number; live: { src: AudioBufferSourceNode; g: GainNode }[] }

// ------------------------------------------------------------------------------------------------ the sound

export class CampSound {
  /** Sounds asked for, by name (the checks read it; counted even when muted). */
  readonly played: Record<string, number> = {};
  private bus: { ctx: AudioContext; gain: GainNode } | null = null;
  private sfx: GainNode | null = null;
  private beds: GainNode | null = null;
  private voices: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private bank = new CampBank();
  private unlockOff: (() => void) | null = null;
  private started = false;
  private ground: Surface = 'sand';
  private hub: CampHub | null = null;
  private hubBed: Bed | null = null;
  private calm: Bed | null = null;
  private tense: Bed | null = null;
  private synthBed: { g: GainNode; src: AudioBufferSourceNode } | null = null;
  private murmuring = false;
  private excite = 0;
  private duckUntil = 0;
  private lastTick = -1;
  private nextExtra = 0;
  private nextGroove = 0;
  private lastGoalAt = -1e9;
  private lastTap = 0;
  private stepPhase = 0;
  private otherPhase = 0;
  private lastSteps = 0;
  private picker = new CallPicker();
  private lastReact = new Map<ReactKind, number>();
  private bigUntil = 0;
  /** The voice bank (commentator, teammates, touchline: public/assets/audio/voices/grandcamp/, built offline; src/audio/voiceBank.ts). Its
   *  placeholder lines are heard only with `?voices=placeholder` in the address (a check of timing and mix), never by players. */
  readonly talk = new VoiceBank(`${import.meta.env?.BASE_URL ?? '/'}assets/audio/voices/grandcamp/`, () => this.ac(), () => this.voices,
    { placeholders: SPEECH_DRAFT });

  // ------------------------------------------------------------------------------ the context
  /** Listens for gestures once (the context is made and resumed inside one: iPhone). */
  private arm() {
    if (this.unlockOff || typeof window === 'undefined' || typeof document === 'undefined') return;
    listenForGesture();
    try {
      this.unlockOff = keepAlive(window, document, () => this.bus?.ctx ?? null, () => { if (!isMuted()) this.makeBus(); return this.bus?.ctx ?? null; });
    } catch { this.unlockOff = () => { /* no listeners on this page */ }; }
  }
  private makeBus() {
    if (this.bus) return;
    try {
      const b = audioBus(); if (!b) return;
      const c = b.ctx;
      b.gain.gain.value = 0.8;                                                        // moderate: under the vehicles and the music
      this.sfx = c.createGain(); this.sfx.connect(b.gain);
      this.beds = c.createGain(); this.beds.connect(b.gain);
      this.voices = c.createGain(); this.voices.gain.value = 0.6; this.voices.connect(b.gain);
      const n = c.sampleRate * 2, nb = c.createBuffer(1, n, c.sampleRate), d = nb.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) | 0; d[i] = (s >>> 8) / 8388608 - 1; }
      this.noise = nb;
      this.bus = b;
    } catch { this.bus = null; }
  }
  /** The context when sound may play now (a gesture was made, the sound is on, the context runs), else null. */
  private ac(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.arm();
    if (isMuted() || !hasGestured()) return null;
    this.makeBus();
    const c = this.bus?.ctx; if (!c) return null;
    nudge(c);
    if (c.state !== 'running') return null;
    if (!this.started) {                                                              // the first time: the manifest, then the one-shots
      this.started = true;
      void this.bank.load().then(() => {
        const m = this.bank.manifest; if (!m || !this.bus) return;
        const files = new Set<string>();
        for (const [name, [file]] of Object.entries(m.clips)) if (!name.startsWith('sabar-groove') && (SPEECH_DRAFT || !name.startsWith('call-'))) files.add(file);
        for (const id of ['crowd-calm', 'crowd-tense']) if (m.beds[id]) files.add(m.beds[id].file);
        this.bank.prefetch(this.bus.ctx, [...files]);
      });
    }
    return c;
  }
  private count(name: string) { this.played[name] = (this.played[name] ?? 0) + 1; }

  /** Plays a clip (a variant of `name`): true when played, false when its file is not there (the caller may synthesise instead). */
  private clip(c: AudioContext, name: string, dest: AudioNode | null, gain: number, o: { at?: number; rate?: number; pan?: number } = {}): boolean {
    if (!dest) return false;
    const k = this.bank.clip(c, name); if (!k) return false;
    try {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = k.buf; s.playbackRate.value = o.rate ?? 1; g.gain.value = gain;
      s.connect(g);
      if (o.pan && typeof c.createStereoPanner === 'function') { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); p.connect(dest); } else g.connect(dest);
      s.start(c.currentTime + (o.at ?? 0), k.start, k.dur);
      return true;
    } catch { return false; }
  }
  private vary = (spread = 0.05) => 1 + (Math.random() * 2 - 1) * spread;

  // ------------------------------------------------------------------------------ synthesis (the fallback)
  /** A membrane hit: a sine that falls from `f0` to `f1` in `len` s (the ball, a drum). */
  private thump(f0: number, f1: number, len: number, gain: number, at = 0) {
    const c = this.ac(); if (!c || !this.sfx) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + len + 0.02);
  }
  /** A burst of filtered noise (the net, the crowd, a slap, a step). */
  private hiss(freq: number, q: number, len: number, gain: number, at = 0, attack = 0.01, type: BiquadFilterType = 'bandpass') {
    const c = this.ac(); if (!c || !this.sfx || !this.noise) return;
    const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + len + 0.05);
  }
  private synthCrowd(kind: 'ooh' | 'goal' | 'clap') {
    if (kind === 'ooh') { this.hiss(520, 1.4, 0.9, 0.3, 0, 0.12); this.hiss(1100, 1.2, 0.7, 0.14, 0.05, 0.15); return; }
    if (kind === 'clap') { for (let i = 0; i < 5; i++) this.hiss(1900, 0.9, 0.05, 0.16, i * 0.11 + Math.random() * 0.02); return; }
    this.hiss(700, 0.8, 3.2, 0.55, 0, 0.18); this.hiss(1500, 0.9, 2.6, 0.32, 0.05, 0.25); this.hiss(320, 0.9, 2.8, 0.3, 0, 0.2);
    this.synthSabar(0.25);
  }
  /** A quick sabar call on a high and a low drum. */
  private synthSabar(at: number) {
    const pat: [number, number][] = [[0, 1], [0.12, 1], [0.24, 0], [0.42, 1], [0.54, 1], [0.6, 1], [0.78, 0], [0.96, 1], [1.08, 0], [1.2, 1], [1.26, 1], [1.44, 0]];
    for (const [t, hi] of pat) { this.thump(hi ? 420 : 170, hi ? 240 : 80, hi ? 0.09 : 0.16, hi ? 0.4 : 0.55, at + t); if (hi) this.hiss(3200, 1.2, 0.03, 0.12, at + t, 0.002); }
  }

  // ------------------------------------------------------------------------------ the ball, the bodies, the goal
  /** The pitch's ground, for the steps and the scuff under a kick. */
  surface(kind: Surface) { this.ground = kind; }

  /** The foot on the ball: `power` 0…1 (a dribbling touch is a tap; never more than a dozen taps a second). */
  kick(power: number) {
    this.count(power < 0.2 ? 'tap' : 'kick');
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (power < 0.2) { if (now - this.lastTap < 80) return; this.lastTap = now; }
    const c = this.ac(); if (!c) return;
    const name = power < 0.2 ? 'tap' : power < 0.7 ? 'pass' : 'shot', rate = this.vary(0.05) * (this.ground === 'sand' ? 0.97 : this.ground === 'concrete' ? 1.04 : 1);
    if (this.clip(c, name, this.sfx, name === 'tap' ? 0.35 : 0.45 + 0.4 * power, { rate })) {
      if (power >= 0.2) this.clip(c, `scuff-${this.ground}`, this.sfx, 0.25 + 0.3 * power, { rate: this.vary(0.06) });
      if (this.ground === 'concrete' && power >= 0.5) this.clip(c, name, this.sfx, 0.08 * power, { at: 0.06 + Math.random() * 0.03, rate: rate * 0.98 });   // the walls answer
      return;
    }
    if (power < 0.2) { this.thump(190, 90, 0.05, 0.12); return; }
    this.thump(150 + 60 * power, 45, 0.09 + 0.05 * power, 0.35 + 0.5 * power);
    this.hiss(this.ground === 'sand' ? 1300 : 1800, 0.7, 0.05, 0.1 + 0.2 * power);
  }
  /** A chain of moves: the drum answers — as many strokes as the chain is long, climbing (a sabar's slap and tone, synthesized). */
  combo(mult: number) {
    this.count('combo');
    const c = this.ac(); if (!c) return;
    const n = Math.max(1, Math.min(5, Math.round(mult)));
    for (let i = 0; i < n; i++) this.thump(210 + 45 * i, 120 + 20 * i, 0.07, 0.28 + 0.05 * i, i * 0.085);
    this.hiss(2400, 0.9, 0.04, 0.16, (n - 1) * 0.085);
  }
  /** A tackle: bodies meeting, the ground, a grunt. */
  tackle() {
    this.count('tackle');
    const c = this.ac(); if (!c) return;
    if (this.clip(c, 'tackle', this.sfx, 0.6, { rate: this.vary(0.06) })) { this.clip(c, `scuff-${this.ground}`, this.sfx, 0.35, { at: 0.03 }); return; }
    this.thump(110, 50, 0.1, 0.5); this.hiss(900, 0.8, 0.07, 0.2);
  }
  /** The ball on the (steel) post. */
  post() {
    this.count('post');
    const c = this.ac(); if (!c || !this.sfx) return;
    if (this.clip(c, 'post', this.sfx, 0.75, { rate: this.vary(0.03) })) return;
    for (const f of [820, 1370, 2210]) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.55); }
  }
  /** The ball in the net. */
  net() {
    this.count('net');
    const c = this.ac(); if (!c) return;
    if (this.clip(c, 'net', this.sfx, 0.7, { rate: this.vary(0.04) })) return;
    this.hiss(2600, 0.5, 0.35, 0.35, 0, 0.02); this.hiss(700, 0.6, 0.25, 0.2, 0.03);
  }
  /** The referee's whistle: `n` blasts (one for a restart, two at half time, three at the end). */
  whistle(n = 1) {
    this.count('whistle');
    const c = this.ac(); if (!c || !this.sfx) return;
    if (this.bank.has('whistle-short') && this.bank.clip(c, 'whistle-long') && this.bank.clip(c, 'whistle-short')) {
      for (let i = 0; i < n; i++) this.clip(c, i === n - 1 && n > 1 ? 'whistle-long' : 'whistle-short', this.sfx, 0.32, { at: i * 0.34, rate: this.vary(0.015) });
      return;
    }
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.32, len = i === n - 1 && n > 1 ? 0.6 : 0.22;
      const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'square'; o.frequency.value = 2750; l.frequency.value = 38; lg.gain.value = 190;
      l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.015); g.gain.setValueAtTime(0.11, t + len - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(this.sfx); o.start(t); l.start(t); o.stop(t + len + 0.02); l.stop(t + len + 0.02);
    }
  }

  /** Footsteps, called every frame: the controlled player's `speed` (m/s) sets their rate; `near` players within ~6 m of the camera's focus (0..10) add softer, farther ones. */
  steps(speed: number, near: number) {
    const now = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
    const dt = this.lastSteps > 0 ? Math.min(0.1, Math.max(0, now - this.lastSteps)) : 0;
    this.lastSteps = now;
    this.tick();
    this.stepPhase += dt * stepRate(speed);
    this.otherPhase += dt * Math.max(0, Math.min(10, near)) * 0.7;                      // the others: about every other step of theirs is heard
    if (this.stepPhase < 1 && this.otherPhase < 1) return;
    const c = this.ac();
    if (this.stepPhase >= 1) { this.stepPhase = this.stepPhase % 1; if (c) this.step(c, 0.22 * (0.55 + 0.45 * Math.min(1, speed / 7)), 0); }
    if (this.otherPhase >= 1) { this.otherPhase = (this.otherPhase % 1) - Math.random() * 0.6; if (c) this.step(c, 0.05 + 0.08 * Math.random(), (Math.random() * 2 - 1) * 0.7); }
  }
  private step(c: AudioContext, gain: number, pan: number) {
    this.count('step');
    if (this.clip(c, `step-${this.ground}`, this.sfx, gain, { rate: this.vary(0.08), pan })) return;
    if (this.bank.gone(`step-${this.ground}`)) this.hiss(this.ground === 'sand' ? 1400 : this.ground === 'concrete' ? 2600 : 2200, 0.8, 0.05, gain * 0.5, 0, 0.004);
  }

  // ------------------------------------------------------------------------------ voices
  /** A player's shout (`voice` 0..2 picks one of three young men; random when omitted): never two within 0.9 s, never the same line twice in a row. 'mark' is a defender's « don't let him go ». */
  call(kind: CallKind, voice?: number) { this.shout(kind, voice, 0, false); }
  private shout(kind: CallKind, voice: number | undefined, at: number, force: boolean) {
    this.count(`call:${kind}`);
    if (!SPEECH_DRAFT) return;                                                        // the synthetic shouts are drafts: silent for players (docs/AUDIO_VOICES.md)
    const c = this.ac(); if (!c) return;
    const m = this.bank.manifest;
    const lines = m ? Object.keys(m.lines).filter(id => m.lines[id].kind === kind) : DEFAULT_LINES[kind];
    const line = this.picker.pick(lines.length ? lines : DEFAULT_LINES[kind], c.currentTime + at, force); if (!line) return;
    const nv = m?.lines[line]?.voices ?? 3, v = voice === undefined ? Math.floor(Math.random() * nv) : Math.abs(Math.floor(voice)) % nv;
    this.clip(c, `call-${line}-v${v}`, this.voices, 0.7 + 0.3 * Math.random(), { at, rate: this.vary(0.03), pan: (Math.random() * 2 - 1) * 0.5 });
  }

  /** A line from the voice bank for `cue` (see src/game/campVoices.ts); silent when the bank has none fit to play. */
  voice(cue: string, o: SayOptions = {}) {
    this.count(`voice:${cue}`);
    if (!this.ac()) return null;
    const id = this.talk.say(cue, o);
    if (id && (o.priority ?? 0) >= 2) this.lift(2.5);
    return id;
  }
  /** Loads the voice bank's files ahead (at kick-off): the first lines are not lost to decoding. */
  warmVoices() { if (this.ac()) void this.talk.warm(); }

  // ------------------------------------------------------------------------------ the crowd
  /** The touchline: « oooh » (a save, the post), applause, or a goal's roar (kept for the match code: `react` says more). */
  crowd(kind: 'ooh' | 'goal' | 'clap') {
    this.count(kind);
    this.reactInner(kind === 'ooh' ? 'post' : kind === 'clap' ? 'save' : 'goal', kind);
  }
  /** The crowd's reaction to a moment, as loud as it matters: a goal erupts (with a sabar flourish and shouts), a petit pont makes them laugh, `win` is the final cheer. */
  react(kind: ReactKind) { this.count(`react:${kind}`); this.reactInner(kind, null); }
  private reactInner(kind: ReactKind, legacy: 'ooh' | 'goal' | 'clap' | null) {
    const c = this.ac(); if (!c) return;
    const now = c.currentTime, big = kind === 'goal' || kind === 'win' || kind === 'lose';
    if (now - (this.lastReact.get(kind) ?? -9) < 1.2) return;                       // the same moment told twice (crowd() then react())
    if (!big && now < this.bigUntil) return;                                          // a dribble does not cut into a goal's roar
    this.lastReact.set(kind, now);
    const R = REACTIONS[kind], scale = 0.75 + 0.25 * this.excite;
    if (big) this.bigUntil = now + 3;
    this.lift(big ? 6 : 2);
    const played = this.clip(c, R.clip, this.sfx, 0.55 * R.gain * (big ? 1 : scale), { rate: this.vary(0.025) });
    if (kind === 'goal' || kind === 'win') {
      this.lastGoalAt = now;
      if (!this.clip(c, 'sabar-flourish', this.sfx, 0.4, { at: kind === 'goal' ? 0.55 : 0.9 }) && played) this.synthSabar(0.55);
      this.shout('goal', undefined, 0.2, true);
      this.shout('goal', undefined, 1.3 + Math.random() * 0.4, true);
      if (kind === 'goal' && Math.random() < 0.6) this.shout('nice', undefined, 2.4 + Math.random() * 0.6, true);
    }
    if (!played) this.synthCrowd(legacy ?? (kind === 'goal' || kind === 'win' ? 'goal' : kind === 'save' || kind === 'dribble' || kind === 'tackle' ? 'clap' : 'ooh'));
  }
  /**
   * The teams come out (src/game/campEntrance.ts): `warm` — the drums' file is decoded while they wait inside; `out` — the sabar strikes up and
   * the ground rises to them.
   */
  entrance(stage: 'warm' | 'out') {
    this.count(`entrance:${stage}`);
    const c = this.ac(); if (!c) return;
    if (stage === 'warm') { this.bank.clip(c, 'sabar-groove'); return; }
    if (!this.clip(c, 'sabar-groove', this.sfx, 0.55)) this.synthSabar(0.5);
    this.clip(c, 'sabar-flourish', this.sfx, 0.4, { at: 0.25 });
    this.crowd('goal');
  }
  /** How dangerous the moment is, 0..1 (the ball near a goal): the murmur swells with it. Call it as often as wanted. */
  excitement(x: number) { this.excite = Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0)); this.tick(); }
  /** The murmur of the people round the pitch while a match is played. */
  murmur(on: boolean) { this.murmuring = on; this.tick(); }
  /** For `s` seconds the beds (neighbourhood, murmur) fall back, e.g. under a menu or a replay; 0 lifts them again. */
  duck(s: number) {
    const c = this.bus?.ctx; const now = c?.currentTime ?? 0;
    this.duckUntil = s > 0 ? now + s : 0;
    if (c && this.beds) { this.beds.gain.cancelScheduledValues(now); this.beds.gain.setTargetAtTime(s > 0 ? 0.3 : 1, now, 0.25); }
  }
  /** The swell after a moment: the beds dip a little under the reaction, then come back. */
  private lift(sec: number) {
    const c = this.bus?.ctx; if (!c || !this.beds || c.currentTime < this.duckUntil) return;
    const t = c.currentTime; this.beds.gain.cancelScheduledValues(t); this.beds.gain.setTargetAtTime(0.7, t, 0.1); this.beds.gain.setTargetAtTime(1, t + sec * 0.6, sec * 0.25);
  }

  // ------------------------------------------------------------------------------ the neighbourhood
  /** The pitch's neighbourhood under everything (null: silence it): its own bed, its one-shots every 8-25 s, now and then a sabar down the street. */
  ambience(hub: CampHub | null) {
    if (hub === this.hub) return;
    this.count(`amb:${hub ?? 'off'}`);
    const old = this.hubBed; this.hubBed = null;
    if (old) { this.stopBed(old); const f = this.bank.manifest?.beds[old.id]?.file; if (f) setTimeout(() => this.bank.drop(f), 4000); }
    this.hub = hub;
    const c = this.bus?.ctx;
    this.nextExtra = (c?.currentTime ?? 0) + 3 + Math.random() * 6;
    this.nextGroove = (c?.currentTime ?? 0) + 40 + Math.random() * 60;
    this.tick();
  }
  /** Runs the beds and the one-shots (a few times a second at most; called from steps(), murmur(), excitement(), ambience()). */
  private tick() {
    const c = this.hub || this.murmuring || this.calm || this.synthBed ? this.ac() : null;
    if (!c || !this.beds) { if (!this.murmuring && this.synthBed) this.stopSynthBed(); return; }
    const now = c.currentTime;
    if (now - this.lastTick < 0.25) return;
    this.lastTick = now;
    if (this.nextExtra < now - 30) this.nextExtra = now + 3 + Math.random() * 6;     // (asked before the context existed, or long ago)
    if (this.nextGroove < now - 30) this.nextGroove = now + 40 + Math.random() * 60;
    // the neighbourhood
    if (this.hub) { this.hubBed ??= this.newBed(c, `bed-${this.hub}`, 0.75); this.runBed(c, this.hubBed, now); }
    // the touchline: a calm murmur, and over it the excited one as the ball nears a goal
    if (this.murmuring) {
      const gone = this.bank.gone('crowd-calm');
      if (gone) { this.startSynthBed(c); if (this.synthBed) this.synthBed.g.gain.setTargetAtTime(0.035 * (1 + this.excite), now, 0.6); }
      else {
        this.calm ??= this.newBed(c, 'crowd-calm', 0); this.tense ??= this.newBed(c, 'crowd-tense', 0);
        this.runBed(c, this.calm, now); this.runBed(c, this.tense, now);
        this.calm.out.gain.setTargetAtTime(0.5 * (1 + 0.25 * this.excite), now, 0.8);
        this.tense.out.gain.setTargetAtTime(0.55 * this.excite ** 1.4, now, 0.6);
      }
    } else {
      if (this.calm) { this.stopBed(this.calm); this.calm = null; }
      if (this.tense) { this.stopBed(this.tense); this.tense = null; }
      this.stopSynthBed();
    }
    if (!this.hub) return;
    // a horn, a kid, a moto, a gull… somewhere around, every 8-25 s
    if (now >= this.nextExtra) {
      const groups = this.bank.manifest?.hubs[this.hub] ?? DEFAULT_EXTRAS[this.hub], g = groups[Math.floor(Math.random() * groups.length)];
      if (g) this.clip(c, g, this.beds, 0.18 + 0.22 * Math.random(), { rate: this.vary(0.05), pan: (Math.random() * 2 - 1) * 0.85 });
      this.nextExtra = now + nextExtraDelay();
    }
    // now and then, a neighbour's sabar down the street (not over a goal's flourish)
    if (now >= this.nextGroove - 3) this.bank.clip(c, 'sabar-groove');                 // decoded only when about to play
    if (now >= this.nextGroove) {
      if (now - this.lastGoalAt > 20 && this.clip(c, 'sabar-groove', this.beds, 0.3 + 0.15 * Math.random(), { pan: (Math.random() * 2 - 1) * 0.6 })) this.nextGroove = now + 70 + Math.random() * 90;
      else this.nextGroove = now + 15;
    }
  }
  private newBed(c: AudioContext, id: string, level: number): Bed {
    const out = c.createGain(); out.gain.value = level; out.connect(this.beds!);
    return { id, out, nextAt: 0, live: [] };
  }
  /** Keeps a bed going: when the stretch playing nears its end, the next starts at a random place of the file, fading in as the other fades out. */
  private runBed(c: AudioContext, b: Bed, now: number) {
    if (now + 0.5 < b.nextAt) return;
    const k = this.bank.bed(c, b.id); if (!k) return;
    const len = k.buf.duration, xf = Math.max(2, k.xfade), rate = this.vary(0.025);
    const dur = Math.min(len - 0.1, 16 + Math.random() * 14), off = Math.random() * Math.max(0, len - dur - 0.05);
    const t = Math.max(now + 0.05, b.nextAt), real = dur / rate;
    try {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = k.buf; s.playbackRate.value = rate;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + xf); g.gain.setValueAtTime(1, t + real - xf); g.gain.linearRampToValueAtTime(0, t + real);
      s.connect(g); g.connect(b.out); s.start(t, off, dur);
      const item = { src: s, g }; b.live.push(item);
      s.onended = () => { const i = b.live.indexOf(item); if (i >= 0) b.live.splice(i, 1); try { g.disconnect(); } catch { /* gone */ } };
      b.nextAt = t + real - xf;
    } catch { b.nextAt = now + 5; }
  }
  private stopBed(b: Bed) {
    const c = this.bus?.ctx; if (!c) return;
    const t = c.currentTime;
    b.out.gain.cancelScheduledValues(t); b.out.gain.setValueAtTime(b.out.gain.value, t); b.out.gain.setTargetAtTime(0, t, 0.6);
    for (const { src } of b.live) { try { src.stop(t + 3); } catch { /* stopped */ } }
    setTimeout(() => { try { b.out.disconnect(); } catch { /* gone */ } }, 3500);
  }
  private startSynthBed(c: AudioContext) {
    if (this.synthBed || !this.noise || !this.beds) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 480; f.Q.value = 0.5;
    g.gain.value = 0.0001; g.gain.setTargetAtTime(0.035, c.currentTime, 0.8);
    s.connect(f); f.connect(g); g.connect(this.beds); s.start();
    this.synthBed = { g, src: s };
  }
  private stopSynthBed() {
    const c = this.bus?.ctx; if (!this.synthBed || !c) return;
    const b = this.synthBed; this.synthBed = null;
    b.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.3); try { b.src.stop(c.currentTime + 1.2); } catch { /* stopped */ }
  }

  /** Stops every sound of the match and lets the files go (the page's audio context stays: it is shared). */
  dispose() {
    this.murmuring = false; this.hub = null;
    for (const b of [this.hubBed, this.calm, this.tense]) if (b) this.stopBed(b);
    this.hubBed = this.calm = this.tense = null;
    this.stopSynthBed(); this.talk.release();
    this.unlockOff?.(); this.unlockOff = null;
    const parts = [this.sfx, this.beds, this.voices, this.bus?.gain];
    if (this.bus) setTimeout(() => { for (const p of parts) { try { p?.disconnect(); } catch { /* gone */ } } }, 3500);
    this.bus = null; this.sfx = this.beds = this.voices = null; this.noise = null;
    this.bank = new CampBank(); this.started = false;
  }
  /** What the sound is doing (the debug panel). */
  info() { return { hub: this.hub, surface: this.ground, murmur: this.murmuring, excite: this.excite, bank: this.bank.info(), running: this.bus?.ctx.state ?? 'none' }; }
}
