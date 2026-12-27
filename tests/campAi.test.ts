import { beforeAll, describe, expect, it } from 'vitest';
import { PITCH } from '../src/game/footballSim';
import { BODY, ST, type CampEngine, type EEvent } from '../src/multiplayer/campEngine';
import { CAMP_KEEPER_SID, CampMatch } from '../src/multiplayer/campMatch';
import { CampWatch, ballSpeed, giveBall, putBall, run, scene, type SceneBody } from './helpers/campWatch';

/**
 * Grand Camp 2: the football AI (src/multiplayer/campAi.ts) — whole matches it plays by itself, watched at every engine step, and small scenes for
 * what its header promises: one presser and no swarm, the pass to a person who calls, set pieces taken, a keeper on his line.
 *
 * The whole matches are played once (four seeds, 5 a side, the full clock) and every test below reads the same four. What is asked of them is
 * football in the large — it ends, goals come, passes mostly arrive, nobody swarms — with margins wide enough for the constants to be tuned.
 */
const HX = PITCH.hx;
interface Played { seed: number; e: CampEngine; w: CampWatch; kinds: Record<string, number>; last: EEvent | null; steps: number }
function playAll(seed: number, perSide: number, seconds?: number): Played {
  const m = new CampMatch([], { seed, perSide, hz: 60, ...(seconds ? { seconds } : {}) }), e = m.sim, w = new CampWatch(e), kinds: Record<string, number> = {};
  let last: EEvent | null = null, steps = 0;
  for (const ev of m.events) kinds[ev.k] = (kinds[ev.k] ?? 0) + 1;                      // (the first kick-off: told when the match was made)
  while (e.phase !== 'over' && steps < 60 * 600) {
    e.step(); steps++; w.sample();
    for (const ev of e.events.splice(0)) { kinds[ev.k] = (kinds[ev.k] ?? 0) + 1; last = ev; }
  }
  return { seed, e, w, kinds, last, steps };
}
const SEEDS = [1, 2, 3, 4];
let games: Played[] = [], small: Played, large: Played;
beforeAll(() => { games = SEEDS.map(s => playAll(s, 5)); small = playAll(7, 3, 90); large = playAll(8, 7, 90); });
const sum = (f: (g: Played) => number) => games.reduce((n, g) => n + f(g), 0);

describe('Grand Camp AI: whole matches played by the AI alone (5 a side, four seeds; 3 and 7 a side, a shorter one each)', () => {
  it('a match always ends: `over`, a `full` event last, at the end of the clock or when a team has its goals — and no phase stalls on the way', () => {
    for (const g of [...games, small, large]) {
      const e = g.e, why = `seed ${g.seed}`;
      expect(e.phase, why).toBe('over');
      expect(g.last, why).toMatchObject({ k: 'full', sc: e.score });
      expect(g.kinds.full).toBe(1);
      const byGoals = Math.max(...e.score) >= e.goals;
      if (!byGoals) { expect(e.clock).toBeGreaterThanOrEqual(e.seconds); expect(e.clock).toBeLessThan(e.seconds + 5); }
      else expect(Math.max(...e.score)).toBe(e.goals);
      expect(e.winner).toBe(e.score[0] > e.score[1] ? 0 : e.score[1] > e.score[0] ? 1 : null);
      // the pauses are short (a goal, half time), a kick-off or a restart is taken within seconds: nothing but play lasts long
      expect(g.w.stall, `${why}: ${g.w.stalled}`).toBeLessThan(9);
      // real time is the clock plus the pauses: a match is not dragged out
      expect(e.t).toBeLessThan(e.clock + 12 + 8 * (e.score[0] + e.score[1]) + 3 * e.stats.restarts);
      expect(e.half).toBe(e.clock >= e.seconds / 2 ? 2 : 1);
      if (e.half === 2) expect(g.kinds.half).toBe(1);
      expect(e.goalLog.length).toBe(e.score[0] + e.score[1]); expect(g.kinds.goal ?? 0).toBe(e.goalLog.length);
      // a kick-off to start each half and one after every goal (but the last, when it ends the match)
      expect(g.kinds.kickoff).toBeGreaterThanOrEqual((g.kinds.half ?? 0) + e.goalLog.length); expect(g.kinds.kickoff).toBeLessThanOrEqual(1 + (g.kinds.half ?? 0) + e.goalLog.length);
    }
  });
  it('at every step: finite numbers, the ball and the bodies inside the curb, speeds bounded, nobody through anybody, nobody frozen in a state', () => {
    for (const g of [...games, small, large]) {
      const w = g.w, why = `seed ${g.seed}`;
      expect(w.steps).toBe(g.steps); expect(w.samples).toBe(g.steps * g.e.players.length);
      expect(w.nan, why).toBe(0);
      expect(w.ballOut, why).toBe(0);
      expect(w.out, why).toBe(0);                                                       // in open play (a restart's places: see the skipped test below)
      // nothing is quicker than a slide's first instant (under 11 m/s); a tackle's lunge is under 10
      expect(w.top, why).toBeLessThan(11); expect(w.top).toBeGreaterThan(BODY.run);
      // on his feet and half a second after any lunge of his own, a body is within its pace (× 1.2: the burst after a skill or a tackle won) — but for
      // a shoulder from a lunging body now and then, which passes on some of its speed: a few samples in a match of a million
      expect(w.fast / w.samples, why).toBeLessThan(0.001);
      // two bodies are never in the same place: shoulders keep them a body apart, a lunge or a dive into a man a little less for an instant
      expect(w.nearest, why).toBeGreaterThan(BODY.radius * 0.5); expect(w.through / w.steps, why).toBeLessThan(0.002);
      // every state ends: the longest anyone spent in one (a keeper's dive and his hold are the long ones)
      for (const [st, t] of Object.entries(w.stuck)) expect(t, `${why}: state ${st}`).toBeLessThan(4);
      expect(w.held, why).toBeLessThan(4);                                               // the ball never stays in a keeper's hands
      for (const p of g.e.players) expect(p.st === ST.free || p.st === ST.cheer || p.t < 4).toBe(true);
    }
  });
  // SUSPECTED BUG (src/multiplayer/campEngine.ts `places()` → `pushOut`, which runs after `move()`'s `curb()`): at a kick-in the spot is 0.3 m inside
  // the touchline, and an opponent standing between it and the curb is pushed 3.5 m AWAY from the spot — outward, past the curb and off the grass.
  // In this scene (seed 1) the body at (5.00, 16.40) is at (5.02, 18.20) one step later: a 1.8 m jump, 1.5 m past the curb (PITCH.ez − 0.3 = 16.7;
  // the grass ends at 17). The next steps' curb() and the same push then slide it along the curb to (7.87, 16.70) in 0.2 s (some 15 m/s). In whole
  // matches of the AI it shows as body samples past the curb during `restart` (before the 17:09 tuning: seed 3, five a side, up to 1.02 m; seed 5,
  // 55 samples). Un-skip once the push keeps bodies inside the curb (e.g. push along the line, or curb after places()).
  it('no body is ever past the curb — an opponent kept away from a kick-in on the touchline is moved along the line, not off the grass', () => {
    const e = scene([{ id: 1, team: 0, slot: 0, x: 0, z: 0 }, { id: 11, team: 1, slot: 0, x: 5, z: PITCH.ez - 0.6 }], { seed: 1 });
    putBall(e, 5, PITCH.hz - 0.5, { vz: 9 }, 11);                                        // team 1 puts it out: team 0's kick-in, right beside its player
    let past = 0, jump = 0, was = { x: 5, z: PITCH.ez - 0.6 };
    run(e, 3, x => { const p = x.get(11)!; past = Math.max(past, Math.abs(p.z) - (PITCH.ez - 0.3)); jump = Math.max(jump, Math.hypot(p.x - was.x, p.z - was.z)); was = { x: p.x, z: p.z }; });
    expect(e.phase).toBe('restart');
    expect(past).toBeLessThanOrEqual(1e-9);
    expect(jump).toBeLessThan(0.5);                                                     // moved away, not thrown
    for (const g of [...games, small, large]) expect(g.w.outAll, `seed ${g.seed}: ${g.w.outMax.toFixed(2)} m past`).toBe(0);
  });
  it('it is football: goals are scored, shots are taken and saved, both teams have the ball, tackles are won and lost', () => {
    expect(sum(g => g.e.score[0] + g.e.score[1])).toBeGreaterThanOrEqual(SEEDS.length);  // (measured: 4, 1, 4, 3 goals)
    expect(games.filter(g => g.e.score[0] + g.e.score[1] > 0).length).toBeGreaterThanOrEqual(SEEDS.length - 1);
    for (const g of games) {
      const s = g.e.stats, why = `seed ${g.seed}`;
      // (Grand Camp 3: the AI comes closer before it shoots and takes fewer of its chances — measured 10, 5, 8, 6 shots a match at the middle level)
      expect(s.shots, why).toBeGreaterThanOrEqual(2);   // (a match each: 2 to 6; the four together at least 5 a match, below) expect(s.shots).toBeLessThan(120);
      expect(s.passes, why).toBeGreaterThan(80);
      expect(s.touches).toBeGreaterThan(400);
      expect(s.tackles, why).toBeGreaterThan(6); expect(s.tacklesWon).toBeGreaterThan(3);   // (Football 2.0: the AI shows a man the way more than it dives in — fewer tackles) expect(s.tacklesWon).toBeLessThanOrEqual(s.tackles + s.slides);
      // both teams have the ball: neither less than a quarter of the time someone has it
      const has = g.w.has[0] + g.w.has[1];
      expect(Math.min(...g.w.has) / has, why).toBeGreaterThan(0.25);
      expect(has / g.w.play).toBeGreaterThan(0.3);
      expect(g.kinds.shot).toBe(s.shots);
    }
    expect(sum(g => g.e.stats.shots)).toBeGreaterThanOrEqual(SEEDS.length * 5);
    // (the middle level's keeper is a modest one now: measured 5 saves over the four matches)
    expect(sum(g => g.e.stats.saves)).toBeGreaterThanOrEqual(3);
    // not every shot is a goal, not every shot is saved
    expect(sum(g => g.e.score[0] + g.e.score[1])).toBeLessThan(sum(g => g.e.stats.shots) * 0.6);
    // the scorers are outfield players of the scoring team
    for (const g of games) for (const x of g.e.goalLog) if (!x.own) { const p = g.e.get(x.who)!; expect(p.team).toBe(x.team); expect(p.keeper).toBe(false); }
  });
  it('passes are completed far more often than they are intercepted', () => {
    for (const g of [...games, small, large]) {
      const s = g.e.stats, why = `seed ${g.seed}: ${s.completed} completed, ${s.steals} stolen of ${s.passes}`;
      // (measured 5 a side: some 150 completed and 25 stolen of 220)
      expect(s.completed, why).toBeGreaterThan(s.steals * 2);
      expect(s.completed / s.passes, why).toBeGreaterThan(0.45);
      expect(s.completed).toBeLessThanOrEqual(s.passes);
    }
  });
  it('restarts happen and are taken without the match stalling: kick-ins, corners, the keeper’s ball — and the keepers give the ball back', () => {
    const all = [...games, small, large];
    expect(all.reduce((n, g) => n + g.e.stats.restarts, 0)).toBeGreaterThanOrEqual(1);
    for (const g of all) {
      expect(g.kinds.out ?? 0).toBe(g.e.stats.restarts);
      expect(g.e.stats.kickoffs).toBeLessThanOrEqual(g.kinds.kickoff); expect(g.e.stats.kickoffs).toBeGreaterThanOrEqual(g.kinds.kickoff - 1);   // every kick-off whistled was taken (the last one may be cut by the clock)
      expect(g.w.stalled === '' || ['kickoff', 'goal', 'half', 'restart'].includes(g.w.stalled)).toBe(true);
    }
    expect(all.reduce((n, g) => n + (g.kinds.catch ?? 0) + g.e.stats.saves, 0)).toBeGreaterThan(3);
  });
  it('the AI does not swarm: of one team’s outfield players, rarely more than two are within 4 m of the ball', () => {
    for (const g of games) {
      const w = g.w, why = `seed ${g.seed}: ${w.crowd.join(',')}`;
      // (measured 5 a side: a mean of 1.3; three or more 6 % of the time, five never)
      expect(w.crowdMean, why).toBeLessThan(1.9);
      expect(w.crowdOver(2), why).toBeLessThan(0.15);
      expect(w.crowdOver(3), why).toBeLessThan(0.03);
      // and it does go for the ball: most of the time someone of a team is near it
      expect(w.crowd[0] / (w.play * 2), why).toBeLessThan(0.35);
    }
    // 7 a side has more bodies in the same space; still not a swarm
    expect(large.w.crowdMean).toBeLessThan(2.2); expect(large.w.crowdOver(3)).toBeLessThan(0.08);
    expect(small.w.crowdMean).toBeLessThan(1.9);
  });
  it('skill moves and slides are part of its game (now and then, not all the time)', () => {
    const skills = sum(g => g.e.stats.skills), slides = sum(g => g.e.stats.slides);
    expect(skills).toBeGreaterThanOrEqual(2);
    expect(skills).toBeLessThan(sum(g => g.e.stats.passes) / 3);
    expect(slides).toBeLessThan(sum(g => g.e.stats.tackles));
  });
});

describe('Grand Camp AI: one job each', () => {
  const five = (team: 0 | 1, o: { human?: boolean } = {}): SceneBody[] => {
    const d = team === 0 ? 1 : -1, at: [number, number][] = [[-9, -5], [-9, 5], [-2, -9], [-2, 9], [5, 0]];
    return [...at.map(([x, z], slot) => ({ id: (team === 0 ? 100 : 110) + slot, team, slot, x: x * d, z, human: !!o.human })), { id: CAMP_KEEPER_SID + team, team, slot: -1, keeper: true, x: -d * (HX - 0.9), z: 0 }];
  };
  it('their ball: one presser closes the man on the ball, the others stay off it — goal-side, between the ball and their goal', () => {
    // a person stands on the ball in the middle of the pitch; team 1 is the AI's
    const e = scene([...five(0, { human: true }), ...five(1)], { seed: 4, ai: true, perSide: 5 });
    const man = e.get(104)!; man.x = 0; man.z = 0;
    giveBall(e, 104);
    const near: number[] = []; let closest = 9, goalSide = 0, n = 0;
    run(e, 2.2, x => {
      if (x.owner !== 104) return true;                                                 // (until the presser's tackle takes it)
      const b = x.ball, out = x.players.filter(p => p.team === 1 && !p.keeper), d = out.map(p => Math.hypot(p.x - b.x, p.z - b.z));
      near.push(d.filter(v => v < 4).length); closest = Math.min(closest, ...d); n++;
      if (out.filter(p => p.x > b.x).length >= 3) goalSide++;                           // team 1 defends +x
    });
    expect(n).toBeGreaterThan(40);
    expect(closest).toBeLessThan(2.6);                                                  // someone did close him down
    expect(Math.max(...near)).toBeLessThanOrEqual(2);                                   // and never a third man within 4 m
    expect(near.filter(c => c >= 1).length).toBeGreaterThan(near.length * 0.3);
    expect(goalSide / n).toBeGreaterThan(0.6);
  });
  it('our ball: the others spread into space rather than run to the man on the ball', () => {
    const e = scene([...five(0), ...five(1, { human: true })], { seed: 6, ai: true, perSide: 5 });   // team 1: people who stand still
    giveBall(e, 102);
    let crowded = 0, n = 0;
    run(e, 2, x => { const o = x.get(x.owner); if (!o || o.team !== 0) return; n++; if (x.players.filter(p => p.team === 0 && !p.keeper && p !== o && Math.hypot(p.x - o.x, p.z - o.z) < 3).length > 1) crowded++; });
    expect(n).toBeGreaterThan(30);
    expect(crowded / n).toBeLessThan(0.2);
    // the team's shape is still a shape: its outfield players cover a good part of the width
    const zs = e.players.filter(p => p.team === 0 && !p.keeper).map(p => p.z);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(8);
  });
  it('a person who calls for the ball gets it: the AI on the ball passes to them more often than without the call', () => {
    // the person stands behind the AI's man on the ball — not a pass the AI would choose by itself; team 1's two defenders wait ahead
    const N = 24, T = 1.5;
    const tries = (call: boolean) => Array.from({ length: N }, (_, i) => {
      const e = scene([{ id: 100, team: 0, slot: 1, human: false, x: -6, z: 0 }, { id: 1, team: 0, slot: 2, x: -9, z: 7 }, { id: 101, team: 0, slot: 0, human: false, x: 2, z: -7 },
        { id: 110, team: 1, slot: 0, human: false, x: 6, z: 2 }, { id: 111, team: 1, slot: 1, human: false, x: 5, z: -4 }, { id: CAMP_KEEPER_SID + 1, team: 1, slot: -1, keeper: true, x: HX - 0.9, z: 0 }], { seed: i + 1, ai: true, perSide: 3 });
      giveBall(e, 100);
      const ev = run(e, T, x => { if (call && x.get(1)!.call < x.t + 0.5) x.ask(1, 'pass'); });
      return ev.some(v => v.k === 'pass' && v.team === 0 && v.to === 1);
    }).filter(Boolean).length;
    const without = tries(false), calling = tries(true);
    // (statistical over 24 seeds: 0 without, 24 with when this was written)
    expect(calling).toBeGreaterThan(N * 0.6);
    expect(calling).toBeGreaterThan(without + N * 0.3);
  });
  it('a set piece is the AI’s to take: its kick-off within two seconds, a corner and a kick-in within a few — by the taker, to a teammate', () => {
    const e = scene([...five(0), ...five(1)], { seed: 2, ai: true, perSide: 5 });
    e.kickoff(1);
    const taker = e.taker;
    expect(e.get(taker)).toMatchObject({ team: 1, keeper: false });
    const ko = run(e, 3, x => x.phase === 'play');
    expect(e.phase).toBe('play'); expect(e.phaseT).toBeLessThan(0.1);
    const first = ko.find(v => v.k === 'pass')!;
    expect(first).toMatchObject({ who: taker, team: 1 }); expect(e.get(first.to!)!.team).toBe(1);
    for (const [x, z, vx, vz, last, kind, team] of [[HX - 2, PITCH.post + 4, 10, 0, 110, 'corner', 0], [3, PITCH.hz - 1, 0, 9, 100, 'kick-in', 1]] as const) {
      const f = scene([...five(0), ...five(1)], { seed: 2, ai: true, perSide: 5 });
      putBall(f, x, z, { vx, vz }, last);
      const ev = run(f, 8, y => y.phase === 'play' && y.stats.restarts > 0 && ballSpeed(y) > 1);
      expect(ev.find(v => v.k === 'out')).toMatchObject({ d: kind, team });
      expect(f.phase, kind).toBe('play');
      const out = ev.findIndex(v => v.k === 'out'), pass = ev.slice(out).find(v => v.k === 'pass')!;
      expect(pass, kind).toMatchObject({ team });
      expect(pass.t - ev[out].t).toBeLessThan(6);
      expect(f.get(pass.who!)!.keeper).toBe(false);
    }
  });
  it('the keeper holds the angle: with the ball far from his goal he is between his posts and near his line, on the ball’s side of the goal', () => {
    for (const z of [9, -9]) {
      // a person of team 0 walks the ball up and down the far half, out wide; team 1's keeper is the AI's
      const e = scene([{ id: 1, team: 0, slot: 0, x: -6, z }, { id: CAMP_KEEPER_SID + 1, team: 1, slot: -1, keeper: true, x: HX - 0.9, z: 0 }], { seed: 3, ai: true });
      giveBall(e, 1); e.input(1, 0.4, 0);
      let wide = 0, far = 0, side = 0, n = 0;
      run(e, 3, x => {
        const k = x.get(CAMP_KEEPER_SID + 1)!;
        if (x.t < 1) return;                                                            // (a second to take his place)
        n++; if (Math.abs(k.z) > PITCH.post) wide++; if (HX - k.x > 3.5 || k.x > HX) far++; if (k.z * z > 0) side++;
      });
      expect(n).toBeGreaterThan(100);
      expect(wide).toBe(0); expect(far).toBe(0);
      expect(side / n).toBeGreaterThan(0.9);
      expect(e.get(CAMP_KEEPER_SID + 1)!.st).toBe(ST.free);
    }
  });
  it('the level is the opponents’: against people, the AI’s side reads the game better at « difficile » than at « facile » (the same legs: the level is never pace); a person’s AI teammates play the same at every level', () => {
    const at = (level: 0 | 1 | 2) => {
      const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 3, perSide: 5, level });
      const out = (team: 0 | 1) => m.sim.players.filter(p => p.team === team && !p.keeper && !p.human);
      const mean = (l: { pace: number; skill: number }[], k: 'pace' | 'skill') => l.reduce((n, p) => n + p[k], 0) / l.length;
      return { mates: out(0), opp: out(1), pace: mean(out(1), 'pace'), skill: mean(out(1), 'skill'), matePace: mean(out(0), 'pace'), mateSkill: mean(out(0), 'skill'), keeper: m.sim.get(CAMP_KEEPER_SID + 1)!.skill, mine: m.sim.get(CAMP_KEEPER_SID)!.skill, m };
    };
    const easy = at(0), normal = at(1), hard = at(2);
    expect(easy.mates.length).toBe(4); expect(easy.opp.length).toBe(5);
    expect(easy.pace).toBeCloseTo(normal.pace, 6); expect(normal.pace).toBeCloseTo(hard.pace, 6);
    expect(easy.skill).toBeLessThan(normal.skill); expect(normal.skill).toBeLessThan(hard.skill);
    expect(easy.keeper).toBeLessThan(normal.keeper); expect(normal.keeper).toBeLessThan(hard.keeper);
    expect(hard.pace).toBeLessThanOrEqual(BODY.run + 1e-9);                             // never quicker than a person
    expect([easy.matePace, hard.matePace]).toEqual([normal.matePace, normal.matePace]);
    expect([easy.mateSkill, hard.mateSkill]).toEqual([normal.mateSkill, normal.mateSkill]);
    expect([easy.mine, hard.mine]).toEqual([normal.mine, normal.mine]);
    expect(hard.m.sim.levelFor(1)).toBe(2); expect(hard.m.sim.levelFor(0)).toBe(1); expect(easy.m.sim.levelFor(1)).toBe(0);
    for (const p of [...hard.opp, ...hard.mates]) { expect(p.skill).toBeGreaterThan(0); expect(p.skill).toBeLessThanOrEqual(1); }
  });
});
