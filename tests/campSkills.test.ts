import { describe, expect, it } from 'vitest';
import { CampEngine, NEUTRAL, type EEvent } from '../src/multiplayer/campEngine';
import { attachAi } from '../src/multiplayer/campAi';
import { pitchFor } from '../src/multiplayer/campFormats';

/**
 * Petit Camp's moves as a thumb makes them (src/multiplayer/campEngine.ts `skill`): the stick is held a moment (the body has turned toward it)
 * and GESTE pressed. What the stick means is read against the man in front (or the goal), so the move is the one the stick shows — not a
 * forward one because the body already faces the stick. And the moves pay: past the man, the ball kept.
 */
const P = pitchFor('petit5', 'pikine', { walls: true });
function duel(seed: number, ai = true) {
  const e = new CampEngine({ seed, pitch: P, perSide: 2, level: 1, offside: false });
  e.add({ id: 1, team: 0, slot: 1, human: true, at: NEUTRAL });
  e.add({ id: 2, team: 0, slot: 0, human: false, at: NEUTRAL });
  e.add({ id: 11, team: 1, slot: 0, human: false, at: NEUTRAL });
  e.add({ id: 12, team: 1, slot: 1, human: false, at: NEUTRAL });
  if (ai) attachAi(e);
  e.start(); e.phase = 'play'; e.taker = -1;
  const a = e.get(1)!, d = e.get(11)!, g = e.get(12)!, m = e.get(2)!;
  g.x = 13; g.z = 0; m.x = -12; m.z = 4; a.x = -4; a.z = 0; a.f = Math.PI / 2; d.x = -1.8; d.z = 0; d.f = -Math.PI / 2;
  Object.assign(e.ball, { x: a.x + 0.5, z: a.z, h: 0.11, vx: 0, vz: 0, vh: 0, net: 0 }); e.last = 1; e.lastTeam = 0; e.owner = 1; a.touchAt = e.t;
  e.events.length = 0;
  return e;
}
/** The stick held at `ang` (world yaw) for `hold` s, then GESTE: the move made. */
function move(e: CampEngine, ang: number, hold = 0.25, chain = false): string | undefined {
  const a = e.get(1)!, d = e.get(11)!;
  d.ai.think = 9;                                                                         // (the defender stands: the move is what is tested)
  for (let i = 0; i < Math.round(hold * 60); i++) { e.input(1, Math.sin(ang), Math.cos(ang), 0); a.aim = ang; e.step(); }
  if (chain) e.doff[0].until = e.t + 5;
  const n = e.events.length;
  e.input(1, Math.sin(ang), Math.cos(ang), 0); e.ask(1, 'skill', 0.6);
  return e.events.slice(n).find((x: EEvent) => x.k === 'skill')?.d;
}

describe('Petit Camp moves: the stick held, then GESTE', () => {
  const up = Math.PI / 2;                                                                // team 0 attacks +x
  it('diagonal: the stepover (under DOFF: the elastico) — and the same again a second later, never a different move', () => {
    { const e = duel(4); expect(move(e, up + 0.75)).toBe('stepover'); for (let i = 0; i < 40; i++) e.step(); const a = e.get(1)!; Object.assign(e.ball, { x: a.x + Math.sin(a.f) * 0.45, z: a.z + Math.cos(a.f) * 0.45, vx: 0, vz: 0 }); e.owner = 1; e.last = 1; e.lastTeam = 0; expect(move(e, up + 0.75)).toBe('stepover'); }
    for (const s of [1, 2, 3]) { expect(move(duel(s), up + 0.75 * (s % 2 ? 1 : -1))).toBe('stepover'); expect(move(duel(s), up + 0.75, 0.25, true)).toBe('elastico'); }
  });
  it('to the side: the sole roll (under DOFF: the roulette)', () => {
    for (const s of [1, 2, 3]) { expect(move(duel(s), up + 1.5 * (s % 2 ? 1 : -1))).toBe('soleroll'); expect(move(duel(s), up - 1.5, 0.25, true)).toBe('roulette'); }
  });
  it('held back with the man close: the drag-back, squared up to him', () => {
    for (const s of [1, 2, 3]) {
      const e = duel(s), k = move(e, -up, 0.3);
      expect(k).toBe('dragback');
      const a = e.get(1)!, d = e.get(11)!;
      expect(Math.abs(Math.atan2(d.x - a.x, d.z - a.z) - a.f)).toBeLessThan(0.3);           // facing the man
      expect(e.ball.vx).toBeLessThan(0);                                                    // the ball pulled back
    }
  });
  it('straight at the man: the nutmeg', () => {
    for (const s of [1, 2, 3]) expect(move(duel(s), up, 0.1)).toBe('nutmeg');
  });
  it('they pay against the AI: the nutmeg and the sombrero get past the man more often than not, the ball kept', () => {
    for (const [ang, chain, kind] of [[up, false, 'nutmeg'], [up, false, 'sombrero']] as const) {
      let past = 0, kept = 0, n = 0;
      for (let s = 1; s <= 30; s++) {
        const e = duel(s), a = e.get(1)!, d = e.get(11)!;
        // run at him, the move when he is close
        let did: string | undefined;
        for (let i = 0; i < 240 && !did; i++) {
          e.input(1, 1, 0, 0); e.step();
          const dist = Math.hypot(d.x - a.x, d.z - a.z);
          if (e.owner === 1 && dist < (kind === 'sombrero' ? 1.5 : 2.3) && dist > (kind === 'sombrero' ? 0 : 1.55)) { if (chain) e.doff[0].until = e.t + 5; e.input(1, Math.sin(ang), Math.cos(ang), 0); a.aim = ang; const k = e.events.length; e.ask(1, 'skill', 0.6); did = e.events.slice(k).find(x => x.k === 'skill')?.d; }
        }
        if (did !== kind) continue;
        n++;
        for (let i = 0; i < 90; i++) { e.input(1, 1, 0, 0); e.step(); }
        if (a.x > d.x + 0.5) past++;
        if (e.lastTeam === 0) kept++;
      }
      expect(n, kind).toBeGreaterThan(10);
      expect(past / n, kind).toBeGreaterThan(0.5); expect(kept / n, kind).toBeGreaterThan(0.6);
    }
  });
});
