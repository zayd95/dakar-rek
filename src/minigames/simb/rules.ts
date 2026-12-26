/**
 * The simb, pure: the drums say a phrase, the lion says it back with his feet. Three strokes: the open hand in the middle (gin), the stick (tan), the slap (pax). Between the phrases the drums
 * hold their breath and the lion looks for whoever got in without a ticket. The circle's heat is the life: cold, and people go home. Time is in beats; the stage tells which beat is being heard.
 */
export type Stroke = 0 | 1 | 2;
export const STROKES = ['Gin', 'Tan', 'Pax'] as const;
export interface Note { b: number; s: Stroke }
export interface Call { kind: 'call'; bpm: number; len: 4 | 8; notes: readonly Note[]; /** No drawing of it: only the ear. */ ear: boolean }
export interface Hunt { kind: 'hunt'; bpm: number; len: 8; n: number; who: number; /** What the cheat holds up instead: nothing, a leaf, a banknote. */ trick: 0 | 1 | 2; /** Beats the tickets stay up. */ show: number }
export interface Solo { kind: 'solo'; bpm: number; len: 16 }
export type Round = Call | Hunt | Solo;
export const S = { perfect: 0.06, good: 0.125, start: 55, rounds: 13 } as const;
const P = (t: string): Note[] => t.split(' ').map(x => ({ b: parseFloat(x.slice(1)), s: 'gtp'.indexOf(x[0]) as Stroke }));
/** Phrases by difficulty (our own, in the way a sabar talks: the low stroke on one, answers off the beat). */
const BOOK: Note[][][] = [
  [P('g0 g2'), P('g0 t1 g2'), P('g0 t2 t3')],
  [P('g0 t1 g2 t3'), P('g0 g1 p2'), P('g0 t1 t1.5 g2'), P('g0 p2 g3')],
  [P('g0 t1 t1.5 g2 p3'), P('g0 t0.5 g1 p2'), P('t0 t0.5 g1 t2 t2.5 g3'), P('g0 p1 p1.5 g2 t3')],
  [P('g0 t0.5 t1 g2 t2.5 p3'), P('g0 p0.5 t1.5 g2 t3 t3.5'), P('g0 g0.5 t1 p2 t2.5 g3'), P('t0 g0.5 t1 g1.5 p2 p3')],
  [P('g0 t1 t1.5 g2 p3 g4 t5 t5.5 p6'), P('g0 t0.5 g1 p2 g4 t4.5 g5 p6 p7'), P('g0 p1 t1.5 g2 t3 t3.5 g4 p5 t5.5 g6')],
  [P('g0 t0.75 t1.5 g2 t2.75 p3.5'), P('g0 t0.5 t1 p1.5 g2 t2.5 t3 p3.5'), P('g0 t0.75 p1.5 g2.5 t3')],
];
export type Judge = 'perfect' | 'good' | 'wrong' | 'miss';
export type Ev =
  | { k: 'round'; i: number; r: Round } | { k: 'call'; s: Stroke; at: number } | { k: 'answer' } | { k: 'hit'; s: Stroke; j: Judge; i: number; off: number } | { k: 'stray'; s: Stroke } | { k: 'clean'; n: number }
  | { k: 'tickets'; up: boolean } | { k: 'caught'; who: number; right: boolean } | { k: 'late' } | { k: 'solo'; s: Stroke; n: number; on: boolean } | { k: 'over'; won: boolean };

export function programme(r: () => number, n: number = S.rounds): Round[] {
  const out: Round[] = []; let calls = 0; for (let i = 0; i < n - 1; i++) {
    const bpm = Math.round(96 + 34 * (i / (n - 2)));
    if (i % 4 === 3) { const h = (i / 4) | 0; out.push({ kind: 'hunt', bpm, len: 8, n: 4 + Math.min(1, h), who: Math.floor(r() * (4 + Math.min(1, h))), trick: Math.min(2, h) as 0 | 1 | 2, show: [6, 3.5, 2][Math.min(2, h)] }); continue; }
    const lv = Math.min(5, Math.floor(calls * 0.62)), pool = BOOK[lv], notes = pool[Math.floor(r() * pool.length)]; out.push({ kind: 'call', bpm, len: notes[notes.length - 1].b >= 4 ? 8 : 4, notes, ear: calls >= 5 && calls % 3 === 2 }); calls++;
  }
  out.push({ kind: 'solo', bpm: 132, len: 16 }); return out;
}
export class Simb {
  readonly plan: Round[]; i = -1; /** Beats into the round (a call: its phrase, then the answer's). */ b = -4; heat: number = S.start; combo = 0; best = 0; points = 0; perfect = 0; good = 0; miss = 0; caught = 0; hunts = 0; solo = 0; over = false; won = false; ev: Ev[] = []; done: (Judge | null)[] = []; private said = 0; private answering = false; private found = false; private up = false; private lastSolo = -1;
  constructor(r: () => number, n: number = S.rounds) { this.plan = programme(r, n); }
  get round(): Round { return this.plan[Math.max(0, this.i)]; }
  get bpm() { return this.round.bpm; }
  get answer() { return this.answering; }
  get mult() { return 1 + Math.min(20, this.combo) * 0.1; }
  private warm(d: number) { this.heat = Math.max(0, Math.min(100, this.heat + d)); if (this.heat <= 0 && !this.over) { this.over = true; this.ev.push({ k: 'over', won: false }); } }
  /** Moves on by `db` beats. */
  step(db: number) {
    if (this.over) return; this.b += db; if (this.i < 0) { if (this.b >= 0) this.next(); return; } const r = this.round;
    if (r.kind === 'call') {
      if (!this.answering) { while (this.said < r.notes.length && r.notes[this.said].b <= this.b + 0.25) { const n = r.notes[this.said++]; this.ev.push({ k: 'call', s: n.s, at: Math.max(0, n.b - this.b) * 60 / r.bpm }); } if (this.b >= r.len - 0.3) { this.answering = true; this.done = r.notes.map(() => null); this.ev.push({ k: 'answer' }); } }
      else { const late = S.good * r.bpm / 60; r.notes.forEach((n, i) => { if (!this.done[i] && this.b - r.len > n.b + late) { this.done[i] = 'miss'; this.miss++; this.combo = 0; this.ev.push({ k: 'hit', s: n.s, j: 'miss', i, off: 0 }); this.warm(-6); } }); if (this.over) return; if (this.b >= r.len * 2 - 0.02) this.next(); }
    } else if (r.kind === 'hunt') {
      if (!this.up && this.b >= 1 && this.b < 1 + r.show) { this.up = true; this.ev.push({ k: 'tickets', up: true }); } if (this.up && this.b >= 1 + r.show) { this.up = false; this.ev.push({ k: 'tickets', up: false }); }
      if (this.b >= r.len) { if (!this.found) { this.ev.push({ k: 'late' }); this.combo = 0; this.warm(-10); if (this.over) return; } this.next(); }
    } else if (this.b >= r.len) { this.over = this.won = true; this.ev.push({ k: 'over', won: true }); }
  }
  private next() { const was = this.i >= 0 ? this.round : null; if (was?.kind === 'call' && this.done.every(d => d === 'perfect' || d === 'good')) { this.points += Math.round(150 * this.mult); this.warm(5); this.ev.push({ k: 'clean', n: was.notes.length }); }
    this.b = this.i < 0 ? this.b : was!.kind === 'call' ? this.b - was!.len * 2 : this.b - was!.len; this.i++; this.said = 0; this.answering = false; this.found = false; this.up = false; this.done = []; this.ev.push({ k: 'round', i: this.i, r: this.round }); if (this.round.kind === 'hunt') this.hunts++; }
  /** A stroke by the player; `late` seconds between what is heard and now (the speaker's delay). */
  tap(s: Stroke, late = 0) {
    if (this.over || this.i < 0) return; const r = this.round, b = this.b - late * r.bpm / 60;
    if (r.kind === 'solo') { const g = Math.round(b * 2) / 2, on = Math.abs(b - g) * 60 / r.bpm < S.good * 0.9 && g !== this.lastSolo; if (on) { this.lastSolo = g; this.solo++; this.combo++; this.best = Math.max(this.best, this.combo); this.points += Math.round(40 * this.mult); this.warm(1.2); } this.ev.push({ k: 'solo', s, n: this.solo, on }); return; }
    if (r.kind !== 'call' || (!this.answering && b < r.len - 0.35)) { this.ev.push({ k: 'stray', s }); return; }
    const x = b - r.len, w = S.good * r.bpm / 60; let best = -1, d = 9; r.notes.forEach((n, i) => { const e = Math.abs(n.b - x); if (!this.done[i] && e < w && (e < d - 0.02 || (n.s === s && e <= d + 0.02))) { d = e; best = i; } });
    if (best < 0) { this.ev.push({ k: 'stray', s }); this.combo = 0; this.warm(-2.5); return; } const n = r.notes[best], sec = d * 60 / r.bpm;
    if (n.s !== s) { this.done[best] = 'wrong'; this.miss++; this.combo = 0; this.ev.push({ k: 'hit', s, j: 'wrong', i: best, off: x - n.b }); this.warm(-5); return; }
    const j: Judge = sec < S.perfect ? 'perfect' : 'good'; this.done[best] = j; this[j]++; this.combo++; this.best = Math.max(this.best, this.combo); this.points += Math.round((j === 'perfect' ? 100 : 60) * this.mult); this.warm(j === 'perfect' ? 2.4 : 1.4); this.ev.push({ k: 'hit', s, j, i: best, off: x - n.b });
  }
  /** A finger on someone in the circle. */
  grab(who: number) { const r = this.round; if (this.over || this.i < 0 || r.kind !== 'hunt' || this.found || this.b < 1) return; const right = who === r.who; if (right) { this.found = true; this.caught++; this.combo++; const quick = Math.max(0, 1 - (this.b - 1) / 6); this.points += Math.round((300 + 400 * quick) * this.mult); this.warm(12); } else { this.combo = 0; this.warm(-7); } this.ev.push({ k: 'caught', who, right }); }
  /** 0–1: what the city pays on. */
  get score() { const all = this.plan.reduce((n, r) => n + (r.kind === 'call' ? r.notes.length : 0), 0), acc = (this.perfect + 0.72 * this.good) / Math.max(1, all), hunts = this.plan.filter(r => r.kind === 'hunt').length; return Math.max(0, Math.min(1, 0.78 * acc + 0.12 * this.caught / Math.max(1, hunts) + 0.1 * Math.min(1, this.solo / 24))); }
}
