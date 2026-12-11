import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { VoiceBank, VOICE, type VoiceManifest } from '../src/audio/voiceBank';
import { CampCommentary } from '../src/game/campVoices';
import type { CampEvent } from '../src/multiplayer/campProtocol';

/** A context good enough for the bank: a clock we move, sources that remember when they start and stop. */
function fakeCtx() {
  const started: { at: number; off: number; dur: number }[] = [];
  const node = () => ({ connect() { /* */ }, gain: { value: 1 }, pan: { value: 0 } });
  const ctx = {
    currentTime: 0,
    decodeAudioData: async () => ({ duration: 30 }),
    createGain: node, createStereoPanner: node,
    createBufferSource() { const s = { ...node(), buffer: null, stopped: false, start(at: number, off: number, dur: number) { started.push({ at, off, dur }); }, stop() { s.stopped = true; } }; return s; },
  };
  return { ctx: ctx as unknown as AudioContext & { currentTime: number }, started };
}
const line = (cue: string, role: string, start: number, source = 'take') => ({ cue, role, text: cue, file: `${role}.mp3`, start, dur: 1.5, source });
const manifest: VoiceManifest = {
  bank: 't', files: { 'reporter.mp3': { role: 'reporter' }, 'yaay.mp3': { role: 'yaay' }, 'gosses.mp3': { role: 'gosses' } },
  lines: {
    g1: line('goal', 'reporter', 0), g2: line('goal', 'reporter', 2), g3: line('goal', 'reporter', 4),
    c1: line('crowd_goal', 'yaay', 0), c2: line('crowd_goal', 'gosses', 0),
    s1: line('save', 'reporter', 6), p1: line('post', 'reporter', 8, 'placeholder:espeak-ng'),
  },
};
const fetchOf = (m: VoiceManifest) => (async () => ({ ok: true, json: async () => m, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch;
async function bank(o: { placeholders?: boolean } = {}) {
  const f = fakeCtx(), out = {} as AudioNode;
  const b = new VoiceBank('/v/', () => f.ctx, () => out, { fetch: fetchOf(manifest), ...o });
  await b.warm();
  return { b, ...f };
}

describe('VoiceBank', () => {
  it('reads the manifest, leaves placeholder lines out unless asked', async () => {
    const { b } = await bank();
    expect(b.cues().sort()).toEqual(['crowd_goal', 'goal', 'save']);
    const { b: dev } = await bank({ placeholders: true });
    expect(dev.cues()).toContain('post');
  });
  it('plays a line from the right place in its file, then keeps the cue quiet for its cooldown', async () => {
    const { b, ctx, started } = await bank();
    const id = b.say('goal', { priority: 3 });
    expect(id).toMatch(/^g/);
    expect(started[0].off).toBe(manifest.lines[id!].start);
    ctx.currentTime = 1; expect(b.say('goal', { priority: 3 })).toBeNull();
    ctx.currentTime = 1 + VOICE.cooldown; expect(b.say('goal', { priority: 3 })).not.toBeNull();
  });
  it('never says the same line twice in a row', async () => {
    const { b, ctx } = await bank();
    let last = '';
    for (let i = 0; i < 30; i++) { ctx.currentTime += 10; const id = b.say('goal', { cooldown: 0 })!; expect(id).not.toBe(last); last = id; }
  });
  it('a voice already speaking does not start another line', async () => {
    const { b, ctx } = await bank();
    expect(b.say('goal', { cooldown: 0 })).not.toBeNull();
    ctx.currentTime = 0.5; expect(b.say('save', { cooldown: 0 })).toBeNull();          // the reporter is still on his goal line
    ctx.currentTime = 2; expect(b.say('save', { cooldown: 0 })).not.toBeNull();
  });
  it('a full mix takes a bigger moment only, which cuts in over the smallest', async () => {
    const { b } = await bank();
    expect(b.say('crowd_goal', { priority: 0, cooldown: 0 })).not.toBeNull();
    expect(b.say('crowd_goal', { priority: 0, cooldown: 0 })).not.toBeNull();             // the other touchline voice
    expect(VOICE.maxVoices).toBe(2);
    expect(b.say('save', { priority: 0, cooldown: 0 })).toBeNull();                       // full, and no more important
    expect(b.say('goal', { priority: 3, cooldown: 0 })).not.toBeNull();
    expect(b.stats.dropped).toBeGreaterThan(0);
  });
  it('stays silent (and does not throw) with no context, no manifest, or a cue it does not have', async () => {
    const b = new VoiceBank('/v/', () => null, () => null, { fetch: (async () => ({ ok: false })) as unknown as typeof fetch });
    expect(b.say('goal')).toBeNull();
    const { b: ok } = await bank();
    expect(ok.say('nothing_like_this')).toBeNull();
  });
});

describe('the Grand Camp voice bank (built offline)', () => {
  const m = JSON.parse(new TextDecoder().decode(readFileSync('public/assets/audio/voices/grandcamp/manifest.json'))) as VoiceManifest;
  const lines = Object.values(m.lines);
  it('has 100–150 lines in several distinct voices, each inside its file', () => {
    expect(lines.length).toBeGreaterThanOrEqual(100); expect(lines.length).toBeLessThanOrEqual(150);
    expect(new Set(lines.map(l => l.role)).size).toBeGreaterThanOrEqual(5);
    for (const l of lines) { expect(m.files[l.file]?.role).toBe(l.role); expect(l.dur).toBeGreaterThan(0.2); expect(l.dur).toBeLessThan(6); }
  });
  it('answers every cue the commentary asks for', () => {
    const cues = new Set(lines.map(l => l.cue));
    const asked = new Set<string>(), talk = new CampCommentary();
    const kinds: CampEvent['k'][] = ['kickoff', 'pass', 'shot', 'goal', 'save', 'post', 'out', 'skill', 'tackle', 'slide', 'steal', 'half', 'full'];
    for (let i = 0; i < 400; i++) {
      const k = kinds[i % kinds.length], d = k === 'out' ? ['goal-kick', 'corner', 'kick-in'][i % 3] : k === 'skill' ? (i % 2 ? 'nutmeg' : 'stepover') : k === 'tackle' || k === 'slide' ? 'won' : undefined;
      for (const c of talk.hear({ n: i, k, c: 0, team: (i % 3 ? 0 : 1) as 0 | 1, who: i % 4, to: (i + 1) % 4, d, own: k === 'goal' && i % 7 === 0 ? true : undefined }, 0, i * 0.5)) asked.add(c.cue);
      for (const ours of [true, false]) for (let j = 0; j < 200; j++) { const c = talk.danger(1, ours); if (c) asked.add(c.cue); }
    }
    expect([...asked].filter(c => !cues.has(c))).toEqual([]);
    expect(asked.size).toBeGreaterThan(25);
  });
});

describe('CampCommentary', () => {
  const ev = (k: CampEvent['k'], o: Partial<CampEvent> = {}): CampEvent => ({ n: 0, k, c: 0, ...o });
  it('calls a goal as the big moment, the crowd after it, and the third goal a hat-trick', () => {
    const t = new CampCommentary();
    const a = t.hear(ev('goal', { team: 0, who: 2, sc: [1, 0] }), 0, 10);
    expect(a[0].priority).toBe(3); expect(a.some(c => c.cue === 'crowd_goal' && (c.delay ?? 0) > 0)).toBe(true);
    expect(t.hear(ev('goal', { team: 1, who: 7, sc: [1, 1] }), 0, 20)[0].cue).toBe('equaliser');
    expect(t.hear(ev('goal', { team: 0, who: 2, sc: [2, 1] }), 0, 30)[0].cue).toBe('take_lead');
    expect(t.hear(ev('goal', { team: 0, who: 2, sc: [3, 1] }), 0, 40)[0].cue).toBe('hat_trick');
  });
  it('a miss is a goal kick soon after a shot; a goal kick alone is nothing', () => {
    const t = new CampCommentary();
    expect(t.hear(ev('out', { d: 'goal-kick' }), 0, 5)).toEqual([]);
    t.hear(ev('shot', { team: 0 }), 0, 10);
    expect(t.hear(ev('out', { d: 'goal-kick' }), 0, 11)[0].cue).toMatch(/^miss_/);
  });
  it('five passes in a row are a passing move; a give-and-go is a one-two', () => {
    const t = new CampCommentary(), cues: string[] = [];
    for (let i = 0; i < 5; i++) cues.push(...t.hear(ev('pass', { team: 0, who: i, to: i + 1 }), null, i).map(c => c.cue));
    expect(cues).toContain('passing_move');
    const u = new CampCommentary(); let saw = false;
    for (let i = 0; i < 40 && !saw; i++) { u.hear(ev('pass', { team: 0, who: 1, to: 2 }), null, 0); saw = u.hear(ev('pass', { team: 0, who: 2, to: 1 }), null, 0).some(c => c.cue === 'one_two'); u.hear(ev('tackle', { d: 'clash' }), null, 0); }
    expect(saw).toBe(true);
  });
  it('full time is told from my side', () => {
    expect(new CampCommentary().hear(ev('full', { sc: [2, 1] }), 0, 0)[0].cue).toBe('full_win');
    expect(new CampCommentary().hear(ev('full', { sc: [2, 1] }), 1, 0)[0].cue).toBe('full_lose');
    expect(new CampCommentary().hear(ev('full', { sc: [1, 1] }), 1, 0)[0].cue).toBe('full_draw');
  });
});
