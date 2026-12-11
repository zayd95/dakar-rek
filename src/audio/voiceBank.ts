/**
 * Voice lines for any part of the game: a bank of short clips built OFFLINE (scripts/audio/voices/build-voices.mjs, the manifest beside the
 * files), played when the game says something happened. No speech is generated while playing — only decoded clips.
 *
 * - A bank is a folder: `manifest.json` (each line's cue, role, text, file, start, length) and one compressed file per voice (role), loaded
 *   when first needed (`warm` loads them ahead; a match warms its own bank at kick-off).
 * - `say(cue)`: one line answering that cue, picked among the cue's lines — never the one just heard, never a voice already speaking, never
 *   the same cue again within its cooldown. Lines have a priority: a big moment (a goal) cuts in over a small one; a small one waits its turn
 *   or is dropped (a voice that comes late is worse than none).
 * - The sound goes to the node it is given (the caller's own mix: its bus, its ducking).
 *
 * Grand Camp is the first user (src/game/campSound.ts); the city, the arena, the phone can each have their own bank and use the same class.
 */
export interface VoiceLine { cue: string; role: string; lang?: string; text: string; meaning?: string; emotion?: string; intensity?: number; file: string; start: number; dur: number; source?: string; review?: boolean }
export interface VoiceManifest { bank: string; roles?: Record<string, unknown>; files: Record<string, { role: string; bytes?: number }>; lines: Record<string, VoiceLine> }
export interface SayOptions {
  /** Only these voices (roles). */
  roles?: readonly string[];
  /** 0 a remark … 3 a big moment: a higher one may cut in over a lower one playing. */
  priority?: number;
  /** Seconds before this cue may be said again (default: VOICE.cooldown). */
  cooldown?: number;
  /** How likely it is said at all (0…1): a crowd's remark does not come every time. */
  chance?: number;
  /** Gain (default 1), stereo position (−1…1), delay (s). */
  gain?: number; pan?: number; delay?: number;
}
export const VOICE = { cooldown: 4, maxVoices: 2, recent: 4 } as const;
/** A line rendered by the placeholder voice (espeak-ng: for timing and mixing only, never heard by players unless asked for). */
export const isPlaceholder = (l: VoiceLine) => (l.source ?? '').startsWith('placeholder');

type Playing = { line: string; role: string; prio: number; src: AudioBufferSourceNode; until: number };

export class VoiceBank {
  manifest: VoiceManifest | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer | null>>();
  private byCue = new Map<string, string[]>();
  private lastCue = new Map<string, number>();
  private recent: string[] = [];
  private playing: Playing[] = [];
  private loading: Promise<boolean> | null = null;
  /** Counts for the checks and the debug panel: said, dropped (busy, cooldown, not loaded), by cue. */
  readonly stats = { said: 0, dropped: 0, byCue: {} as Record<string, number> };

  /** `base`: the bank's folder URL (ends with « / »); `ctx`: the AudioContext when there is one (null before the first touch); `out`: where it plays. */
  /** `placeholders`: also play the placeholder lines (a developer's check of timing and mix: `?voices=placeholder`); by default they are left out, so a bank of placeholders stays silent. */
  constructor(private base: string, private ctx: () => AudioContext | null, private out: () => AudioNode | null, private o: { placeholders?: boolean; fetch?: typeof fetch } = {}) {}
  private fetchImpl(url: string) { return (this.o.fetch ?? fetch)(url); }

  /** Reads the manifest (once). */
  load(): Promise<boolean> {
    return this.loading ??= (async () => {
      try {
        const r = await this.fetchImpl(`${this.base}manifest.json`);
        if (!r.ok) return false;
        this.manifest = await r.json() as VoiceManifest;
        this.byCue.clear();
        for (const [id, l] of Object.entries(this.manifest.lines)) { if (isPlaceholder(l) && !this.o.placeholders) continue; const a = this.byCue.get(l.cue) ?? []; a.push(id); this.byCue.set(l.cue, a); }
        return true;
      } catch { return false; }
    })();
  }
  /** The cues this bank answers. */
  cues(): string[] { return [...this.byCue.keys()]; }
  /** Loads and decodes the voices' files ahead (all of them, or these roles'). */
  async warm(roles?: readonly string[]) {
    if (!(await this.load()) || !this.manifest) return;
    const m = this.manifest, used = new Set([...this.byCue.values()].flat().map(id => m.lines[id].file));   // (a file of placeholders only is not fetched)
    const files = Object.entries(m.files).filter(([name, f]) => used.has(name) && (!roles || roles.includes(f.role))).map(([name]) => name);
    await Promise.all(files.map(f => this.buffer(f)));
  }
  private buffer(file: string): Promise<AudioBuffer | null> {
    const have = this.buffers.get(file); if (have) return Promise.resolve(have);
    const ctx = this.ctx(); if (!ctx) return Promise.resolve(null);
    let p = this.pending.get(file);
    if (!p) {
      p = (async () => {
        try {
          const r = await this.fetchImpl(`${this.base}${file}`); if (!r.ok) return null;
          const b = await ctx.decodeAudioData(await r.arrayBuffer());
          this.buffers.set(file, b); return b;
        } catch { return null; } finally { this.pending.delete(file); }
      })();
      this.pending.set(file, p);
    }
    return p;
  }

  /** Which line `say` would pick now for `cue` (null: none fits) — no sound; the picking alone (tests, the debug panel). */
  pick(cue: string, o: SayOptions = {}, now = this.ctx()?.currentTime ?? 0): string | null {
    const m = this.manifest; if (!m) return null;
    const ids = (this.byCue.get(cue) ?? []).filter(id => !o.roles || o.roles.includes(m.lines[id].role));
    if (!ids.length) return null;
    const prio = o.priority ?? 1;
    this.playing = this.playing.filter(p => p.until > now);
    const busy = new Set(this.playing.map(p => p.role));
    // a voice already speaking does not start another line; a full mix takes a new line only if it matters more than one playing
    let free = ids.filter(id => !busy.has(m.lines[id].role));
    if (!free.length) return null;
    if (this.playing.length >= VOICE.maxVoices && !this.playing.some(p => p.prio < prio)) return null;
    // not one heard lately; when a cue has fewer lines than that memory, at least not the last one heard of them
    const fresh = free.filter(id => !this.recent.includes(id));
    if (fresh.length) free = fresh;
    else if (free.length > 1) { const last = [...this.recent].reverse().find(id => free.includes(id)); free = free.filter(id => id !== last); }
    return free[Math.floor(Math.random() * free.length)];
  }

  /** Says a line for `cue` (see the class). Returns the line's id, or null when nothing was said. */
  say(cue: string, o: SayOptions = {}): string | null {
    const ctx = this.ctx(), out = this.out(), m = this.manifest;
    const drop = () => { this.stats.dropped++; return null; };
    if (!ctx || !out || !m) { if (!m) void this.load(); return drop(); }
    if (o.chance !== undefined && Math.random() >= o.chance) return null;
    const now = ctx.currentTime, cd = o.cooldown ?? VOICE.cooldown;
    if (now - (this.lastCue.get(cue) ?? -1e9) < cd) return drop();
    const id = this.pick(cue, o, now); if (!id) return drop();
    const line = m.lines[id], buf = this.buffers.get(line.file), prio = o.priority ?? 1;
    if (!buf) { void this.buffer(line.file); return drop(); }                 // (not decoded yet: this time it stays silent, the next one plays)
    // room for a big moment: the least important line playing gives way
    if (this.playing.length >= VOICE.maxVoices) {
      const low = this.playing.reduce((a, b) => (b.prio < a.prio ? b : a));
      if (low.prio < prio) { try { low.src.stop(now + 0.05); } catch { /* ended */ } this.playing = this.playing.filter(p => p !== low); }
    }
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = o.gain ?? 1;
    let node: AudioNode = g;
    if (o.pan && typeof ctx.createStereoPanner === 'function') { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(pn); node = pn; }
    src.connect(g); node.connect(out);
    const at = now + (o.delay ?? 0);
    src.start(at, line.start, line.dur);
    this.playing.push({ line: id, role: line.role, prio, src, until: at + line.dur });
    this.lastCue.set(cue, now);
    this.recent.push(id); if (this.recent.length > VOICE.recent) this.recent.shift();
    this.stats.said++; this.stats.byCue[cue] = (this.stats.byCue[cue] ?? 0) + 1;
    return id;
  }
  /** Is a voice speaking now. */
  speaking(): boolean { const now = this.ctx()?.currentTime ?? 0; return this.playing.some(p => p.until > now); }
  /** Lets go of the decoded audio (a match over: the memory back). */
  release() { this.buffers.clear(); this.pending.clear(); for (const p of this.playing) { try { p.src.stop(); } catch { /* ended */ } } this.playing = []; }
}
