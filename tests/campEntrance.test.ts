import { describe, expect, it } from 'vitest';
import { ENTRANCE, Entrance, type EntranceInput, type EntrancePlayer } from '../src/game/campEntrance';
import { STADIUMS, TERRACE, entranceFor } from '../src/game/campStadium';
import { ENTRY_PEOPLE, standSlots } from '../src/game/campCrowd';
import { CLIPS } from '../src/game/footballClips';
import { FORMATS, PITCHES } from '../src/multiplayer/campFormats';
import { CampMatch } from '../src/multiplayer/campMatch';
import { CAMP_INTRO_SECONDS } from '../src/multiplayer/campProtocol';

/** The match's own kick-off, as the entrance is given it. */
function input(format: 'grand7' | 'grand11', seed: number, o: Partial<EntranceInput> = {}): EntranceInput {
  const m = new CampMatch([{ sid: 1, team: 0 }], { seed, format }), e = m.sim, P = FORMATS[format].pitch;
  const players: EntrancePlayer[] = e.players.map(p => ({ sid: p.id, team: p.team, keeper: p.keeper, star: p.star, x: p.x, z: p.z, f: p.f }));
  return { seed, mode: 'full', hx: P.hx, hz: P.hz, gate: entranceFor(P, STADIUMS.corniche), players, me: 1, camSide: 1, ...o };
}

describe('where the teams come out', () => {
  it('a full ground has a passage through its stand at the halfway line; a neighbourhood ground, its gate in the corner', () => {
    for (const st of Object.values(STADIUMS)) {
      const t = entranceFor(PITCHES.full, st), g = entranceFor(PITCHES.seven, st);
      expect(t.kind).toBe('tunnel'); expect(t.x).toBe(0); expect(st.sides[t.side < 0 ? 0 : 1]).toBe(true);     // (through a stand that is there)
      expect(t.depth).toBeGreaterThan(11 * ENTRANCE.gap);                                                       // (room for a side's file)
      expect(g.kind).toBe('gate'); expect(Math.abs(g.x)).toBeGreaterThan(PITCHES.seven.hx * 0.86 + g.half);     // (past the end of the steps)
      expect(Math.abs(g.x) + g.half).toBeLessThan(PITCHES.seven.ex + 3);                                         // (in the wall, before its corner)
    }
  });
  it('nobody stands in the way through the stand; ten people line the way in', () => {
    const P = PITCHES.full, E = entranceFor(P, STADIUMS.corniche), terraces = [];
    for (let i = 0; i < TERRACE.steps; i++) terraces.push({ z: -(P.ez + TERRACE.from + i * TERRACE.tread + TERRACE.tread / 2), side: -1 as const, y: (i + 1) * TERRACE.rise + 0.1 });
    const slots = standSlots({ hub: 'corniche', cx: 0, cz: 0, colliders: [], ground: 0.1, dims: P, terraces, entrance: E }, 160, 3);
    expect(slots.length).toBeGreaterThan(100);
    for (const s of slots) expect(Math.abs(s.x - E.x)).toBeGreaterThanOrEqual(E.half + 0.8);
    expect(ENTRY_PEOPLE).toBe(10);
  });
});

describe('the entrance, filmed', () => {
  it('lasts eight to twelve seconds, in five kinds of shot; a rematch has the short one', () => {
    for (const f of ['grand7', 'grand11'] as const) for (let s = 1; s <= 12; s++) {
      const I = new Entrance(input(f, s * 7919));
      expect(I.total).toBeGreaterThanOrEqual(8); expect(I.total).toBeLessThanOrEqual(12);
      expect([...new Set(I.shots.map(q => q.kind))]).toEqual(['tunnel', 'walk', 'face', 'versus', 'kickoff']);
      const R = new Entrance(input(f, s * 7919, { mode: 'short' }));
      expect(R.total).toBeLessThan(5); expect(R.shots.map(q => q.kind)).toEqual(['walk', 'versus', 'kickoff']);
    }
  });
  it('fills exactly the time an online match gives it', () => {
    const I = new Entrance(input('grand11', 5, { total: CAMP_INTRO_SECONDS - 0.5 }));
    expect(I.total).toBeCloseTo(CAMP_INTRO_SECONDS - 0.5, 5); expect(I.shots[0].kind).toBe('tunnel');
    expect(new Entrance(input('grand11', 5, { total: 4 })).shots.map(q => q.kind)).toEqual(['walk', 'versus', 'kickoff']);
    expect(new Entrance(input('grand11', 5, { total: 1.5 })).shots.map(q => q.kind)).toEqual(['kickoff']);
  });
  it('shows the person\'s own body as their captain, and the other side\'s best player', () => {
    const o = input('grand11', 77), I = new Entrance(o), star = o.players.find(p => p.team === 1 && p.star)!;
    expect(I.captains[0]).toBe(1); expect(I.captains[1]).toBe(star.sid);
    expect(I.featured).toContain(1); expect(I.featured).toContain(star.sid);
    for (const s of I.shots.filter(q => q.kind === 'face')) expect(I.featured).toContain(s.who);
  });
  it('is not the same twice: the cameras, the first face and the gestures change with the match', () => {
    const cams = new Set<string>(), firsts = new Set<number>(), moves = new Set<string>();
    for (let s = 1; s <= 30; s++) {
      const I = new Entrance(input('grand7', s * 104729));
      cams.add(I.shots.filter(q => q.kind === 'tunnel' || q.kind === 'walk').map(q => q.variant).join(''));
      firsts.add(I.shots.find(q => q.kind === 'face')!.who === 1 ? 1 : 0);
      moves.add(String(I.pose(1, 0.5).move));
    }
    expect(cams.size).toBeGreaterThanOrEqual(5); expect(firsts.size).toBe(2); expect(moves.size).toBeGreaterThanOrEqual(3);
  });
  it('every body has a place at every moment; inside a shot nobody jumps, and they walk — they do not run', () => {
    for (const f of ['grand7', 'grand11'] as const) {
      const o = input(f, 31), I = new Entrance(o);
      for (const p of o.players) for (let t = 0; t < I.total - 0.02; t += 1 / 30) {
        const a = I.pose(p.sid, t), b = I.pose(p.sid, t + 1 / 30);
        for (const v of [a.x, a.z, a.f, a.vx, a.vz, a.mt]) expect(Number.isFinite(v)).toBe(true);
        if (I.shotAt(t) === I.shotAt(t + 1 / 30)) expect(Math.hypot(b.x - a.x, b.z - a.z) * 30).toBeLessThan(2.2);
        expect(Math.hypot(a.vx, a.vz)).toBeLessThan(2.2);
      }
    }
  });
  it('the two files do not stand on one another, in the tunnel or in the line', () => {
    const o = input('grand11', 9), I = new Entrance(o);
    for (const t of [0.5, I.shots.find(q => q.kind === 'versus')!.t0 + 0.3]) {
      const at = o.players.map(p => I.pose(p.sid, t));
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) expect(Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z)).toBeGreaterThan(0.9);
    }
    // in the file every man is behind the mouth, inside the corridor's length; the first side is on the picture's left in the line
    for (const p of o.players) { const q = I.pose(p.sid, 0.5); expect(Math.abs(q.z)).toBeGreaterThan(o.gate.z); expect(Math.abs(q.z)).toBeLessThan(o.gate.z + o.gate.depth); expect(Math.abs(q.x - o.gate.x)).toBeLessThan(o.gate.half); }
  });
  it('ends with every man where the match kicks off, and the camera handed over to the match\'s', () => {
    const o = input('grand11', 12), I = new Entrance(o);
    for (const p of o.players) { const q = I.pose(p.sid, I.total - 0.01); expect([q.x, q.z, q.f]).toEqual([p.x, p.z, p.f]); expect(q.move).toBeNull(); }
    expect(I.blend(I.total - 0.001)).toBeGreaterThan(0.98); expect(I.blend(I.shots[I.shots.length - 1].t0)).toBe(0);
    expect(I.card(I.shots.find(q => q.kind === 'versus')!.t0 + 0.6)).toBe(1); expect(I.card(0.5)).toBe(0);
  });
  it('the camera is always above the ground and looks at something', () => {
    for (const f of ['grand7', 'grand11'] as const) for (let s = 1; s <= 9; s++) {
      const I = new Entrance(input(f, s * 53));
      for (let t = 0; t < I.total; t += 0.1) { const c = I.camera(t); expect(c.py).toBeGreaterThan(0.6); expect(Math.hypot(c.lx - c.px, c.ly - c.py, c.lz - c.pz)).toBeGreaterThan(1); expect(c.fov).toBeGreaterThan(20); expect(c.fov).toBeLessThan(55); }
    }
  });
  it('every gesture it asks for is in the library', () => {
    const names = new Set(CLIPS.map(c => c.name)), o = input('grand11', 3), I = new Entrance(o);
    for (const p of o.players) for (let t = 0; t < I.total; t += 0.2) { const m = I.pose(p.sid, t).move; if (m) expect(names.has(m), m).toBe(true); }
  });
});

describe('an online match holds its first kick-off while the teams come out', () => {
  it('nothing moves and no button counts until then; then the match is the match', () => {
    const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 4, format: 'grand7', hz: 30, intro: CAMP_INTRO_SECONDS }), e = m.sim;
    const first = m.events.find(q => q.k === 'kickoff')!;
    expect(first.d).toBe(`intro:${CAMP_INTRO_SECONDS}`); expect(first.c).toBe(0);
    let seq = 0;
    for (let i = 0; i < 30 * (CAMP_INTRO_SECONDS - 0.2); i++) { m.input(1, ++seq, 1, 0, 0, 'pass', 0.5, 0); m.step(); }
    expect(e.tick).toBe(0); expect(e.phase).toBe('kickoff'); expect(e.clock).toBe(0); expect(m.introLeft).toBeGreaterThan(0);
    for (let i = 0; i < 30 * 3; i++) { m.input(1, ++seq, 1, 0, 0, i === 20 ? 'pass' : undefined, 0.5, 0); m.step(); }
    expect(m.introLeft).toBe(0); expect(e.tick).toBeGreaterThan(30);
  });
  it('a match with no hold starts at once (a solo match waits on the device; Petit Camp has no entrance)', () => {
    const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 4, format: 'grand7', hz: 30 });
    expect(m.introLeft).toBe(0); expect(m.events.find(q => q.k === 'kickoff')!.d).toBeUndefined();
    m.step(); expect(m.sim.tick).toBeGreaterThan(0);
  });
});
