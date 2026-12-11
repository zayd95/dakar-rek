import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { CALL_GAP, CallPicker, CampSound, DEFAULT_LINES, REACTIONS, nextExtraDelay, stepRate, type CampManifest } from '../src/game/campSound';

const DIR = 'public/assets/audio/camp';
const read = (f: string) => fs.readFileSync(`${DIR}/${f}`);

describe('Grand Camp sound: the rules', () => {
  it('a shout never follows another within 0.9 s, and never repeats the line just said', () => {
    let k = 0; const seq = [0, 0, 0.99, 0.5, 0, 0.7];
    const p = new CallPicker(() => seq[k++ % seq.length]);
    const lines = ['a', 'b', 'c'];
    const first = p.pick(lines, 10);
    expect(first).not.toBeNull();
    expect(p.pick(lines, 10 + CALL_GAP - 0.01)).toBeNull();
    let last = first;
    for (let t = 11; t < 30; t += 1) { const l = p.pick(lines, t); expect(l).not.toBeNull(); expect(l).not.toBe(last); last = l; }
    expect(p.pick(['only'], 40)).toBe('only');
    expect(p.pick(['only'], 41)).toBe('only');                                       // a kind with one line may repeat it
    expect(p.pick([], 50)).toBeNull();
  });
  it('a goal\'s celebration may shout over the gap', () => {
    const p = new CallPicker(() => 0);
    expect(p.pick(['a', 'b'], 1)).toBe('a');
    expect(p.pick(['a', 'b'], 1.2, true)).toBe('b');
  });
  it('steps follow the speed: none standing, faster when running, capped', () => {
    expect(stepRate(0)).toBe(0); expect(stepRate(0.4)).toBe(0);
    expect(stepRate(1.5)).toBeGreaterThan(1.5); expect(stepRate(1.5)).toBeLessThan(2.5);
    expect(stepRate(7)).toBeGreaterThan(stepRate(3));
    expect(stepRate(20)).toBeLessThanOrEqual(4.2);
  });
  it('the neighbourhood\'s one-shots come every 8 to 25 s', () => {
    expect(nextExtraDelay(() => 0)).toBe(8); expect(nextExtraDelay(() => 0.999)).toBeLessThan(25.01);
  });
  it('without a page (tests, server) every method is silent and safe, and the sounds asked for are counted', () => {
    const s = new CampSound();
    s.surface('concrete'); s.ambience('pikine'); s.murmur(true); s.excitement(0.8);
    for (let i = 0; i < 5; i++) s.steps(6, 3);
    s.kick(0.1); s.kick(0.9); s.tackle(); s.post(); s.net(); s.whistle(3); s.crowd('goal'); s.crowd('ooh'); s.crowd('clap');
    s.call('pass'); s.call('goal', 2); s.react('nutmeg'); s.react('goal'); s.duck(2); s.ambience(null); s.murmur(false); s.dispose();
    expect(s.played).toMatchObject({ tap: 1, kick: 1, tackle: 1, post: 1, net: 1, whistle: 1, goal: 1, ooh: 1, clap: 1, 'call:pass': 1, 'call:goal': 1, 'react:nutmeg': 1, 'react:goal': 1 });
  });
});

describe('Grand Camp sound: the authored files', () => {
  const m = JSON.parse(new TextDecoder().decode(read('manifest.json'))) as CampManifest & { files: Record<string, { source: string; licence: string; what: string }> };
  it('every file of the manifest exists, is documented, and all together stay small', () => {
    let total = 0;
    for (const [f, d] of Object.entries(m.files)) { total += read(f).length; expect(d.source && d.licence && d.what).toBeTruthy(); }
    for (const [, [f]] of Object.entries(m.clips)) expect(m.files[f]).toBeTruthy();
    for (const b of Object.values(m.beds)) expect(m.files[b.file]).toBeTruthy();
    expect(total).toBeLessThan(3.2 * 1024 * 1024);
  });
  it('has what the game asks for: each pitch\'s bed and one-shots, the crowd, each reaction, each kind of shout in three voices, each surface\'s steps', () => {
    for (const hub of ['pikine', 'plateau', 'corniche', 'mermoz', 'almadies']) {
      expect(m.beds[`bed-${hub}`] ?? m.beds[hub]).toBeTruthy();
      for (const g of m.hubs[hub]) expect(Object.keys(m.clips).some(k => k.replace(/-\d+$/, '') === g)).toBe(true);
    }
    expect(m.beds['crowd-calm'] && m.beds['crowd-tense']).toBeTruthy();
    for (const r of Object.values(REACTIONS)) expect(m.clips[r.clip]).toBeTruthy();
    for (const [kind, ids] of Object.entries(DEFAULT_LINES)) for (const id of ids) { expect(m.lines[id]?.kind).toBe(kind); for (let v = 0; v < 3; v++) expect(m.clips[`call-${id}-v${v}`]).toBeTruthy(); }
    for (const s of ['sand', 'concrete', 'turf']) { expect(m.clips[`step-${s}-0`]).toBeTruthy(); expect(m.clips[`scuff-${s}-0`]).toBeTruthy(); }
    for (const k of ['tap-0', 'pass-0', 'shot-0', 'tackle-0', 'post-0', 'net-0', 'whistle-short-0', 'whistle-long-0', 'sabar-flourish-0', 'sabar-groove']) expect(m.clips[k]).toBeTruthy();
  });
});
