import { describe, expect, it } from 'vitest';
import { CampMatch } from '../src/multiplayer/campMatch';
import { TRAITS, traitFor } from '../src/multiplayer/campEngine';
import { MatchStory, TRAIT_LABEL, goalStory, penStakes } from '../src/game/campStory';
import { Captions, hasCaption } from '../src/game/campCaptions';
import { CampCommentary } from '../src/game/campVoices';
import { CLIPS, ONE_FOOTED } from '../src/game/footballClips';

describe('a footballer\'s own way', () => {
  it('Grand Camp\'s AI bodies each have one, drawn from the match\'s seed; a person, a keeper and the street have none', () => {
    const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 77, format: 'grand11' }), e = m.sim;
    for (const p of e.players) { if (p.keeper || p.human) expect(p.trait).toBeNull(); else { expect(TRAITS).toContain(p.trait); expect(TRAIT_LABEL[p.trait!]).toBeTruthy(); } }
    expect(new CampMatch([], { seed: 77, format: 'petit5' }).sim.players.every(p => p.trait === null && !p.star)).toBe(true);
    expect(traitFor('striker', 104, 77)).toBe(traitFor('striker', 104, 77));
    const seen = new Set<string>(); for (let s = 1; s < 30; s++) seen.add(traitFor('winger', 104, s * 7919)!);
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });
  it('each side has one best player, and it is not always the same man', () => {
    const who = new Set<number>();
    for (let s = 1; s <= 12; s++) { const e = new CampMatch([], { seed: s * 31, format: 'grand7' }).sim; for (const t of [0, 1]) { const L = e.players.filter(p => p.team === t && p.star); expect(L.length).toBe(1); if (t === 1) who.add(L[0].slot); } }
    expect(who.size).toBeGreaterThanOrEqual(2);
  });
  it('a way is paid for: no attribute leaves its range', () => {
    const e = new CampMatch([], { seed: 5, format: 'grand11' }).sim;
    for (const p of e.players) for (const v of Object.values(p.at)) { expect(v).toBeGreaterThanOrEqual(0.2); expect(v).toBeLessThanOrEqual(1); }
  });
});

describe('what a goal tells', () => {
  it('reads the engine\'s tags: the one thing to say first', () => {
    expect(goalStory('volley,late')).toMatchObject({ tag: 'Reprise de volée', cue: 'goal_volley', big: true });
    expect(goalStory('long:27')).toMatchObject({ tag: 'Frappe de 27 m', cue: 'goal_long', m: 27 });
    expect(goalStory('team:6,tap')).toMatchObject({ cue: 'goal_team', m: 6 });
    expect(goalStory('counter').cue).toBe('goal_counter');
    expect(goalStory('late').cue).toBe('goal_late');
    expect(goalStory(undefined)).toMatchObject({ tag: '', cue: '', big: false });
  });
  it('the engine says how its goals were scored, and they are not all alike', () => {
    const kinds = new Set<string>(); let goals = 0;
    for (const seed of [104, 205, 306]) {
      const m = new CampMatch([], { seed, format: 'grand7', level: 2, hz: 60 }), e = m.sim;
      for (let i = 0; i < 60 * 420 && e.phase !== 'over' && e.phase !== 'shootout'; i++) for (const v of m.step()) if (v.k === 'goal') { goals++; kinds.add(goalStory(v.d).cue); }
    }
    expect(goals).toBeGreaterThan(3);
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  }, 120000);
  it('the commentator has a line for every way, with the scorer\'s name in it', () => {
    const c = new Captions(() => 0.3);
    for (const cue of ['goal_volley', 'goal_long', 'goal_team', 'goal_counter', 'goal_solo', 'goal_tap', 'goal_late', 'comeback', 'star_intro', 'save_big', 'pen_start', 'pen_goal', 'pen_miss', 'pen_save', 'pen_decisive', 'pen_must', 'tactic_press', 'tactic_counter', 'tactic_direct', 'tactic_possession']) expect(hasCaption(cue), cue).toBe(true);
    const t = c.pick('goal_long', { nom: 'Modou', m: 27 })!;
    expect(t).toContain('Modou'); expect(t).toContain('27'); expect(t).not.toMatch(/[{}]/);
    expect(c.pick('goal_long', {})).toBeNull();                                   // (a blank with nothing to put in it: not that line)
    expect(c.pick('nothing_like_it')).toBeNull();
    const a = c.pick('goal', {}), b = c.pick('goal', {}); expect(a).not.toBe(b);    // (never the line just shown)
  });
  it('a volley gets the volley\'s cue from the commentary', () => {
    const k = new CampCommentary(), cues = k.hear({ n: 1, k: 'goal', c: 30, team: 0, who: 5, d: 'volley', sc: [1, 0] }, 0, 30).map(c => c.cue);
    expect(cues).toContain('goal_volley');
  });
});

describe('the match\'s film', () => {
  const g = (team: 0 | 1, clock: number, sc: [number, number], tag = '') => ({ team, who: team ? 'Awa' : 'Modou', clock, own: false, tag, sc });
  it('lists the goals with their minute and their way', () => {
    const s = new MatchStory(); s.goal(g(0, 40, [1, 0], 'Reprise de volée')); s.goal(g(1, 300, [1, 1]));
    expect(s.lines(360, ['A', 'B'])).toEqual(['10\' Modou · reprise de volée (1–0)', '75\' Awa (1–1)']);
  });
  it('gives the result the word it deserves', () => {
    const s = new MatchStory(); s.goal(g(1, 30, [0, 1])); s.goal(g(1, 90, [0, 2])); s.goal(g(0, 200, [1, 2])); s.goal(g(0, 250, [2, 2])); s.goal(g(0, 350, [3, 2]));
    expect(s.headline(0, [3, 2], 360)).toBe('Remontée de légende');
    expect(s.headline(1, [3, 2], 360)).toContain('Revanche');
    const t = new MatchStory(); t.goal(g(1, 350, [0, 1]));
    expect(t.headline(0, [0, 1], 360)).toBe('Crucifié en fin de match. Revanche ?');
    expect(new MatchStory().headline(0, [0, 0], 360, true)).toContain('tirs au but');
  });
  it('a new match starts a new film', () => { const s = new MatchStory(); s.goal(g(0, 40, [3, 1])); s.goal(g(0, 10, [1, 0])); expect(s.goals.length).toBe(1); });
});

describe('a shootout\'s stakes', () => {
  const T = true, F = false;
  it('the kick that wins it', () => {
    expect(penStakes([[T, T, T, T], [T, F, T, F]], 0)).toBe('win');           // 4–2 after four each: the fifth is not needed if this goes in
    expect(penStakes([[T, T, T], [F, F, F]], 0)).toBe('win');
    expect(penStakes([[T, T, T, T, T, F], [T, T, T, T, T]], 1)).toBe('win');   // sudden death: they missed
  });
  it('the kick that must go in', () => {
    expect(penStakes([[T, T, T, T, T], [T, T, T, T]], 1)).toBe('must');
    expect(penStakes([[T, T, T, T, T, T], [T, T, T, T, T]], 1)).toBe('must');
    expect(penStakes([[F, F, F], [T, T, T]], 0)).toBe('must');
  });
  it('nothing rides on the others', () => {
    expect(penStakes([[], []], 0)).toBeNull();
    expect(penStakes([[T, T], [T]], 1)).toBeNull();
    expect(penStakes([[T, T, T, T, T], [T, T, T, T, T]], 0)).toBeNull();
  });
});

describe('the body\'s new moves', () => {
  it('a volley, two more celebrations, two ways of taking a goal against', () => {
    const names = CLIPS.map(c => c.name);
    for (const n of ['Volley', 'CheerArms', 'CheerSabar', 'Dejected', 'DejectedHips']) expect(names).toContain(n);
    expect(ONE_FOOTED.has('Volley')).toBe(true);
    for (const c of CLIPS) { expect(c.keys[0][0]).toBe(0); expect(c.keys[c.keys.length - 1][0]).toBeCloseTo(c.dur, 5); }
  });
});
