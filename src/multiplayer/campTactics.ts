/**
 * Grand Camp — a side's way of playing (pure data: the AI reads it, src/multiplayer/campAi.ts).
 *
 * Four identities, each a set of habits the whole side shares — where its block stands, when and with how many it goes to the ball, how its
 * men offer themselves, which pass the man on the ball looks for, what the keeper does with it:
 * - `possession`: short passes, triangles round the ball, patience; the ball lost is hunted at once, then the block re-forms;
 * - `counter`: a deep, narrow block that lets them come; the ball won, the front men are gone and the first pass is forward;
 * - `press`: a high line and two men to the ball everywhere on the pitch; the space behind is the price;
 * - `direct`: early, long, forward — to the front men's runs and the striker's chest — and the second ball fought for.
 * None of this touches a body's pace, its reactions or a person's inputs: a style is where the players are and what they choose.
 * Petit Camp (and an engine given no style) plays `NEUTRAL`: the street's own football, as it always was.
 */
export type Tactic = 'possession' | 'counter' | 'press' | 'direct';
export const TACTICS: readonly Tactic[] = ['possession', 'counter', 'press', 'direct'];
export const isTactic = (v: unknown): v is Tactic => typeof v === 'string' && (TACTICS as readonly string[]).includes(v);
export const TACTIC_LABEL: Record<Tactic, string> = { possession: 'Possession', counter: 'Contre-attaque', press: 'Pressing haut', direct: 'Jeu direct' };
export const TACTIC_LINE: Record<Tactic, string> = {
  possession: 'Passes courtes, triangles, patience',
  counter: 'Bloc bas, projection rapide',
  press: 'Ligne haute, deux joueurs au ballon',
  direct: 'Vite vers l’avant, longs ballons',
};

export interface Tac {
  /** A style is on (false: the street's own way). */
  on: boolean;
  /** The block without the ball, and with it: metres up the pitch (7 a side; more on the full pitch). */
  line: number; push: number;
  /** The wide men's width with the ball. */
  width: number;
  /** How many go to the man on the ball; up to where on the pitch they go (the ball's place, a share of the half length: −1 our line … 1 theirs). */
  pressers: 1 | 2; engage: number;
  /** Seconds the ball is hunted by two right after it is lost. */
  counterPress: number;
  /** Seconds after the ball is won in which the front men break at once. */
  breakT: number;
  /** How much the two nearest teammates make a triangle round the man on the ball; the distance they offer at (m, 7 a side). */
  tri: number; dist: number;
  /** The share of the time a front man runs in behind. */
  runs: number;
  /** The pass: the weight of ground gained, of risk; how readily it is played; how long the ball is kept (s); the long ball's pull. */
  prog: number; safe: number; pass: number; hold: number; long: number;
  /** How often a run in behind gets its through ball. */
  through: number;
  /** The keeper's ball: short to a defender, long to the front, quick to the break, or whichever is on. */
  gk: 'short' | 'long' | 'quick' | 'mix';
}

export const NEUTRAL: Tac = { on: false, line: 0, push: 0, width: 1, pressers: 1, engage: 9, counterPress: 0, breakT: 0, tri: 0, dist: 10, runs: 0.4, prog: 1, safe: 1, pass: 0, hold: 3, long: 0, through: 0.3, gk: 'mix' };
export const TAC: Record<Tactic, Tac> = {
  possession: { on: true, line: 2, push: 3, width: 1.08, pressers: 1, engage: 0.3, counterPress: 3.5, breakT: 0, tri: 1.8, dist: 9, runs: 0.3, prog: 0.75, safe: 1.5, pass: 0.7, hold: 2.2, long: 0, through: 0.1, gk: 'short' },
  counter: { on: true, line: -7, push: -1, width: 1, pressers: 1, engage: -0.2, counterPress: 0, breakT: 6, tri: 0.5, dist: 14, runs: 0.55, prog: 1.5, safe: 0.8, pass: 0.2, hold: 3, long: 0.4, through: 0.5, gk: 'quick' },
  press: { on: true, line: 6, push: 3, width: 1, pressers: 2, engage: 1, counterPress: 4.5, breakT: 3, tri: 1, dist: 11, runs: 0.45, prog: 1, safe: 1, pass: 0.5, hold: 2.4, long: 0.1, through: 0.25, gk: 'mix' },
  direct: { on: true, line: -1, push: 1, width: 1, pressers: 1, engage: 0.1, counterPress: 1.5, breakT: 3, tri: 0.4, dist: 22, runs: 0.65, prog: 1.8, safe: 0.7, pass: 0.7, hold: 1.8, long: 1, through: 0.3, gk: 'long' },
};

/**
 * The style an AI side plays now: its own, unless the match asks otherwise (a side with no person in it, from the normal level up, reads the
 * score and the clock) — behind in the last third it goes after the ball, high or long; ahead late it sits and breaks.
 * `frac`: the match's time gone (0 … 1); `lead`: its goals minus theirs.
 */
export function adapt(base: Tactic, frac: number, lead: number): Tactic {
  if (frac > 0.66 && lead < 0) return base === 'press' ? 'direct' : 'press';
  if (frac > 0.72 && lead > 0) return 'counter';
  if (frac > 0.4 && lead <= -2) return base === 'direct' ? 'press' : 'direct';
  return base;
}
