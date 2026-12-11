import { describe, expect, it } from 'vitest';
import { CampMatch } from '../src/multiplayer/campMatch';
import { ST, type CampEngine, type EEvent } from '../src/multiplayer/campEngine';

/**
 * Grand Camp: no match ends level — straight to penalties (src/multiplayer/campEngine.ts `startShootout`): five each, then kick for kick; a
 * person aims their side's kick (the stick across and up, the hold for the power) and dives for their side's keeper. Petit Camp still draws.
 */
function level(format: 'grand7' | 'grand11' | 'petit5', seed: number, people: { sid: number; team: 0 | 1 }[] = []) {
  const m = new CampMatch(people, { seed, format, level: 1, hz: 60, seconds: 3, goals: 99 });
  const ev: EEvent[] = [];
  for (let i = 0; i < 60 * 30 && m.sim.phase !== 'shootout' && m.sim.phase !== 'over'; i++) ev.push(...(m.step() as unknown as EEvent[]));
  return { m, e: m.sim as CampEngine, ev };
}
function finish(m: CampMatch, ev: EEvent[], each?: (e: CampEngine) => void) {
  for (let i = 0; i < 60 * 400 && m.sim.phase !== 'over'; i++) { each?.(m.sim); ev.push(...(m.step() as unknown as EEvent[])); }
  return ev;
}

describe('Grand Camp: the penalty shootout', () => {
  it('level at the end: penalties, five each then kick for kick, until one side wins — never a draw', () => {
    let played = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { m, e, ev } = level('grand7', seed);
      expect(e.phase === 'shootout' || e.score[0] !== e.score[1], `seed ${seed}`).toBe(true);
      if (e.phase !== 'shootout') continue;
      played++;
      finish(m, ev);
      expect(e.phase).toBe('over');
      expect(e.winner === 0 || e.winner === 1).toBe(true);
      const kicks = ev.filter(x => x.k === 'pen' && x.d !== 'set');
      const [a, b] = [e.pens[0], e.pens[1]], sa = a.filter(Boolean).length, sb = b.filter(Boolean).length;
      expect(kicks.length).toBe(a.length + b.length);
      expect(e.winner).toBe(sa > sb ? 0 : 1);
      expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(1);                        // they take turns
      if (a.length > 5 || b.length > 5) expect(a.length).toBe(b.length);                    // sudden death: in pairs
      if (a.length < 5 || b.length < 5) {
        // decided early: the loser could no longer catch up
        const L = e.winner === 0 ? 1 : 0, W = e.winner!, left = 5 - e.pens[L].length;
        expect(e.pens[L].filter(Boolean).length + left).toBeLessThan(e.pens[W].filter(Boolean).length);
      }
      const full = ev.find(x => x.k === 'full')!;
      expect(full.team).toBe(e.winner); expect(full.d).toBe(`tab:${sa}-${sb}`);
      expect(m.winner).toBe(e.winner);
    }
    expect(played).toBeGreaterThanOrEqual(4);
  });
  it('Petit Camp still ends level: no shootout', () => {
    const { m, e, ev } = level('petit5', 3);
    finish(m, ev);
    if (e.score[0] === e.score[1]) { expect(ev.some(x => x.k === 'shootout')).toBe(false); expect(e.winner).toBe(null); }
  });
  it('about three kicks in four go in (the keeper reads some, a few go astray)', () => {
    let n = 0, g = 0;
    for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
      const { m, ev } = level('grand11', seed);
      for (const x of finish(m, ev)) if (x.k === 'pen' && x.d !== 'set') { n++; if (x.d === 'goal') g++; }
    }
    expect(g / n).toBeGreaterThan(0.62); expect(g / n).toBeLessThan(0.9);
  });
  it('a person aims their kick: the stick across and up, the power held — and it goes there', () => {
    let right = 0, left = 0, tries = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const { m, e, ev } = level('grand7', seed, [{ sid: 1, team: 0 }]);
      // to our kick, the stick right (+z: the screen's right as the kick is filmed) — then left on the next
      let side = 1, seq = 0;
      finish(m, ev, x => {
        const body = [...x.players].find(p => p.human)!;
        if (x.penStage === 'ready' && x.penTurn === body.team && x.penT > 0.3) {
          m.input(1, ++seq, 0.5, side * 0.9, 0, 'shot', 0.65, 0);
        }
        if (x.penStage === 'flight' && x.penTurn === body.team && x.penT > 0.1 && x.penT < 0.12) { tries++; if (x.ball.vz * side > 0) side > 0 ? right++ : left++; side = -side; }
      });
      expect(e.phase).toBe('over');
    }
    expect(tries).toBeGreaterThan(10);
    expect(right + left).toBeGreaterThanOrEqual(Math.floor(tries * 0.85));
  });
  it('a person dives for their keeper: the right side read saves far more than the wrong one', () => {
    const saves = { right: 0, wrong: 0 }, kicks = { right: 0, wrong: 0 };
    // (a wide sample: each side's takers are not the same men from one seed to the next)
    for (let seed = 1; seed <= 30; seed++) {
      const { m, ev } = level('grand7', seed, [{ sid: 1, team: 0 }]);
      let seq = 0, guess = 0, kind: 'right' | 'wrong' | null = null;
      finish(m, ev, x => {
        const body = [...x.players].find(p => p.human)!;
        // our kicks: taken at once; their kicks: once the ball is struck, dive the right way on even kicks, the wrong one on odd
        if (x.penStage === 'ready' && x.penTurn === body.team) m.input(1, ++seq, 0, 0, 0, 'shot', 0.5, 0);
        if (x.penStage === 'flight' && x.penTurn !== body.team && x.penT > 0.02 && kind === null) {
          const n = x.pens[x.penTurn].length; kind = n % 2 === 0 ? 'right' : 'wrong';
          guess = Math.sign(x.ball.vz) * (kind === 'right' ? 1 : -1) || 1;
          m.input(1, ++seq, 0, guess, 0, 'pass', 0.5, 0);
        }
        if (x.penStage === 'done' && kind) {
          const k = x.get(x.penKeeper)!; void k; void ST;
          kicks[kind]++; if (!x.pens[x.penTurn][x.pens[x.penTurn].length - 1]) saves[kind]++;
          kind = null;
        }
      });
    }
    expect(kicks.right).toBeGreaterThan(8); expect(kicks.wrong).toBeGreaterThan(8);
    expect(saves.right / kicks.right).toBeGreaterThan(saves.wrong / kicks.wrong + 0.15);
  });
});
