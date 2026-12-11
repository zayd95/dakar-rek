import { BODY, CampEngine, KEEP, ST, wrap, type EPlayer } from './campEngine';

/**
 * Grand Camp 2: the football AI (pure, deterministic: it only reads the engine and draws from its random stream). It plays every body no person
 * holds — teammates, opponents, both keepers — with exactly what a person has: a stick and the three actions (src/multiplayer/campEngine.ts).
 *
 * A team is read once per tick (`read`): who has the ball, how soon each player can be on it. From that each player gets ONE job, so the team
 * never swarms the ball:
 * - Our ball: the player on it shoots, passes or dribbles (a skill move when a defender closes); the others spread into space — one shows short
 *   for a pass, the forward runs behind, the rest hold the shape — and a person who calls for the ball, or stands free ahead, gets it.
 * - Their ball: ONE presser closes the man on the ball and stays goal-side (a tackle when the ball leaves his foot), ONE covers behind him, the
 *   others mark a man each, goal-side, or cut the pass.
 * - Nobody's ball: the soonest of the team goes; a pass in flight is attacked by whoever can get there first.
 * - The keeper holds the angle, comes for a ball loose in his area, dives for a shot (after a reaction time) and throws to a free teammate.
 * The level (0 easy · 1 normal · 2 hard) sets the opponents' reaction, tackling and accuracy; teammates always play at the normal one.
 *
 * Grand Camp — a side's way of playing (src/multiplayer/campTactics.ts: possession, counter, press, direct) moves all of the above: where the
 * block stands and how far up it goes to the ball, with one man or two; the triangle the two nearest make round the man on the ball and the
 * way back behind him; the runs into the gaps of their line, at once when the ball is won; the pass looked for (short and safe, or long and
 * forward), the cross, the run at goal when nobody is in the way; the keeper's ball. A lesser side's head shows in its line (a man a step
 * deep), its marking (a look at the ball) and its passes (not always the best one) — never in its legs or a person's buttons.
 */
const hyp = Math.hypot;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const PATH_DT = 0.05, PATH_N = 40;

interface TeamRead {
  tick: number;
  /** The team's players by how soon they can be on the ball (outfield, on their feet), with that time. */
  order: EPlayer[]; time: Map<number, number>;
  /** Where the soonest meets the ball. */
  ix: number; iz: number;
  marks: Map<number, EPlayer>;
}

export function attachAi(e: CampEngine) {
  const reads: [TeamRead, TeamRead] = [blank(), blank()];
  e.brain = (eng, p) => {
    const r = reads[p.team];
    if (r.tick !== eng.tick) read(eng, p.team, r);
    if (p.keeper) keeper(eng, p, reads[(1 - p.team) as 0 | 1].tick === eng.tick ? reads[(1 - p.team) as 0 | 1] : read(eng, (1 - p.team) as 0 | 1, reads[(1 - p.team) as 0 | 1]));
    else outfield(eng, p, r);
  };
  // the pressing help of a person's body: to the man on the ball, goal-side (no tackle: that is theirs to time); onto a loose ball or a pass's line
  e.assist = (eng, p) => {
    const r = reads[p.team];
    if (r.tick !== eng.tick) read(eng, p.team, r);
    const o = eng.get(eng.owner);
    // contain: a step and a half off, goal side, going with him; with SPRINT as well, right up to him
    if (o && o.team !== p.team && !o.keeper) press(eng, p, o, false, p.sprint ? 0.55 : 1.5);
    else { meet(eng, p, T1); go(p, T1.x, T1.z, 1, 0.1); }
  };
}
const blank = (): TeamRead => ({ tick: -1, order: [], time: new Map(), ix: 0, iz: 0, marks: new Map() });

/** How soon `p` can be on the ball's path, and where (the first sample he reaches in time). */
function meet(e: CampEngine, p: EPlayer, out: { x: number; z: number }): number {
  const P = e.path, sp = p.pace * 0.96;
  for (let k = 0; k < PATH_N; k++) {
    if (P[k * 3 + 2] > 0.9) continue;
    const d = hyp(P[k * 3] - p.x, P[k * 3 + 1] - p.z);
    if (Math.max(0, d - 0.5) / sp + 0.08 <= k * PATH_DT) { out.x = P[k * 3]; out.z = P[k * 3 + 1]; return k * PATH_DT; }
  }
  const k = PATH_N - 1; out.x = P[k * 3]; out.z = P[k * 3 + 1];
  return k * PATH_DT + hyp(out.x - p.x, out.z - p.z) / sp;
}

function read(e: CampEngine, team: 0 | 1, r: TeamRead): TeamRead {
  r.tick = e.tick; r.time.clear(); r.marks.clear();
  r.order = e.players.filter(p => p.team === team && !p.keeper && p.st !== ST.down);
  for (const p of r.order) r.time.set(p.id, meet(e, p, T1) + (p.st === ST.stun || p.fooled > e.t ? 0.4 : 0));
  r.order.sort((a, b) => r.time.get(a.id)! - r.time.get(b.id)! || a.id - b.id);
  if (r.order[0]) { meet(e, r.order[0], T1); r.ix = T1.x; r.iz = T1.z; }
  return r;
}

/** A side's football head: a person's teammates read the game fully; a side of its own, at the match's level (0 … 2). */
const HEADS = new WeakMap<CampEngine, { tick: number; lv: [number, number] }>();
function head(e: CampEngine, team: 0 | 1): number {
  let h = HEADS.get(e); if (!h) HEADS.set(e, h = { tick: -1, lv: [1, 1] });
  if (h.tick !== e.tick) { h.tick = e.tick; for (const t of [0, 1] as const) h.lv[t] = e.players.some(q => q.team === t && q.human) ? 2 : e.level; }
  return h.lv[team];
}
/** The gap in their back line nearest `p` (between two defenders, or a defender and the touchline): where a run in behind goes. */
function gapZ(e: CampEngine, p: EPlayer, line: number): number {
  const d = e.dir(p.team), zs: number[] = [-e.P.hz, e.P.hz];
  for (const q of e.players) if (q.team !== p.team && !q.keeper && q.x * d > line - 7) zs.push(q.z);
  zs.sort((a, c) => a - c);
  let best = p.z, bs = Infinity;
  for (let i = 0; i + 1 < zs.length; i++) {
    const w = zs[i + 1] - zs[i]; if (w < 5) continue;
    const edge = i === 0 || i + 2 === zs.length, c = edge ? (i === 0 ? zs[1] - Math.min(w / 2, 5) : zs[i] + Math.min(w / 2, 5)) : (zs[i] + zs[i + 1]) / 2;
    const sc = Math.abs(c - p.z) - Math.min(w, 14) * 0.5 + Math.abs(c) * 0.12;
    if (sc < bs) { bs = sc; best = c; }
  }
  return clamp(best, -e.P.hz + 3, e.P.hz - 3);
}

/** The stick toward (x, z): full pace far away, easing in to stop on the spot. */
function go(p: EPlayer, x: number, z: number, pace = 1, stop = 0.25) {
  const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz);
  if (d < stop) { p.mx = p.mz = 0; return; }
  const k = Math.min(pace, Math.max(0.22, d / 1.1));
  p.mx = (dx / d) * k; p.mz = (dz / d) * k;
  p.aim = Math.atan2(dx, dz);
}
const face = (p: EPlayer, x: number, z: number) => { if (hyp(p.mx, p.mz) < 0.15) p.aim = Math.atan2(x - p.x, z - p.z); };

/** A player's place in the team's shape, moved with the ball: up with our ball, back and narrower with theirs. */
function shape(e: CampEngine, p: EPlayer, ours: boolean | null, out: { x: number; z: number }) {
  const d = e.dir(p.team), b = e.ball, f = e.shapes[p.team], s = f[clamp(p.slot, 0, f.length - 1)];
  const bx = b.x * d, kx = Math.sqrt(e.P.hx / 20);
  // (the side's way of playing: a high line or a deep block, more or less width — and its own nerve in this match)
  const T = e.tac(p.team), ks = e.P.hx / 30, lift = T.on ? ((ours === true ? T.push : ours === false ? T.line : T.line * 0.5) + e.trait[p.team].nerve * 1.2) * ks : 0;
  // (the block moves with the ball and keeps its distances: up with our ball, back and narrower with theirs — in metres of this pitch)
  // (our ball deep in their half: the midfield comes up to the edge of their box — men for the cut-back and the second ball)
  let x = s[0] + 0.5 * bx + (ours === true ? 3.5 : ours === false ? -3 : 0) * kx + lift + (T.on && ours === true && e.P.hx > 25 && s[0] > -0.5 * e.P.hx ? Math.max(0, bx - 0.4 * e.P.hx) * 0.55 : 0);
  // (in possession the wide men give the width — on a big pitch right out to the touchline; without it the block narrows)
  const wide = Math.abs(s[1]) > 0.45 * e.P.hz && e.P.hx > 25;
  let z = s[1] * (ours === false ? 0.72 : wide && ours ? 1.3 * T.width : 1.05) + 0.28 * b.z;
  // the back line (a big pitch): its men level with one another without the ball — one line that steps up and drops together
  if (ours !== true && e.P.hx > 25) {
    const back = backLine(f, e.P.hx);
    if (back.has(clamp(p.slot, 0, f.length - 1))) {
      let m = 0; for (const i of back) m += f[i][0];
      // (compact: never more than ~22 m behind the ball on the full pitch, 15 m at 7 a side — the gap behind it is the keeper's)
      // (a lesser side's line is not one line: a man a step deep plays the runner onside — its head, never its legs)
      const lv = T.on ? head(e, p.team) : 2, loose = lv < 2 ? Math.sin(p.id * 2.1 + Math.floor(e.t / 5) * 1.3) * [1.7, 0.7][lv] : 0;
      x = Math.max(m / back.size + 0.5 * bx + (ours === false ? -3 : 0) * kx + lift - Math.abs(loose), bx - 9 * kx * kx * 0.6 - 6 - (T.on && T.line < 0 ? -T.line * ks : 0));
    }
  }
  x = clamp(x, -e.P.hx + 3, e.P.hx - 2.5); z = clamp(z, -e.P.hz + 1.5, e.P.hz - 1.5);
  out.x = x * d; out.z = z;
  return out;
}
/** The places of the back line in a shape: those within a few metres of the deepest. */
const backLines = new WeakMap<object, Set<number>>();
function backLine(f: readonly (readonly [number, number])[], hx: number): Set<number> {
  let s = backLines.get(f);
  if (!s) { const deep = Math.min(...f.map(q => q[0])); s = new Set(f.map((q, i) => (q[0] < deep + 0.12 * hx ? i : -1)).filter(i => i >= 0)); backLines.set(f, s); }
  return s;
}

// ------------------------------------------------------------------ outfield
function outfield(e: CampEngine, p: EPlayer, r: TeamRead) {
  const a = p.ai, b = e.ball;
  a.think -= 1 / 60;
  if (e.phase === 'half' || e.phase === 'over') { p.mx = p.mz = 0; return; }
  if (p.st === ST.cheer) {
    // the scorer runs off toward the touchline's people, the others run to him
    const s = e.get(e.celebrating), d = e.dir(p.team);
    if (!s || s === p) { if (e.phaseT < 1.5) go(p, d * 15, (p.z >= 0 ? 1 : -1) * 13.5, 0.9, 0.8); else p.mx = p.mz = 0; return; }
    const ang = (p.id * 2.39996) % (Math.PI * 2);
    go(p, s.x + Math.sin(ang) * 1.3, s.z + Math.cos(ang) * 1.3, 1, 0.5);
    if (hyp(p.mx, p.mz) < 0.15) p.aim = Math.atan2(s.x - p.x, s.z - p.z);
    return;
  }
  // he has just played it (a person's pass): on into space for the return ball — the one-two
  if (p.giveGo > e.t && e.phase === 'play' && e.ownerTeam() === p.team && e.owner !== p.id && !(e.pass && e.pass.to === p.id)) {
    const d = e.dir(p.team), tx = onside(e, p, clamp(p.x + d * 7, -e.P.hx + 2, e.P.hx - 2.5)), tz = clamp(p.z * 0.8, -e.P.hz + 1.5, e.P.hz - 1.5);
    go(p, tx, tz, 1, 0.4); p.call = e.t + 0.3; return;
  }
  if (e.phase === 'goal') { const s = shape(e, p, null, T2); go(p, s.x - e.dir(p.team) * 4, s.z, 0.35, 1); return; }
  if (e.phase === 'kickoff') {
    p.mx = p.mz = 0;
    if (p.id === e.taker && e.phaseT > 0.9 && a.think <= 0) { a.think = 0.4; passBest(e, p, true); }
    return;
  }
  if (e.phase === 'restart') {
    if (p.id === e.taker) {
      const q = bestPass(e, p, true);
      const tx = q ? q.p.x : e.dir(p.team) * 8, tz = q ? q.p.z : 0, n = hyp(tx - b.x, tz - b.z) || 1;
      go(p, b.x - ((tx - b.x) / n) * 0.45, b.z - ((tz - b.z) / n) * 0.45, 0.8, 0.12);
      if (hyp(p.mx, p.mz) < 0.15) p.aim = Math.atan2(tx - b.x, tz - b.z);
      if (e.phaseT > 1.1 && a.think <= 0 && e.canKick(p)) { a.think = 0.4; passBest(e, p, true); }
      return;
    }
    const mine = e.kickTeam === p.team;
    if (mine) { if (!showFor(e, p)) support(e, p); return; }
    return mark(e, p, r, null);
  }
  const o = e.get(e.owner), team = e.ownerTeam();
  if (o === p) return onBall(e, p);
  if (e.pass && e.pass.to === p.id) return receive(e, p, r);
  const rank = r.order.indexOf(p);
  if (team === p.team) {
    // our keeper has it: the back line splits and the midfield drops to give him a ball to play (building from the back)
    if (o && o.keeper && e.phase === 'play' && !e.street) return buildUp(e, p, o);
    // our ball: a loose pass of ours is met by its receiver; the others find space
    return support(e, p);
  }
  // a small goal has no keeper: when the ball is theirs (or nobody's) on our side, the man nearest our goal stands in its mouth — on the line
  // from the ball to the goal, a couple of steps out, feet ready (he blocks with his body; nobody may use hands)
  if (team !== p.team && e.P.post < 1.5 && guard(e, p, r)) return;
  if (team === null) {
    // nobody's: the soonest goes, the next covers, the rest keep the shape
    if (rank === 0) { meet(e, p, T1); go(p, T1.x, T1.z, 1, 0.1); return; }
    if (rank === 1) { const g = -e.dir(p.team) * e.P.hx, n = hyp(g - b.x, b.z) || 1; go(p, b.x + ((g - b.x) / n) * 5, b.z + (-b.z / n) * 5, 0.9, 0.8); return; }
    const s = shape(e, p, null, T2); go(p, s.x, s.z, 0.8, 0.8);
    return;
  }
  // their ball
  if (e.pass && !o) {
    // a pass on its way: whoever gets there before it goes for it
    const mineT = r.time.get(p.id) ?? 9;
    if (rank === 0 && mineT < 1.6) { meet(e, p, T1); go(p, T1.x, T1.z, 1, 0.1); return; }
    const q = e.get(e.pass.to);
    // one goes to the receiver (arriving as the ball does: a few steps off, not on his back), the next covers; the rest mark
    if (q && rank === 0) { closeDown(e, p, q.x, q.z, [3, 2.5, 1.8][e.level]); return; }
    if (q && rank === 1) { const o2 = q; return cover(e, p, o2); }
    return mark(e, p, r, q);
  }
  if (!o) { const s = shape(e, p, false, T2); go(p, s.x, s.z, 0.8, 0.8); return; }
  // the keeper holds it: nobody runs at him — back into shape, a man each (the first ball out is pressed instead)
  if (o.keeper && o.st === ST.hold) return mark(e, p, r, null);
  // (Petit Camp, no keeper: « △ » held by a person of the side — the teammate best placed goes to the man on the ball, goal-side, and tries for it;
  // the goal's guard keeps the goal unless he is the only one near)
  if (e.street && !e.players.some(q => q.keeper) && e.rushUntil[p.team] > e.t && !p.human) {
    let pr: EPlayer | null = null, pd = Infinity;
    const gd = guardOf(e, r, p.team);
    for (const q of e.players) {
      if (q.team !== p.team || q.human || q.keeper || q.st === ST.down) continue;
      const dd = hyp(q.x - o.x, q.z - o.z) + (q === gd ? 4 : 0) - ((o.x - q.x) * e.dir(p.team) < 0 ? 0 : 1.5);   // (one already goal-side of him is better placed)
      if (dd < pd) { pd = dd; pr = q; }
    }
    if (pr === p) { p.ai.think = Math.min(p.ai.think, 0.08); return press(e, p, o); }
  }
  // (Petit Camp: when the nearest to the ball is the goal's guard — he holds his ground — the next one presses)
  const shift = e.P.post < 1.5 && guardOf(e, r, p.team) === r.order[0] ? 1 : 0;
  // the side's way without the ball: up to where it goes to the man on the ball, and with how many; the ball just lost is hunted (the
  // counter-press) — else the nearest holds him up, a few steps off, and the block waits
  const T = e.tac(p.team), lost = T.counterPress > 0 && e.t - e.possAt < T.counterPress;
  const engage = lost || b.x * e.dir(p.team) <= T.engage * e.P.hx, two = (T.pressers > 1 || lost) && engage;
  if (rank === shift) return engage ? press(e, p, o) : closeDown(e, p, o.x, o.z, 7);
  if (rank === shift + 1) return two ? press2(e, p, o) : cover(e, p, o);
  if (two && rank === shift + 2) return cover(e, p, o);
  mark(e, p, r, o);
}

/** Goal-side of (x, z), `gap` metres from it, facing it. */
function closeDown(e: CampEngine, p: EPlayer, x: number, z: number, gap: number) {
  const g = -e.dir(p.team) * e.P.hx, n = hyp(g - x, z) || 1;
  go(p, x + ((g - x) / n) * gap, z + (-z / n) * gap, 0.85, 0.3);
  face(p, x, z);
}

/** The presser: goal-side of the man on the ball, close; the foot goes in when the ball is off his. */
function press(e: CampEngine, p: EPlayer, o: EPlayer, tackles = true, hold = -1) {
  const b = e.ball, a = p.ai, lv = e.levelFor(p.team) === 1 && e.players.some(q => q.team === p.team && q.human) ? 1 : e.level;
  const g = -e.dir(p.team) * e.P.hx, n = hyp(g - b.x, b.z) || 1;
  const d = hyp(b.x - p.x, b.z - p.z);
  // from far: straight at a point goal-side of the ball; close: hold a step off and go with him
  // from far: straight at a point goal-side of the ball. Close: a man running AT him is met (he holds his ground: the ball comes onto his foot);
  // one going across is followed, a step off. The easy level stands off further and is slower to step in.
  const os = hyp(o.vx, o.vz), coming = o.st !== ST.skill && e.t - o.skillAt > 0.45 && os > 2 && ((p.x - o.x) * o.vx + (p.z - o.z) * o.vz) / ((hyp(p.x - o.x, p.z - o.z) || 1) * os) > 0.55;
  const gap = hold >= 0 ? (d > 3.5 ? Math.min(hold, 1.1) : hold) : d > 4.5 ? 2.2 : coming ? [2.3, 1.9, 1.2][lv] : [3.0, 2.6, 1.9][lv];
  // the longer he keeps it without going anywhere, the tighter he is shown: time on the ball, not for ever
  const still = os < 1.2 ? clamp(1.25 - 0.35 * o.held, 0.35, 1) : 1;
  const gap2 = hold >= 0 ? gap : gap * still;
  const ahead = d < 3 && !coming ? 0.22 : 0;
  // (closing down from far is a jog, not a sprint: the man on the ball has the time to look up — the human's own presser help sprints)
  go(p, b.x + o.vx * ahead + ((g - b.x) / n) * gap2, b.z + o.vz * ahead + (-b.z / n) * gap2, hold >= 0 || d < 4.5 ? (hold >= 0 || e.street ? 1 : [0.82, 0.95, 1][lv]) : (e.street ? [0.72, 0.8, 0.9] : [0.6, 0.8, 0.9])[lv], 0.2);
  face(p, b.x, b.z);
  if (!tackles || a.think > 0 || p.fooled > e.t || p.st !== ST.free) return;
  a.think = [0.3, 0.26, 0.16][lv] + e.rand() * 0.1;
  if (d > 2.1 || b.h > 0.6) return;
  const f = e.foot(o, T1), off = hyp(b.x - f.x, b.z - f.z);
  const exposed = off > 0.8 || o.st === ST.windup || o.st === ST.stun;
  const toGoal = hyp(o.x - g, o.z), urgent = toGoal < 7 ? 6 : toGoal < 13 ? 3.4 : 1;
  // (Petit Camp against a person's dribble: the man in front steps in more readily — a person on the ball is not left to run the court)
  const vsPerson = e.street && o.human ? [1.3, 2.2, 2.5][lv] : 1;
  const odds = [0.03, 0.034, 0.065][lv] * urgent * (exposed ? 2.6 : 1) * (coming ? 1.8 : 1) * (0.7 + 0.6 * p.skill) * (0.55 + 0.75 * p.at.def) * (off > KEEP ? 3 : 1) * vsPerson * (p.trait === 'roc' ? 1.25 : 1);
  if (e.rand() < odds) {
    // a slide only as a last resort: beaten, the man going away toward goal
    const beaten = (o.x - p.x) * -e.dir(p.team) > 0.8 && hyp(o.vx, o.vz) > 5 && lv > 0;
    e.ask(p.id, beaten && e.rand() < 0.3 ? 'shot' : 'skill', 0.5);
  }
}

/** The second man to the ball (a pressing side): onto the short pass the man on the ball has nearest — then, close, at him too. */
function press2(e: CampEngine, p: EPlayer, o: EPlayer) {
  if (hyp(o.x - p.x, o.z - p.z) < 3) return press(e, p, o);
  let m: EPlayer | null = null, md = 16;
  for (const q of e.players) if (q.team === o.team && q !== o && !q.keeper) { const D = hyp(q.x - o.x, q.z - o.z); if (D < md) { md = D; m = q; } }
  if (!m) return press(e, p, o);
  go(p, o.x + ((m.x - o.x) / md) * 2.4, o.z + ((m.z - o.z) / md) * 2.4, 1, 0.3);
  face(p, e.ball.x, e.ball.z);
}

/** Who guards a small goal now: the AI player of the side nearest it (whoever he is — the nearest to the ball too, when the ball has come to him). */
function guardOf(e: CampEngine, r: TeamRead, team: 0 | 1): EPlayer | null {
  const g = -e.dir(team) * e.P.hx; let last: EPlayer | null = null, ld = Infinity;
  for (const q of r.order) { if (q.human) continue; const dd = hyp(g - q.x, q.z); if (dd < ld) { ld = dd; last = q; } }
  return last;
}
/** The one of a side who stays back in Petit Camp: its AI player of the deepest place in the shape (a person is never held back). */
function lastMan(e: CampEngine, team: 0 | 1): EPlayer | null {
  let best: EPlayer | null = null, bx = Infinity; const f = e.shapes[team];
  for (const q of e.players) { if (q.team !== team || q.human || q.keeper) continue; const x = f[clamp(q.slot, 0, f.length - 1)][0] + q.id * 1e-4; if (x < bx) { bx = x; best = q; } }
  return best;
}
/** Petit Camp's last man (no keeper): the one of ours nearest our goal — never the presser — on the ball's line to the goal. True when `p` is him. */
function guard(e: CampEngine, p: EPlayer, r: TeamRead): boolean {
  const b = e.ball, d = e.dir(p.team), g = -d * e.P.hx, dist = hyp(g - b.x, b.z);
  if (dist > e.P.hx * 1.25 || p.human) return false;                       // (the ball far up the pitch: everyone plays)
  if (guardOf(e, r, p.team) !== p) return false;
  // nearer his line as the ball comes nearer; never inside the goal, a step off the line
  const out = clamp(dist * 0.34, 2.4, 4.2), n = dist || 1;                  // (off his line: a ball won there does not roll into his own goal)
  const x = g + ((b.x - g) / n) * out, z = clamp((b.z / n) * out, -e.P.post - 0.4, e.P.post + 0.4);
  const o0 = e.get(e.owner);
  // a ball loose within a few steps of him is his to take (then played out like any ball of ours)
  if (!o0 && !e.pass && hyp(b.x - p.x, b.z - p.z) < 3.5 && b.h < 0.8) { meet(e, p, T1); go(p, T1.x, T1.z, 1, 0.1); return true; }
  go(p, clamp(x * d, -e.P.hx + 0.5, 0) * d, z, hyp(x - p.x, z - p.z) > 2.5 ? 1 : 0.8, 0.15);
  face(p, b.x, b.z);
  // the ball within reach, loose or at a foot right in front of him: he goes for it
  const o = e.get(e.owner);
  // the last man does not let a runner walk it in: the ball within his reach, his foot goes in (surer the better the level); a ball loose in front
  // of him is cleared the same way
  const a = p.ai, bd = hyp(b.x - p.x, b.z - p.z);
  if (a.think <= 0 && p.st === ST.free && p.fooled <= e.t && bd < 1.9 && b.h < 0.6 && o && o.team !== p.team) {   // (only a ball at an opponent's foot: asked on a loose one it would be a move of his own — a drag-back into his own goal)
    a.think = [0.3, 0.24, 0.16][e.levelFor(p.team)] + e.rand() * 0.08;
    if (e.rand() < [0.6, 0.8, 0.95][e.levelFor(p.team)] * (0.7 + 0.5 * p.at.def)) e.ask(p.id, 'skill', 0.5);
  }
  return true;
}

/** The second defender: behind the presser on the line to goal, a step toward the most dangerous pass. */
function cover(e: CampEngine, p: EPlayer, o: EPlayer) {
  const b = e.ball, g = -e.dir(p.team) * e.P.hx, n = hyp(g - b.x, b.z) || 1;
  let x = b.x + ((g - b.x) / n) * 5.5, z = b.z + (-b.z / n) * 5.5;
  // the free man nearest our goal pulls the cover his way
  let danger: EPlayer | null = null, dd = Infinity;
  for (const q of e.players) if (q.team !== p.team && q !== o && !q.keeper) { const d = hyp(g - q.x, q.z); if (d < dd) { dd = d; danger = q; } }
  if (danger && dd < hyp(g - b.x, b.z)) { x = x * 0.6 + danger.x * 0.4; z = z * 0.6 + danger.z * 0.4; }
  go(p, x, z, 0.95, 0.5);
  face(p, b.x, b.z);
}

/** A man each, goal-side and a step toward the ball; mixed with the shape so the team keeps its width. */
function mark(e: CampEngine, p: EPlayer, r: TeamRead, o: EPlayer | null) {
  const b = e.ball, g = -e.dir(p.team) * e.P.hx;
  if (r.marks.size === 0) {
    // once per tick: the markers (all but the two nearest the ball) take the opponents nearest our goal, nearest first
    const free = r.order.slice(e.ownerTeam() === null ? 2 : 2).filter(q => !q.human);
    const opp = e.players.filter(q => q.team !== p.team && !q.keeper && q !== o).sort((x, y) => hyp(g - x.x, x.z) - hyp(g - y.x, y.z));
    for (const q of opp) {
      let best = -1, bd = Infinity;
      free.forEach((m, i) => { const d = hyp(m.x - q.x, m.z - q.z); if (d < bd) { bd = d; best = i; } });
      if (best < 0) break;
      r.marks.set(free[best].id, q); free.splice(best, 1);
    }
    r.marks.set(-1, p);
  }
  const s = shape(e, p, false, T2);
  let m = r.marks.get(p.id);
  // (a lesser side's marker watches the ball now and then: his man is free for a moment — its head, never its legs)
  { const lv = e.tac(p.team).on ? head(e, p.team) : 2; if (m && lv < 2 && ((e.t * 0.31 + p.id * 1.7) % 5) < [1.1, 0.45][lv]) m = undefined; }
  // (a big pitch: zones — a man who has left my zone is the next zone's; I hold my place in the block)
  if (m && e.P.hx > 25 && hyp(m.x - s.x, m.z - s.z) > 9 + 0.12 * e.P.hx) m = undefined;
  if (!m) { go(p, s.x, s.z, 0.85, 0.7); face(p, b.x, b.z); return; }
  // the back line marks from the line: its depth is the line's (the offside line held together), it slides across toward its man
  if (e.P.hx > 25 && backLine(e.shapes[p.team], e.P.hx).has(clamp(p.slot, 0, e.shapes[p.team].length - 1))) {
    const lx = s.x;                                                              // (a run in behind is offside, or the line drops as one with the ball)
    go(p, lx, m.z * 0.55 + s.z * 0.45, 0.95, 0.5); face(p, b.x, b.z); return;
  }
  const n = hyp(g - m.x, m.z) || 1, bn = hyp(b.x - m.x, b.z - m.z) || 1;
  const sh = [0, 0.25, 0.5][e.levelFor(p.team) === 1 && e.players.some(q => q.team === p.team && q.human) ? 1 : e.level];
  const gs = [3.4, 2.9, 2.3][e.levelFor(p.team) === 1 && e.players.some(q => q.team === p.team && q.human) ? 1 : e.level];   // goal-side, off him: he can take a pass, not turn into us freely
  const x = m.x + ((g - m.x) / n) * gs + ((b.x - m.x) / bn) * sh, z = m.z + (-m.z / n) * gs + ((b.z - m.z) / bn) * sh;
  // a marker stays between the ball and his own goal: a man left behind the ball is not followed upfield
  const d = e.dir(p.team), mx = x * 0.75 + s.x * 0.25, lim = b.x * d - 1;
  let gx = mx * d > lim ? lim * d : mx; const gz = z * 0.75 + s.z * 0.25;
  if (hyp(gx - b.x, gz - b.z) < 5) gx = b.x - d * 5;                          // and off the ball: the presser and the cover have it
  go(p, gx, gz, 0.95, 0.5);
  face(p, b.x, b.z);
}

/** A pass coming: on its line, already turned the way the play goes. */
function receive(e: CampEngine, p: EPlayer, r: TeamRead) {
  meet(e, p, T1);
  go(p, T1.x, T1.z, 1, 0.12);
  void r;
  // (Grand Camp) a ball coming to him in front of their goal: now and then he hits it first time — on the volley when it comes through the
  // air. Made up his mind once for this ball (a finisher more often than not); struck only when it is there to be struck.
  const a = p.ai, ps = e.pass;
  if (!ps || !e.tac(p.team).on || p.keeper) return;
  const d = e.dir(p.team), gx = d * e.P.hx, dist = hyp(gx - p.x, p.z);
  if (dist > 0.3 * e.P.hx + 3 || (gx - p.x) * d < 2.5) return;
  if (a.plan !== ps.t) { a.plan = ps.t; a.tz = e.rand() < clamp(0.18 + 0.9 * (p.at.fin - 0.5) + (p.trait === 'buteur' || p.trait === 'renard' ? 0.2 : 0), 0.1, 0.8) ? 1 : 0; }
  if (a.tz !== 1 || p.st !== ST.free || !e.canKick(p, true)) return;
  const k = e.players.find(q => q.team !== p.team && q.keeper), tz = (k && k.z > 0 ? -1 : 1) * (e.P.post - 0.7 - e.rand() * 0.8);
  p.aim = Math.atan2(gx - e.ball.x, tz - e.ball.z); a.tz = 0;
  e.ask(p.id, 'shot', clamp(0.5 + dist / 40 + e.rand() * 0.15, 0.45, 0.9));
}

/** `x` held back to the offside line (a step short of it) for an attacker off the ball. */
function onside(e: CampEngine, p: EPlayer, x: number): number {
  if (!e.offsides) return x;                                                    // (street football: no offside, the runs go on)
  const d = e.dir(p.team), line = e.offsideLine(p.team) - 0.4;
  return x * d > line ? line * d : x;
}

/** Off the ball, our ball: the best of a few spots round the place in the shape — open, a clear line from the ball, not on a teammate's toes. */
function support(e: CampEngine, p: EPlayer) {
  const a = p.ai, b = e.ball, d = e.dir(p.team);
  // (the man the play goes through: the one on the ball — or, a style on, the one our pass is on its way to: the others move before he has it)
  const T = e.tac(p.team), own0 = e.get(e.owner), h = own0 && own0.team === p.team ? own0 : T.on && e.pass && e.pass.team === p.team ? e.get(e.pass.to) : null;
  const brk = T.on && e.poss === p.team && e.t - e.possAt < T.breakT;
  // (a person's « △ » is on its way to being struck for him: he goes now, into the gap — the ball will be there)
  if (T.on && e.P.hx > 25 && a.run > e.t && own0 && own0.human && own0.st === ST.windup && own0.kTo === p.id) {
    const line = e.offsideLine(p.team);
    go(p, Math.min(p.x * d + 10, e.P.hx - 4) * d, gapZ(e, p, line), 1, 0.3); return;
  }
  // Petit Camp (no keeper): one stays back while his side attacks — the last man, behind the ball in the middle, so a ball lost does not leave
  // the small goal open to the first runner. He still shows for a pass back.
  if (e.P.post < 1.5 && lastMan(e, p.team) === p) {
    const x = clamp(b.x * d - 0.55 * e.P.hx, -e.P.hx + 3.2, -1.5) * d, z = clamp(b.z * 0.3, -2.5, 2.5);
    go(p, x, z, 0.85, 0.6); face(p, b.x, b.z); return;
  }
  // a person on the ball: one teammate makes the run for « △ » — into the space ahead, on the side away from the nearest defender (a small
  // court: short, diagonal, between them; a big pitch: in behind the line, onside when he sets off); a ball played to him is met in his stride
  { const o = e.get(e.owner);
    if (o && o !== p && o.team === p.team && o.human && runnerFor(e, o) === p) {
      const small = e.street, k = small ? 1 : 2;
      let near: EPlayer | null = null, nd = 9;
      for (const q of e.players) if (q.team !== p.team && !q.keeper) { const dd = hyp(q.x - p.x, q.z - p.z); if (dd < nd) { nd = dd; near = q; } }
      const away = near ? (p.z >= near.z ? 1 : -1) : (p.z >= 0 ? 1 : -1);
      const ahead = (small ? 6.5 : 12) + ((e.t * 0.9 + p.id) % 2) * k;
      let tx = clamp(Math.max(p.x * d, o.x * d) + ahead, -e.P.hx + 2, e.P.hx - (small ? 1.6 : 4)) * d, tz = clamp(p.z + away * (small ? 2.5 : 5), -e.P.hz + 1.5, e.P.hz - 1.5);
      if (e.offsides) { const line = e.offsideLine(p.team); if (p.x * d > line - 0.2) tx = (line - 0.6) * d; }
      if (((e.t * 0.55 + p.id * 0.41) % 3) < 2 || a.run > e.t) { go(p, tx, tz, 1, 0.3); p.call = e.t + 0.2; return; }
    }
  }
  // the overlap (a big pitch): the wide man of the back line goes round the outside of the teammate on the ball on his flank, into the space ahead
  if (e.P.hx > 25) {
    const f = e.shapes[p.team], s0 = f[clamp(p.slot, 0, f.length - 1)], o = T.on ? h : e.get(e.owner);
    if (o && o !== p && o.team === p.team && backLine(f, e.P.hx).has(p.slot) && Math.abs(s0[1]) > (T.on && T.push >= 1 && e.P.hx < 40 ? 0.3 : 0.5) * e.P.hz && Math.sign(o.z) === Math.sign(s0[1]) && Math.abs(o.z) > 0.35 * e.P.hz && o.x * d > -0.2 * e.P.hx) {
      const tx = clamp(o.x + d * 9, -e.P.hx + 3, e.P.hx - 4), tz = Math.sign(s0[1]) * (e.P.hz - 2.5);
      a.sx = onside(e, p, tx); a.sz = tz; p.call = e.t + 0.3; e.stats.overlaps += (hyp(p.x - o.x, p.z - o.z) < 6 && (p.x - o.x) * d > 0 ? 1 / 60 : 0);
      go(p, a.sx, a.sz, 1, 0.5); return;
    }
  }
  a.spot -= 1 / 60;
  if (a.spot <= 0) {
    a.spot = 0.55 + e.rand() * 0.5;
    const s = shape(e, p, true, T2), top = p.role === 'striker' || p.slot === e.shapes[p.team].length - 1, k = Math.min(2.2, Math.max(1, e.P.hx / 20));
    const o = T.on ? h : e.get(e.owner), near = o && o !== p ? hyp(o.x - p.x, o.z - p.z) : 99;
    let best = -Infinity;
    const cand: [number, number][] = [[0, 0], [4, 0], [-3, 0], [0, 4.5], [0, -4.5], [4, 4], [4, -4], [-2, 5], [-2, -5]];
    if (top) cand.push([8, 3], [8, -3], [11, 0]);
    const C: number[] = [];
    for (const [ox0, oz0] of cand) C.push(s.x + ox0 * k * d, s.z + oz0 * k, -(Math.abs(ox0 * k) + Math.abs(oz0 * k)) * 0.04);
    // the triangle: the two nearest to the man on the ball offer themselves either side of him — one ahead on the diagonal, one square — and
    // the next one behind him, the way back; each from his own part of the pitch (a centre-back does not leave his line for it)
    if (T.on && T.tri > 0 && h && h !== p) {
      const myD = hyp(p.x - h.x, p.z - h.z); let rk = 0;
      for (const q of e.players) if (q.team === p.team && q !== p && q !== h && !q.keeper && !q.human) { const D = hyp(q.x - h.x, q.z - h.z); if (D < myD || (D === myD && q.id < p.id)) rk++; }
      if (rk < 3) {
        const R = T.dist * (e.P.hx > 40 ? 1.15 : 0.95), sd = p.z >= h.z ? 1 : -1;
        const add = (ax: number, az: number) => { const x = h.x + ax * d, z = h.z + az; C.push(x, z, T.tri * 1.4 - Math.max(0, hyp(x - s.x, z - s.z) - 8 * k) * 0.5); };
        if (rk < 2) { add(R * 0.64, sd * R * 0.77); add(R * 0.15, sd * R); }
        if (rk >= 1) add(-R * 0.7, sd * R * 0.4);
      }
    }
    for (let ci = 0; ci < C.length; ci += 3) {
      const x = clamp(C[ci], -e.P.hx + 1.5, e.P.hx - 2.5), z = clamp(C[ci + 1], -e.P.hz + 1.2, e.P.hz - 1.2);
      let open = 7, lane = 4;
      const D = hyp(x - b.x, z - b.z) || 1, ux = (x - b.x) / D, uz = (z - b.z) / D;
      for (const q of e.players) {
        if (q.team === p.team) continue;
        open = Math.min(open, hyp(q.x - x, q.z - z));
        const t = (q.x - b.x) * ux + (q.z - b.z) * uz;
        if (t > 0.5 && t < D) lane = Math.min(lane, Math.abs((q.x - b.x) * uz - (q.z - b.z) * ux));
      }
      let crowd = 0;
      for (const q of e.players) if (q.team === p.team && q !== p) crowd += Math.max(0, 5 - hyp((q === o ? q.x : q.ai.sx || q.x) - x, (q === o ? q.z : q.ai.sz || q.z) - z));
      // show for the ball: 6 to 11 m from it is the distance of a good pass
      const dist = D < 4 ? -3 : D > 16 * k ? -(D - 16 * k) * 0.25 : 0;
      const sc = open * 0.55 + lane * 0.7 - crowd * 0.55 + dist + (x - b.x) * d * (top ? 0.12 : 0.05) + C[ci + 2] - (near < 99 && D > 22 ? 1 : 0);
      if (sc > best) { best = sc; a.sx = x; a.sz = z; }
    }
  }
  // the run in behind (a big pitch): a front man, onside now, goes beyond the line when a teammate has the ball and time to play it
  // (a style on: he goes for the gap between two of their defenders; the ball just won — the break — he goes at once, and a midfielder with him)
  if (e.P.hx > 25 && (p.role === 'striker' || p.role === 'winger' || (brk && p.role === 'allrounder')) && e.offsides) {
    const o = T.on ? h : e.get(e.owner), line = e.offsideLine(p.team);
    if (o && o.team === p.team && o !== p && p.x * d < line - 0.3 && (brk || o.x * d > -0.35 * e.P.hx) && line - o.x * d > (brk ? 4 : 8)) {
      let time = 9; for (const q of e.players) if (q.team !== p.team && !q.keeper) time = Math.min(time, hyp(q.x - o.x, q.z - o.z));
      if (time > (brk ? 2 : 3.5) && (brk || ((e.t * 0.7 + p.id * 0.37) % 4) < 4 * (T.runs + (T.on && o.human ? 0.2 : 0) + (p.trait === 'renard' || p.trait === 'fusee' ? 0.25 : 0)))) {
        go(p, (line + 9) * d, T.on ? gapZ(e, p, line) : clamp(p.z * 0.8, -e.P.hz + 3, e.P.hz - 3), 1, 0.4); p.call = e.t + 0.25; a.run = e.t + 0.4; return;
      }
    }
  }
  // level with the last defender at most: a forward run waits on the line (the ball played, he goes)
  a.sx = onside(e, p, a.sx);
  const far = hyp(a.sx - p.x, a.sz - p.z);
  go(p, a.sx, a.sz, far > 5 ? 1 : 0.65, 0.4);
  face(p, b.x, b.z);
}

// ------------------------------------------------------------------ on the ball
interface PassOpt { p: EPlayer; score: number; lob: boolean }
/**
 * A restart of ours: the two teammates nearest the ball offer themselves — at a throw-in one down the line and one short infield, at a corner one
 * short, at a goal clearance one wide on each side — moving a little in their spot (a check away, a step back) so the taker sees them free.
 * False: not one of those two (he takes his place in the shape).
 */
function showFor(e: CampEngine, p: EPlayer): boolean {
  const k = e.spotKind, b = e.ball, d = e.dir(p.team);
  if (k !== 'kick-in' && k !== 'corner' && k !== 'goal-kick') return false;
  const mates = e.players.filter(q => q.team === p.team && !q.keeper && q.id !== e.taker).sort((a, c) => hyp(a.x - e.spotX, a.z - e.spotZ) - hyp(c.x - e.spotX, c.z - e.spotZ) || a.id - c.id);
  const i = mates.indexOf(p); if (i < 0 || i > 1) return false;
  const s = e.spotZ >= 0 ? 1 : -1, wob = Math.sin(e.t * 1.4 + p.id * 1.7);
  let tx: number, tz: number;
  if (k === 'kick-in') { tx = i === 0 ? e.spotX + d * (6 + wob) : e.spotX - d * (1 + 0.6 * wob); tz = i === 0 ? s * (e.P.hz - 2.2) : s * (e.P.hz - 6.5 - 0.8 * wob); }
  else if (k === 'corner') { if (i > 0) return false; tx = d * (e.P.hx - 4 - wob); tz = s * (e.P.hz - 5.5); }
  else { tx = -d * (e.P.hx - 7 - wob); tz = (i === 0 ? 1 : -1) * (e.P.hz - 4); }
  tx = clamp(tx, -e.P.hx + 1, e.P.hx - 1); tz = clamp(tz, -e.P.hz + 1, e.P.hz - 1);
  go(p, tx, tz, 0.85, 0.35);
  if (hyp(p.mx, p.mz) < 0.15) p.aim = Math.atan2(b.x - p.x, b.z - p.z);
  p.call = e.t + 0.2;
  return true;
}
/** The teammates worth a pass, the best one: free, the line to him clear, further up; a person gets the ball (more so when calling). */
function bestPass(e: CampEngine, p: EPlayer, set = false): PassOpt | null {
  const b = e.ball, d = e.dir(p.team);
  // pressed in our own half: the ball back to the keeper is a real option (he plays it on with his feet: CampEngine.backPass)
  let pressed = 99; for (const o of e.players) if (o.team !== p.team && !o.keeper) pressed = Math.min(pressed, hyp(o.x - p.x, o.z - p.z));
  const backOk = !set && !e.street && pressed < 3.2 && b.x * d < -e.P.hx * 0.25;
  let best: PassOpt | null = null;
  const T = e.tac(p.team), lv = T.on ? head(e, p.team) : 2, reach = 30 + (e.P.hx > 25 ? T.long * 16 : 0);
  // (the ball kept a while without getting anywhere: the side looks forward more and more — patience is for finding the pass, not for its own sake)
  const probe = T.on && e.poss === p.team ? 1 + clamp((e.t - e.possAt - 6) / 8, 0, 1) * (T.prog < 1 ? 1.1 : 0.4) : 1;
  for (const q of e.players) {
    if (q.team !== p.team || q === p || q.st === ST.down) continue;
    if (q.keeper && (set || (q.x - b.x) * d > -4)) continue;
    const D = hyp(q.x - b.x, q.z - b.z);
    if (D < 3 || D > reach) continue;
    const ux = (q.x - b.x) / D, uz = (q.z - b.z) / D, vavg = 12;
    let risk = 0, open = 7;
    for (const o of e.players) {
      if (o.team === p.team) continue;
      open = Math.min(open, hyp(o.x - q.x, o.z - q.z));
      const s = (o.x - b.x) * ux + (o.z - b.z) * uz;
      if (s < 0.2 || s > D - 0.4) continue;
      const off = Math.abs((o.x - b.x) * uz - (o.z - b.z) * ux);
      if (s < 2.2 && off < 0.75) { risk += 2; continue; }                      // a man right on the ball's way out
      const tb = s / vavg, to = Math.max(0, off - 0.55) / o.pace + 0.12;
      if (to < tb) risk += 1 - to / tb + 0.35;
    }
    if (!set && e.offsides && e.offsideAt(q)) continue;                                      // never to a man in an offside position
    const prog = (q.x - b.x) * d, gd = hyp(d * e.P.hx - q.x, q.z);
    // (the side's way: the long ball up to a front man — over everybody — is a pass of its own for those who play it)
    const front = q.role === 'striker' || q.role === 'winger', up = T.long > 0.3 && D > 20 && front && open > 2.5 && prog > 10;
    const lob = (risk > 0.5 && D > 12 && open > 3.5) || up;
    const big = Math.max(0, e.P.hx / 20 - 1);
    // (a man on him: the ball out of there first — to whoever is free, forward or not)
    const tight = T.on && pressed < 3 ? 0.45 : 1;
    let score = prog * (0.22 + 0.08 * big) * T.prog * probe * tight - (prog < -3 ? big * 0.6 * T.prog * tight : 0) + Math.min(open, 6) * 0.42 - (lob ? 0.9 : risk * 2.6 * T.safe) - Math.abs(D - T.dist) * (T.on ? 0.1 : 0.06) + (gd < 13 ? 1.3 : 0) - (q.keeper ? (backOk && open > 5 && risk < 0.3 ? -1.2 : 2) : 0);
    if (T.on) score += (up ? T.long * 1.3 : 0) + (Math.abs(q.z) > 0.3 * e.P.hz ? e.trait[p.team].flank * Math.sign(q.z) * 0.5 : 0) + (lv < 2 ? (e.rand() - 0.5) * [1.6, 0.7][lv] : 0);
    if (q.human) score += 0.9 + (q.call > e.t ? 3.2 : 0) + (open > 3 && prog > 0 ? 0.8 : 0);
    if (!best || score > best.score) best = { p: q, score, lob };
  }
  return best;
}
/** The teammate who makes the run when a person has the ball: the one going furthest forward with the most room (in Petit Camp never the last
 *  man), kept for a second and a half so the run is one run, not a dance. */
const RUNS = new WeakMap<CampEngine, Map<number, { id: number; until: number }>>();
function runnerFor(e: CampEngine, o: EPlayer): EPlayer | null {
  let RUN = RUNS.get(e); if (!RUN) RUNS.set(e, RUN = new Map());
  const key = o.team, cur = RUN.get(key), keep = cur && cur.until > e.t ? e.get(cur.id) : null;
  if (keep && keep.team === o.team && keep !== o && !keep.human && keep.st !== ST.down) return keep;
  const d = e.dir(o.team), last = e.street ? lastMan(e, o.team) : null;
  let best: EPlayer | null = null, bs = -Infinity;
  for (const q of e.players) {
    if (q.team !== o.team || q === o || q.keeper || q.human || q === last || q.st === ST.down) continue;
    let room = 9; for (const x of e.players) if (x.team !== o.team && !x.keeper) room = Math.min(room, hyp(x.x - q.x, x.z - q.z));
    const D = hyp(q.x - o.x, q.z - o.z), sc = (q.x - o.x) * d * 0.25 + room * 0.5 - Math.abs(D - (e.street ? 7 : 14)) * 0.12;
    if (sc > bs) { bs = sc; best = q; }
  }
  if (best) RUN.set(key, { id: best.id, until: e.t + 1.6 });
  return best;
}
/** Passes to the best teammate (or `to`); false: nobody to pass to. */
function passBest(e: CampEngine, p: EPlayer, set: boolean, opt?: PassOpt | null): boolean {
  const o = opt ?? bestPass(e, p, set), b = e.ball;
  if (!o) {
    if (!set) return false;
    p.aim = e.dir(p.team) > 0 ? Math.PI / 2 : -Math.PI / 2; e.ask(p.id, 'pass', 0.4);
    return true;
  }
  p.aim = Math.atan2(o.p.x - b.x, o.p.z - b.z);
  e.ask(p.id, 'pass', o.lob ? 0.9 : 0.5);
  if (p.st === ST.windup) { p.kTo = o.p.id; p.kDir = p.aim; if (p.id !== e.thrower) { p.k = o.lob ? 1 : 0; if (o.lob) p.d = 0.15; } }
  return true;
}

function onBall(e: CampEngine, p: EPlayer) {
  const a = p.ai, b = e.ball, d = e.dir(p.team), gx = d * e.P.hx;
  const lv = e.players.some(q => q.team === p.team && q.human) ? 1 : e.level;
  // (a style on: the ball just come to him, he decides now — what he had in his head before it is another play's; a man closing, it goes first time)
  const T0 = e.tac(p.team);
  if (T0.on && p.held < 0.05 && a.think > 0.06) a.think = 0.06;
  // keep going the way last decided between two decisions
  if (a.think > 0) { p.mx = Math.sin(a.pd); p.mz = Math.cos(a.pd); p.aim = a.pd; return; }
  a.think = [0.45, 0.36, 0.26][lv] + e.rand() * 0.12;
  let press = 9, front: EPlayer | null = null;
  for (const o of e.players) {
    if (o.team === p.team || o.keeper || o.st === ST.down) continue;
    const dd = hyp(o.x - b.x, o.z - b.z);
    if (dd < press) { press = dd; front = o; }
  }
  // (Petit Camp, a person closing on him: he decides quicker — the ball is moved on before the tackle comes)
  if (e.street && front?.human && press < 3) a.think = Math.min(a.think, 0.16 + e.rand() * 0.06);
  const dist = hyp(gx - b.x, b.z);
  const ang = Math.abs(Math.atan2(e.P.post - b.z, Math.abs(gx - b.x)) - Math.atan2(-e.P.post - b.z, Math.abs(gx - b.x)));
  const mateHuman = e.players.some(q => q.team === p.team && q.human);
  // a shot: in range, the goal open enough; a teammate of a person shoots a little less, and passes to them more
  // (the lesser opponents come closer before they shoot, and take fewer of their chances)
  const small = e.players.length <= 8;                                  // 3 against 3: fewer legs between the ball and the goal
  // (his kind: a finisher shoots from further and more readily, a defender hardly ever)
  // (a style on: a side that reads the game has a go when the goal is open — from the edge of the box at the better levels)
  const range = (mateHuman && e.P.post >= 1.5 ? 15 : (T0.on ? [12, 15.5, 18] : [10.5, 12.5, 13])[lv] * (small ? 0.82 : 1)) * (1 + 0.4 * (p.at.fin - 0.6)) * clamp(e.P.post / 3, 0.85, 1.25), eager = clamp(0.62 + 0.62 * p.at.fin, 0.8, 1.2) * (p.trait === 'buteur' ? 1.25 : 1);   // (his own way: the finisher has a go)   // (a bigger goal is gone for from further)
  // (a small goal from range is a wasted ball: the street's players work it closer — inside seven or eight metres — and only now and then try their luck)
  // (Petit Camp: the street's players have a go — from inside ten metres more often than not, now and then from further)
  // (against a person's side the chances are fewer: they are taken from a little further out)
  const vsPerson = e.players.some(q => q.team !== p.team && q.human);
  if ((e.P.post < 1.5 ? dist < (small ? 8.2 : 10.2) + (vsPerson ? 1.3 : 0) || (dist < 12.5 && e.rand() < (vsPerson ? 0.3 : 0.12)) : (dist < range && ang > 0.3) || (dist < 8.5 && ang > 0.17)) && e.canKick(p, true) && e.rand() < eager * (mateHuman ? 0.55 + 0.2 * p.skill : (e.P.post < 1.5 ? [0.55, 0.75, 0.85] : [0.4, 0.6, 0.66])[lv] * (small ? 0.7 : 1))) {
    const k = e.players.find(q => q.team !== p.team && q.keeper);
    const side = k ? (k.z > b.z * 0.15 ? -1 : 1) : e.rand() < 0.5 ? 1 : -1;
    const tz = e.P.post < 1.5 ? side * e.P.post * (0.15 + 0.5 * e.rand()) : side * (1.8 + 0.85 * e.rand());   // (a small goal: inside its posts)
    // blocked by a body right in front: not this time
    let blocked = false;
    const sx = gx - b.x, sz = tz - b.z, sn = hyp(sx, sz) || 1;
    for (const o of e.players) if (o.team !== p.team && !o.keeper) { const t = ((o.x - b.x) * sx + (o.z - b.z) * sz) / sn; if (t > 0.3 && t < 2.6 && Math.abs((o.x - b.x) * sz - (o.z - b.z) * sx) / sn < 0.5) blocked = true; }
    if (blocked && dist < 9 && e.rand() < 0.3) blocked = false;                      // (close in, now and then struck anyway: a block is a fair outcome)
    if (!blocked) { p.aim = Math.atan2(sx, sz); p.mx = Math.sin(p.aim) * 0.6; p.mz = Math.cos(p.aim) * 0.6; e.ask(p.id, 'shot', clamp(0.42 + dist / 34 + e.rand() * 0.15, 0.4, 0.92)); return; }
  }
  // a big pitch: a runner in behind (a striker or a winger going through the line, onside as the ball is played) gets the ball into his run
  const T = e.tac(p.team), brk = T.on && e.poss === p.team && e.t - e.possAt < T.breakT;
  if (e.P.hx > 25 && press > (brk ? 2.2 : 3.2) && e.canKick(p) && e.rand() < T.through * (p.trait === 'meneur' ? 1.7 : 1)) {
    const line = e.offsideLine(p.team);
    for (const q of e.players) {
      if (q.team !== p.team || q === p || !(q.ai.run > e.t) || q.x * d > line + 0.2 || q.vx * d < 3) continue;
      const tx = q.x + d * 7, tz = q.z + q.vz * 0.6; let free = true;
      for (const o of e.players) if (o.team !== p.team && !o.keeper && hyp(o.x - tx, o.z - tz) < 4) free = false;
      if (!free || hyp(tx - b.x, tz - b.z) > 38 || (gx - tx) * d < 9) continue;                    // (not into the keeper's arms)
      if (T.on && tx * d < line - 1) continue;                                                     // (a style on: a through ball goes behind their line, not to feet)
      p.aim = Math.atan2(tx - b.x, tz - b.z); p.mx = Math.sin(p.aim) * 0.4; p.mz = Math.cos(p.aim) * 0.4;
      e.ask(p.id, 'through', 0.55, q.id); return;
    }
  }
  // a style on — out wide and deep in their half: the cross, to a man arriving in the box
  if (T.on && e.P.hx > 25 && e.canKick(p) && (gx - b.x) * d < 0.36 * e.P.hx && Math.abs(b.z) > e.P.post + 0.22 * e.P.hz && e.rand() < (press < 3 ? 0.75 : 0.4)) {
    let to: EPlayer | null = null, ts = 2.2;
    for (const q of e.players) {
      if (q.team !== p.team || q === p || q.keeper || e.offsideAt(q)) continue;
      const qg = hyp(gx - q.x, q.z); if (qg > 0.34 * e.P.hx || Math.abs(q.z) > e.P.post + 0.16 * e.P.hz || hyp(q.x - b.x, q.z - b.z) < 9) continue;
      let open = 6; for (const o of e.players) if (o.team !== p.team && !o.keeper) open = Math.min(open, hyp(o.x - q.x, o.z - q.z));
      const sc = open - qg * 0.08 + (q.role === 'striker' ? 0.8 : 0);
      if (sc > ts) { ts = sc; to = q; }
    }
    if (to && passBest(e, p, false, { p: to, score: 9, lob: true })) return;
  }
  const pass = bestPass(e, p);
  const drib = dribble(e, p);
  // a style on — nobody of theirs between him and the goal: he goes, the ball is his to take in (a teammate better placed in front of goal still gets it)
  let clear = T.on && e.P.hx > 25 && b.x * d > -0.1 * e.P.hx;
  if (clear) for (const o of e.players) if (o.team !== p.team && !o.keeper && (o.x - b.x) * d > -1.5 && Math.abs(o.z - b.z) < 9 + (o.x - b.x) * d * 0.25) { clear = false; break; }
  if (clear && !(pass && hyp(gx - pass.p.x, pass.p.z) < dist - 6 && pass.score > 2)) { a.pd = Math.atan2(gx - b.x, -b.z * 0.6); p.mx = Math.sin(a.pd); p.mz = Math.cos(a.pd); p.aim = a.pd; a.think = 0.15; return; }
  const corner = Math.abs(b.x) > e.P.hx - 4 && b.x * d > 0 && Math.abs(b.z) > e.P.post + 1.5;
  // (his kind: the playmaker looks for the pass, the winger keeps it and runs)
  const style = 2.2 * (p.at.agi - 0.6) - 2.4 * (p.at.pas - 0.6);
  // (on a big pitch, space ahead is to be run into: a free man carries it up instead of passing it square)
  const carry = drib.score > 4 ? Math.min(2.4, (e.P.hx / 20 - 1) * 1.6) : 0;
  const want = press < 2.4 || corner ? (T.on ? -1.8 - 0.6 * T.pass : -0.4 + 0.5 * style) : T.on && press < 3.6 ? 0.4 + 0.5 * style - T.pass : p.held > T.hold + carry ? 0.6 : drib.score * 0.55 + 2.4 + style + carry - T.pass + (T.on && b.x * d > 0.35 * e.P.hx ? 1.2 : 0) + (brk && drib.score > 4 ? 1.5 : 0) + (p.trait === 'dribbleur' ? 1.5 : p.trait === 'meneur' ? -0.7 : 0);   // (his own way: the dribbler keeps it, the playmaker moves it)   // (in their third he takes his man on)
  if (pass && e.canKick(p) && (pass.score > want || (pass.p.human && pass.p.call > e.t && pass.score > -1.5))) { if (passBest(e, p, false, pass)) return; }
  // Petit Camp: the meter full, the ball his past halfway — DOFF
  if (e.street && e.doff[p.team].m >= 1 && p.x * d > -2) e.ask(p.id, 'doff');
  // a defender closing in front: a skill move, now and then (the street's players more often, and chained)
  if (front && press < 3.4 && press > 1.1 && e.t - p.skillAt > (e.street ? 0.5 : 1.4) && e.rand() < (0.1 + 0.3 * p.skill) * [0.5, 0.8, 1][lv] * (e.street ? (e.doffOn(p.team) ? 3 : 1.7) : 1) * clamp(0.3 + 1.4 * (p.at.agi + p.at.ctl - 0.9), 0.4, 1.8) * (p.trait === 'dribbleur' ? 1.5 : 1)) {
    const fx = Math.sin(p.f), fz = Math.cos(p.f), lat = (front.x - p.x) * fz - (front.z - p.z) * fx;
    const ahead = ((front.x - p.x) * fx + (front.z - p.z) * fz) / (press || 1);
    if (ahead > 0.6) {
      // cut to the side he is not on (the side with more pitch when he is square)
      const side = Math.abs(lat) > 0.25 ? -Math.sign(lat) : (p.z > 0 ? -1 : 1) * d;
      // (the street's players have the whole book: straight at him — through his legs, over his head —, the cut, the sole roll, the turn)
      const pick = e.street ? e.rand() : 1, y = p.f + side * (pick < 0.3 ? 0 : pick < 0.5 ? 1.6 : 0.75 + e.rand() * 0.3);
      if (!e.street && e.rand() < 0.3) { p.mx = p.mz = 0; } else { p.mx = Math.sin(y); p.mz = Math.cos(y); p.aim = y; a.pd = y; }
      e.ask(p.id, 'skill', 0.5);
      a.think = 0.45;
      return;
    }
  }
  a.pd = Math.atan2(drib.dx, drib.dz);
  p.mx = drib.dx; p.mz = drib.dz; p.aim = a.pd;
}

const OFFS = [0, -0.45, 0.45, -0.9, 0.9, -1.5, 1.5], OFFS2 = [...OFFS, -2.3, 2.3, Math.PI];
/** The way to run with the ball: toward goal, round the defenders, inside the lines. */
function dribble(e: CampEngine, p: EPlayer): { dx: number; dz: number; score: number } {
  const b = e.ball, d = e.dir(p.team), gx = d * e.P.hx;
  const base = Math.atan2(gx - b.x, clamp(-b.z, -2, 2) * 0.5 - b.z * 0.5);
  let best = { dx: d, dz: 0, score: -Infinity };
  // (a style on: he may turn away from a man with it — back the way he came — rather than run it into him)
  for (const off of e.tac(p.team).on ? OFFS2 : OFFS) {
    const y = base + off, dx = Math.sin(y), dz = Math.cos(y);
    let near = 7;
    for (const s of [2, 4]) { const qx = b.x + dx * s, qz = b.z + dz * s; for (const o of e.players) if (o.team !== p.team && !o.keeper) near = Math.min(near, hyp(o.x - qx, o.z - qz) + (s - 2) * 0.5); }
    const qx = b.x + dx * 3.5, qz = b.z + dz * 3.5;
    const edge = Math.abs(qz) > e.P.hz - 1.2 || Math.abs(qx) > e.P.hx - 0.6 ? 5 : 0;
    const turn = Math.abs(wrap(y - p.f)) * 0.25;
    const score = near * 0.7 - Math.abs(off) * 0.9 - edge - turn;
    if (score > best.score) best = { dx, dz, score };
  }
  return best;
}

// ------------------------------------------------------------------ building from the back
/**
 * Our keeper has the ball: the deepest two split wide to the edges of his box, the next one drops into the space in front of it to show, the
 * others push up into their shape (the wide men high, a forward on the last line for the long one). Each moves to stand free of his marker.
 */
function buildUp(e: CampEngine, p: EPlayer, g: EPlayer) {
  const d = e.dir(p.team), own = -d * e.P.hx, f = e.shapes[p.team], big = e.P.hx > 40;
  // (the side's places from the deepest)
  const order = e.players.filter(q => q.team === p.team && !q.keeper && q.st !== ST.down).sort((a, c) => f[clamp(a.slot, 0, f.length - 1)][0] - f[clamp(c.slot, 0, f.length - 1)][0] || a.id - c.id);
  const i = order.indexOf(p), box = big ? 17 : 11;
  let tx: number, tz: number;
  if (i === 0 || i === 1) {
    // the two centre-backs: either side of the box's edge, level with it
    const side = order.length > 1 ? (f[clamp(order[0].slot, 0, f.length - 1)][1] <= f[clamp(order[1].slot, 0, f.length - 1)][1] ? (i === 0 ? -1 : 1) : (i === 0 ? 1 : -1)) : 1;
    tx = own + d * (box - 1); tz = side * (big ? 20 : 12);
  } else if (i === 2) {
    // the one who drops: in front of the box, on the keeper's side of the pitch
    tx = own + d * (box + (big ? 9 : 6)); tz = clamp(g.z * 0.4, -6, 6);
  } else {
    const s = shape(e, p, true, T2); tx = s.x; tz = s.z;
  }
  // free of the nearest opponent: a step away from him
  let near: EPlayer | null = null, nd = 4;
  for (const o of e.players) if (o.team !== p.team && !o.keeper) { const dd = hyp(o.x - tx, o.z - tz); if (dd < nd) { nd = dd; near = o; } }
  if (near) { const k = (4 - nd) / (nd || 1); tx += (tx - near.x) * k * 0.8; tz += (tz - near.z) * k * 0.8; }
  tx = clamp(tx, -e.P.hx + 2, e.P.hx - 2); tz = clamp(tz, -e.P.hz + 1.2, e.P.hz - 1.2);
  go(p, onside(e, p, tx), tz, 0.85, 0.5);
  face(p, g.x, g.z);
  if (i === 2 && hyp(p.x - tx, p.z - tz) < 2) p.call = e.t + 0.3;
}
/**
 * The keeper's choice with the ball: in his hands — rolled out to a defender free at the edge of the box, thrown to a man further out, or kicked
 * long to the forward when nobody short is free; at his feet — passed to a free defender, lofted forward, or cleared when he is pressed.
 */
function gkChoose(e: CampEngine, p: EPlayer, hands: boolean, press = 99) {
  const d = e.dir(p.team), up = d > 0 ? Math.PI / 2 : -Math.PI / 2;
  if (!hands && press < 3.2) { const q = e.gkTarget(p, up, 1.3, 20, 60); e.gkFeet(p, q ? 'lob' : 'clear', q?.id ?? -1, q ? -1 : up + (p.z >= 0 ? 0.35 : -0.35) * d, 1); return; }
  const short = e.gkTarget(p, up, 1.75, 5, hands ? 22 : 26);
  const mid = hands ? e.gkTarget(p, up, 1.4, 16, 38) : null;
  const open = (q: EPlayer | null) => { if (!q) return 0; let m = 9; for (const o of e.players) if (o.team !== p.team) m = Math.min(m, hyp(o.x - q.x, o.z - q.z)); return m; };
  // the side's way: a breaking side's keeper throws it at once to the man free furthest up; a direct side's goes long unless a defender is
  // quite alone; a side that keeps the ball plays it short whenever it can
  const T = e.tac(p.team);
  if (T.gk === 'quick' && hands) { const q = e.gkTarget(p, up, 1.3, 18, 62); if (q && open(q) > 5) { e.gkHand(p, hyp(q.x - p.x, q.z - p.z) > 34 ? 'punt' : 'throw', q.id, -1); return; } }
  if (T.gk === 'long' && !(short && open(short) > 9)) { const q = e.gkTarget(p, up, 1.2, 25, 75); if (hands) e.gkHand(p, 'punt', q?.id ?? -1, up); else e.gkFeet(p, 'lob', q?.id ?? -1, up, 1); return; }
  if (short && open(short) > (hands ? 4 : 5) - (T.gk === 'short' ? 1 : 0)) { if (hands) e.gkHand(p, 'roll', short.id, -1); else e.gkFeet(p, 'pass', short.id, -1, 0.5); return; }
  if (mid && open(mid) > 4.5) { e.gkHand(p, 'throw', mid.id, -1); return; }
  const long = e.gkTarget(p, up, 1.2, 25, 70);
  if (hands) e.gkHand(p, 'punt', long?.id ?? -1, up);
  else if (press > 7 && p.held < 1.6 && short) return;                                // (time: he waits for a man to come free)
  else e.gkFeet(p, 'lob', long?.id ?? -1, up, 1);
}

// ------------------------------------------------------------------ the keeper
function keeper(e: CampEngine, p: EPlayer, opp: TeamRead) {
  const b = e.ball, d = e.dir(p.team), own = -d * e.P.hx, a = p.ai;
  a.think -= 1 / 60;
  const turnTo = (x: number, z: number) => { const want = Math.atan2(x - p.x, z - p.z); p.f = wrap(p.f + clamp(wrap(want - p.f), -0.2, 0.2)); p.aim = p.f; };
  if (p.st === ST.hold) {
    p.mx = p.mz = 0;
    turnTo(own + d * 10, 0);
    // he holds it, looks up while his side shows for it (a person of his side chooses with a button: CampEngine.gkCommand); then the best ball
    const person = e.players.some(q => q.team === p.team && q.human);
    if (p.t < (person ? 4.2 : e.tac(p.team).gk === 'quick' ? Math.min(p.d, 0.7) : p.d)) return;
    gkChoose(e, p, true);
    return;
  }
  if (p.st !== ST.free) return;
  // the ball at his feet (a pass back to him: no hands): a touch to settle, a look, then a pass to a man free — or cleared when he is pressed
  if (e.owner === p.id && e.phase === 'play') {
    p.mx = p.mz = 0;
    turnTo(own + d * 12, b.z * 0.3);
    let press = 99; for (const o of e.players) if (o.team !== p.team) press = Math.min(press, hyp(o.x - p.x, o.z - p.z));
    const person = e.players.some(q => q.team === p.team && q.human);
    if (!e.canKick(p) || p.held < (press < 3.5 ? 0.15 : person ? 1.1 : 0.45)) return;
    if (a.think > 0) return;
    a.think = 0.2;
    gkChoose(e, p, false, press);
    return;
  }
  // our ball, back in our half: he steps up behind it — the pass back is always on
  if (e.ownerTeam() === p.team && e.owner >= 0 && e.phase === 'play' && (b.x - own) * d < e.P.hx * 0.9) {
    const o2 = e.get(e.owner);
    if (o2 && !o2.keeper) {
      const back = clamp(((o2.x - own) * d) * 0.22, 2, e.P.hx > 40 ? 11 : 7);
      go(p, own + d * back, clamp(o2.z * 0.3, -e.P.post * 1.4, e.P.post * 1.4), 0.6, 0.3); turnTo(b.x, b.z);
      return;
    }
  }
  // a ball played back to him: he goes to meet it (on his feet)
  if (e.pass && e.pass.to === p.id && e.phase === 'play') { meet(e, p, T1); go(p, T1.x, T1.z, 1, 0.08); turnTo(b.x, b.z); return; }
  if (e.phase !== 'play') { go(p, own + d * 0.9, 0, 0.6, 0.2); turnTo(b.x, b.z); return; }
  const dist = hyp(b.x - own, b.z), sp = hyp(b.vx, b.vz);
  // a shot: where it crosses his line, a dive after the time it takes him to see it
  if (sp > 8 && b.vx * d < -3) {
    const P = e.path, lineX = p.x;
    for (let k = 1; k < PATH_N; k++) {
      const x = P[k * 3];
      if ((x - lineX) * d > 0) continue;
      const z = P[k * 3 + 1], h = P[k * 3 + 2], t = k * PATH_DT;
      if (Math.abs(z) > e.P.post + 0.7 || h > e.P.bar + 0.4) break;
      if (a.react <= 0) a.react = e.t + 0.3 - 0.16 * p.skill + e.rand() * 0.06;
      const need = z - p.z;
      if (Math.abs(need) < 0.55 && h < 1.9) { p.mx = 0; p.mz = clamp(need * 3, -1, 1); turnTo(b.x, b.z); return; }
      if (e.t >= a.react) { e.dive(p, z, h, Math.max(0.1, t)); a.react = 0; }
      else { p.mx = 0; p.mz = Math.sign(need); }
      return;
    }
  } else a.react = 0;
  const o = e.get(e.owner);
  // a man through on goal with the ball at his feet, nobody of ours on him: the keeper comes out by himself (sooner the better he is)
  const runIn = o ? ((own - o.x) * o.vx + (0 - o.z) * o.vz) / ((hyp(own - o.x, o.z) || 1)) : 0;          // his pace toward our goal
  if (o && o.team !== p.team && !o.keeper && b.h < 0.6 && o.st === ST.free && runIn > 3 && dist < 10 - 2 * (1 - p.skill)) {
    let cover = false;
    for (const q of e.players) if (q.team === p.team && !q.keeper && hyp(q.x - o.x, q.z - o.z) < 1.4) cover = true;
    if (!cover) e.rushUntil[p.team] = e.t + 0.3;
  }
  // called out by a person of his team: straight at the ball, as far as the edge of his third
  if (e.rushUntil[p.team] > e.t && dist < 15 && !(o && o.team === p.team)) { const at = e.ballAt(0.2, T3); go(p, at.x, at.z, 1, 0.05); turnTo(b.x, b.z); return; }
  // a ball loose in his area that he reaches first: he comes for it
  if (!o && Math.abs(b.x - own) < 8 && Math.abs(b.z) < 8 && b.h < 1.6 && sp < 9) {
    const mine = hyp(b.x - p.x, b.z - p.z) / p.pace;
    const theirs = opp.order[0] ? opp.time.get(opp.order[0].id) ?? 9 : 9;
    if (mine < theirs + 0.15 && !(e.pass && e.pass.team === p.team)) { const at = e.ballAt(Math.min(0.5, mine), T3); go(p, at.x, at.z, 1, 0.05); turnTo(b.x, b.z); return; }
  }
  // the angle: on the line from the goal's centre to the ball, further out as it comes closer (a man through on goal: out to meet him)
  let out = clamp(0.9 + dist * 0.07, 0.9, 2.6);
  if (o && o.team !== p.team && dist < 11) {
    let alone = true;
    for (const q of e.players) if (q.team === p.team && !q.keeper && hyp(q.x - o.x, q.z - o.z) < 2.2) alone = false;
    if (alone) out = clamp(dist * 0.45, 1.5, 4.6);
  }
  const ux = (b.x - own) / (dist || 1), uz = b.z / (dist || 1);
  go(p, own + ux * out, clamp(uz * out, -e.P.post + 0.35, e.P.post - 0.35), dist < 14 ? 1 : 0.7, 0.12);
  turnTo(b.x, b.z);
  void BODY;
}

const T1 = { x: 0, z: 0 }, T2 = { x: 0, z: 0 }, T3 = { x: 0, z: 0, h: 0 };
