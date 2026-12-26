/**
 * The sound library of Dakar Rek's mini games: recordings, layered and cut into takes, played by name.
 *
 *   const lib = new SoundLibrary(url => fetch(url).then(r => r.arrayBuffer()));
 *   lib.add(lambPack);                    // an index (json) and its one mp3
 *   useCues(lib);                         // src/minigames/cues.ts: every cue('lamb.…') now finds its recording
 *   lib.prepare(ac);                      // behind the poster; before it is ready `play` answers false and the made-up sound plays
 *
 * What it takes care of: never the same take twice running, a little pitch and level by chance, strength (a soft blow is quieter AND duller), left and right, distance, five groups with
 * their own level, the drums and the crowd stepping back for a big moment, never more than `VOICES` sounds at once (the least important gives way), and a phone's rules
 * (unlock.ts). Nothing is built during play but one AudioBufferSourceNode a sound: the channels are made once and reused.
 */
import { MIX, GROUPS, LEAVE, ALIAS, type Group, type Rule } from './mix';

export interface CueOpts { k?: number; pan?: number; at?: number; me?: boolean; low?: number; /** Metres away; 0 is in your hands. */ dist?: number }
/** What scripts write: the takes of each event, [start s, length s] in the pack's one file. `mark`: where the file's sync click stands. */
export interface Pack { file: string; sec: number; mark: number; events: Record<string, readonly (readonly [number, number])[]>; /** Loops: [start s, period s]; what follows the period in the file is its own beginning again. */ loops?: Record<string, readonly [number, number]> }
interface Out { ac: AudioContext; out: AudioNode }
/** A loop that runs: a level 0–1, a speed, left and right. Say `to(0)` rather than stop what comes back within seconds. */
export interface Loop { to(v: number, over?: number): void; rate(r: number, over?: number): void; pan(p: number): void; stop(over?: number): void }
interface Channel { g: GainNode; lp: BiquadFilterNode; pan: StereoPannerNode | null; src: AudioBufferSourceNode | null; end: number; prio: number; id: string; to: Group | null }

const VOICES = 22, RATE = 32000;
const db = (x: number) => 10 ** (x / 20);

export class SoundLibrary {
  private packs: { pack: Pack; buf: AudioBuffer | null; shift: number; wait: Promise<void> | null }[] = [];
  private where = new Map<string, { p: number; takes: readonly (readonly [number, number])[] }>();
  private rounds = new Map<string, { p: number; at: number; len: number }>();
  private last = new Map<string, number>(); private lastAt = new Map<string, number>();
  private found = new Map<string, string | null>();
  private o: Out | null = null; private ch: Channel[] = []; private groups = {} as Record<Group, GainNode>; private duckers = {} as Record<Group, GainNode>;
  private env: Partial<Record<Group, { t: number; v: number; to: number; hold: number; back: number }>> = {};
  private vol = 1; private off = false;
  constructor(private readonly get: (file: string) => Promise<ArrayBuffer>, private readonly rnd: () => number = Math.random) {}

  add(pack: Pack) { const p = this.packs.push({ pack, buf: null, shift: 0, wait: null }) - 1; for (const id in pack.events) this.where.set(id, { p, takes: pack.events[id] }); for (const id in pack.loops) this.rounds.set(id, { p, at: pack.loops[id][0], len: pack.loops[id][1] }); this.found.clear(); }
  /** Fetches and decodes what is not there yet. Decoding is the browser's own work, off the game's thread; at 32 kHz a pack holds a third less memory. */
  prepare(ac: AudioContext): Promise<void> {
    return Promise.all(this.packs.map(q => (q.wait ??= (async () => {
      try {
        const bytes = await this.get(q.pack.file); let dec: BaseAudioContext = ac;
        try { dec = new OfflineAudioContext(1, 1, RATE); } catch { /* an old Safari: the page's own rate */ }
        const b = await dec.decodeAudioData(bytes);
        // an mp3 decoder may leave a few milliseconds at the head: the click at `mark` says how many
        const d = b.getChannelData(0), n = Math.min(d.length, Math.floor(b.sampleRate * (q.pack.mark + 0.12))); let m = 0, at = 0; for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > m) { m = a; at = i; } }
        q.shift = m > 0.2 ? at / b.sampleRate - q.pack.mark : 0; q.buf = b;
      } catch { q.wait = null; }
    })()))).then(() => undefined);
  }
  get ready() { return this.packs.every(q => q.buf); }
  has(id: string) { return this.name(id, true) !== null; }
  /** An event's takes; `lamb.throw.voice.croc` finds `lamb.throw.voice`, a voice finds its man (`@me`, `@him`). */
  private name(id: string, me: boolean): string | null {
    const key = me ? id : `${id}!`; const f = this.found.get(key); if (f !== undefined) return f;
    const id0 = ALIAS[id] ?? id; let n: string | null = LEAVE.some(l => id === l || id.startsWith(l + '.')) ? null : id0; const who = me ? '@me' : '@him';
    while (n) { if (this.where.has(n + who)) { n += who; break; } if (this.where.has(n)) break; const c: number = n.lastIndexOf('.'); n = c > 0 ? n.slice(0, c) : null; }
    this.found.set(key, n); return n;
  }

  private wire(o: Out) {
    if (this.o?.ac === o.ac && this.o.out === o.out) return;
    this.o = o; this.ch = []; this.env = {};
    for (const g of Object.keys(GROUPS) as Group[]) { const a = o.ac.createGain(), d = o.ac.createGain(); a.gain.value = this.off ? 0 : db(GROUPS[g]) * this.vol; a.connect(d).connect(o.out); this.groups[g] = a; this.duckers[g] = d; }
    for (let i = 0; i < VOICES; i++) {
      const g = o.ac.createGain(), lp = o.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4; const pan = o.ac.createStereoPanner ? o.ac.createStereoPanner() : null;
      lp.connect(g); if (pan) g.connect(pan); this.ch.push({ g, lp, pan, src: null, end: 0, prio: 0, id: '', to: null });
    }
  }
  /**
   * Starts a loop, silent; null when the pack is not there. The ride's engine, wind and tyres live here: start them once at the start line, then only `to` and `rate`, which cost nothing.
   */
  loop(id: string, o: Out, into?: AudioNode): Loop | null {
    const w = this.rounds.get(ALIAS[id] ?? id), q = w && this.packs[w.p]; if (!w || !q?.buf) { if (w) void this.prepare(o.ac); return null; } this.wire(o); const { ac } = o, r = rule(id);
    const s = ac.createBufferSource(), g = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null, at = w.at + q.shift, top = db(r.gain); let live = true;
    s.buffer = q.buf; s.loop = true; s.loopStart = at; s.loopEnd = at + w.len; g.gain.value = 0; s.connect(g); if (pan) g.connect(pan); (pan ?? g).connect(into ?? this.groups[r.group]); s.start(0, at + this.rnd() * w.len);
    return {
      to(v, over = 0.08) { if (live) g.gain.setTargetAtTime(v * top, ac.currentTime, over / 3); }, rate(x, over = 0.06) { if (live) s.playbackRate.setTargetAtTime(x, ac.currentTime, over / 3); },
      pan(p) { if (live && pan) pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, p * 0.7)), ac.currentTime, 0.03); },
      stop(over = 0.2) { if (!live) return; live = false; g.gain.setTargetAtTime(0, ac.currentTime, over / 3); s.stop(ac.currentTime + over * 2); s.onended = () => { (pan ?? g).disconnect(); }; },
    };
  }
  /** A group's input, for a loop the game plays itself (drums to `music`, the stands to `crowd`): it then steps back with the rest. */
  group(g: Group, o: Out): AudioNode { this.wire(o); return this.groups[g]; }
  setVolume(v: number) { this.vol = v; this.level(); }
  setMuted(m: boolean) { this.off = m; this.level(); }
  private level() { const o = this.o; if (o) for (const g of Object.keys(GROUPS) as Group[]) this.groups[g].gain.setTargetAtTime(this.off ? 0 : db(GROUPS[g]) * this.vol, o.ac.currentTime, 0.03); }

  play(id: string, c: CueOpts, o: Out): boolean {
    const strong = rule(id).strong; if (strong && (c.k ?? 1) >= strong[0]) id = strong[1];
    const n = this.name(id, c.me ?? true); if (!n) return false;
    const w = this.where.get(n)!, q = this.packs[w.p]; if (!q.buf) { void this.prepare(o.ac); return false; }
    this.wire(o); const r = rule(id), t0 = o.ac.currentTime + (c.at ?? 0);
    if (o.ac.state !== 'running') return true;                                     // the phone holds the sound: it would all come out at once later
    if (r.gap && t0 - (this.lastAt.get(n) ?? -9) < r.gap) return true; this.lastAt.set(n, t0);
    this.sound(n, w.takes, q, r, c, t0);
    if (r.then) for (const f of r.then) { const m = this.name(f.id, c.me ?? true), v = m && this.where.get(m); if (v && this.packs[v.p].buf && this.rnd() < (f.odds ?? 1)) this.sound(m, v.takes, this.packs[v.p], rule(f.id), { ...c, k: (c.k ?? 1) * (f.k ?? 1) }, t0 + f.at); }
    if (r.duck) for (const g in r.duck) { if ((c.k ?? 1) >= (r.duckFrom ?? 0)) { const [to, hold, back] = r.duck[g as Group]!; this.step(g as Group, db(to), t0, hold, back); } }
    return true;
  }
  /**
   * A group steps back to `to`, waits, comes back. The curve is kept here as well as in the audio graph, so a second one starts from where the first really is: browsers disagree on what
   * is left of a curve that is cancelled half way. Straight lines only.
   */
  private step(g: Group, to: number, t: number, hold: number, back: number) {
    const e = this.env[g], p = this.duckers[g].gain, A = 0.015; let v = 1;
    if (e) { const d = t - e.t; v = d < A ? e.v + ((e.to - e.v) * Math.max(0, d)) / A : d < A + e.hold ? e.to : Math.min(1, e.to + ((1 - e.to) * (d - A - e.hold)) / e.back); if (v < to) return; }
    this.env[g] = { t, v, to, hold, back }; p.cancelScheduledValues(t); p.setValueAtTime(v, t); p.linearRampToValueAtTime(to, t + A); p.setValueAtTime(to, t + A + hold); p.linearRampToValueAtTime(1, t + A + hold + back);
  }
  private sound(n: string, takes: readonly (readonly [number, number])[], q: { buf: AudioBuffer | null; shift: number }, r: Rule, c: CueOpts, t: number) {
    const ac = this.o!.ac, now = ac.currentTime, k = Math.max(0, Math.min(1, c.k ?? 1)), dist = c.dist ?? 0;
    // a take, never the last one again
    const was = this.last.get(n) ?? -1; let i = Math.floor(this.rnd() * (takes.length - (was >= 0 && takes.length > 1 ? 1 : 0))); if (was >= 0 && takes.length > 1 && i >= was) i++; this.last.set(n, i);
    // a channel: a free one, else the least important, if this matters more
    let ch: Channel | null = null, same = 0; for (const x of this.ch) { const free = x.end <= now; if (!free && x.id === n) same++; if (free) { if (!ch || ch.end > now) ch = x; } else if (!ch || (ch.end > now && (x.prio < ch.prio || (x.prio === ch.prio && x.end < ch.end)))) ch = x; }
    if (!ch || (ch.end > now && ch.prio > r.prio) || same >= (r.max ?? 4)) return;
    if (ch.src) { try { ch.src.stop(); ch.src.disconnect(); } catch { /* ended */ } }
    const rate = (c.low ?? 1) ** 0.6 * (1 + (this.rnd() * 2 - 1) * (r.pitch ?? 0.04)), [at, len] = takes[i];
    const s = ac.createBufferSource(); s.buffer = q.buf; s.playbackRate.value = rate; s.connect(ch.lp);
    const near = 1 / (1 + (dist / (r.reach ?? 8)) ** 1.5);
    ch.g.gain.cancelScheduledValues(0); ch.g.gain.value = db(r.gain - (r.span ?? 14) * (1 - k) + (this.rnd() * 2 - 1) * (r.level ?? 1)) * near;
    ch.lp.frequency.value = Math.min(15500, (r.dull ? r.dull + (15500 - r.dull) * k * k : 15500) * near ** 0.7);
    if (ch.to !== r.group) { const e = ch.pan ?? ch.g; e.disconnect(); e.connect(this.groups[r.group]); ch.to = r.group; }
    if (ch.pan) ch.pan.pan.value = Math.max(-1, Math.min(1, (c.pan ?? 0) * 0.7));
    s.start(t, Math.max(0, at + q.shift), len); ch.src = s; ch.end = t + len / rate; ch.prio = r.prio; ch.id = n;
  }
  /** Checks: how many are sounding. */
  get sounding() { const o = this.o; return o ? this.ch.filter(c => c.end > o.ac.currentTime).length : 0; }
}
const rules = new Map<string, Rule>();
function rule(id: string): Rule { let r = rules.get(id); if (!r) { let n = id; while (!MIX[n] && n.includes('.')) n = n.slice(0, n.lastIndexOf('.')); if (!MIX[n]) n = ALIAS[id] ?? id; while (!MIX[n] && n.includes('.')) n = n.slice(0, n.lastIndexOf('.')); r = MIX[n] ?? { group: 'fx', gain: -8, prio: 3 }; rules.set(id, r); } return r; }

/**
 * A loop file written as one period and a tail (the arena's): lays the tail under the head, so `loopEnd = period` turns without a gap or a dip. Do it once, when the file is decoded.
 */
export function foldLoop(b: AudioBuffer, period: number): AudioBuffer {
  const n = Math.floor(period * b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = n, j = 0; i < d.length; i++, j++) d[j] += d[i]; } return b;
}
