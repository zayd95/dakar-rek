import { NEUTRAL as TAC0, TAC, adapt, type Tac, type Tactic } from './campTactics';
import { rng } from '../core/rng';
import { decodeTouchSkill } from './campTouch';
import { FORMATIONS } from './campFormats';
import { ATTR_K, BALL_R, DRAG, PITCH, type PitchDims, ROLL, SURFACE, ballPath, newBall, passSpeed, stepBall, type Ball, type BallEvent, type Surface } from '../game/footballSim';

/**
 * Grand Camp 2: the street-football match itself, in pure numbers (no DOM, no Three.js, no Workers API). ONE engine for every way to play: a solo
 * match on the device (src/online/campLocal.ts), friends against the AI, friends against each other on the server (src/multiplayer/campMatch.ts).
 * Deterministic: the same seed, seats and inputs give the same match.
 *
 * - Every outfield player, a person's or the AI's (src/multiplayer/campAi.ts), is the SAME body with the same actions. A person's thumb and the AI
 *   both only give a stick (`input`) and ask for an action (`ask`: pass, shot, skill). Keepers are always the AI's.
 * - The ball is never attached to a player. It rolls and flies by itself (footballSim `stepBall`), bounces off bodies, and is played in touches:
 *   the dribbling model (`planTouch`), a pass or a shot struck at the end of a short wind-up, a tackle's poke, a keeper's hands. A dribbled ball is
 *   the dribbler's while it stays close to the foot: an opponent wins it with a tackle (the foot must reach the ball), by blocking it with the body,
 *   or by getting to a ball played too far ahead.
 * - Skill moves on the « dribble » action, picked from the stick: a leg-over and cut to the side, a petit pont through a defender's legs, a
 *   drag-back, a knock-on to sprint after. Without the ball the same action is a standing tackle, and the shot action a slide.
 * - The rules: kick-off, goals, kick-ins, corners, goal clearances from the keeper's hands, two halves, first to `goals` or the clock.
 *
 * Pitch space as footballSim: metres from the centre spot, x along the pitch (team 0 attacks +x), z across, yaw = atan2(x, z).
 */
export const ENGINE_HZ = 60;
export const ENGINE_DT = 1 / ENGINE_HZ;
/** The body: top speed (m/s; with the ball), acceleration, braking and cutting (m/s²), turn rate (rad/s), radius (m). */
/** (immediate under the thumb: at nine tenths of his pace in a sixth of a second, turned round in a fifth) */
export const BODY = { run: 7, ballRun: 6.5, keeper: 5.8, acc: 40, dec: 52, turn: 21, radius: 0.34 } as const;
/** Foot contact: ahead of the body (m); the reach of an asked kick from it; of a control touch (planTouch's own); how high a foot plays a ball. */
export const FOOT = { fwd: 0.34, kick: 1.35, vol: 1.05, low: 0.6 } as const;
/** How close to the dribbler's foot the ball is still his (m): an opponent then needs a tackle. */
export const KEEP = 1.7;
/** A person without SPRINT held runs at this share of the full pace (close control with the ball; the sprint is the full pace, the ball played further ahead). */
export const RUN_EASY = 0.8;
/** Grand Camp's jog (a person's run without SPRINT): a little under the street's, so the sprint is a real change of pace. */
export const JOG_GRAND = 0.76;
/** A person's sprint (SPRINT held, or the run's own): over the plain pace — a real gap to the jog, and a fast man with the ball gets away from his marker. */
export const SPRINT = 1.1;
/** A standing tackle: the set before the lunge (s) — what the dribbler can read and beat. */
export const TACKLE_SET = 0.12;

/**
 * A footballer's attributes, 0…1 (0.6 a good club player): speed (top pace), acceleration, agility (turning, cutting), strength (shoulders),
 * balance (staying on the ball in a challenge), ball control (the first touch, the touch at a sprint), passing, finishing, defending (tackles).
 * Light: a few percent of pace, a heavier or cleaner touch, a little more or less accuracy — the man is felt, the match is not decided by them.
 */
export interface Attr { spd: number; acc: number; agi: number; str: number; bal: number; ctl: number; pas: number; fin: number; def: number }
export type Role = 'defender' | 'winger' | 'playmaker' | 'striker' | 'allrounder' | 'keeper';
/**
 * Grand Camp — a footballer's own way (an AI body's; drawn from the match's seed, so a side is not the same side twice): what he is best at, a
 * little paid for elsewhere, and what he tends to do with the ball (src/multiplayer/campAi.ts) — the finisher has a go, the poacher lives on
 * their last line, the dribbler takes his man on, the rocket runs in behind, the playmaker looks for the pass that opens them, the rock wins his
 * duels, the engine is everywhere. Never his legs' top speed against a person: the same bodies, different heads and feet.
 */
export type Trait = 'buteur' | 'renard' | 'dribbleur' | 'fusee' | 'meneur' | 'roc' | 'moteur';
export const TRAITS: readonly Trait[] = ['buteur', 'renard', 'dribbleur', 'fusee', 'meneur', 'roc', 'moteur'];
const TRAIT_BY_ROLE: Record<Exclude<Role, 'keeper'>, readonly Trait[]> = { striker: ['buteur', 'renard', 'buteur', 'fusee'], winger: ['dribbleur', 'fusee', 'dribbleur', 'renard'], playmaker: ['meneur', 'meneur', 'dribbleur', 'moteur'], defender: ['roc', 'roc', 'moteur', 'meneur'], allrounder: ['moteur', 'meneur', 'roc', 'buteur'] };
const TRAIT_AT: Record<Trait, Partial<Attr>> = { buteur: { fin: 0.14, pas: -0.06 }, renard: { fin: 0.08, acc: 0.08, str: -0.06 }, dribbleur: { agi: 0.12, ctl: 0.12, pas: -0.08, def: -0.06 }, fusee: { acc: 0.1, agi: 0.06, str: -0.08 }, meneur: { pas: 0.16, ctl: 0.06, str: -0.08 }, roc: { def: 0.12, str: 0.12, agi: -0.1 }, moteur: { bal: 0.1, def: 0.06, pas: 0.04, fin: -0.08 } };
const mix = (a: number, b: number) => { let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; return (h >>> 0) / 4294967296; };
export function traitFor(role: Role, id: number, seed: number): Trait | null { if (role === 'keeper') return null; const L = TRAIT_BY_ROLE[role]; return L[Math.floor(mix(seed, id * 31 + 7) * L.length)]; }
export const PROFILES: Record<Role, Attr> = {
  // (the sums are equal: 5.6 each — strengths paid for by weaknesses, no footballer better than the others)
  defender: { spd: 0.54, acc: 0.54, agi: 0.42, str: 0.88, bal: 0.82, ctl: 0.54, pas: 0.64, fin: 0.34, def: 0.88 },
  winger: { spd: 0.88, acc: 0.82, agi: 0.88, str: 0.34, bal: 0.48, ctl: 0.72, pas: 0.6, fin: 0.52, def: 0.36 },
  playmaker: { spd: 0.56, acc: 0.58, agi: 0.72, str: 0.32, bal: 0.64, ctl: 0.84, pas: 0.9, fin: 0.52, def: 0.5 },
  striker: { spd: 0.72, acc: 0.76, agi: 0.6, str: 0.66, bal: 0.56, ctl: 0.58, pas: 0.48, fin: 0.9, def: 0.34 },
  // the all-rounder: no strength, no weakness — good at everything, the best at nothing (the same total)
  allrounder: { spd: 0.64, acc: 0.63, agi: 0.62, str: 0.62, bal: 0.62, ctl: 0.64, pas: 0.63, fin: 0.6, def: 0.6 },
  keeper: { spd: 0.5, acc: 0.6, agi: 0.6, str: 0.6, bal: 0.6, ctl: 0.5, pas: 0.55, fin: 0.3, def: 0.5 },
};
/** Everything at 0.6: no player above or below the rest (the attributes then change nothing). */
export const NEUTRAL: Attr = { spd: 0.6, acc: 0.6, agi: 0.6, str: 0.6, bal: 0.6, ctl: 0.75, pas: 0.6, fin: 0.6, def: 0.6 };
/** The four kinds of footballer a person can be (the keeper is the fifth role, never chosen). Each is strong somewhere and weak somewhere:
 *  the winger is quick and turns on a coin but is knocked off the ball and does not defend; the playmaker passes and controls best but is
 *  neither quick nor strong; the defender wins duels and stays on his feet but is slow to turn and heavy on the ball; the striker finishes
 *  and accelerates but passes and defends poorly. */
export const ARCHETYPES = ['winger', 'playmaker', 'defender', 'striker', 'allrounder'] as const;
export type Archetype = typeof ARCHETYPES[number];
export const isArchetype = (v: unknown): v is Archetype => typeof v === 'string' && (ARCHETYPES as readonly string[]).includes(v);
/** The roles of a side's places (FORMATION's order, back to front): every side has its defender and its striker, a creative midfielder from three
 *  a side, a winger from four. */
export const LINEUP: Record<number, readonly Archetype[]> = {
  1: ['striker'],
  2: ['defender', 'striker'],
  3: ['defender', 'playmaker', 'striker'],
  4: ['defender', 'playmaker', 'winger', 'striker'],
  5: ['defender', 'defender', 'winger', 'playmaker', 'striker'],
  6: ['defender', 'defender', 'winger', 'playmaker', 'winger', 'striker'],
  7: ['defender', 'defender', 'defender', 'winger', 'playmaker', 'winger', 'striker'],
};
/** The role of a place in the shape (LINEUP). */
export function roleOf(perSide: number, slot: number, keeper = false): Role {
  if (keeper) return 'keeper';
  const L = LINEUP[clamp(perSide, 1, 7)];
  return L[clamp(slot, 0, L.length - 1)];
}
/** A footballer's attributes: his role's profile, a little of his own (from his number: the same on every device). */
export function attrFor(role: Role, id: number): Attr {
  const b = PROFILES[role], o = {} as Attr;
  let h = (id * 2654435761) >>> 0;
  for (const k of Object.keys(b) as (keyof Attr)[]) { h = (h ^ (h >>> 13)) * 1274126177 >>> 0; o[k] = clamp(b[k] + ((h % 1000) / 1000 - 0.5) * 0.08, 0.2, 0.95); }
  return o;
}
/** A player's attributes from his place in the shape (`roleOf`). */
export function attrOf(perSide: number, slot: number, id: number, keeper = false): Attr { return attrFor(roleOf(perSide, slot, keeper), id); }

/** A pass's `to` that asks for no help at all (passing assistance « Manuelle »): struck along the stick, as hard as the button was held. */
export const MANUAL = 9999;

export type EAction = 'pass' | 'through' | 'lob' | 'shot' | 'skill' | 'tackle' | 'slide' | 'doff';
export type KickKind = 'pass' | 'lob' | 'shot' | 'clear' | 'throw' | 'through' | 'roll' | 'punt';
export type SkillKind = 'stepover' | 'nutmeg' | 'dragback' | 'knock' | 'soleroll' | 'elastico' | 'roulette' | 'rainbow' | 'sombrero' | 'juggle';
/** A body's state: free, a kick's wind-up and follow-through, a tackle's lunge, a slide, down on the ground, off balance, a skill move, a keeper's dive, a keeper holding the ball, celebrating. */
export const ST = { free: 0, windup: 1, follow: 2, tackle: 3, slide: 4, down: 5, stun: 6, skill: 7, dive: 8, hold: 9, cheer: 10 } as const;
export type StCode = typeof ST[keyof typeof ST];
/** How much of a pass's line an AI opponent covers, by level (the reach of the foot that cuts it out, the body in its way). */
const READ = [0.5, 0.62, 0.9] as const;
/** The height up to which the man a pass is for brings it down (chest, thigh), m. */
const CHEST = 1.35;
/** The share of passes an AI opponent reads in time to cut out, by level. */
const READS = [0.4, 0.5, 0.68] as const;
/** A pass cannot be blocked by a body this long after it is struck (s), by the blocker's level. */
const PASS_FREE = [0.3, 0.24, 0.14] as const;
/** (the last two are a keeper's from his hands: the underarm roll, the drop-kick; his overarm throw is « throw ») */
export const KICK_KINDS: readonly KickKind[] = ['pass', 'lob', 'shot', 'clear', 'throw', 'through', 'roll', 'punt'];
/** A keeper's ball from his hands: rolled out, thrown, kicked out of them. */
export type GkHand = 'roll' | 'throw' | 'punt';
/** Petit Camp: the share of low shots that go through or past a man in the way (by the defending side's level). */
/** A through ball's plan (CampEngine.throughPlan). */
export interface ThroughPlan { x: number; z: number; speed: number; lofted: boolean; chip: boolean; D: number; score: number; race: number }
const TP: ThroughPlan = { x: 0, z: 0, speed: 0, lofted: false, chip: false, D: 0, score: 0, race: 0 }, TS: ThroughPlan = { ...TP };
/** Petit Camp: □ held to here or beyond is the power shot. */
export const POWER_SHOT = 0.9;
/** Grand Camp: how far off the stick (rad) a teammate may be and still be the one a person's pass is helped to; beyond it the ball goes where the stick points. */
export const PASS_CONE = 1.05;
const STREET_LEGS = [0.56, 0.47, 0.38] as const;
/** Grand Camp: the share of shots that get past a defender in their way, by his side's level. */
const GRAND_LEGS = [0.5, 0.3, 0.12] as const;
export const SKILL_KINDS: readonly SkillKind[] = ['stepover', 'nutmeg', 'dragback', 'knock', 'soleroll', 'elastico', 'roulette', 'rainbow', 'sombrero', 'juggle'];
/**
 * Petit Camp's Style (the street's other score, never the match's): what a move is worth when it only shows (`show`) and when it beats a man
 * (`beat`). Chained inside a few seconds without losing the ball the points multiply (×2, ×3… ×5); the same thing done again is worth half,
 * then a quarter. Style fills the side's DOFF meter (STYLE.doff points for a full one).
 */
export const STYLE = {
  skill: { stepover: [40, 150], nutmeg: [0, 350], dragback: [30, 120], knock: [0, 0], soleroll: [30, 120], elastico: [60, 250], roulette: [60, 250], rainbow: [100, 400], sombrero: [0, 400], juggle: [40, 40] } as Record<SkillKind, readonly [number, number]>,
  pass: 30, wallPass: 150, heel: 100, steal: 80, tackle: 100, counter: 220, goal: 500, volley: 300, legs: 200, power: 250, wallGoal: 300, afterSkill: 200, doffGoal: 500, breakDoff: 300,
  window: 3.2, maxMult: 5, doff: 1500, doffTime: 8,
} as const;

export type EPhase = 'kickoff' | 'play' | 'goal' | 'restart' | 'half' | 'over' | 'shootout';
export type EEventKind = 'kickoff' | 'pass' | 'shot' | 'goal' | 'post' | 'out' | 'half' | 'full' | 'tackle' | 'slide' | 'save' | 'skill' | 'block' | 'steal' | 'catch' | 'whiff' | 'offside' | 'style' | 'doff' | 'wall' | 'shootout' | 'pen';
export interface EEvent { k: EEventKind; t: number; team?: 0 | 1; who?: number; to?: number; own?: boolean; d?: string; sc?: [number, number]; at?: [number, number] }

export interface EPlayer {
  id: number; team: 0 | 1; keeper: boolean; human: boolean; slot: number;
  /** Top speed (m/s) and skill (0–1: the AI's accuracy, a keeper's saves). */
  pace: number; skill: number;
  /** Grand Camp: an AI body's own way (null: a person's, a keeper's, the street's), and his side's best player. */
  trait: Trait | null; star: boolean;
  /** The kind of footballer (`LINEUP`, or the one a person chose) and the attributes (`attrFor`). */
  role: Role; at: Attr;
  x: number; z: number; vx: number; vz: number; f: number;
  /** The stick (length ≤ 1) and where it points (the facing when it is at rest). */
  mx: number; mz: number; aim: number;
  /** A person's own stick as given (`mx`, `mz` are what moves the body: the stick, or the pressing help while SPRINT is held in defence); SPRINT held; a tackle wanted until then (struck as soon as the ball is in reach). */
  ix: number; iz: number; sprint: boolean; contain: boolean; want: number; tkl: number; tklSlide: boolean; giveGo: number;
  /** The pass asked for is a manual one (MANUAL): no teammate picked for it — the man it then runs to is helped to it all the same. */
  man: boolean;
  st: StCode; t: number; d: number;
  /** The state's kind (a kick's, a skill's: index in KICK_KINDS / SKILL_KINDS), the foot used (1 right, −1 left), whether its contact happened. */
  k: number; side: 1 | -1; hit: boolean;
  /** A kick being wound up: power, direction (yaw), who it is for. */
  kPow: number; kDir: number; kTo: number;
  /** A lunge's or a skill's direction (unit), a dive's target (z across the goal, height). */
  lx: number; lz: number; dz: number; dh: number;
  /** An action waiting for the ball to come within reach (a first-time pass or shot). */
  ask: { k: EAction; p: number; aim: number; until: number } | null;
  /** The dribbling model's memory: the last touch (match s), the facing then, no touch before. */
  touchAt: number; touchF: number; rest: number;
  /** Until when: a burst of pace after a skill, wrong-footed by one (and which way he went), calling for the ball, cannot play the ball (beaten by a petit pont). */
  boost: number; fooled: number; fooledDir: number; call: number; ghost: number; skillAt: number;
  /** Until when a tackle slides off him (a roulette: his body between the man and the ball). */
  shield: number;
  /** Seconds on the ball in a row; touches made (every other running touch is a longer one). */
  held: number; tc: number;
  /** The AI's own memory (src/multiplayer/campAi.ts). */
  ai: { think: number; tx: number; tz: number; spot: number; sx: number; sz: number; react: number; plan: number; pd: number; run: number };
}
export interface ESpec { id: number; team: 0 | 1; keeper?: boolean; human?: boolean; slot: number; pace?: number; skill?: number; at?: Attr; role?: Role }
export interface EOptions { seed?: number; seconds?: number; goals?: number; kick?: 0 | 1; perSide?: number; level?: 0 | 1 | 2; surface?: Surface; offside?: boolean;
  /** The pitch (the street pitch when unset: src/multiplayer/campFormats.ts PITCHES) and the side's shape (src/multiplayer/campFormats.ts FORMATIONS; unset: the street's own by count). */
  pitch?: PitchDims; formation?: string | readonly [string, string];
  /** A level match ends with penalties (default: on Grand Camp's stadium pitches). */
  shootout?: boolean }

const TAU = Math.PI * 2;
const hyp = Math.hypot;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);
const PATH_N = 40, PATH_DT = 0.05;

/** Outfield places in play (team frame: x toward the goal attacked, z across), by how many a side. The last one is the centre forward. */
export const FORMATION: Record<number, readonly (readonly [number, number])[]> = {
  1: [[-2, 0]],
  2: [[-8, 0], [3, 0]],
  3: [[-8, 0], [-1, -7], [3, 6]],
  4: [[-9, -4], [-9, 4], [-1, -8], [4, 3]],
  5: [[-9, -5], [-9, 5], [-2, -9], [-2, 9], [5, 0]],
  6: [[-11, -6], [-11, 6], [-4, -10], [-4, 0], [-3, 10], [6, 0]],
  7: [[-11, -7], [-12, 0], [-11, 7], [-3, -10], [-2, 0], [-3, 10], [6, 0]],
};
/** Kick-off places (the taker's is on the ball). */
export function kickoffSpot(shape: readonly (readonly [number, number])[], team: 0 | 1, slot: number, kicking: boolean, taker: boolean, P: PitchDims = PITCH): { x: number; z: number; f: number } {
  const d = team === 0 ? 1 : -1, s = shape[clamp(slot, 0, shape.length - 1)], k = P.hx / PITCH.hx, circle = 4 * Math.max(1, k * 0.75);
  let x = Math.min(s[0] - 3 * k, -1.4), z = s[1];
  if (!kicking && hyp(x, z) < circle) x = -circle - 0.2;
  if (taker) { x = -0.6; z = 0.2; }
  return { x: x * d, z, f: d > 0 ? Math.PI / 2 : -Math.PI / 2 };
}
/** The street's own shapes as shares of its pitch (FORMATION's metres over its half length and width). */
export const streetShape = (n: number, P: PitchDims = PITCH) => FORMATION[clamp(n, 1, 7)].map(([x, z]) => [(x / PITCH.hx) * P.hx, (z / PITCH.hz) * P.hz] as const);

export class CampEngine {
  readonly ball: Ball = newBall();
  readonly players: EPlayer[] = [];
  readonly events: EEvent[] = [];
  phase: EPhase = 'kickoff'; phaseT = 0;
  t = 0; tick = 0; clock = 0; half: 1 | 2 = 1;
  score: [number, number] = [0, 0];
  readonly seconds: number; readonly goals: number; readonly firstKick: 0 | 1; readonly level: 0 | 1 | 2;
  perSide: number;
  /** The last to touch the ball, his team; who has the ball at the foot now (−1: nobody); a pass on its way. */
  last = -1; lastTeam: 0 | 1 | null = null; owner = -1;
  /** Grand Camp: each side's way of playing (src/multiplayer/campTactics.ts; null: the street's own), and the one it plays now (an AI side adapts). */
  readonly tactics: [Tactic | null, Tactic | null] = [null, null];
  private tacNow: [Tactic | null, Tactic | null] = [null, null];
  /** The side that has the ball (the last to have had it), and since when: the moment a team wins or loses it. */
  poss: 0 | 1 | null = null; possAt = -99;
  /** An AI side fits its way of playing to the score and the clock (off: it keeps its own all match). */
  adaptive = true;
  readonly seed: number = 1;
  /** Grand Camp: each side's best player this match (one of its AI bodies, by the seed): a little more of everything his kind is good at. */
  crown() {
    if (this.street) return;
    for (const t of [0, 1] as const) {
      const L = this.players.filter(p => p.team === t && !p.keeper && !p.human && p.trait && p.role !== 'defender'); if (!L.length || L.some(p => p.star)) continue;
      const p = L[Math.floor(mix(this.seed, 9001 + t) * L.length)], at = { ...p.at }, T = TRAIT_AT[p.trait!];
      for (const k in T) if (T[k as keyof Attr]! > 0) at[k as keyof Attr] = clamp(at[k as keyof Attr] + 0.07, 0.2, 1);
      p.at = at; p.star = true;
    }
  }
  /** The passes in a row of the side that has the ball; where it won it (its frame, m). */
  readonly chain: [number, number] = [0, 0]; possX = 0;
  /** A side's own leaning in this match (from its seed): the flank it likes, how early its line steps. */
  readonly trait: [{ flank: number; nerve: number }, { flank: number; nerve: number }] = [{ flank: 0, nerve: 0 }, { flank: 0, nerve: 0 }];
  setTactic(team: 0 | 1, t: Tactic | null) { this.tactics[team] = this.street ? null : t; this.tacNow[team] = this.tactics[team]; }
  /** The way `team` plays now. */
  tac(team: 0 | 1): Tac { const t = this.tacNow[team]; return t ? TAC[t] : TAC0; }
  tacticOf(team: 0 | 1): Tactic | null { return this.tacNow[team]; }
  /** The pass on its way (`slow`: the opponents who read it late and cannot cut it out). */
  pass: { from: number; to: number; team: 0 | 1; t: number; slow: number[]; wall?: boolean; heel?: boolean } | null = null;
  /** Petit Camp's Style score (a side each — never the match's score), and each side's DOFF: the meter (0…1), until when it burns. */
  readonly style: [number, number] = [0, 0];
  readonly doff: [{ m: number; until: number }, { m: number; until: number }] = [{ m: 0, until: 0 }, { m: 0, until: 0 }];
  private combo: [{ n: number; until: number; recent: string[] }, { n: number; until: number; recent: string[] }] = [{ n: 0, until: 0, recent: [] }, { n: 0, until: 0, recent: [] }];
  private wallAt = -9; private shotAir = false; private shotWall = false; private shotLegs = false; private shotPower = false;
  /** The last through ball's spot (the receiver runs there). */
  thruX = 0; thruZ = 0; private shotX = 0; private shotZ = 0;
  /** Petit Camp (small goals): the street's game — Style, DOFF, the chained moves. */
  get street() { return !!this.P.street; }
  /** Whether `team`'s DOFF burns now. */
  doffOn(team: 0 | 1) { return this.t < this.doff[team].until; }
  /** The set piece: its team, taker, spot and kind. */
  kickTeam: 0 | 1 = 0; taker = -1; spotX = 0; spotZ = 0; spotKind: 'centre' | 'kick-in' | 'corner' | 'goal-kick' | 'free-kick' = 'centre';
  /** The goals so far (the scorer's id, −1 an own goal with nobody to name). */
  readonly goalLog: { who: number; team: 0 | 1; clock: number; own: boolean }[] = [];
  readonly stats = { touches: 0, passes: 0, completed: 0, shots: 0, saves: 0, tackles: 0, tacklesWon: 0, slides: 0, skills: 0, blocks: 0, steals: 0, kickoffs: 0, restarts: 0, whiffs: 0, offsides: 0, overlaps: 0 };
  /** The ball's path ahead (PATH_N samples PATH_DT apart: x, z, h), recomputed every tick: the AI and the keepers read it. */
  readonly path = new Float64Array(PATH_N * 3);
  readonly rand: () => number;
  /** The ball is anybody's until then (a block, a tackle, a rebound). */
  loose = 0;
  private byId = new Map<number, EPlayer>();
  private bev: BallEvent[] = [];
  private tmp = newBall();
  private pause = 0; private ending = false; private scorer = -1; private shotBy = -1; private shotAt = -9; private saveRoll = -1;
  /** The AI (set by campAi.ts `attachAi`): asked once per tick per AI body, before the bodies move. */
  brain: ((e: CampEngine, p: EPlayer) => void) | null = null;
  /** The pressing help (campAi.ts): a person holding SPRINT without the ball is taken to the man on it, goal-side, or onto a loose ball or a pass. */
  assist: ((e: CampEngine, p: EPlayer) => void) | null = null;
  /** A team's keeper is called out (« Sortie gardien » held) until then. */
  readonly rushUntil: [number, number] = [0, 0];
  /** The ground (src/game/footballSim.ts SURFACE): how the ball rolls and bounces on it. */
  readonly surface: Surface; readonly grip: number;
  /**
   * Offside (off by default: street football is played without it — EOptions.offside turns it on), judged when a teammate plays the ball: the attackers who were then in an offside position (and where). One of them who then plays
   * the ball — before an opponent touches it, or an onside teammate plays it — is offside: an indirect free kick where he stood.
   * Not from a kick-in, a corner or a goal clearance (`exempt`: the keeper's first ball after one).
   */
  off: { team: 0 | 1; ids: number[]; xs: number[]; zs: number[] } | null = null;
  private exempt = false; private spotAt = -9; private throwLong = false; readonly offsides: boolean;
  /** « La touche »: the man taking a throw-in, the ball in his hands above his head until he throws it (−1: none). */
  thrower = -1;
  /** A restart's taker on his way to the ball (he runs to it, nobody is put there), and where he will stand and face. */
  fetch = false; fetchX = 0; fetchZ = 0; fetchF = 0;
  private under = 0;
  /** The last kick was a teammate's deliberate one (a pass, a clearance, a throw-in): his keeper may not take it in his hands (the back-pass law). */
  private deliberate = false;
  /** The keeper letting the ball go from his hands (in his wind-up; −1: none). */
  gkHands = -1;
  private queued: { id: number; k: EAction; power: number; until: number } | null = null;
  /**
   * The shootout (Grand Camp, level when the time is up — no draw, no extra time): every kick of each side (true: scored), whose kick it is, the
   * kick's stage (`set` everyone placed · `ready` the taker waits for the word · `run` his run-up · `flight` the ball on its way · `done` the
   * moment after), its taker and keeper, where it is aimed and how hard, where the keeper goes (a person's dive, asked), the winners.
   */
  readonly pens: [boolean[], boolean[]] = [[], []];
  penTurn: 0 | 1 = 0; penStage: 'set' | 'ready' | 'run' | 'flight' | 'done' = 'set'; penT = 0; penTaker = -1; penKeeper = -1; penWinner: 0 | 1 | null = null;
  private penAim: { z: number; h: number; pow: number } | null = null; private penDive: { z: number; h: number } | null = null; private penPost = false; private penAiDive = false;

  /** The pitch played on; the side's places (team frame, metres, back to front) and the kind of footballer each wants. */
  readonly P: PitchDims;
  readonly shapes: readonly [readonly (readonly [number, number])[], readonly (readonly [number, number])[]];
  readonly lineups: readonly [readonly Role[], readonly Role[]];
  readonly formations: readonly [string | null, string | null];
  constructor(o: EOptions = {}) {
    this.rand = rng(o.seed ?? 1); this.seed = (o.seed ?? 1) | 0;
    this.P = o.pitch ?? PITCH;
    const n = o.perSide ?? 5, names = typeof o.formation === 'string' || !o.formation ? [o.formation, o.formation] : o.formation;
    const side = (name: string | undefined) => {
      const F = name ? FORMATIONS[name] : undefined;
      return F && F.pos.length === n ? { name: F.name, shape: F.pos.map(([x, z]) => [x * this.P.hx, z * this.P.hz] as const), roles: F.roles as readonly Role[] }
        : { name: null, shape: streetShape(n, this.P), roles: (LINEUP[clamp(n, 1, 7)] ?? LINEUP[5]) as readonly Role[] };
    };
    const a = side(names[0] ?? undefined), b = side(names[1] ?? undefined);
    this.shapes = [a.shape, b.shape]; this.lineups = [a.roles, b.roles]; this.formations = [a.name, b.name];
    this.seconds = o.seconds ?? 240; this.goals = o.goals ?? 5; this.firstKick = o.kick ?? 0; this.level = o.level ?? 1;
    this.perSide = o.perSide ?? 5;
    this.surface = o.surface ?? 'turf'; this.offsides = o.offside ?? false;
    this.shootoutOn = o.shootout ?? (!this.P.street && this.P.hx > 25);
    { const r = rng(((o.seed ?? 1) | 0) * 977 + 13); for (const t of this.trait) { t.flank = r() * 2 - 1; t.nerve = r() * 2 - 1; } }
    const g = SURFACE[this.surface]; this.grip = g.grip;
    Object.assign(this.ball, { spin: 0, top: 0, grip: g.grip, bounce: g.bounce, skid: g.skid, dims: this.P });
  }

  // ------------------------------------------------------------------ roster
  add(s: ESpec): EPlayer {
    const r = this.rand, d = s.team === 0 ? 1 : -1;
    const p: EPlayer = {
      id: s.id, team: s.team, keeper: !!s.keeper, human: !!s.human, slot: s.slot, role: s.role ?? (s.keeper ? 'keeper' : this.lineups[s.team][clamp(s.slot, 0, this.lineups[s.team].length - 1)]),
      trait: null, star: false, pace: s.pace ?? (s.keeper ? BODY.keeper : BODY.run), skill: s.skill ?? (s.human ? 1 : 0.55 + r() * 0.35), at: s.at ?? attrFor(s.role ?? (s.keeper ? 'keeper' : this.lineups[s.team][clamp(s.slot, 0, this.lineups[s.team].length - 1)]), s.id),
      x: -d * 6, z: 0, vx: 0, vz: 0, f: d > 0 ? Math.PI / 2 : -Math.PI / 2, mx: 0, mz: 0, aim: 0, ix: 0, iz: 0, sprint: false, contain: false, want: -1, tkl: 0, tklSlide: false, giveGo: 0, man: false,
      st: ST.free, t: 0, d: 0, k: 0, side: 1, hit: false, kPow: 0, kDir: 0, kTo: -1, lx: 0, lz: 0, dz: 0, dh: 0, ask: null,
      touchAt: -9, touchF: 0, rest: 0, boost: 0, fooled: 0, fooledDir: 0, call: 0, ghost: 0, skillAt: -9, shield: 0, held: 0, tc: 0,
      ai: { think: r() * 0.3, tx: 0, tz: 0, spot: 0, sx: 0, sz: 0, react: 0, plan: 0, pd: 0, run: 0 },
    };
    p.aim = p.f;
    if (!this.street && !p.human && !p.keeper && !s.at) {
      p.trait = traitFor(p.role, p.id, this.seed);
      if (p.trait) { const at = { ...p.at }, T = TRAIT_AT[p.trait]; for (const k in T) at[k as keyof Attr] = clamp(at[k as keyof Attr] + T[k as keyof Attr]!, 0.2, 1); p.at = at; }
    }
    this.players.push(p); this.byId.set(p.id, p);
    return p;
  }
  get(id: number) { return this.byId.get(id) ?? null; }
  /** A person takes this body (or gives it back to the AI: a drop). */
  setHuman(id: number, human: boolean) { const p = this.byId.get(id); if (p && !p.keeper) { p.human = human; p.mx = p.mz = p.ix = p.iz = 0; p.sprint = p.contain = false; p.tkl = 0; p.ask = null; } }
  dir(team: 0 | 1) { return team === 0 ? 1 : -1; }
  /** Starts the match: everyone in place, `firstKick` kicks off. */
  start() { this.kickoff(this.firstKick); }

  // ------------------------------------------------------------------ what players ask
  /** The stick (pitch space, length ≤ 1). */
  input(id: number, mx: number, mz: number, hold = 0) {
    const p = this.byId.get(id); if (!p) return;
    const m = hyp(mx, mz), k = m > 1 ? 1 / m : 1;
    p.ix = p.mx = mx * k; p.iz = p.mz = mz * k;
    p.sprint = (hold & 1) !== 0; p.contain = (hold & 4) !== 0;
    if (hold & 2) this.rushUntil[p.team] = this.t + 0.3;
    if (m > 0.15) p.aim = Math.atan2(mx, mz);
  }
  /**
   * An action. With the ball at the foot: a pass (toward the stick, to the best-placed teammate that way; a strong one is lofted into space), a shot
   * (toward the stick, helped inside the posts; `power` 0…1), a skill move. Without it: « pass » calls for the ball, « skill » is a standing tackle,
   * « shot » a slide; a pass or a shot asked for while the ball is on its way is struck first time.
   */
  ask(id: number, k: EAction, power = 0.6, to = -1) {
    const p = this.byId.get(id); if (!p || p.keeper) return;
    // the teammate the person's pass line showed (src/game/grandCamp.ts): his, if he is a teammate within reach of a pass
    const q = to >= 0 ? this.byId.get(to) : null;
    p.want = q && q !== p && q.team === p.team && hyp(q.x - p.x, q.z - p.z) < 40 ? q.id : -1;
    p.man = to === MANUAL && (k === 'pass' || k === 'lob');
    if (k === 'doff') { this.lightDoff(p); return; }
    if (this.phase === 'shootout') { if (k !== 'tackle' && k !== 'slide' && k !== 'skill') this.penAsk(p, power); return; }
    // our keeper has the ball (in his hands, or at his feet): a person of his side says where it goes, with the same buttons (`gkCommand`)
    if (p.human && this.phase === 'play' && (k === 'pass' || k === 'lob' || k === 'shot' || k === 'through')) { const g = this.keeperOnBall(p.team); if (g) { this.gkCommand(g, k, p, power); return; } }
    if (this.phase !== 'play' && !(this.setPiece() && this.taker === id)) return;
    // a throw-in: whatever was pressed (but a tackle or a move), the ball is thrown — to the man shown, a long one with ○
    // (pressed while he runs to the ball, or while he lifts it: kept, and played the moment he can)
    if ((this.fetch && p.id === this.taker) || (p.id === this.thrower && p.st === ST.hold && p.t < 0.4)) { if (k !== 'tackle' && k !== 'slide') this.queued = { id: p.id, k, power, until: this.t + 2.5 }; return; }
    if (p.id === this.thrower) { if (k === 'pass' || k === 'lob' || k === 'through' || k === 'shot') { p.st = ST.free; this.windup(p, k === 'lob' ? 'lob' : 'pass', power); } return; }
    if (p.st !== ST.free) { if (p.st === ST.follow || p.st === ST.skill || p.st === ST.stun) p.ask = { k, p: clamp(power, 0, 1), aim: p.aim, until: this.t + (p.st === ST.skill ? 0.5 : 0.35) }; return; }
    this.act(p, k, clamp(power, 0, 1), true);
  }
  private act(p: EPlayer, k: Exclude<EAction, 'doff'>, power: number, fresh: boolean) {
    // « Tacle » is only ever a tackle: asked a moment after the ball was won, it does nothing (never a kick)
    // « □ » is a standing tackle and « ○ » a slide, only ever (never a kick); asked a step early, it waits half a second for the ball
    if (k === 'tackle' || k === 'slide') {
      p.tklSlide = k === 'slide';
      if (this.phase === 'play' && this.ownerTeam() !== p.team && fresh && !this.defend(p)) p.tkl = this.t + 0.5;
      return;
    }
    // (a person's pass or through ball while the ball runs a step ahead of him — dribbling, sprinting: struck now, the foot reaches for it)
    const can = this.canKick(p, k === 'shot', p.human && (k === 'through' || k === 'pass') ? 0.35 : 0);
    if (k === 'skill') {
      const touch = this.street && p.human && decodeTouchSkill(power) !== null;
      if (touch && this.owner === p.id && fresh && (!can && !this.canKick(p, true) || this.t - p.skillAt < (this.doffOn(p.team) ? 0.3 : 0.4))) {
        p.ask = { k, p: power, aim: p.aim, until: this.t + 0.6 }; return;
      }
      if ((can || (this.street && this.owner === p.id && this.canKick(p, true))) && (this.owner === p.id || this.ownerTeam() !== ((1 - p.team) as 0 | 1))) return this.skill(p, power);
      if (touch) return; // a buffered touch skill must never become an accidental tackle
      if (this.setPiece()) return;
      if (this.ownerTeam() === p.team && this.owner !== p.id) return;         // a teammate has it: nothing to tackle
      return this.tackle(p, false);
    }
    if (can) return this.windup(p, k, power);
    if (!fresh) return;
    // my own ball, a touch ahead of the foot (a dribble, a sprint): the kick waits for it — struck the moment it is in reach, never lost
    // (and the ball I touched last, loose a step from me with nobody on it: still my kick, never a tackle by surprise)
    const mineLoose = this.owner < 0 && this.last === p.id && this.t - p.touchAt < 0.8 && hyp(this.ball.x - p.x, this.ball.z - p.z) < 2.4 && this.ball.h < 1;
    if (this.owner === p.id || mineLoose) { p.ask = { k, p: power, aim: p.aim, until: this.t + 0.5 }; return; }
    const theirs = this.ownerTeam() === ((1 - p.team) as 0 | 1) && this.owner >= 0;
    if (!theirs && this.incoming(p)) { p.ask = { k, p: power, aim: p.aim, until: this.t + 0.8 }; return; }
    if (k === 'pass' || k === 'through' || k === 'lob') { p.call = this.t + 1.6; return; }
    if (this.setPiece()) return;
    // « Tacle »: the foot goes in as soon as the ball is in reach (asked a step early, it waits half a second for it)
    if (this.ownerTeam() !== p.team && !this.defend(p)) p.tkl = this.t + 0.5;
  }
  /**
   * A person's tackle, picked for them: a standing tackle with the ball in reach; a slide when it is further and the man is getting away (or the
   * ball is loose and someone else is closing on it); nothing yet when it is out of reach (false: asked again while `tkl` lasts).
   */
  private defend(p: EPlayer): boolean {
    const at = this.ballAt(0.12, V3), d = hyp(at.x - p.x, at.z - p.z), o = this.byId.get(this.owner);
    if (this.ball.h > 1.2 || this.ball.net) return false;
    if (p.human && !p.tklSlide) { if (d <= 3.1) { this.tackle(p, false); return true; } return false; }
    if (p.human && p.tklSlide) { if (d <= 5.4) { this.tackle(p, true); return true; } return false; }
    if (d <= 3.1) { this.tackle(p, false); return true; }
    if (d > 5.4) return false;
    const away = !!o && o.team !== p.team && ((o.x - p.x) * -this.dir(p.team) > 0.4 || hyp(o.vx, o.vz) > 5.5);
    if (o ? away : hyp(this.ball.vx, this.ball.vz) > 3) { this.tackle(p, true); return true; }
    return false;
  }
  setPiece() { return this.phase === 'kickoff' || this.phase === 'restart'; }
  /** The team that has the ball: the dribbler's, else the passer's while a pass is on its way; null: loose. */
  ownerTeam(): 0 | 1 | null { const o = this.byId.get(this.owner); return o ? o.team : this.pass ? this.pass.team : null; }
  /** The foot's contact point of a body. */
  foot(p: EPlayer, out: { x: number; z: number }) { out.x = p.x + Math.sin(p.f) * FOOT.fwd; out.z = p.z + Math.cos(p.f) * FOOT.fwd; return out; }
  /** Whether the ball is where `p` can strike it now. */
  canKick(p: EPlayer, volley = false, extra = 0): boolean {
    const b = this.ball;
    if (this.fetch && p.id === this.taker) return false;
    if (p.id === this.thrower) return true;
    if (b.net || b.h > (volley ? FOOT.vol : FOOT.low + 0.2)) return false;
    if (this.setPiece() && this.taker !== p.id) return false;
    const o = this.byId.get(this.owner);
    if (o && o.team !== p.team && this.t >= this.loose) return false;        // the dribbler's ball: a tackle wins it, not a kick
    const c = this.foot(p, V2);
    return hyp(b.x - c.x, b.z - c.z) <= FOOT.kick + extra;
  }
  /** The ball is coming to `p`: a pass for him, or a ball that will be at his feet within the second. */
  incoming(p: EPlayer): boolean {
    if (this.pass && this.pass.to === p.id) return true;
    const P = this.path;
    for (let k = 1; k < 20; k++) if (P[k * 3 + 2] <= FOOT.vol && hyp(P[k * 3] - p.x, P[k * 3 + 1] - p.z) < 1.4) return hyp(this.ball.vx, this.ball.vz) > 2;
    return false;
  }

  // ------------------------------------------------------------------ kicks
  private windup(p: EPlayer, k: Exclude<EAction, 'tackle'>, power: number) {
    const b = this.ball;
    let kind: KickKind = k === 'shot' ? 'shot' : 'pass', dir = p.aim, to = -1;
    if (p.id === this.thrower && k !== 'lob') k = 'pass';
    if (k === 'through') {
      // into the space ahead of the teammate best placed to run onto it (the furthest up that way)
      const q = this.runner(p, p.aim);
      kind = 'through';
      if (q) { to = q.id; const pl = this.throughPlan(p, q, TS) ?? this.throughPlan(p, q, TS, true); dir = pl ? Math.atan2(pl.x - b.x, pl.z - b.z) : Math.atan2(q.x - b.x, q.z - b.z); q.call = 0; q.ai.run = this.t + 0.6; }
    } else if (k === 'lob') {
      // « ○ »: a lofted pass or a cross, to the teammate best placed that way (into the box when the ball is out wide near their goal)
      const q = p.man ? null : this.byId.get(p.want) ?? this.receiver(p, p.aim) ?? (p.human && !this.freePass(p) ? this.receiver(p, p.aim, true) : null);
      kind = 'lob';
      if (q) { to = q.id; dir = Math.atan2(q.x - b.x, q.z - b.z); }
    } else if (k === 'pass') {
      // a person's pass always finds someone: nobody where the stick points, the best placed teammate anywhere
      const q = p.man ? null : this.byId.get(p.want) ?? this.receiver(p, p.aim) ?? (p.human && !this.freePass(p) ? this.receiver(p, p.aim, true) : null);
      if (q) {
        to = q.id; dir = Math.atan2(q.x - b.x, q.z - b.z);
        const D = hyp(q.x - b.x, q.z - b.z);
        if (power > 0.72 && D > 9) kind = 'lob';
        else if (p.human && D > 11 && this.laneBlocked(p, q)) kind = 'lob';       // helped: over the man standing on the pass's line
      }
      else if (power > 0.72 && !p.man) kind = 'lob';
    } else {
      const gx = this.dir(p.team) * this.P.hx;
      if (Math.sin(p.aim) * this.dir(p.team) < 0.12 && hyp(gx - b.x, b.z) > 9) kind = 'clear';          // not toward the goal: a clearance that way
    }
    const throwIn = p.id === this.thrower;
    if (throwIn) { this.throwLong = kind === 'lob'; kind = 'throw'; }
    p.st = ST.windup; p.t = 0; p.hit = false; p.k = KICK_KINDS.indexOf(kind); p.kPow = power; p.kDir = dir; p.kTo = to; p.want = -1; p.man = false;
    // (quick: a strike is on its way a tenth of a second after the press, a full one a little later)
    // (Petit Camp — a full □: the power shot, « frappe ». A longer back-lift — time to get a foot in — then struck through the ball)
    const frappe = this.street && kind === 'shot' && power >= POWER_SHOT && this.ball.h < 0.3;
    p.d = throwIn ? 0.2 : frappe ? 0.3 : kind === 'shot' || kind === 'clear' ? 0.07 + 0.06 * power : kind === 'lob' ? 0.12 : kind === 'through' ? 0.09 : 0.07;
    // the foot nearer the ball's side
    const lat = (b.x - p.x) * Math.cos(dir) - (b.z - p.z) * Math.sin(dir);
    p.side = lat >= 0 ? 1 : -1;
    p.ask = null;
  }
  /** A pass struck: which opponents read it in time (the AI's by its level; a person always may). */
  private newPass(p: EPlayer, to: number) {
    const slow: number[] = [];
    for (const o of this.players) if (o.team !== p.team && !o.human && !o.keeper && this.rand() > READS[this.levelFor(o.team)]) slow.push(o.id);
    return { from: p.id, to, team: p.team, t: this.t, slow };
  }
  /**
   * Grand Camp: a person's pass is helped to the teammate the stick shows (a wide cone) — but with the stick pushed where no teammate is, the ball
   * goes where the stick points, into the space there (the teammate nearest its line runs onto it): never to someone behind him he did not mean.
   * With the stick at rest it still finds the best-placed teammate. (Petit Camp's pass always finds someone.)
   */
  freePass(p: EPlayer) { return !this.street && hyp(p.mx, p.mz) > 0.3; }
  /** The teammate a pass along `aim` goes to: the best placed within the cone of the stick (wider when it is at rest); null: nobody that way. */
  receiver(p: EPlayer, aim: number, any = false): EPlayer | null {
    const b = this.ball, still = any || hyp(p.mx, p.mz) < 0.15, cone = any ? 4 : still ? 1.5 : p.human && !this.street ? PASS_CONE : 0.85;
    let best: EPlayer | null = null, score = Infinity;
    for (const q of this.players) {
      if (q === p || q.team !== p.team) continue;
      const dx = q.x - b.x, dz = q.z - b.z, d = hyp(dx, dz);
      if (d < 2 || d > 34) continue;
      const ang = Math.abs(wrap(Math.atan2(dx, dz) - aim));
      if (ang > cone) continue;
      let open = 5;
      for (const o of this.players) if (o.team !== p.team) open = Math.min(open, hyp(o.x - q.x, o.z - q.z));
      // (the keeper last — unless the stick points back toward our own goal: then the pass back to him is meant)
      const sc = ang * (still ? 4 : 9) + d * 0.12 - open * 0.25 + (q.keeper ? (!still && Math.sin(aim) * this.dir(p.team) < -0.55 ? 0.3 : 4) : 0) - (q.call > this.t ? 2.5 : 0) + (p.human && d <= 11 && this.laneBlocked(p, q) ? 2.5 : 0);
      if (sc < score) { score = sc; best = q; }
    }
    return best;
  }
  /** The teammate a through ball along `aim` is for: within the stick's cone, the one furthest up the pitch with room in front of him. */
  runner(p: EPlayer, aim: number): EPlayer | null {
    // the stick shows the side; at rest any teammate will do. Nobody that way: the best one anywhere — a through ball is never played into nothing
    const stick = hyp(p.mx, p.mz) > 0.3;
    let best: EPlayer | null = null, score = -Infinity, any: EPlayer | null = null, anyScore = -Infinity;
    for (let pass = 0; pass < 2 && !best && !any; pass++) for (const q of this.players) {
      // (second round, only if nobody is ahead: a teammate level or behind — the ball still goes into his path, never to nobody)
      if (q === p || q.team !== p.team || q.keeper || q.st === ST.down) continue;
      const pl = this.throughPlan(p, q, TP, pass === 1);
      if (!pl) continue;
      const ang = Math.abs(wrap(Math.atan2(pl.x - this.ball.x, pl.z - this.ball.z) - aim));
      const sc = pl.score - (stick ? ang * 2.2 : ang * 0.35);
      if (sc > anyScore) { anyScore = sc; any = q; }
      if (stick && ang > 1.4) continue;
      if (sc > score) { score = sc; best = q; }
    }
    return best ?? any;
  }
  /**
   * A through ball to `q` (« △ »): where to put it and how hard. His run is read (the way he is going, else toward the goal, bent toward the
   * middle near it); the ball goes ahead of him on it, to the point where he and the ball arrive together — he takes it in his stride, never
   * waits for it, never has to stop. Its pace is what it takes to be there when he is (from the rolling law), never a weak ball. The plan is
   * scored by the head start he has there over the nearest opponent, the ground it gains, a clear lane (else it is chipped), a run already
   * made. Petit Camp: short, quick, into the gaps of a small court; Grand Camp: longer, behind a line, kept onside. Null: not a through ball
   * (behind the ball, too near, offside, out of reach).
   */
  throughPlan(p: EPlayer, q: EPlayer, out: ThroughPlan, back = false): ThroughPlan | null {
    const b = this.ball, d = this.dir(p.team), P = this.P, small = this.street;
    const D0 = hyp(q.x - b.x, q.z - b.z);
    if (D0 < (small ? 2.5 : 4) || D0 > (small ? 22 : 40) || (!back && (q.x - b.x) * d < -3)) return null;
    if (this.offsides && q.x * d > this.offsideLine(p.team) + 0.05) return null;          // he is offside now: not him
    // his run: the way he goes (moving), else toward their goal; near it, bent in toward its mouth
    const sp = hyp(q.vx, q.vz), gx = d * P.hx - q.x, gz = -q.z * (Math.abs(gx) < (small ? 8 : 20) ? 0.55 : 0.2), gn = hyp(gx, gz) || 1;
    let rx = gx / gn, rz = gz / gn;
    if (sp > 1.2) { const w = clamp(sp / q.pace, 0, 1) * 0.65; rx = rx * (1 - w) + (q.vx / sp) * w; rz = rz * (1 - w) + (q.vz / sp) * w; }
    if (rx * d < 0.15) rx = 0.15 * d;                                                        // (a through ball goes forward)
    const rn = hyp(rx, rz) || 1; rx /= rn; rz /= rn;
    const lo = small ? 1.4 : 3, hi = small ? 7 : P.hx > 40 ? 20 : 15, arrive = small ? 6 : 7.5, vmin = small ? 9.5 : 11, vmax = small ? 19 : 27;
    const head = sp > 1.5 ? 0.1 : 0.3, pace = q.pace * 0.95;
    const xlim = P.hx - (small ? 1.1 : 2.5), zlim = P.hz - (small ? 1 : 1.8);
    let bestS = -Infinity;
    // along his run, and bent off it either way into the space beside a man on that line
    for (const bend of [0, 0.6, -0.6]) for (let k = 0; k < 11; k++) {
      const s = lo + (hi - lo) * k / 10, cb = Math.cos(bend), sb = Math.sin(bend), dx = rx * cb - rz * sb, dz = rx * sb + rz * cb;
      if (dx * d < 0.1) continue;
      const x = clamp(q.x + dx * s, -xlim, xlim), z = clamp(q.z + dz * s, -zlim, zlim);
      const tr = hyp(x - q.x, z - q.z) / pace + head;
      const Dl = hyp(x - b.x, z - b.z); if (Dl < 3) continue;
      const v0 = clamp(passSpeed(Dl, arrive, this.grip), vmin, vmax), tb = this.rollTime(Dl, v0);
      // the opponents: their time to the spot, and whether one of them gets to the ball's line before the ball does (a step on its way is a ball
      // cut out) — along the grass, or, chipped over them, only near its two ends
      let opp = 9, cut = -9, cutAir = -9;
      const ux = (x - b.x) / Dl, uz = (z - b.z) / Dl;
      for (const o of this.players) {
        if (o.team === p.team) continue;
        const re = (o.fooled > this.t ? 0.35 : 0.15) + (o.keeper ? 0 : 0.05), op = o.pace * 0.95;
        opp = Math.min(opp, Math.max(0, hyp(o.x - x, o.z - z) - (o.keeper ? 1.2 : 0.7)) / op + re);
        if (o.keeper) continue;
        for (let w = 1.5; w < Dl - 0.8; w += 1.5) {
          const px = b.x + ux * w, pz = b.z + uz * w, tball = this.rollTime(w, v0), to = Math.max(0, hyp(o.x - px, o.z - pz) - 0.55) / op + re;
          cut = Math.max(cut, tball - to);
          if (w < 2.5 || w > Dl - 3) cutAir = Math.max(cutAir, tball * 0.8 - to);
        }
      }
      const air = !small || Dl > 9, lofted = air && cut > 0 && cutAir < cut - 0.15;
      const risk = lofted ? cutAir : cut;
      const meet = Math.max(tr, tb), race = clamp(opp - meet, -2, 2.5), sync = Math.abs(tr - tb);
      // (a spot a defender is already on, or reaches first, is not space: heavily against it)
      const sc = race * 1.3 - Math.max(0, -race) * 2.5 - sync * 1.5 - Math.abs(bend) * 0.4 + (x - b.x) * d * (small ? 0.16 : 0.09) + (sp > 2.5 && (q.vx * d) > 1.5 ? 0.6 : 0) - clamp(risk + 0.15, 0, 1.5) * 2.4 - (lofted ? 0.3 : 0) + (q.call > this.t ? 0.6 : 0);
      const lane = lofted ? 0 : 9;
      if (sc > bestS) { bestS = sc; out.x = x; out.z = z; out.speed = v0; out.lofted = lane < 0.9 && !small; out.chip = lane < 0.9 && small; out.D = Dl; out.score = sc; out.race = race; }
    }
    return bestS > -Infinity ? out : null;
  }
  /** Seconds a ball rolling off at `v0` m/s takes to cover `D` m (the rolling law of footballSim). */
  private rollTime(D: number, v0: number): number {
    let v = v0, t = 0;
    for (let x = 0; x < D; x += 0.5) {
      const a = ROLL * this.grip + DRAG * v * v, v2 = v * v - 2 * a * 0.5;
      if (v2 <= 0.04) return t + 9;
      const vn = Math.sqrt(v2); t += 0.5 / ((v + vn) / 2); v = vn;
    }
    return t;
  }
  /** The teammate a ball struck along `dir` for about `D` m runs to: the nearest to its line, ahead, within 2.5 m of it (−1: nobody). */
  private along(p: EPlayer, dir: number, D: number): number {
    const b = this.ball, ux = Math.sin(dir), uz = Math.cos(dir);
    let best = -1, bs = Infinity;
    for (const q of this.players) {
      if (q === p || q.team !== p.team || q.keeper) continue;
      const s = (q.x - b.x) * ux + (q.z - b.z) * uz, off = Math.abs((q.x - b.x) * uz - (q.z - b.z) * ux);
      if (s < 2 || s > D + 8 || off > 2.5) continue;
      const sc = off + Math.abs(s - D) * 0.15;
      if (sc < bs) { bs = sc; best = q.id; }
    }
    return best;
  }
  /** An opponent stands on the line from the ball to `q` (within 0.8 m of it, clear of both ends). */
  private laneBlocked(p: EPlayer, q: EPlayer): boolean {
    const b = this.ball, D = hyp(q.x - b.x, q.z - b.z) || 1, ux = (q.x - b.x) / D, uz = (q.z - b.z) / D;
    for (const o of this.players) {
      if (o.team === p.team || o.keeper) continue;
      const s = (o.x - b.x) * ux + (o.z - b.z) * uz;
      if (s > 1.5 && s < D - 2 && Math.abs((o.x - b.x) * uz - (o.z - b.z) * ux) < 0.8) return true;
    }
    return false;
  }
  /** The wind-up is over: the foot meets the ball, if it is there. */
  private strike(p: EPlayer) {
    if (p.id === this.gkHands) { p.hit = true; this.gkRelease(p); return; }
    const b = this.ball, kind = p.id === this.thrower ? 'throw' : KICK_KINDS[p.k], volley = kind === 'shot' || kind === 'clear';
    p.hit = true;
    if (!this.canKick(p, volley, 0.5) && kind !== 'throw') { this.stats.whiffs++; this.emit('whiff', { who: p.id, team: p.team, d: this.ball.net ? 'net' : this.ball.h > 0.8 ? 'high' : this.byId.get(this.owner) && this.byId.get(this.owner)!.team !== p.team ? 'theirs' : this.setPiece() ? 'set' : 'far' }); return; }
    if (this.offside(p)) return;
    if (this.setPiece() && this.taker === p.id && (this.spotKind === 'kick-in' || this.spotKind === 'corner')) this.exempt = true;
    const pow = p.kPow, err = (s: number) => (this.rand() + this.rand() - 1) * s, at = p.at;
    const run = hyp(p.vx, p.vz) / BODY.run, air = b.h > 0.3 ? 1 : 0;
    // the passer's (the finisher's) own touch on top of the AI's level
    const sloppy = (1.6 - 1.2 * p.skill) * (kind === 'shot' ? 1.75 - 1.4 * at.fin : 1.75 - 1.4 * at.pas);
    let dir = p.kDir, speed: number, lift = 0, to = -1, spin = 0, top = 0;
    if (kind === 'through') {
      const q = this.byId.get(p.kTo), d = this.dir(p.team);
      void d;
      // the plan made again at the strike (the runner has moved on in the wind-up): ahead of him where they meet, at the pace that gets it there
      const pl = q ? this.throughPlan(p, q, TS) ?? this.throughPlan(p, q, TS, true) : null;
      let tx = b.x + Math.sin(dir) * (this.street ? 8 : 12), tz = b.z + Math.cos(dir) * (this.street ? 8 : 12);
      if (pl && q) { tx = pl.x; tz = pl.z; to = q.id; }
      const D = hyp(tx - b.x, tz - b.z) || 1;
      dir = Math.atan2(tx - b.x, tz - b.z) + err(0.03 * sloppy * (p.human ? 0.55 : 1));
      if (pl?.lofted || pl?.chip) { const T = (pl.chip ? 0.42 : 0.5) + D * (pl.chip ? 0.03 : 0.04); speed = (D / T) * 1.05; lift = 4.9 * T * (pl.chip ? 0.75 : 1); }
      else { speed = pl ? pl.speed * (1 + err(0.03 * sloppy)) : clamp(passSpeed(D, 4, this.grip), 8, 20); lift = 0; }
      if (pl && q) { this.thruX = tx; this.thruZ = tz; q.ai.run = this.t + 2.2; }
      this.stats.passes++;
      this.pass = to >= 0 ? this.newPass(p, to) : null;
      if (p.human && to >= 0) p.giveGo = this.t + 1.8;             // a person's pass: he goes on, for the one-two
      this.emit('pass', { who: p.id, team: p.team, ...(to >= 0 ? { to, at: [Math.round(tx * 10) / 10, Math.round(tz * 10) / 10] as [number, number] } : {}), d: 'through' });
    } else if (kind === 'pass' || kind === 'lob' || kind === 'throw') {
      const q = this.byId.get(p.kTo);
      let D = 9 + 12 * pow;
      if (q) {
        // led into his run: where he will be when the ball gets there
        const d0 = hyp(q.x - b.x, q.z - b.z), T = kind === 'lob' ? 0.55 + d0 * 0.04 : d0 / 13 + 0.12, lead = q.human ? 0.55 : 0.8;
        const tx = clamp(q.x + q.vx * T * lead, -this.P.hx + 0.8, this.P.hx - 0.8), tz = clamp(q.z + q.vz * T * lead, -this.P.hz + 0.8, this.P.hz - 0.8);
        dir = Math.atan2(tx - b.x, tz - b.z); D = hyp(tx - b.x, tz - b.z); to = q.id;
      }
      dir += err(0.05 * sloppy + 0.03 * air);
      if (kind === 'throw' && p.id === this.thrower) {
        // from the hands above the head: in an arc that drops at his feet (a long one higher, further)
        const T = (this.throwLong ? 0.55 : 0.32) + D * 0.03, h0 = b.h;
        speed = Math.min(19, D / T); lift = (0.5 * 9.81 * T * T - (h0 - 0.35)) / T;
        this.thrower = -1; this.stats.passes++;
        this.pass = to >= 0 ? this.newPass(p, to) : null;
        this.emit('pass', { who: p.id, team: p.team, ...(to >= 0 ? { to } : {}), d: 'throw' });
        b.vx = Math.sin(dir) * speed; b.vz = Math.cos(dir) * speed; b.vh = lift;
        this.touched(p, false); p.rest = this.t + 0.3; this.deliberate = true;
        if (this.setPiece() && this.taker === p.id) this.play();
        return;
      }
      // a pass struck without a man picked (manual): the teammate it runs to is helped to it (the receiving help does not need the line)
      if (!q && p.human && kind !== 'throw') to = this.along(p, dir, D);
      if (kind === 'lob') {
        const T = 0.55 + D * 0.04; speed = (D / T) * 1.07; lift = 4.9 * T;
        // a cross from wide bends in toward the goal, away from the keeper (opened out at the strike: it still drops where it was meant to)
        if (q && D > 11 && Math.abs(b.z) > 7) { const k = this.bend(dir, D, speed, 2.2 + 2 * at.pas, b, this.dir(p.team) * this.P.hx, 0); dir = k.dir; spin = k.spin; }
      }
      else { speed = clamp(passSpeed(D, 6.5 + 0.25 * D, this.grip), 9.5, 21) * (kind === 'throw' ? 0.9 : 1); lift = kind === 'throw' ? 1.2 : 0; }
      this.stats.passes++;
      this.pass = to >= 0 ? this.newPass(p, to) : null;
      if (p.human && to >= 0) p.giveGo = this.t + 1.8;             // a person's pass: he goes on, for the one-two
      if (kind === 'lob' && p.human && !this.street) this.after = { id: p.id, until: this.t + 0.5 };
      if (this.pass && this.street && kind === 'pass' && Math.abs(wrap(dir - p.f)) > 2.1) this.pass.heel = true;   // played behind him, off the heel
      this.emit('pass', { who: p.id, team: p.team, ...(to >= 0 ? { to } : {}), d: this.pass?.heel ? 'heel' : kind });
    } else if (kind === 'shot') {
      // toward the stick, helped inside the posts when it would go close
      const gx = this.dir(p.team) * this.P.hx, sx = Math.sin(dir), sz = Math.cos(dir);
      if (sx * this.dir(p.team) > 0.05) {
        // (a small goal — Petit Camp — is aimed at: the help is only for a shot already close to it, and it is brought just inside the posts)
        const mini = this.P.post < 1.5, tt = (gx - b.x) / sx, z = b.z + sz * tt, lim = mini ? this.P.post * 0.6 : this.P.post - 0.42;
        // (a person's shot is theirs to aim: only one already close to the frame is brought just inside it — a shot aimed wide goes wide)
        if (Math.abs(z) < this.P.post + (mini ? 1.6 : p.human ? 2.2 : 5.5)) dir = Math.atan2(gx - b.x, clamp(z, -lim, lim) - b.z);
      }
      dir += err((0.016 + 0.05 * pow * pow + 0.03 * run + 0.05 * air) * sloppy * (this.P.post < 1.5 ? (this.doffOn(p.team) ? 0.7 : 1.0) : p.human ? 1.25 : 1.6));
      // (a small goal from range is a hard target for anyone — a person too: the further out and the faster he runs, the wider it may go)
      // (from 7–9 m a set, cleanly struck shot is on: a goal from range is a real chance — still hard on the run, and from further out)
      if (this.street && this.P.post < 1.5) { const far = hyp(gx - b.x, b.z); dir += err(clamp((far - 5) * 0.065, 0, 0.34) * (this.players.length > 8 ? 0.7 : 1) * (0.7 + 0.5 * run) * (this.doffOn(p.team) ? 0.6 : 1)); }   // (a small goal is hard enough to hit: the strike itself is truer)
      // the strike: placed and low with a soft touch, driven with a full one (the better finisher strikes it cleaner, harder)
      // (Petit Camp's shots are struck harder: a placed one still has pace, a full one is a rocket; Grand Camp's keepers keep the shots they know)
      speed = this.street ? (14.5 + 15.5 * pow + 4.5 * (at.fin - 0.6)) * 1.12 : 13 + 13.5 * pow + 4 * (at.fin - 0.6); lift = Math.max(0, 0.5 + 4.4 * pow * pow + err(0.7) - (air ? 0.4 : 0));
      const D = Math.abs((gx - b.x) / (Math.sin(dir) || 1e-3));
      // a small goal: struck low — the ball must pass under a bar at the knee (it rises no higher than the bar on its way there)
      if (this.P.post < 1.5) { const T = D / Math.max(speed, 1); lift = Math.min(lift * 0.45, Math.max(0, (this.P.bar * (0.35 + 0.5 * this.rand()) - b.h + 4.9 * T * T) / Math.max(T, 0.05))); }
      // a placed shot from range is curled: opened out past the post, it bends back in
      if (pow < 0.78 && D > 8 && D < 26 && !air) { const k = this.bend(dir, D, speed, (2.5 + 4 * at.fin) * (1 - pow * 0.8), b, gx, 0, true); dir = k.dir; spin = k.spin; }
      // a full strike dips (topspin): it comes down under the bar instead of over it
      if (pow > 0.8 && this.P.post >= 1.5) { top = 6 * ((pow - 0.8) / 0.2) * (0.6 + 0.4 * at.fin); lift += 0.35 * top * Math.min(1, D / speed); }
      if (this.street && this.doffOn(p.team)) speed *= 1.12;
      const frappe = this.street && pow >= POWER_SHOT && !air;
      if (frappe) { speed = Math.max(speed, 33) * 1.1; lift *= 0.8; }
      this.shotPower = frappe;
      if (p.human && !this.street) this.after = { id: p.id, until: this.t + 0.5 };
      this.stats.shots++; this.pass = null; this.shotBy = p.id; this.shotAt = this.t; this.saveRoll = -1; this.shotAir = b.h > 0.3; this.shotWall = false; this.shotLegs = false; this.shotX = b.x; this.shotZ = b.z;
      this.emit('shot', { who: p.id, team: p.team, ...(frappe ? { d: 'power' } : {}) });
    } else {
      dir += err(0.06 * sloppy); speed = 12 + 10 * pow; lift = 3 + 4 * pow; this.pass = null;
      if (p.human && !this.street) this.after = { id: p.id, until: this.t + 0.5 };
      this.emit('pass', { who: p.id, team: p.team, d: 'clear' });
    }
    b.vx = Math.sin(dir) * speed; b.vz = Math.cos(dir) * speed; b.vh = lift;
    if (kind === 'throw') b.h = Math.max(b.h, 1.1);
    this.touched(p, false);
    this.deliberate = !p.keeper && kind !== 'shot';
    b.spin = spin; b.top = top;
    this.judgeOffside(p);
    p.rest = this.t + 0.3;
    if (this.setPiece() && this.taker === p.id) this.play();
  }
  /**
   * A bent ball: the sidespin `mag` (m/s²) and the line to strike it on so that it still ends `D` m away along `dir` — opened out on the side away
   * from (`ax`, `az`) (a shot: the goal's centre, so it bends back in toward the far post; a cross: the goal, bending in toward it).
   */
  private bend(dir: number, D: number, speed: number, mag: number, b: Ball, ax: number, az: number, shot = false) {
    const T = D / Math.max(speed, 1), off = Math.atan2(0.5 * mag * T * T * 0.85, D);
    let best = { dir, spin: 0 }, far = -Infinity;
    for (const s of [1, -1]) {
      const d0 = dir - off * s, px = b.x + Math.sin(d0) * D * 0.5, pz = b.z + Math.cos(d0) * D * 0.5;
      const away = shot ? Math.abs(b.z + Math.cos(d0) * D - az) : hyp(px - ax, pz - az);
      if (away > far) { far = away; best = { dir: d0, spin: s * mag }; }
    }
    return best;
  }
  /** Where the offside line is for `team`'s attackers: the second-last opponent (the keeper counts), the ball, or halfway — the furthest up of the three (team frame). */
  offsideLine(team: 0 | 1): number {
    const d = this.dir(team);
    let a = -99, c = -99;
    for (const o of this.players) { if (o.team === team) continue; const x = o.x * d; if (x > a) { c = a; a = x; } else if (x > c) c = x; }
    return Math.max(0, this.ball.x * d, c);
  }
  /** `q` stands in an offside position now. */
  offsideAt(q: EPlayer): boolean { return !q.keeper && q.x * this.dir(q.team) > this.offsideLine(q.team) + 0.25; }
  /**
   * Aftertouch (Grand Camp, a person's shot, lofted ball or clearance): for half a second after the strike the stick still speaks to the ball —
   * pushed across its flight it bends that way, pulled back against it it climbs. The ball is theirs until someone else touches it.
   */
  private after: { id: number; until: number } | null = null;
  private aftertouch(dt: number) {
    const A = this.after; if (!A) return;
    const p = this.byId.get(A.id), b = this.ball, sp = hyp(b.vx, b.vz);
    if (!p || this.t > A.until || this.last !== p.id || this.owner >= 0 || b.net || sp < 6 || this.phase !== 'play') { this.after = null; return; }
    const m = hyp(p.ix, p.iz); if (m < 0.35) return;
    const ux = b.vx / sp, uz = b.vz / sp, lat = (p.ix * uz - p.iz * ux), fwd = (p.ix * ux + p.iz * uz);
    if (Math.abs(lat) > 0.4) b.spin = clamp((b.spin ?? 0) + lat * 26 * dt, -7, 7);
    if (fwd < -0.4 && b.h > BALL_R + 0.02) b.vh += -fwd * 7 * dt;
  }
  private judgeOffside(p: EPlayer) {
    this.off = null;
    const free = this.exempt; this.exempt = false;
    if (!this.offsides || free || p.keeper && this.spotKind === 'goal-kick' && this.t - this.spotAt < 6) return;
    const ids: number[] = [], xs: number[] = [], zs: number[] = [];
    for (const q of this.players) if (q.team === p.team && q !== p && this.offsideAt(q)) { ids.push(q.id); xs.push(q.x); zs.push(q.z); }
    if (ids.length) this.off = { team: p.team, ids, xs, zs };
  }
  /** `p` plays the ball (or is about to) from an offside position: whistled — the other team's free kick where he stood. */
  private offside(p: EPlayer): boolean {
    const o = this.off;
    if (!o || o.team !== p.team || this.phase !== 'play') return false;
    const i = o.ids.indexOf(p.id);
    if (i < 0) return false;
    this.off = null; this.stats.offsides++;
    this.emit('offside', { who: p.id, team: p.team });
    this.restart((1 - p.team) as 0 | 1, 'free-kick', clamp(o.xs[i], -this.P.hx + 1.5, this.P.hx - 1.5), clamp(o.zs[i], -this.P.hz + 0.8, this.P.hz - 0.8), 1.1);
    return true;
  }
  /** `p` played the ball. `control`: a touch that keeps it (dribble, trap, skill) — he then has it. */
  private touched(p: EPlayer, control: boolean) {
    const prev = this.pass;
    this.ball.spin = 0; this.ball.top = 0;
    if (p.id === this.thrower) this.thrower = -1;
    // an opponent's touch, or an onside teammate's, ends the offside phase
    if (this.off && (p.team !== this.off.team || !this.off.ids.includes(p.id))) this.off = null;
    if (prev && p.id !== prev.from) {
      if (p.team === prev.team) { this.stats.completed++; this.chain[p.team]++; if (prev.wall) this.award(p.team, prev.from, 'mur', STYLE.wallPass); else if (prev.heel) this.award(p.team, prev.from, 'talonnade', STYLE.heel); else if (this.combo[p.team].n > 0 && this.t < this.combo[p.team].until) this.award(p.team, prev.from, 'passe', STYLE.pass); }
      else { this.stats.steals++; this.emit('steal', { who: p.id, team: p.team }); this.award(p.team, p.id, 'interception', STYLE.steal); }
      this.pass = null;
    }
    else if (prev && this.t - prev.t > 0.3) this.pass = null;                 // his own pass, played again: no longer one
    if (this.lastTeam !== p.team) { p.held = 0; if (control) this.lost((1 - p.team) as 0 | 1, p); }
    if (!(p.keeper && this.backPass(p))) this.deliberate = false;
    this.last = p.id; this.lastTeam = p.team; this.stats.touches++;
    this.owner = control ? p.id : -1;
    p.touchAt = this.t; p.touchF = p.f;
  }

  // ------------------------------------------------------------------ skill moves
  private skill(p: EPlayer, power = 0.6) {
    const street = this.street, hot = street && this.doffOn(p.team);
    if (this.t - p.skillAt < (hot ? 0.3 : street ? 0.4 : 0.55)) return;
    // (the same input is always the same move — the bigger ones come only while DOFF burns, which everyone can see; chaining moves still
    // multiplies their Style, it never changes which move comes out)
    const stick = hyp(p.mx, p.mz) > 0.3, chain = hot;
    const gesture = street && p.human ? decodeTouchSkill(power) : null;
    // (a swipe to the side is the screen's side, as the court is filmed — down its length toward the goal attacked: right is +z for the side going +x)
    const swipe = gesture === 'left' || gesture === 'right' ? ((gesture === 'right' ? 1 : -1) * this.dir(p.team) > 0 ? 0 : Math.PI) : null;
    // what the stick means is read against the man in front of him (else the goal he attacks), not against his body — the body has already turned
    // toward a stick held that way, so a stick pushed to the side would otherwise read as « straight on » and every move would be a forward one.
    // Shown a stick, he squares up to that man (or the goal) as the move starts: the feint is made at him.
    {
      const gx = this.dir(p.team) * this.P.hx;
      let ref = Math.atan2(gx - p.x, -p.z * 0.4), rd = 3.4, man = false;
      const back = stick && Math.abs(wrap(p.aim - ref)) > 2.2;               // the stick held back, away from the goal
      for (const o of this.players) {
        if (o.team === p.team || o.keeper) continue;
        const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz), a = Math.atan2(dx, dz);
        if (d < rd && Math.abs(wrap(a - ref)) < 1.2 && (back || Math.abs(wrap(a - p.f)) < 1.9)) { rd = d; ref = a; man = true; }
      }
      // (held back with a man close: he had already turned away from him — the drag-back is meant: square to the man and pull it back)
      if (stick && !gesture && (Math.abs(wrap(p.f - ref)) < 1.75 || (back && man))) p.f = ref;
    }
    const b = this.ball, rel = swipe !== null ? wrap(swipe - p.f) : gesture === 'down' ? Math.PI : gesture ? 0 : stick ? wrap(p.aim - p.f) : 0, fx = Math.sin(p.f), fz = Math.cos(p.f);
    // the defender in front, if one is close
    let opp: EPlayer | null = null, od = 2.7;
    for (const o of this.players) {
      if (o.team === p.team) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz);
      if (d < od && (dx * fx + dz * fz) / (d || 1) > 0.8) { od = d; opp = o; }
    }
    let kind: SkillKind;
    const ar = Math.abs(rel), man = !!opp && !opp.keeper;
    if (!street) kind = ar >= 2.1 ? 'dragback' : ar >= 0.4 ? 'stepover' : man && od > 0.9 ? 'nutmeg' : 'knock';
    // Petit Camp: the stick picks the move, a move chained on another (or under DOFF) is its bigger sister
    else if (b.h > 0.45) kind = man && ar < 1.2 ? 'sombrero' : 'juggle';                    // the ball in the air: kept up, or over his head
    else if (gesture === 'up') kind = man ? 'sombrero' : 'rainbow';
    else if (gesture === 'down') kind = 'dragback';
    else if (gesture === 'left' || gesture === 'right') kind = chain ? 'roulette' : 'soleroll';
    // (straight at a man: close in — over his head; a step or two off — through his legs)
    else if (gesture === 'tap') kind = man && od > 1.5 ? 'nutmeg' : chain ? 'elastico' : 'stepover';
    else if (!stick && hyp(p.vx, p.vz) < 2.6) kind = 'juggle';
    else if (ar >= 2.2) kind = 'dragback';
    else if (ar >= 1.2) kind = chain ? 'roulette' : 'soleroll';
    else if (ar >= 0.45) kind = chain ? 'elastico' : 'stepover';
    else kind = man ? (od <= 1.5 ? 'sombrero' : 'nutmeg') : chain ? 'rainbow' : 'knock';
    p.skillAt = this.t; p.k = SKILL_KINDS.indexOf(kind); p.hit = false; p.ask = null;
    const exit = kind === 'nutmeg' || kind === 'knock' || kind === 'sombrero' || kind === 'rainbow' || kind === 'juggle' ? p.f : swipe !== null ? swipe : gesture ? p.f + rel : p.aim;
    p.lx = Math.sin(exit); p.lz = Math.cos(exit); p.side = rel >= 0 ? 1 : -1;
    this.stats.skills++;
    this.emit('skill', { who: p.id, team: p.team, d: kind });
    const worth = STYLE.skill[kind], edge = hot ? 0.3 : 0;
    if (street && kind !== 'stepover' && kind !== 'dragback' && kind !== 'nutmeg' && kind !== 'knock') {
      p.st = ST.skill; p.t = 0; p.boost = this.t + 1.0;
      let beat = 0;
      if (kind === 'soleroll') {
        // the sole over the ball, rolled across the body: a step to the side with it (the ball under his sole, the body between it and the man)
        p.d = 0.3; p.shield = this.t + 0.3;
        b.vx = fz * p.side * 3.4 + fx * 1.2; b.vz = -fx * p.side * 3.4 + fz * 1.2; b.vh = 0;
        p.vx += fz * p.side * 2.2; p.vz += -fx * p.side * 2.2;
        this.touched(p, true);
        beat = this.fool(p, exit, 2.8, 1.0 + edge);
      } else if (kind === 'elastico') {
        // shown outside, snapped back inside with the same foot: the man in front goes with the first touch
        p.d = 0.34;
        b.vx = fx * 2.4 - fz * p.side * 2.2; b.vz = fz * 2.4 + fx * p.side * 2.2; b.vh = 0;
        this.touched(p, true);
        beat = this.fool(p, exit, 3.4, 1.2 + edge);
      } else if (kind === 'roulette') {
        // the turn over the ball, the back to the man: a tackle slides off him while he turns
        p.d = 0.46; p.shield = this.t + 0.42;
        const sp = Math.max(2.8, hyp(p.vx, p.vz) * 0.7);
        b.vx = p.lx * sp * 0.6 + fx * sp * 0.4; b.vz = p.lz * sp * 0.6 + fz * sp * 0.4; b.vh = 0;
        this.touched(p, true);
        beat = this.fool(p, exit, 3, 0.95 + edge);
      } else if (kind === 'juggle') {
        // the ball lifted and kept up: the next touch is a volley, a sombrero, or another
        p.d = 0.34; p.boost = 0;
        b.vx = p.vx * 0.9 + fx * 0.5; b.vz = p.vz * 0.9 + fz * 0.5; b.vh = 3.3; b.h = Math.max(b.h, 0.12);
        this.touched(p, true);
      } else {
        // over a man's head (a sombrero), or flicked up from behind the heel and over everything (the rainbow): met on the far side
        p.d = 0.32;
        // (a sombrero goes over the man's head — up past his shoulders — a rainbow higher still)
        // (the ball goes at the runner's pace — he meets it as it comes down on the far side, never overruns it nor waits for it)
        const vh = kind === 'sombrero' ? 4.75 : 5.2, T = 2 * vh / 9.81, pace = clamp(hyp(p.vx, p.vz) + 0.9, 4.4, 6.2), far = Math.max(kind === 'sombrero' ? od + 1.9 : 4.8, pace * T);
        b.vx = fx * far / T; b.vz = fz * far / T; b.vh = vh; b.h = Math.max(b.h, 0.15);
        this.touched(p, true);
        for (const o of this.players) {
          if (o.team === p.team || o.keeper) continue;
          const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz);
          if (d > far + 0.4 || (dx * fx + dz * fz) / (d || 1) < 0.6) continue;
          const committed = hyp(o.vx, o.vz) > 1.2 || o.st === ST.tackle;
          const fail = (o.human ? (committed ? 0.1 : 0.35) : 0.08 + 0.38 * o.skill - (committed ? 0.1 : 0)) - edge;
          if (this.rand() >= fail) { o.ghost = this.t + T + 0.1; o.fooled = this.t + 0.6; o.fooledDir = 0; beat++; }
        }
        p.vx += fx * 1.5; p.vz += fz * 1.5; p.boost = this.t + 1.3;
      }
      this.award(p.team, p.id, kind, worth[beat > 0 ? 1 : 0]);
      return;
    }
    if (kind === 'knock') {
      // the ball knocked ahead to run onto
      b.vx = fx * 8.6; b.vz = fz * 8.6; b.vh = 0; p.boost = this.t + 1.2; p.rest = this.t + 0.35;
      this.touched(p, true);
      return;
    }
    p.st = ST.skill; p.t = 0;
    if (kind === 'stepover') {
      p.d = 0.3;
      // the ball rolls on gently under the leg that goes over it
      const sp = Math.max(2.2, hyp(p.vx, p.vz) * 0.55);
      b.vx = fx * sp; b.vz = fz * sp; b.vh = 0;
      this.touched(p, true);
      this.award(p.team, p.id, kind, worth[this.fool(p, exit, 3.6, 0.9 + edge) > 0 ? 1 : 0]);
    } else if (kind === 'dragback') {
      p.d = 0.36;
      b.vx = -fx * 2.6; b.vz = -fz * 2.6; b.vh = 0;
      this.touched(p, true);
      this.award(p.team, p.id, kind, worth[this.fool(p, exit, 3.2, 0.95 + edge) > 0 ? 1 : 0]);
    } else {
      // petit pont: through his legs, round him on the side he is not going
      p.d = 0.3;
      const o = opp!, lat = (o.vx * fz - o.vz * fx), committed = hyp(o.vx, o.vz) > 1.2 || o.st === ST.tackle;
      const fail = o.human ? (committed ? 0.12 : 0.45) : 0.08 + 0.38 * o.skill - (committed ? 0.1 : 0);
      const side = lat > 0.3 ? -1 : lat < -0.3 ? 1 : this.rand() < 0.5 ? 1 : -1;
      p.side = side as 1 | -1; p.lx = fx; p.lz = fz;
      b.vx = fx * 7.4; b.vz = fz * 7.4; b.vh = 0;
      this.touched(p, true);
      const od2 = hyp(o.x - b.x, o.z - b.z) || 1, ux = (o.x - b.x) / od2, uz = (o.z - b.z) / od2;
      b.vx = ux * 7.4; b.vz = uz * 7.4;                                       // at him: between his feet, or onto his shins
      if (this.rand() >= fail - edge) { o.ghost = this.t + 0.75; o.fooled = this.t + 0.5; o.fooledDir = 0; this.award(p.team, p.id, kind, worth[1]); }
      // a step to the side to go round him
      p.vx += fz * side * 3.2; p.vz += -fx * side * 3.2;
    }
    p.boost = this.t + 1.0;
  }
  /** A feint: the AI's defenders close in front may go the wrong way for a moment. */
  private fool(p: EPlayer, exit: number, within: number, odds: number): number {
    const fx = Math.sin(p.f), fz = Math.cos(p.f), side = wrap(exit - p.f) >= 0 ? 1 : -1;
    // (the same move shown again and again is read: its odds fall with each repeat still in the side's memory)
    const kind = SKILL_KINDS[p.k], rep = this.street ? this.combo[p.team].recent.filter(x => x === kind).length : 0;
    odds -= 0.3 * rep;
    let n = 0;
    for (const o of this.players) {
      if (o.team === p.team || o.human || o.keeper || o.fooled > this.t) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz);
      if (d > within || dx * fx + dz * fz < 0) continue;
      if (this.rand() < odds - 0.65 * o.skill) { o.fooled = this.t + 0.5; o.fooledDir = -side; n++; }
      else o.ai.think = Math.max(o.ai.think, 0.24);                          // not taken in, but it holds his foot back a beat
    }
    // a person in front is not « fooled » by the engine — but one who had already thrown a foot in is beaten by the move
    for (const o of this.players) if (o.team !== p.team && o.human && o.st === ST.tackle && !o.hit && hyp(o.x - p.x, o.z - p.z) < within) n++;
    return n;
  }

  // ------------------------------------------------------------------ Style and DOFF (Petit Camp)
  /** Style for `team`: `base` points for `what`, times the chain, halved for a repeat; it feeds the DOFF meter. */
  private award(team: 0 | 1, who: number, what: string, base: number) {
    if (!this.street || base <= 0 || this.phase === 'over') return;
    const c = this.combo[team], D = this.doff[team], hot = this.doffOn(team);
    if (this.t > c.until) { c.n = 0; c.recent.length = 0; }
    const rep = c.recent.filter(x => x === what).length, dim = rep === 0 ? 1 : rep === 1 ? 0.5 : 0.25;
    if (rep === 0) c.n = Math.min(STYLE.maxMult, c.n + 1);
    const mult = Math.max(1, c.n), pts = Math.max(10, Math.round(base * dim * mult * (hot ? 2 : 1) / 10) * 10);
    c.recent.push(what); if (c.recent.length > 4) c.recent.shift();
    c.until = this.t + STYLE.window;
    this.style[team] += pts;
    if (!hot) D.m = Math.min(1, (Math.round(D.m * STYLE.doff) + pts) / STYLE.doff); // avoid a displayed 100% with a fractional shortfall
    this.emit('style', { team, who, d: `${what}:${pts}:${mult}:${this.style[team]}:${Math.round(D.m * 100)}` });
  }
  /** `team` lost the ball to `by`: its chain is over; its DOFF, if it burned, is put out (and that is worth something to the side that did it). */
  private lost(team: 0 | 1, by: EPlayer) {
    const c = this.combo[team]; c.n = 0; c.until = 0; c.recent.length = 0;
    if (this.doffOn(team)) { this.doff[team].until = 0; this.doff[team].m = 0; this.emit('doff', { team, d: 'cut', who: by.id }); this.award(by.team, by.id, 'casse-doff', STYLE.breakDoff); }
  }
  /** DOFF: lit by the man on the ball when his side's meter is full. For STYLE.doffTime seconds — while the side keeps the ball — its moves are
   *  the big ones, quicker and harder to read, its strikes harder and truer, its Style doubled. Lose the ball and it is out. */
  private lightDoff(p: EPlayer) {
    const D = this.doff[p.team];
    if (!this.street || this.phase !== 'play' || D.m < 1 - 1e-8 || this.doffOn(p.team) || this.ownerTeam() === ((1 - p.team) as 0 | 1)) return;
    D.until = this.t + STYLE.doffTime; D.m = 0;
    this.emit('doff', { team: p.team, who: p.id, d: 'on' });
  }

  // ------------------------------------------------------------------ tackles
  private tackle(p: EPlayer, slide: boolean) {
    const b = this.ball, at = this.ballAt(slide ? 0.22 : 0.12, V3);
    let dx = at.x - p.x, dz = at.z - p.z; const d = hyp(dx, dz);
    if (d > (slide ? 5.5 : 3.4) || d < 1e-3 || b.h > 1.2) { dx = Math.sin(p.aim); dz = Math.cos(p.aim); } else { dx /= d; dz /= d; }
    p.st = slide ? ST.slide : ST.tackle; p.t = 0; p.d = slide ? 0.62 : TACKLE_SET + 0.3; p.hit = false; p.lx = dx; p.lz = dz; p.ask = null;
    p.f = Math.atan2(dx, dz);
    const lat = (b.x - p.x) * dz - (b.z - p.z) * dx;
    p.side = lat >= 0 ? 1 : -1;
    if (slide) this.stats.slides++; else this.stats.tackles++;
  }
  /** A lunging foot this tick: on the ball (won), on the man first (both stumble), or nothing yet. */
  private lunge(p: EPlayer) {
    const b = this.ball, slide = p.st === ST.slide;
    if (p.hit || p.t > (slide ? 0.5 : TACKLE_SET + 0.24) || (!slide && p.t < TACKLE_SET) || b.net) return;
    const reach = (slide ? 1.0 : 0.6) * (1 + 0.3 * (p.at.def - 0.6)), r = slide ? 0.62 : 0.5;
    const cx = p.x + p.lx * reach, cz = p.z + p.lz * reach;
    const o = this.byId.get(this.owner), mine = !!o && o.team !== p.team;
    const onBall = b.h <= 0.7 && (hyp(b.x - cx, b.z - cz) < r || hyp(b.x - p.x - p.lx * reach * 0.5, b.z - p.z - p.lz * reach * 0.5) < r);
    if (mine && o) {
      // from behind, through the man: his body is met before the ball
      const ox = o.x - p.x, oz = o.z - p.z, along = ox * p.lx + oz * p.lz, off = Math.abs(ox * p.lz - oz * p.lx);
      const bAlong = (b.x - p.x) * p.lx + (b.z - p.z) * p.lz;
      if (along > 0 && along < bAlong - 0.15 && off < 0.42 && hyp(ox, oz) < reach + 0.5) {
        p.hit = true;
        this.fall(o, slide ? 0.75 : 0.3, slide); this.fall(p, slide ? 0.5 : 0.55, false);
        o.vx += p.lx * 2; o.vz += p.lz * 2;
        this.loose = this.t + 0.5; this.owner = -1;
        this.emit(slide ? 'slide' : 'tackle', { who: p.id, team: p.team, to: o.id, d: 'foul' });
        return;
      }
    }
    if (!onBall) return;
    p.hit = true;
    if (mine && o && o.shield > this.t) {
      // he is turning over the ball (a roulette): the foot meets his back, the tackler goes past
      this.fall(p, 0.45, false);
      this.emit('tackle', { who: p.id, team: p.team, to: o.id, d: 'ridden' });
      this.award(o.team, o.id, 'esquive', STYLE.counter);
      return;
    }
    if (!slide && mine && o && o.st !== ST.stun && o.st !== ST.down) {
      // the ball tight at his foot: a fifty-fifty — the tackler's clean win, or it squirts loose off both
      const f = this.foot(o, V2), tight = hyp(b.x - f.x, b.z - f.z) < 0.6;
      // (Petit Camp — small goals, nobody in them: a ball run straight at a defender at full pace is his; beating him takes a move, a change of
      // pace or a pass, not a sprint)
      const ov = hyp(o.vx, o.vz), headOn = ov > 1 ? ((p.x - o.x) * o.vx + (p.z - o.z) * o.vz) / ((hyp(p.x - o.x, p.z - o.z) || 1) * ov) : 0;
      const street = this.P.post < 1.5 ? 0.02 + (ov > 5.2 && headOn > 0.6 && this.t - o.skillAt > 0.6 ? 0.3 : 0) : 0;
      // (Petit Camp: a person's tackle is a good player's, not a perfect one's — and a ball a touch off the foot can still be dragged away from
      // the lunge: the dribbler keeps it often enough that the other side gets to attack too)
      const mini = this.P.post < 1.5, tSkill = mini ? Math.min(p.skill, 0.72) : p.skill;
      const roll = this.rand(), win = 0.42 + 0.2 * (tSkill - o.skill) + 0.45 * (p.at.def - 0.5 * (o.at.bal + o.at.str)) + street;
      if ((tight && roll > win + 0.3) || (mini && !tight && roll > win + 0.42)) {
        // he rides it: the ball stays his, the tackler goes past
        this.fall(p, 0.4, false);
        this.emit('tackle', { who: p.id, team: p.team, to: o.id, d: 'ridden' });
        return;
      }
      if (tight && roll > win) {
        const a = this.rand() * TAU, sp = 3 + this.rand() * 2.5;
        b.vx = Math.sin(a) * sp + p.lx * 1.5; b.vz = Math.cos(a) * sp + p.lz * 1.5; b.vh = this.rand() < 0.4 ? 1.6 : 0; b.spin = 0; b.top = 0;
        // (before the tackler's own small goal the loose ball breaks away from it, not into it)
        if (this.P.post < 1.5 && p.x * this.dir(p.team) + this.P.hx < 6) b.vx = this.dir(p.team) * Math.abs(b.vx) + this.dir(p.team) * 1.5;
        this.last = p.id; this.lastTeam = p.team; this.owner = -1; this.pass = null; this.loose = this.t + 0.5;
        p.touchAt = o.touchAt = this.t; p.rest = o.rest = this.t + 0.22;
        this.fall(o, 0.16, false); p.st = ST.stun; p.t = 0; p.d = 0.2;
        this.emit('tackle', { who: p.id, team: p.team, to: o.id, d: 'clash' });
        return;
      }
    }
    if (slide) { b.vx = p.lx * 9.5 + (this.rand() - 0.5) * 2; b.vz = p.lz * 9.5 + (this.rand() - 0.5) * 2; b.vh = 1.2; }
    else {
      // poked toward where the tackler is going, on his side of the man
      // (before his own small goal — no keeper behind him — it is cleared: upfield and wide of the posts, harder)
      const d = this.dir(p.team), home = this.P.post < 1.5 && (p.x * d + this.P.hx) < 6, up = home ? 0.75 : 0.3;
      const kx = p.lx * (1 - up) + d * up, kz = p.lz * (1 - up) + (home ? (b.z >= 0 ? 0.35 : -0.35) : 0), n = hyp(kx, kz) || 1, sp = home ? 7 : 4.6;
      b.vx = (kx / n) * sp; b.vz = (kz / n) * sp; b.vh = 0;
    }
    this.stats.tacklesWon++;
    if (mine && o) this.lost(o.team, p);
    if (mine && o) this.award(p.team, p.id, o.st === ST.skill ? 'contre' : 'tacle', o.st === ST.skill ? STYLE.counter : STYLE.tackle);
    if (mine && o && hyp(o.x - b.x, o.z - b.z) < 2) { this.fall(o, slide ? 0.7 : 0.34, slide && hyp(o.x - cx, o.z - cz) < 0.8); o.rest = this.t + 0.5; }
    this.touched(p, !slide);
    this.loose = this.t + 0.3; p.rest = this.t + (slide ? 0.9 : 0.12);
    if (!slide) { p.st = ST.free; p.t = 0; p.boost = this.t + 0.5; const v = hyp(p.vx, p.vz); if (v > p.pace) { p.vx *= p.pace / v; p.vz *= p.pace / v; } }
    this.emit(slide ? 'slide' : 'tackle', { who: p.id, team: p.team, ...(mine && o ? { to: o.id } : {}), d: 'won' });
  }
  /** Off balance (`down`: on the ground) for `s` seconds. */
  private fall(p: EPlayer, s: number, down: boolean) {
    if (p.keeper) return;
    p.st = down ? ST.down : ST.stun; p.t = 0; p.d = s; p.ask = null; p.hit = false;
  }

  // ------------------------------------------------------------------ the tick
  step() {
    if (this.phase === 'over') return;
    const dt = ENGINE_DT, b = this.ball;
    this.t += dt; this.tick++; this.phaseT += dt;
    if (this.phase === 'shootout') { this.shootout(dt); return; }
    if (this.phase === 'play' || this.phase === 'restart') this.clock += dt;
    ballPath(b, PATH_N, PATH_DT, this.path, this.tmp);
    { const ot = this.ownerTeam(); if (ot !== null && ot !== this.poss) { this.poss = ot; this.possAt = this.t; this.chain[0] = this.chain[1] = 0; this.possX = b.x * this.dir(ot); } }
    // (an AI side from the normal level up reads the match: once a second, the way it plays is fitted to the score and the clock)
    if (this.tick % 60 === 0 && !this.street) for (const t of [0, 1] as const) {
      const base = this.tactics[t];
      if (!base || !this.adaptive || this.level < 1 || this.players.some(p => p.team === t && p.human)) { this.tacNow[t] = base; continue; }
      this.tacNow[t] = adapt(base, this.clock / Math.max(1, this.seconds), this.score[t] - this.score[1 - t]);
    }
    // the AI's sticks and actions, the waiting first-time kicks
    for (const p of this.players) {
      if (!p.human || p.keeper) this.brain?.(this, p);
      else {
        p.mx = p.ix; p.mz = p.iz;
        if (this.owner === p.id && p.st === ST.free) this.closeControl(p);
        // the pass coming to him: he goes to meet it whatever the stick does (the thumb is often still on it from the pass he just gave) — the stick
        // says where the first touch takes it (receive and turn: `control`), it does not run him away from his own pass
        else if (this.pass && this.pass.to === p.id && p.st === ST.free && this.assist && hyp(this.ball.x - p.x, this.ball.z - p.z) > 1.2) this.assist(this, p);
        const ot = this.ownerTeam();
        // « ✕ » held without the ball (contain): taken to the man on it (or onto the loose ball); the stick pushed the other way has the last word
        if (p.contain && this.assist && this.phase === 'play' && p.st === ST.free && ot !== p.team && this.owner !== p.id) {
          this.assist(this, p);
          if (hyp(p.ix, p.iz) > 0.6 && p.ix * p.mx + p.iz * p.mz < -0.2 * hyp(p.mx, p.mz)) { p.mx = p.ix; p.mz = p.iz; }
        }
        if (p.tkl > this.t && p.st === ST.free && this.phase === 'play') { if (ot === p.team) p.tkl = 0; else if (this.defend(p)) p.tkl = 0; }
      }
      if (this.fetch && p.id === this.taker) this.toSpot(p);
      else if (this.queued && this.queued.id === p.id && !(p.id === this.thrower && p.st === ST.hold && p.t < 0.4)) {
        const q = this.queued; this.queued = null;
        if (this.t < q.until && this.setPiece() && this.taker === p.id) this.ask(p.id, q.k, q.power, p.want);
      }
      if (p.ask && p.st === ST.free) {
        if (this.t > p.ask.until) p.ask = null;
        else if (p.ask.k === 'skill' && this.street && p.human && decodeTouchSkill(p.ask.p) !== null && (this.owner !== p.id || !this.canKick(p, true) || this.t - p.skillAt < (this.doffOn(p.team) ? 0.3 : 0.4))) { if (this.owner !== p.id) p.ask = null; }
        else if (p.ask.k === 'skill' || this.canKick(p, p.ask.k === 'shot')) { const a = p.ask; p.ask = null; p.aim = hyp(p.mx, p.mz) > 0.15 ? p.aim : a.aim; this.act(p, a.k as Exclude<EAction, 'doff'>, a.p, false); }
      }
    }
    for (const p of this.players) this.move(p, dt);
    this.separate();
    for (const p of this.players) this.curb(p);                                    // (a shoulder does not push a man through the curb)
    this.places();
    // the ball
    const held = this.holder();
    if (held) { this.carry(held); if (held.keeper) this.owner = held.id; }
    else {
      const ev = this.bev; ev.length = 0;
      this.aftertouch(dt);
      stepBall(b, dt, ev);
      for (const e of ev) this.ballEvent(e);
      if (this.phase === 'play') { this.bodies(); this.keepers(); }
    }
    if (this.phase === 'play' && !held) this.checkOut();
    // feet on the ball: lunges, kicks due, then the dribbling touches
    for (const p of this.players) {
      if (p.st === ST.tackle || p.st === ST.slide) this.lunge(p);
      else if (p.st === ST.windup && !p.hit && p.t >= p.d) this.strike(p);
      else if (p.st === ST.skill && !p.hit && p.t >= p.d * 0.6) this.cut(p);
    }
    if (this.phase === 'play' || this.setPiece()) this.control();
    this.ownership(dt);
    // a still ball under a body (stood on: the foot plays in front of him, it cannot reach it) rolls out to his foot after a moment
    if (this.phase === 'play' && this.owner < 0 && !held && b.h < 0.2 && hyp(b.vx, b.vz) < 0.3) {
      let q: EPlayer | null = null, qd = 0.42;
      for (const p of this.players) { const d = hyp(p.x - b.x, p.z - b.z); if (d < qd && p.st === ST.free) { qd = d; q = p; } }
      this.under = q ? this.under + dt : 0;
      if (q && this.under > 0.5) { b.x = q.x + Math.sin(q.f) * (FOOT.fwd + 0.12); b.z = q.z + Math.cos(q.f) * (FOOT.fwd + 0.12); this.under = 0; }
    } else this.under = 0;
    this.rules(dt);
  }

  /** The body: its state's motion, else the stick's. */
  private move(p: EPlayer, dt: number) {
    p.t += dt;
    let top = p.pace, mx = p.mx, mz = p.mz;
    switch (p.st) {
      case ST.windup: top *= 0.92; if (p.t >= p.d && p.hit) { p.st = ST.follow; p.t = 0; p.d = KICK_KINDS[p.k] === 'shot' ? 0.3 : 0.18; } break;
      case ST.follow: top *= 0.6; if (p.t >= p.d) this.release(p); break;
      case ST.skill: { const sk = SKILL_KINDS[p.k]; top *= sk === 'nutmeg' || sk === 'sombrero' || sk === 'rainbow' ? 1 : sk === 'juggle' ? 0.35 : sk === 'roulette' ? 0.8 : p.hit ? 1.1 : 0.5; if (p.t >= p.d) this.release(p); break; }
      case ST.tackle: {
        const v = p.t < TACKLE_SET ? 1.5 : p.t < TACKLE_SET + 0.17 ? 9.4 : 3;
        if (!p.hit && p.t < TACKLE_SET + 0.11) {
          // the foot follows the ball a little: a tackle asked for in reach is not beaten by the time it takes to press
          const at = this.ballAt(0.06, V3), want = Math.atan2(at.x - p.x, at.z - p.z), cur = Math.atan2(p.lx, p.lz);
          if (hyp(at.x - p.x, at.z - p.z) < 3.2 && this.ball.h < 1) { const y = cur + clamp(wrap(want - cur), -7 * dt, 7 * dt); p.lx = Math.sin(y); p.lz = Math.cos(y); p.f = y; }
        }
        p.vx = p.lx * v; p.vz = p.lz * v; p.x += p.vx * dt; p.z += p.vz * dt;
        if (p.t >= p.d) { if (p.hit) this.release(p); else this.fall(p, 0.36, false); }
        return this.curb(p);
      }
      case ST.slide: {
        const v = Math.max(1.5, 10.8 * (1 - p.t / p.d));
        p.vx = p.lx * v; p.vz = p.lz * v; p.x += p.vx * dt; p.z += p.vz * dt;
        if (p.t >= p.d) this.fall(p, p.hit ? 0.5 : 0.85, true);
        return this.curb(p);
      }
      case ST.cheer: top *= 0.85; if (this.phase !== 'goal') this.release(p); break;      // a goal: off to celebrate, on one's own legs
      case ST.down: case ST.stun: case ST.dive: {
        // sliding to a stop (a dive carries the keeper across)
        const v = hyp(p.vx, p.vz), dec = (p.st === ST.dive ? 6 : 16) * dt;
        if (v <= dec) p.vx = p.vz = 0; else { p.vx *= (v - dec) / v; p.vz *= (v - dec) / v; }
        p.x += p.vx * dt; p.z += p.vz * dt;
        if (p.t >= p.d) this.release(p);
        return this.curb(p);
      }
      case ST.hold: mx = mz = 0; if (p.id === this.thrower && hyp(p.mx, p.mz) > 0.15) p.aim = Math.atan2(p.mx, p.mz); break;
    }
    if (p.fooled > this.t && !p.human) {
      // wrong-footed: he goes the way the feint sent him (or stands, legs open)
      const o = this.byId.get(this.last), fx = o ? Math.sin(o.f) : 0, fz = o ? Math.cos(o.f) : 1;
      mx = fz * p.fooledDir; mz = -fx * p.fooledDir;
    }
    // (Petit Camp keeps its own paces: the sprint is the plain pace there)
    const gear = !p.human ? 1 : p.sprint ? (this.street ? 1 : SPRINT) : this.street ? RUN_EASY : JOG_GRAND;
    if (p.human && !(this.fetch && p.id === this.taker)) top *= gear;
    if (this.owner === p.id) top = Math.min(top, BODY.ballRun * (p.pace / BODY.run) * gear);
    if (p.boost > this.t) top *= 1.14;
    const at = p.at, v0 = hyp(p.vx, p.vz);
    top *= 1 + ATTR_K.spd * (at.spd - 0.6);
    const m = hyp(mx, mz);
    let wx = mx * top, wz = mz * top;
    // the weight: at pace, a stick turned back behind the run is a stop first (plant the foot, then go) — not a turn on the spot
    if (v0 > 3.2 && m > 0.2 && p.st === ST.free && (mx * p.vx + mz * p.vz) < -0.1 * m * v0) { const k = 0.2 + 0.2 * at.agi; wx *= k; wz *= k; }
    let ax = wx - p.vx, az = wz - p.vz;
    const a = hyp(ax, az);
    // braking and cutting (the stick well off the run) are sharper than getting going; getting going is quick, the last of the pace slower
    const cutting = m * top < v0 || (v0 > 1 && (wx * p.vx + wz * p.vz) < 0.5 * v0 * m * top);
    const go = BODY.acc * (1 + ATTR_K.acc * (at.acc - 0.6)) * (1 - 0.45 * clamp(v0 / Math.max(top, 1), 0, 1));
    const lim = (cutting ? BODY.dec * (1 + ATTR_K.dec * (at.agi - 0.6)) : go * (p.human && p.sprint && !this.street ? 1.2 : 1)) * (p.boost > this.t ? 1.25 : 1) * dt;
    if (a > lim) { ax *= lim / a; az *= lim / a; }
    p.vx += ax; p.vz += az;
    p.x += p.vx * dt; p.z += p.vz * dt;
    this.curb(p);
    // the facing: a kick's way while winding up, else the stick's (the run's)
    const want = p.st === ST.windup || p.st === ST.follow ? p.kDir : p.id === this.thrower || (this.setPiece() && p.id === this.taker && !this.fetch && m <= 0.15) ? p.aim : p.keeper ? p.f : m > 0.15 ? Math.atan2(mx, mz) : p.human ? p.f : p.aim;
    // the turn: sharp when slow, wider at pace (the agile ones turn quicker)
    const turn = (p.st === ST.windup ? 24 : BODY.turn * (1 + ATTR_K.agi * (at.agi - 0.6)) * (1 - 0.5 * clamp((v0 - 2.5) / 4.5, 0, 1))) * dt, df = wrap(want - p.f);
    p.f = wrap(p.f + clamp(df, -turn, turn));
  }
  private release(p: EPlayer) { p.st = ST.free; p.t = 0; p.hit = false; }
  private curb(p: EPlayer) {
    const X = this.P.ex - 0.3, Z = this.P.ez - 0.3;
    if (Math.abs(p.x) > X) { p.x = Math.sign(p.x) * X; p.vx = 0; }
    if (Math.abs(p.z) > Z) { p.z = Math.sign(p.z) * Z; p.vz = 0; }
  }
  /** Nobody runs through anybody: shoulders push apart (a body on the ground is stepped round). */
  private separate() {
    const L = this.players, R = BODY.radius * 2;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], c = L[j], dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz);
      if (d >= R) continue;
      // (a man just beaten by a move — the ball through his legs, over his head — is brushed past, not run into)
      if (a.team !== c.team && (a.ghost > this.t || c.ghost > this.t) && (a.id === this.last || c.id === this.last)) continue;
      const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0, push = (R - d) / 2;
      // (the stronger gives less ground)
      const wa = (a.st === ST.tackle || a.st === ST.slide || a.st === ST.dive ? 0.3 : 1) * (1.3 - 0.5 * a.at.str), wc = (c.st === ST.tackle || c.st === ST.slide || c.st === ST.dive ? 0.3 : 1) * (1.3 - 0.5 * c.at.str);
      a.x -= ux * push * wa; a.z -= uz * push * wa; c.x += ux * push * wc; c.z += uz * push * wc;
      // a shoulder: the closing speed is taken out of both
      const vn = (c.vx - a.vx) * ux + (c.vz - a.vz) * uz;
      if (vn < 0) { a.vx += ux * vn * 0.5 * wa; a.vz += uz * vn * 0.5 * wa; c.vx -= ux * vn * 0.5 * wc; c.vz -= uz * vn * 0.5 * wc; }
      // a ball carrier shouldered hard by an opponent: his balance against the other's strength — a light winger is knocked off his stride
      if (vn < -1.2 && a.team !== c.team && (a.id === this.owner || c.id === this.owner)) {
        const k = a.id === this.owner ? a : c, o = k === a ? c : a, hit = clamp(0.15 + 0.6 * (o.at.str - k.at.bal), 0, 0.45);
        k.vx *= 1 - hit; k.vz *= 1 - hit;
      }
    }
  }
  /** A set piece's places: own half and out of the circle at a kick-off, 3.5 m from the ball at a restart. */
  private places() {
    if (!this.setPiece()) return;
    for (const p of this.players) {
      const d = this.dir(p.team);
      if (this.phase === 'kickoff') {
        if (p.id !== this.taker && p.x * d > -0.25) { p.x = -0.25 * d; if (p.vx * d > 0) p.vx = 0; }
        if (p.team !== this.kickTeam) pushOut(p, 0, 0, (this.street ? 5 : 3.6) * Math.max(1, this.P.hx / 26), -d, this.P);
      } else if (p.team !== this.kickTeam && !p.keeper) pushOut(p, this.spotX, this.spotZ, 3.5, -d, this.P);
    }
  }

  // ------------------------------------------------------------------ the ball and the bodies
  /** The ball `t` s from now (on the path computed this tick). */
  ballAt(t: number, out: { x: number; z: number; h: number }) {
    const f = clamp(t / PATH_DT, 0, PATH_N - 1), k = Math.min(PATH_N - 2, Math.floor(f)), u = f - k, P = this.path;
    out.x = P[k * 3] + (P[k * 3 + 3] - P[k * 3]) * u; out.z = P[k * 3 + 1] + (P[k * 3 + 4] - P[k * 3 + 1]) * u; out.h = P[k * 3 + 2] + (P[k * 3 + 5] - P[k * 3 + 2]) * u;
    return out;
  }
  /** A fast ball that meets a body comes off it: a block, a deflection (the kicker's own body is not in its way). */
  private bodies() {
    const b = this.ball;
    if (b.net || b.h > 1.75) return;
    for (const p of this.players) {
      if (p.keeper || p.ghost > this.t || (p.id === this.last && this.t - p.touchAt < 0.4)) continue;
      // a pass gets away from the foot that struck it: the man pressing the passer does not stop it with his shins
      if (this.pass && p.team !== this.pass.team && (this.t - this.pass.t < PASS_FREE[p.human ? 1 : this.levelFor(p.team)] || (this.pass.slow.includes(p.id) && this.t - this.pass.t < 1.2))) continue;
      const low = p.st === ST.down || p.st === ST.slide;
      if (b.h > (low ? 0.6 : 1.75)) continue;
      // (the man a pass is for brings it down — chest, thigh, foot: `control` — it does not bounce off him as off a wall)
      if (this.pass && this.pass.to === p.id && p.st === ST.free && b.h <= CHEST) continue;
      // (and a teammate a lofted pass flies past lets it go to its man, as he does a pass along the grass)
      if (this.pass && p.team === this.pass.team && p.id !== this.pass.to && p.st === ST.free && this.t - this.pass.t < 2.5) continue;
      // (a pass is cut out by reading it, not by standing there: the lesser opponents let more of them by)
      const dx = b.x - p.x, dz = b.z - p.z, d = hyp(dx, dz), R = (0.3 + BALL_R) * (this.pass && p.team !== this.pass.team && !p.human ? READ[this.levelFor(p.team)] : 1);
      if (d >= R || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, vn = (b.vx - p.vx) * nx + (b.vz - p.vz) * nz;
      // a ball at dribbling pace is played with the feet, not blocked — however fast the body runs onto it
      if (vn > -4 || b.vx * nx + b.vz * nz > -3.6 || p.fooled > this.t || (p.team === this.lastTeam && b.h < 0.7 && p.st === ST.free)) continue;                                                // a ball at dribbling pace is played with the feet, not blocked
      // Petit Camp: a low drive is not stopped by every shin in its way — it goes between a man's legs or past his ankle more often than not when
      // he is on the move (one roll a shot and a man); a man set and square to it blocks
      if (this.street && p.team !== this.lastTeam && b.h < 0.5 && this.t - this.shotAt < 1.6 && p.st !== ST.down && p.st !== ST.slide) {
        // (struck from close, he has no time to set himself; from range he has — a long shot into a man is blocked)
        const moving = hyp(p.vx, p.vz) > 1.6, from = hyp(p.x - this.shotX, p.z - this.shotZ), near = from < 3 ? 1 : from < 5.5 ? 0.7 : this.players.length > 8 ? 0.6 : 0.35;   // (five a side: more legs in the way, and more of them miss it)
        if (this.rand() < (STREET_LEGS[this.levelFor(p.team)] + (moving ? 0.2 : 0) + (this.doffOn(this.lastTeam as 0 | 1) ? 0.15 : 0)) * near) { p.ghost = this.t + 0.35; this.shotLegs = true; continue; }
        p.ghost = 0;
      }
      // Grand Camp: a defender does not get a leg to every shot — the lesser ones (the easy level's) are beaten by it more often, and a man on
      // the move more than one set (one roll a shot and a man): a believable mistake, not a wall
      if (!this.street && !p.human && p.team !== this.lastTeam && this.t - this.shotAt < 1.6 && this.last === this.shotBy && p.st !== ST.down && p.st !== ST.slide) {
        if (this.rand() < GRAND_LEGS[this.levelFor(p.team)] + (hyp(p.vx, p.vz) > 1.6 ? 0.15 : 0)) { p.ghost = this.t + 0.35; continue; }
        p.ghost = 0;
      }
      if (this.street && this.shotPower && this.t - this.shotAt < 1.2 && p.team !== this.lastTeam && !p.keeper) this.fall(p, 0.5, true);   // (a power shot takes the man it hits off his feet)
      b.x = p.x + nx * R; b.z = p.z + nz * R;
      b.vx -= 1.42 * vn * nx; b.vz -= 1.42 * vn * nz; b.vx *= 0.8; b.vz *= 0.8;
      if (b.h > 0.5) b.vh = Math.max(b.vh, 1.5);
      if (b.spin) b.spin *= 0.3;
      if (this.off && p.team !== this.off.team) this.off = null;
      this.stats.blocks++; this.deliberate = false;
      if (this.pass && p.team !== this.pass.team) this.pass = null;
      this.last = p.id; this.lastTeam = p.team; this.owner = -1; this.loose = this.t + 0.45;
      p.touchAt = this.t;
      this.emit('block', { who: p.id, team: p.team });
    }
  }
  /** The keepers' hands: a shot saved (caught or pushed away), a ball in the area picked up. */
  private keepers() {
    const b = this.ball;
    if (b.net) return;
    for (const p of this.players) {
      if (!p.keeper || p.st === ST.hold || p.st === ST.down) continue;
      const own = this.phase === 'shootout' ? this.P.hx : -this.dir(p.team) * this.P.hx;
      if (Math.abs(b.x - own) > 7.5 || Math.abs(b.z) > 8.5 || b.h > 2.6) continue;
      const sp = hyp(b.vx, b.vz, b.vh), diving = p.st === ST.dive;
      // the hands: in front of the chest, or where the dive takes them
      const hx = p.x + Math.sin(p.f) * 0.3, hz = diving ? p.z + clamp(p.dz - p.z, -1.1, 1.1) : p.z + Math.cos(p.f) * 0.3;
      const d = hyp(b.x - hx, b.z - hz), reach = diving ? 0.85 : 0.72;
      if (d > reach || (this.last === p.id && this.t - p.touchAt < 0.6)) continue;
      if (this.backPass(p) || this.owner === p.id) continue;                    // a teammate's pass back (or his own ball at his feet): played with the feet
      const mate = this.lastTeam === p.team && sp < 9;
      if (sp > 7 && !mate) {
        // a shot: one roll per shot decides whether he gets a hand to it
        if (this.saveRoll < 0) this.saveRoll = this.rand();
        // (a harder strike, and one placed away from his body into a corner, is harder to keep out)
        // (a penalty he has guessed right and reaches is kept more often than not: he was set and moving with it)
        // (the lesser keepers — the easy level's — are beaten by a decent strike more often than not: nobody saves everything)
        const odds = 0.36 + 0.5 * p.skill - 0.022 * Math.max(0, sp - 12) - (diving ? 0.14 : 0) - 0.1 * clamp(Math.abs(b.z - p.z) - 0.5, 0, 1.2) + (this.phase === 'shootout' ? 0.3 : 0);
        if (this.saveRoll > odds) {
          if (this.saveRoll < odds + 0.12 && hyp(b.x - p.x, b.z - p.z) < 0.42 && b.h < 1.7) {
            const d2 = this.dir(p.team), s = b.z >= p.z ? 1 : -1;
            b.vx = d2 * (1.5 + this.rand() * 2.5); b.vz = s * (1.5 + this.rand() * 3) + b.vz * 0.15; b.vh = 1 + this.rand() * 1.5; b.spin = 0; b.top = 0;
            this.last = p.id; this.lastTeam = p.team; this.owner = -1; this.pass = null; this.loose = this.t + 0.5; p.touchAt = this.t; this.saveRoll = -1;
            this.emit('save', { who: p.id, team: p.team, d: 'spill' });
          }
          continue;
        }
        this.stats.saves++;
        const hard = sp > 15 || diving || b.h > 1.5;
        if (hard) {
          // pushed away, out to the side
          const s = b.z >= p.z ? 1 : -1, d2 = this.dir(p.team);
          b.vx = d2 * (2.5 + this.rand() * 3); b.vz = s * (4 + this.rand() * 3.5); b.vh = 2 + this.rand() * 2; b.spin = 0; b.top = 0;
          this.last = p.id; this.lastTeam = p.team; this.owner = -1; this.pass = null; this.loose = this.t + 0.5; p.touchAt = this.t;
          this.emit('save', { who: p.id, team: p.team, d: 'parry' });
          continue;
        }
        this.emit('save', { who: p.id, team: p.team, d: 'catch' });
      } else if (b.h > 0.5 && sp < 2 && !mate) { /* a dropping ball: taken */ }
      else if (sp > 7) continue;
      else {
        // a loose ball at his feet in his area: only when no opponent has it
        const o = this.byId.get(this.owner);
        if (o && o.team !== p.team) {
          // called out (« Sortie gardien »): he goes down at the man's feet — he gets it, or he is beaten and on the ground
          if (this.rushUntil[p.team] <= this.t || d > 0.75) continue;
          if (this.rand() > 0.45 + 0.35 * p.skill) { p.st = ST.down; p.t = 0; p.d = 0.8; this.rushUntil[p.team] = 0; continue; }
          this.stats.saves++; this.emit('save', { who: p.id, team: p.team, d: 'smother' });
          this.take(p); continue;
        }
        if (o && o.team === p.team) continue;
        if (d > 0.6) continue;
        this.emit('catch', { who: p.id, team: p.team });
      }
      this.take(p);
    }
  }
  /** The AI's level a team's keeper and defenders play at: the level of the match for a side with nobody playing in it, else the middle one. */
  levelFor(team: 0 | 1) { return this.players.some(p => p.team === team && p.human) ? 1 : this.level; }
  /** The keeper has the ball in his hands. */
  private take(p: EPlayer) {
    if (this.pass && this.pass.team !== p.team) { this.stats.steals++; }
    this.off = null;
    this.pass = null;
    // (he holds it: a breath to get up and look — his teammates show for it — then he chooses: `campAi` keeper, or a person's button)
    p.st = ST.hold; p.t = 0; p.d = 1.3 + this.rand() * 0.9; p.hit = false; p.vx *= 0.3; p.vz *= 0.3; this.deliberate = false; this.gkHands = -1;
    this.last = p.id; this.lastTeam = p.team; this.owner = p.id; p.touchAt = this.t;
    this.carry(p);
  }
  private holder(): EPlayer | null {
    for (const p of this.players) if ((p.keeper && p.st === ST.hold) || (p.id === this.thrower && !p.hit) || (p.id === this.gkHands && p.st === ST.windup && !p.hit)) return p;
    return null;
  }
  private carry(p: EPlayer) {
    const b = this.ball;
    if (p.id === this.thrower) {
      // the throw-in: both hands above and a little behind the head (brought forward through the throw)
      // (picked up first: from the grass at his feet to above his head in the first 0.35 s of the hold)
      const u = p.st === ST.windup ? clamp(p.t / Math.max(0.05, p.d), 0, 1) : 0, lift = p.st === ST.hold ? clamp(p.t / 0.35, 0, 1) : 1, e = lift * lift * (3 - 2 * lift);
      const fwd = (-0.12 + 0.45 * u) * e + 0.45 * (1 - e);
      b.x = p.x + Math.sin(p.f) * fwd; b.z = p.z + Math.cos(p.f) * fwd; b.h = 0.2 + (1.85 - 0.15 * u) * e; b.vx = b.vz = b.vh = 0; b.net = 0; b.spin = 0; b.top = 0;
      return;
    }
    let fwd = 0.32, h = 1.05;
    if (p.id === this.gkHands && p.st === ST.windup) {
      const u = clamp(p.t / Math.max(0.05, p.d), 0, 1), kind = KICK_KINDS[p.k];
      if (kind === 'roll') { fwd = 0.32 + 0.4 * u; h = 1.05 - 0.9 * u; }                         // bent low, the arm swung through
      else if (kind === 'throw') { fwd = 0.32 - 0.55 * Math.sin(u * Math.PI * 0.9); h = 1.05 + 0.9 * Math.sin(u * Math.PI * 0.6); }   // back over the shoulder
      else { fwd = 0.45; h = 1.05 - 0.55 * u * u; }                                                    // let drop onto the foot
    }
    b.x = p.x + Math.sin(p.f) * fwd; b.z = p.z + Math.cos(p.f) * fwd; b.h = h; b.vx = p.vx; b.vz = p.vz; b.vh = 0; b.net = 0; b.spin = 0; b.top = 0;
    if (p.keeper) this.owner = p.id;
  }
  /** The keeper lets it go (campAi.ts): thrown to `to`, or kicked long. */
  release2(p: EPlayer, to: number, long: boolean) { this.gkHand(p, long ? 'punt' : 'throw', to, -1); }

  // ------------------------------------------------------------------ the keeper on the ball
  /** The ball came from `p`'s teammate's deliberate kick (and nobody else has touched it but `p`): not for his hands. */
  backPass(p: EPlayer) { return this.deliberate && this.lastTeam === p.team && (this.last !== p.id || p.keeper); }
  /** `team`'s keeper when the ball is his to play: in his hands, or at his feet. */
  keeperOnBall(team: 0 | 1): EPlayer | null {
    for (const p of this.players) {
      if (!p.keeper || p.team !== team) continue;
      if (p.st === ST.hold && this.owner === p.id) return p;
      if (p.st === ST.free && this.owner === p.id && this.canKick(p)) return p;
    }
    return null;
  }
  /**
   * The keeper's ball to the best of his teammates for it: within `cone` of `aim` (any: everywhere), between `lo` and `hi` metres, free of men
   * (`open`), the line to him clear (`risk`), further up the better, a person and a man calling for it first. Null: nobody.
   */
  gkTarget(p: EPlayer, aim: number, cone: number, lo: number, hi: number, prefer = -1): EPlayer | null {
    const d = this.dir(p.team);
    let best: EPlayer | null = null, bs = -Infinity;
    for (const q of this.players) {
      if (q.team !== p.team || q === p || q.st === ST.down) continue;
      const dx = q.x - p.x, dz = q.z - p.z, D = hyp(dx, dz);
      if (D < lo || D > hi) continue;
      const ang = Math.abs(wrap(Math.atan2(dx, dz) - aim));
      if (ang > cone) continue;
      let open = 9, risk = 0;
      for (const o of this.players) {
        if (o.team === p.team) continue;
        open = Math.min(open, hyp(o.x - q.x, o.z - q.z));
        const t = (o.x - p.x) * dx / D + (o.z - p.z) * dz / D;
        if (t > 1 && t < D - 0.8 && Math.abs((o.x - p.x) * dz - (o.z - p.z) * dx) / D < 1.6) risk++;
      }
      const sc = Math.min(open, 8) * 0.55 - risk * 2.2 + dx * d * 0.035 - ang * 1.5 + (q.id === prefer ? 3 : 0) + (q.human ? 0.8 : 0) + (q.call > this.t ? 2.5 : 0);
      if (sc > bs) { bs = sc; best = q; }
    }
    return best;
  }
  /**
   * A person tells his keeper where the ball goes, with the buttons they already have: ✕ short (rolled out of the hands, or a pass along the
   * grass), ○ long (thrown overarm, or lofted), □ a powerful kick (out of the hands, or the clearance) where the stick points, △ long to the man
   * furthest up. The stick chooses the side; at rest the ball comes to the person himself (« à moi »).
   */
  gkCommand(g: EPlayer, k: EAction, by: EPlayer, power = 0.5) {
    if (g.st === ST.hold && g.t < 0.35) return;                                         // (he is still getting up with it)
    const stick = hyp(by.ix, by.iz) > 0.3, d = this.dir(g.team), up = d > 0 ? Math.PI / 2 : -Math.PI / 2;
    const toMe = Math.atan2(by.x - g.x, by.z - g.z), aim = stick ? Math.atan2(by.ix, by.iz) : toMe;
    const hands = g.st === ST.hold, me = stick ? -1 : by.id;
    if (k === 'pass') {
      const q = this.gkTarget(g, aim, stick ? 0.9 : 3.2, 4, hands ? 30 : 34, me);
      if (hands) this.gkHand(g, q && hyp(q.x - g.x, q.z - g.z) > 20 ? 'throw' : 'roll', q?.id ?? -1, q ? -1 : aim);
      else this.gkFeet(g, 'pass', q?.id ?? -1, q ? -1 : aim, 0.55);
    } else if (k === 'lob') {
      // ○: the medium-to-long ball. A short press — a midfielder or a winger 14–32 m out (thrown overarm from his hands, lofted from his feet);
      // held — the long one, 28 m and beyond, to a winger or a forward (kicked out of his hands when it is past a throw's reach). The stick
      // shows the side; at rest he picks the man with the most room up the pitch. Nobody in that band: the nearest band's best man instead.
      const long = power >= 0.7, dirA = stick ? aim : up, cone = stick ? 1.0 : 1.5;
      const q = (long ? this.gkTarget(g, dirA, cone, 28, 75) : this.gkTarget(g, dirA, cone, 14, 32, me))
        ?? this.gkTarget(g, dirA, cone, 12, 75) ?? this.gkTarget(g, dirA, 3.2, 12, 75);
      const D = q ? hyp(q.x - g.x, q.z - g.z) : long ? 45 : 24;
      if (hands) this.gkHand(g, D > 36 ? 'punt' : 'throw', q?.id ?? -1, q ? -1 : dirA);
      else this.gkFeet(g, 'lob', q?.id ?? -1, q ? -1 : dirA, long ? 1 : 0.8);
    } else if (k === 'through') {
      const q = this.gkTarget(g, stick ? aim : up, stick ? 1.1 : 1.6, 22, 75);
      if (hands) this.gkHand(g, 'punt', q?.id ?? -1, q ? -1 : (stick ? aim : up));
      else this.gkFeet(g, 'lob', q?.id ?? -1, q ? -1 : (stick ? aim : up), 1);
    } else {
      // (□: a big kick — never back toward his own goal)
      const a = stick && Math.sin(aim) * d > -0.2 ? aim : up;
      if (hands) this.gkHand(g, 'punt', -1, a);
      else this.gkFeet(g, 'clear', -1, a, 1);
    }
  }
  /** From the hands: an underarm roll, an overarm throw, a drop-kick — to `to`, or along `dir` (to < 0). */
  gkHand(p: EPlayer, kind: GkHand, to: number, dir: number) {
    if (p.st !== ST.hold) return;
    const q = this.byId.get(to);
    p.st = ST.windup; p.t = 0; p.hit = false; p.k = KICK_KINDS.indexOf(kind); p.kPow = 0.75; p.kTo = q ? to : -1;
    p.kDir = q ? Math.atan2(q.x - p.x, q.z - p.z) : dir;
    p.d = kind === 'roll' ? 0.38 : kind === 'throw' ? 0.42 : 0.5;
    p.f = p.kDir; p.aim = p.kDir; p.side = 1;
    this.gkHands = p.id;
  }
  /** At the feet: a pass, a lofted ball, a clearance — to `to`, or along `dir`. */
  gkFeet(p: EPlayer, kind: 'pass' | 'lob' | 'clear', to: number, dir: number, power: number) {
    if (p.st !== ST.free || this.owner !== p.id) return;
    const q = this.byId.get(to), b = this.ball;
    p.st = ST.windup; p.t = 0; p.hit = false; p.k = KICK_KINDS.indexOf(kind); p.kPow = power; p.kTo = q ? to : -1;
    p.kDir = q ? Math.atan2(q.x - b.x, q.z - b.z) : dir; p.aim = p.kDir;
    p.d = kind === 'clear' ? 0.14 : kind === 'lob' ? 0.13 : 0.08;
    const lat = (b.x - p.x) * Math.cos(p.kDir) - (b.z - p.z) * Math.sin(p.kDir); p.side = lat >= 0 ? 1 : -1;
    p.ask = null;
  }
  /** The ball leaves the keeper's hands (`gkHand`): along the grass, in an arc that drops at the man's feet, or kicked high and long. */
  private gkRelease(p: EPlayer) {
    const b = this.ball, kind = KICK_KINDS[p.k] as GkHand, q = this.byId.get(p.kTo), err = (s: number) => (this.rand() + this.rand() - 1) * s;
    this.gkHands = -1;
    let dir = p.kDir, D = kind === 'roll' ? 14 : kind === 'throw' ? 26 : 48;
    if (q) {
      // led into his run: where he will be when it gets there
      const d0 = hyp(q.x - b.x, q.z - b.z), T = kind === 'roll' ? d0 / 11 : kind === 'throw' ? 0.5 + d0 * 0.028 : 1.6 + d0 * 0.025, lead = q.human ? 0.5 : 0.75;
      const tx = clamp(q.x + q.vx * T * lead, -this.P.hx + 0.8, this.P.hx - 0.8), tz = clamp(q.z + q.vz * T * lead, -this.P.hz + 0.8, this.P.hz - 0.8);
      dir = Math.atan2(tx - b.x, tz - b.z); D = hyp(tx - b.x, tz - b.z);
    }
    const sloppy = 1.6 - 1.2 * p.skill;
    let speed: number, lift: number;
    if (kind === 'roll') { dir += err(0.025 * sloppy); b.h = 0.12; speed = clamp(passSpeed(D, 4 + 0.2 * D, this.grip), 6, 16); lift = 0; }
    else if (kind === 'throw') { dir += err(0.04 * sloppy); const T = 0.5 + D * 0.028, h0 = 1.95; b.h = h0; speed = Math.min(25, D / T); lift = (0.5 * 9.81 * T * T - (h0 - 0.3)) / T; }
    else { dir += err(0.07 * sloppy); D *= 1 + err(0.08 * sloppy); const T = 1.6 + D * 0.025; b.h = 0.45; speed = (D / T) * 1.04; lift = 4.9 * T; }
    b.vx = Math.sin(dir) * speed; b.vz = Math.cos(dir) * speed; b.vh = lift; b.spin = 0; b.top = 0;
    this.stats.passes++;
    this.pass = q ? this.newPass(p, q.id) : null;
    this.emit('pass', { who: p.id, team: p.team, ...(q ? { to: q.id } : {}), d: kind === 'throw' ? 'gk-throw' : kind });
    this.touched(p, false); this.deliberate = false;
    this.judgeOffside(p);
    p.rest = this.t + 0.4;
  }

  /** A skill move's second beat: the cut away with the ball. */
  private cut(p: EPlayer) {
    p.hit = true;
    const b = this.ball, kind = SKILL_KINDS[p.k];
    if (kind === 'nutmeg' || kind === 'sombrero' || kind === 'rainbow' || kind === 'juggle') return;   // the ball is already on its way: he only follows it
    if (b.net || b.h > FOOT.low || hyp(b.x - p.x, b.z - p.z) > 1.9 || (this.last !== p.id)) return;
    const sp = Math.max(5, hyp(p.vx, p.vz) + 2.2) + (kind === 'elastico' ? 1.2 : 0);
    b.vx = p.lx * sp; b.vz = p.lz * sp; b.vh = 0;
    p.vx = p.lx * Math.max(3.5, hyp(p.vx, p.vz)); p.vz = p.lz * Math.max(3.5, hyp(p.vx, p.vz));
    p.f = Math.atan2(p.lx, p.lz);
    this.touched(p, true);
    p.rest = this.t + 0.22;
  }

  /**
   * A person's close control: turned the stick away from where the ball is going, the dribbler does not run off without it — he goes round to
   * the ball (to a spot just behind it on the new line) and the next touch takes it the new way (`control`, the stick's direction).
   */
  private closeControl(p: EPlayer) {
    const b = this.ball, m = hyp(p.ix, p.iz);
    if (m < 0.2 || b.net || b.h > FOOT.low) return;
    const dx = p.ix / m, dz = p.iz / m, rx = b.x + b.vx * 0.12 - p.x, rz = b.z + b.vz * 0.12 - p.z, dist = hyp(rx, rz);
    const ahead = rx * dx + rz * dz, lat = Math.abs(rx * dz - rz * dx);
    if (dist > 3 || (ahead > 0.1 && lat < Math.max(0.7, ahead * 1.2))) return;   // the ball is ahead on the new line (or about to be touched): run on
    const tx = rx - dx * 0.42, tz = rz - dz * 0.42, t = hyp(tx, tz) || 1, k = Math.min(m, 0.4 + t * 0.6);
    p.mx = (tx / t) * k; p.mz = (tz / t) * k;
  }
  /** The dribbling touches and traps: the nearest foot first; the dribbler's ball is his while it is close (KEEP). */
  private control() {
    const b = this.ball, chest = this.pass ? this.pass.to : -1;
    // (the man a lofted pass is for takes it down from chest height; everyone else plays it at the feet)
    if (b.net || b.h > (chest >= 0 ? CHEST : FOOT.low)) return;
    const o = this.byId.get(this.owner), free = this.t < this.loose || !o || (o.keeper && o.st === ST.hold);
    const of = o ? this.foot(o, V2) : null, ownD = of ? hyp(b.x - of.x, b.z - of.z) : 99, kept = ownD < KEEP && !free;
    let best: EPlayer | null = null, bd = Infinity;
    const pass = this.pass, fast = hyp(b.vx, b.vz) > 5;
    for (const p of this.players) {
      if ((p.keeper && !(this.backPass(p) || this.owner === p.id)) || p.st !== ST.free || this.t < p.rest || p.ghost > this.t) continue;
      if (b.h > FOOT.low && p.id !== chest) continue;
      if (this.setPiece() && (p.id !== this.taker || this.phase === 'restart')) continue;   // a restart is taken with a kick (a pass, a cross), not dribbled
      // a pass or a shot is not run down and trapped by the one who struck it (his stick still points where he sent it)
      if (fast && ((pass && pass.from === p.id && this.t - pass.t < 1.2) || (this.shotBy === p.id && this.t - this.shotAt < 1.2))) continue;
      // a shot on its way is not trapped on the run: a teammate lets it go by, an opponent stops it only with a foot right on its line (else it is
      // a block, `bodies`, or the keeper's) — a struck shot reaches the goal unless someone truly gets in its way
      if (fast && this.t - this.shotAt < 1.2 && this.last === this.shotBy) {
        const sh = this.byId.get(this.shotBy);
        if (sh && p.team === sh.team) continue;
        // (Petit Camp: a hard drive is stopped only by a foot right on it — the faster it comes, the narrower that is)
        if (sh && p.team !== sh.team) { const fc = this.foot(p, V2), sp = hyp(b.vx, b.vz), w = this.street && sp > 16 ? clamp(0.42 - (sp - 16) * 0.02, 0.24, 0.42) : 0.42; if (hyp(b.x - fc.x, b.z - fc.z) > w) continue; }
      }
      // a pass is its man's: a teammate it runs past lets it go to him (an opponent may still cut it out)
      if (pass && p.team === pass.team && p.id !== pass.to && p.id !== pass.from && this.t - pass.t < 2.5 && hyp(b.vx, b.vz) > 1.5) continue;
      // and the passer does not run onto his own pass (a short lob is slow): it is his again only once it has died or come back to him
      if (pass && p.id === pass.from && this.t - pass.t < 1.4 && (hyp(b.vx, b.vz) > 0.8 || b.h > 0.3)) continue;
      const c = this.foot(p, V3), raw = hyp(b.x - c.x, b.z - c.z);
      // the dribbler's ball is his while it is close — unless he runs it onto a standing defender's foot (nearer that foot than his own)
      // (Petit Camp: a man running through the dribbler does not come away with the ball — it is won with a tackle, timed; only a set foot takes it)
      if (kept && o && p.team !== o.team && !(raw < 0.5 && raw < ownD - 0.12 && p.fooled <= this.t && this.t - o.skillAt > 0.5 && (!this.street || hyp(p.vx, p.vz) < 2.4))) continue;
      // a pass at pace is cut out only by a foot right on its line; the man it is for has the first claim on it
      if (pass && p.team !== pass.team && (this.t - pass.t < 0.22 || (fast && pass.slow.includes(p.id)) || ((fast || this.t - pass.t < 0.6) && raw > (p.human ? (this.street ? 0.5 : 0.85) : 0.6 * READ[this.levelFor(p.team)])))) continue;
      const d = raw - (p.id === this.owner ? 0.25 : pass && pass.to === p.id ? 0.45 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    const p = best;
    if (this.off && this.offside(p)) return;
    // a person's touch goes where the stick points (not where the body happens to face) — at pace only so far round from the run — and stays
    // close unless SPRINT is held (then longer, the longer for a lesser touch)
    const steer = p.human && hyp(p.ix, p.iz) > 0.2, v0 = hyp(p.vx, p.vz);
    let sf = Math.atan2(p.ix, p.iz);
    if (steer && v0 > 4) { const lim = 0.5 + 1.6 * (1 - clamp((v0 - 4) / 3, 0, 1)) + 0.4 * p.at.agi; sf = p.f + clamp(wrap(sf - p.f), -lim, lim); }
    const who = steer ? (STEER.x = p.x, STEER.z = p.z, STEER.vx = p.vx, STEER.vz = p.vz, STEER.f = sf, STEER) : p;
    const long = (p.human ? p.sprint : (p.tc++ & 1) === 1) && p.id === this.owner ? (p.human ? 1 + 0.9 * (0.75 - p.at.ctl) : 1) : 0;
    const inV = hyp(b.vx, b.vz);
    const plan = ctlTouch(who, b, this.t - p.touchAt, Math.abs(wrap(who.f - p.touchF)), long, p.id === chest ? CHEST : FOOT.low);
    if (!plan) return;
    const first = this.owner !== p.id;
    let speed = plan.speed, dx = plan.dx, dz = plan.dz;
    // a first touch on a fast ball is heavier for a lesser player
    if (first && plan.kind === 'trap') speed *= 1 + (1 - p.skill) * 0.8;
    if (first && inV > 3) {
      // and heavier under pressure, with the ball coming from behind him, at a sprint, for a lesser touch: it gets away a little (never far)
      let press = 0;
      for (const o of this.players) if (o.team !== p.team && !o.keeper) press = Math.max(press, 1 - hyp(o.x - p.x, o.z - p.z) / 2.2);
      const behind = clamp(((b.vx * Math.sin(p.f) + b.vz * Math.cos(p.f)) / inV), 0, 1);
      const heavy = clamp((0.75 - p.at.ctl) * 0.7 + press * 0.25 + behind * 0.2 + (v0 > 5.5 ? 0.3 : 0), 0, 1) * clamp(inV / 11, 0.3, 1.2);
      speed *= 1 + heavy * 0.5;
      const a = Math.atan2(dx, dz) + (this.rand() - 0.5) * heavy * 0.5; dx = Math.sin(a); dz = Math.cos(a);
    }
    b.vx = dx * speed; b.vz = dz * speed; b.vh = 0;
    this.touched(p, true);
    if (this.setPiece() && this.taker === p.id) this.play();
  }
  private ownership(dt: number) {
    if (this.pass && this.t - this.pass.t > 4) this.pass = null;               // a pass nobody met
    const o = this.byId.get(this.owner), b = this.ball;
    if (!o) return;
    if (o.keeper && o.st === ST.hold) return;
    const d = hyp(b.x - o.x, b.z - o.z);
    if (d > 3.4 || b.h > 1.3 || b.net || o.st === ST.down) { this.owner = -1; return; }
    o.held += dt;
  }

  // ------------------------------------------------------------------ the laws
  private ballEvent(e: BallEvent) {
    if (e.kind === 'post' || e.kind === 'bar') this.emit('post', {});
    if (e.kind === 'wall') {
      if (this.t - this.wallAt > 0.25) this.emit('wall', {});
      this.wallAt = this.t;
      if (this.pass) this.pass.wall = true;
      if (this.t - this.shotAt < 3) this.shotWall = true;
    }
    if (e.kind !== 'goal' || this.phase !== 'play') return;
    const team: 0 | 1 = e.end === 1 ? 0 : 1;
    this.score[team]++;
    const own = this.lastTeam !== team;
    let who = own ? -1 : this.last;
    // a shot pushed in by its own keeper is the striker's
    if (own && this.shotBy >= 0 && this.t - this.shotAt < 3 && this.byId.get(this.shotBy)?.team === team) who = this.shotBy;
    const real = who >= 0 && this.byId.get(who)?.team === team;
    this.scorer = real ? who : -1;
    this.goalLog.push({ who: real ? who : this.last, team, clock: Math.round(this.clock * 10) / 10, own: !real });
    this.pass = null; this.owner = -1;
    for (const p of this.players) { p.ask = null; if (p.st === ST.windup) this.release(p); if (p.team === team && !p.keeper && p.st === ST.free) { p.st = ST.cheer; p.t = 0; p.d = 9; } }
    // how it was scored (Grand Camp: what the screen and the commentator tell — src/game/campStory.ts): struck on the volley, from range, at the
    // end of a passing move, on the break, by a man on his own; late on, to level, to go in front
    let how = '';
    if (real && !this.street) {
      const sc = this.byId.get(who)!, struck = this.shotBy === who && this.t - this.shotAt < 4, D = struck ? hyp(this.dir(team) * this.P.hx - this.shotX, this.shotZ) : 0, tags: string[] = [];
      if (struck && this.shotAir) tags.push('volley');
      if (struck && D > 0.36 * this.P.hx + 5) tags.push(`long:${Math.round(D)}`);
      if (struck && D < 6.5 && !this.shotAir) tags.push('tap');
      if (this.poss === team && this.chain[team] >= 5) tags.push(`team:${this.chain[team]}`);
      else if (this.poss === team && this.t - this.possAt < 11 && this.possX < 0) tags.push('counter');
      if (this.t - sc.skillAt < 3.5) tags.push('solo');
      if (this.clock > this.seconds * 0.85) tags.push('late');
      how = tags.join(',');
    }
    this.emit('goal', { team, ...(real ? { who } : {}), ...(real ? {} : { own: true }), ...(how ? { d: how } : {}), sc: [this.score[0], this.score[1]] });
    if (real && this.street) {
      // the goal's Style: the strike itself, how it was struck (a volley, off the wall), what came just before (a move), a DOFF goal
      const sc = this.byId.get(who)!, hot = this.doffOn(team), struck = this.shotBy === who && this.t - this.shotAt < 4;
      const what = hot ? 'but-doff' : struck && this.shotWall ? 'but-mur' : struck && this.shotAir ? 'volee' : struck && this.shotPower ? 'frappe' : struck && this.shotLegs ? 'but-pont' : this.t - sc.skillAt < 3 ? 'geste-but' : 'but';
      this.award(team, who, what, STYLE.goal + (hot ? STYLE.doffGoal : 0) + (struck && this.shotWall ? STYLE.wallGoal : 0) + (struck && this.shotAir ? STYLE.volley : 0) + (struck && this.shotLegs ? STYLE.legs : 0) + (struck && this.shotPower ? STYLE.power : 0) + (this.t - sc.skillAt < 3 ? STYLE.afterSkill : 0));
      if (hot) { this.doff[team].until = 0; this.emit('doff', { team, who, d: 'goal' }); }
    }
    for (const c of this.combo) { c.n = 0; c.until = 0; c.recent.length = 0; }
    this.ending = this.score[team] >= this.goals;
    this.phase = 'goal'; this.phaseT = 0; this.pause = this.ending ? 3 : this.street ? 2.8 : 3.6;
    this.kickTeam = (1 - team) as 0 | 1;
  }
  /** Over a line: a kick-in, a corner, or the keeper's ball. */
  private checkOut() {
    const b = this.ball, P = this.P, R = BALL_R;
    if (b.net) return;
    let team: 0 | 1, kind: CampEngine['spotKind'], sx: number, sz: number;
    if (Math.abs(b.z) > P.hz + R) {
      team = this.lastTeam === null ? 0 : (1 - this.lastTeam) as 0 | 1; kind = 'kick-in';
      sx = clamp(b.x, -P.hx + 1, P.hx - 1); sz = Math.sign(b.z) * (P.hz - 0.3);
    } else if (Math.abs(b.x) > P.hx + R) {
      const end = Math.sign(b.x), def: 0 | 1 = end > 0 ? 1 : 0;
      if (this.lastTeam === def) { team = (1 - def) as 0 | 1; kind = 'corner'; sx = end * (P.hx - 0.4); sz = (b.z >= 0 ? 1 : -1) * (P.hz - 0.4); }
      else { team = def; kind = 'goal-kick'; sx = end * (P.hx - 2.2); sz = 0; }
    } else return;
    this.emit('out', { team, d: kind });
    this.restart(team, kind, sx, sz, 0.55);
  }
  /** The taker's run to the ball (whatever his stick says): full pace, slowing into the last stride; there, he takes it (`onSpot`). */
  private toSpot(p: EPlayer) {
    const dx = this.fetchX - p.x, dz = this.fetchZ - p.z, D = hyp(dx, dz);
    if (D < 0.18 || (D < 0.45 && hyp(p.vx, p.vz) < 0.3) || this.phaseT > 6) { this.onSpot(p); return; }
    const k = Math.min(1, 0.12 + D / 2);
    p.mx = (dx / D) * k; p.mz = (dz / D) * k; p.ask = null;
  }
  /** On the spot: a kick-in's ball picked up in both hands and lifted above the head (`carry`), the body turning to the play; a corner's or a free
   *  kick's taker standing behind the ball. The clock of a taker who waits too long starts now. */
  private onSpot(p: EPlayer) {
    this.fetch = false; this.phaseT = 0;
    p.x = this.fetchX; p.z = this.fetchZ; p.vx *= 0.2; p.vz *= 0.2; p.mx = p.mz = 0; p.aim = this.fetchF; p.st = ST.free; p.t = 0; p.rest = this.t + 0.12;
    if (this.spotKind === 'kick-in') { p.st = ST.hold; p.t = 0; this.thrower = p.id; this.carry(p); }
  }
  /** A restart: `team`'s ball on its spot after `pause` s (the taker comes to it: `rules`). */
  private restart(team: 0 | 1, kind: CampEngine['spotKind'], sx: number, sz: number, pause: number) {
    this.pass = null; this.owner = -1; this.off = null; this.thrower = -1; this.fetch = false; this.queued = null; this.gkHands = -1; this.deliberate = false;
    for (const p of this.players) { p.ask = null; if (p.st === ST.windup || (p.st === ST.hold && !p.keeper)) this.release(p); }
    this.kickTeam = team; this.spotKind = kind; this.spotX = sx; this.spotZ = sz; this.spotAt = this.t;
    this.stats.restarts++;
    this.phase = 'restart'; this.phaseT = 0; this.pause = pause;
    this.taker = -1;
  }
  private play() {
    // (Petit Camp: the side kicking off gets its first touches — on a court this small the other side is on it at once otherwise)
    if (this.phase === 'kickoff' && this.street) for (const p of this.players) if (p.team !== this.kickTeam) { p.ghost = this.t + 1.4; p.ai.think = Math.max(p.ai.think, 0.9); }
    if (this.phase === 'kickoff') this.stats.kickoffs++; this.phase = 'play'; this.phaseT = 0; this.taker = -1; }
  /** A kick-off: the ball on the spot, everyone in place (a cut, as on television), the centre forward on the ball. */
  kickoff(team: 0 | 1) {
    Object.assign(this.ball, newBall(), { spin: 0, top: 0 });
    this.off = null; this.exempt = false; this.thrower = -1; this.fetch = false; this.gkHands = -1; this.deliberate = false;
    this.kickTeam = team; this.spotX = 0; this.spotZ = 0; this.spotKind = 'centre';
    this.last = -1; this.lastTeam = null; this.owner = -1; this.pass = null; this.scorer = -1; this.loose = 0;
    let taker: EPlayer | null = null;
    for (const p of this.players) if (p.team === team && !p.keeper && (!taker || p.slot > taker.slot)) taker = p;
    this.taker = taker?.id ?? -1;
    for (const p of this.players) {
      const d = this.dir(p.team);
      const k = p.keeper ? { x: -d * (this.P.hx - 0.9), z: 0, f: d > 0 ? Math.PI / 2 : -Math.PI / 2 } : kickoffSpot(this.shapes[p.team], p.team, p.slot, p.team === team, p === taker, this.P);
      p.x = k.x; p.z = k.z; p.f = k.f; p.aim = k.f; p.vx = p.vz = 0; p.mx = p.mz = 0;
      p.st = ST.free; p.t = 0; p.hit = false; p.ask = null; p.rest = this.t + 0.15; p.boost = 0; p.fooled = 0; p.ghost = 0; p.held = 0; p.ai.think = 0.25 + this.rand() * 0.3; p.ai.spot = 0;
    }
    this.phase = 'kickoff'; this.phaseT = 0;
    this.emit('kickoff', { team, sc: [this.score[0], this.score[1]] });
  }
  private rules(dt: number) {
    if (this.phase === 'goal') {
      this.pause -= dt;
      if (this.pause <= 0) { if (this.ending) this.end(); else this.kickoff(this.kickTeam); }
      return;
    }
    if (this.phase === 'half') {
      this.pause -= dt;
      if (this.pause <= 0) { this.half = 2; this.kickoff((1 - this.firstKick) as 0 | 1); }
      return;
    }
    if (this.phase === 'restart' && this.taker < 0) {
      // a breath, then the ball is on its spot: the keeper's hands for a goal clearance, else the nearest of the team
      this.pause -= dt;
      if (this.pause > 0) return;
      const b = this.ball;
      Object.assign(b, newBall(this.spotX, this.spotZ), { spin: 0, top: 0 });
      if (this.spotKind === 'goal-kick') {
        const k = this.players.find(p => p.keeper && p.team === this.kickTeam);
        if (k) { k.st = ST.free; this.take(k); this.play(); return; }
      }
      let best: EPlayer | null = null, bd = Infinity;
      for (const p of this.players) if (p.team === this.kickTeam && !p.keeper) { const d = hyp(p.x - b.x, p.z - b.z) - (p.human ? 2 : 0); if (d < bd) { bd = d; best = p; } }
      this.taker = best?.id ?? -1;
      if (!best) { this.play(); return; }
      // the taker goes to the ball (nobody is put there): he runs to just behind it, facing the play — infield and up from a kick-in, at the box
      // from a corner, at the goal from a free kick — and takes it there (`toSpot`, `onSpot`)
      const d = this.dir(best.team), k = this.spotKind;
      const tx = k === 'corner' ? d * (this.P.hx - 6) : k === 'kick-in' ? b.x + d * 5 : d * this.P.hx, tz = k === 'kick-in' ? b.z * 0.3 : 0;
      const ux0 = tx - b.x, uz0 = tz - b.z, un = hyp(ux0, uz0) || 1, ux = ux0 / un, uz = uz0 / un;
      this.fetchX = k === 'kick-in' ? b.x : b.x - ux * 0.5; this.fetchZ = k === 'kick-in' ? clamp(b.z, -this.P.hz - 0.2, this.P.hz + 0.2) : b.z - uz * 0.5; this.fetchF = Math.atan2(ux, uz);
      best.ask = null; best.aim = this.fetchF;
      this.fetch = true; this.toSpot(best);
      return;
    }
    if (this.setPiece() && this.phaseT > 7) {
      // a taker who waits too long: the ball is played for him
      const p = this.byId.get(this.taker), b = this.ball;
      if (p && p.id === this.thrower) { this.thrower = -1; p.st = ST.free; b.h = 1.2; }
      const d = this.dir(this.kickTeam);
      let mate: EPlayer | null = null, md = Infinity;
      if (p) for (const q of this.players) { if (q === p || q.team !== p.team || q.keeper) continue; const dd = hyp(q.x - b.x, q.z - b.z); if (dd > 2.5 && dd < md) { md = dd; mate = q; } }
      const dirY = mate ? Math.atan2(mate.x - b.x, mate.z - b.z) : d > 0 ? -Math.PI / 2 : Math.PI / 2, D = mate ? hyp(mate.x - b.x, mate.z - b.z) : 6;
      b.vx = Math.sin(dirY) * passSpeed(D, 3, this.grip); b.vz = Math.cos(dirY) * passSpeed(D, 3, this.grip);
      if (p) { this.touched(p, false); p.rest = this.t + 0.6; if (mate) this.pass = this.newPass(p, mate.id); }
      this.play();
    }
    if (this.ending) return;
    if (this.half === 1 && this.clock >= this.seconds / 2 && this.phase === 'play' && !this.pass && this.ball.h < 0.5) {
      this.phase = 'half'; this.phaseT = 0; this.pause = 4; this.owner = -1;
      for (const p of this.players) { p.ask = null; if (p.st !== ST.free) this.release(p); }
      this.emit('half', { sc: [this.score[0], this.score[1]] });
    } else if (this.clock >= this.seconds && (this.phase !== 'play' || this.t - this.shotAt > 1.5)) this.end();
  }
  end() {
    if (this.phase === 'over') return;
    // Grand Camp is never drawn: level at the end, straight to penalties (no extra time)
    if (!this.street && this.phase !== 'shootout' && this.score[0] === this.score[1] && this.shootoutOn) { this.startShootout(); return; }
    this.phase = 'over'; this.phaseT = 0;
    const a = this.pens[0].filter(Boolean).length, b = this.pens[1].filter(Boolean).length;
    this.emit('full', { sc: [this.score[0], this.score[1]], ...(this.penWinner !== null ? { team: this.penWinner, d: `tab:${a}-${b}` } : {}) });
  }
  /** Penalties decide a level match: Grand Camp's (its stadium pitches, 7 and 11 a side); off: it ends level. */
  shootoutOn: boolean;
  get winner(): 0 | 1 | null { const s = this.score; return s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : this.penWinner; }

  // ------------------------------------------------------------------ the shootout
  /** The penalty spot (the shootout is taken at the +x goal: x = hx). */
  get penSpot() { return this.P.hx - (this.P.hx > 40 ? 11 : 9); }
  private startShootout() {
    this.phase = 'shootout'; this.phaseT = 0; this.pass = null; this.owner = -1; this.off = null; this.thrower = -1; this.fetch = false; this.queued = null; this.gkHands = -1;
    this.pens[0].length = 0; this.pens[1].length = 0; this.penWinner = null;
    this.penTurn = this.rand() < 0.5 ? 0 : 1;                                      // (the toss)
    this.emit('shootout', { team: this.penTurn, sc: [this.score[0], this.score[1]] });
    this.penSet();
  }
  /** The next kick: everyone in place — the two sides in the centre circle, the taker behind the ball, the keeper on his line. */
  private penSet() {
    const T = this.penTurn, n = this.pens[T].length, b = this.ball, spot = this.penSpot;
    // the order: the people of the side first, then the best finishers; round again after everyone has taken one
    const order = this.players.filter(p => p.team === T && !p.keeper).sort((x, y) => (y.human ? 1 : 0) - (x.human ? 1 : 0) || y.at.fin - x.at.fin || x.id - y.id);
    const taker = order[n % Math.max(1, order.length)], keeper = this.players.find(p => p.keeper && p.team !== T) ?? this.players.find(p => p.team !== T && !p.keeper);
    this.penTaker = taker?.id ?? -1; this.penKeeper = keeper?.id ?? -1;
    Object.assign(b, newBall(spot, 0), { spin: 0, top: 0 });
    this.last = -1; this.lastTeam = null; this.saveRoll = -1; this.penAim = null; this.penDive = null; this.penPost = false; this.penAiDive = false;
    let i = 0;
    for (const p of this.players) {
      p.st = ST.free; p.t = 0; p.hit = false; p.ask = null; p.vx = p.vz = 0; p.mx = p.mz = 0; p.ghost = 0; p.rest = this.t + 0.1;
      if (p === taker) { const side = p.side > 0 ? -1 : 1; p.x = spot - 2.6; p.z = side * 1.3; p.f = Math.atan2(spot - p.x, -p.z); }
      else if (p === keeper) { p.x = this.P.hx - 0.35; p.z = 0; p.f = -Math.PI / 2; }
      else {
        // (the two sides arm in arm on the halfway line's circle, the kicking side nearer the goal)
        const a = ((i++ * 0.37) % 1) * Math.PI - Math.PI / 2, r = 3.2 + (p.team === T ? 0 : 1.4);
        p.x = Math.cos(a) * r * 0.5 + (p.team === T ? 1.2 : -0.6) + (p.keeper ? -3 : 0); p.z = Math.sin(a) * r * 1.6; p.f = Math.PI / 2;
      }
      p.aim = p.f;
    }
    this.penStage = 'set'; this.penT = 0;
    this.emit('pen', { team: T, who: this.penTaker, d: 'set', sc: this.penScore() });
  }
  private penScore(): [number, number] { return [this.pens[0].filter(Boolean).length, this.pens[1].filter(Boolean).length]; }
  /** A person's word in the shootout: their side's taker shoots (the stick aims — across, and up — the hold is the power); their side's keeper dives where the stick points. */
  private penAsk(p: EPlayer, power: number) {
    if (!p.human) return;
    const post = this.P.post - 0.32, bar = this.P.bar - 0.25;
    if (p.team === this.penTurn && this.penStage === 'ready') {
      const m = hyp(p.ix, p.iz) > 0.25;
      this.penAim = { z: m ? clamp(p.iz, -1, 1) * post : 0, h: 0.25 + (m ? clamp(p.ix * (this.P.hx > 0 ? 1 : -1), 0, 1) : 0.35) * (bar - 0.25), pow: clamp(power, 0.2, 1) };
      this.penRun();
    } else if (p.team !== this.penTurn && (this.penStage === 'ready' || this.penStage === 'run' || (this.penStage === 'flight' && this.penT < 0.12)) && !this.penDive) {
      const m = hyp(p.ix, p.iz) > 0.25;
      this.penDive = { z: m ? clamp(p.iz * 1.3, -1, 1) * post : 0, h: m && p.ix > 0.55 ? bar * 0.85 : 0.7 };
      if (this.penStage === 'flight') this.penKeeperGo();
    }
  }
  private penRun() { this.penStage = 'run'; this.penT = 0; }
  /** The keeper commits: a person's dive, or the AI's guess (the better he is, the more often he reads it; a strike down the middle is stayed on). */
  private penKeeperGo() {
    const k = this.byId.get(this.penKeeper), a = this.penAim; if (!k || !a || k.st !== ST.free) return;
    const post = this.P.post - 0.32, T = (this.P.hx - this.ball.x) / Math.max(10, 16 + 12 * a.pow);
    let z: number, h: number;
    if (this.penDive) { z = this.penDive.z; h = this.penDive.h; }
    else {
      this.penAiDive = true;
      const read = this.rand() < 0.22 + 0.22 * k.skill, r = this.rand();
      const side = read ? Math.sign(a.z) || (r < 0.5 ? -1 : 1) : r < 0.42 ? -1 : r < 0.84 ? 1 : 0;
      z = side * post * (0.55 + 0.4 * this.rand()); h = read ? a.h : 0.6 + this.rand() * 0.8;
    }
    if (Math.abs(z) < 0.35) { k.mz = 0; return; }                                  // he stays up, in the middle
    this.dive(k, z, h, Math.max(0.12, T));
  }
  private shootout(dt: number) {
    const b = this.ball, taker = this.byId.get(this.penTaker), keeper = this.byId.get(this.penKeeper);
    this.penT += dt;
    const human = (team: 0 | 1) => this.players.some(p => p.team === team && p.human);
    switch (this.penStage) {
      case 'set': if (this.penT > 1.4) { this.penStage = 'ready'; this.penT = 0; } break;
      case 'ready':
        // the AI's taker: a breath, then his spot and pace; a person's side has time to choose (then it is taken for them)
        if (this.penT > (human(this.penTurn) ? 12 : 1 + this.rand() * 0.03)) {
          const r = this.rand(), post = this.P.post - 0.32, fin = taker?.at.fin ?? 0.6;
          const z = (r < 0.45 ? -1 : r < 0.9 ? 1 : 0) * post * (0.45 + 0.5 * this.rand() * (0.6 + 0.6 * fin));
          this.penAim = { z, h: 0.3 + this.rand() * (this.P.bar - 0.8), pow: 0.55 + 0.35 * this.rand() };
          this.penRun();
        }
        break;
      case 'run':
        if (taker && taker.st === ST.free) {
          // the run-up: in to the ball, slowing for the last stride, then the strike
          const dx = b.x - 0.42 - taker.x, dz = b.z - taker.z, D = hyp(dx, dz);
          if (D < 0.32 || this.penT > 3) {
            const a = this.penAim!; taker.st = ST.windup; taker.t = 0; taker.hit = false; taker.k = KICK_KINDS.indexOf('shot'); taker.kPow = a.pow; taker.kDir = Math.atan2(this.P.hx - b.x, a.z - b.z); taker.d = 0.12;
            taker.side = 1; taker.mx = taker.mz = 0;
          } else { const k = Math.min(0.62, 0.2 + D / 3); taker.mx = (dx / D) * k; taker.mz = (dz / D) * k; }
        }
        if (taker && taker.st === ST.windup && taker.t >= taker.d && !taker.hit) this.penStrike(taker);
        break;
      case 'flight': {
        // the keeper's word may come a beat after the strike; else the AI keeper goes now
        if (!keeper || keeper.st !== ST.free || this.penT < 0.05) break;
        if (!this.penDive && !this.penAiDive && (!human((1 - this.penTurn) as 0 | 1) || this.penT > 0.14)) this.penKeeperGo();
        break;
      }
      case 'done':
        if (this.penT > 2.4) { if (this.penOver()) { this.end(); return; } this.penTurn = (1 - this.penTurn) as 0 | 1; this.penSet(); }
        break;
    }
    for (const p of this.players) { if (p !== taker || this.penStage !== 'run' || p.st !== ST.free) { if (p.st === ST.free && p !== keeper) { p.mx = p.mz = 0; } } this.move(p, dt); }
    const held = this.holder();
    if (held) this.carry(held);
    else {
      const ev = this.bev; ev.length = 0;
      stepBall(b, dt, ev);
      if (this.penStage === 'flight') {
        for (const e of ev) { if (e.kind === 'post' || e.kind === 'bar') this.penPost = true; if (e.kind === 'goal') return this.penResult(true); }
        this.keepers();
      }
    }
    if (this.penStage === 'flight') {
      const sp = hyp(b.vx, b.vz);
      const saved = !!keeper && this.last === keeper.id;
      if (b.x > this.P.hx + 1.2 || Math.abs(b.z) > this.P.hz || (sp < 1.2 && b.h < 0.3) || this.penT > 2.8 || (keeper && keeper.st === ST.hold) || (saved && b.vx < 0)) this.penResult(false);
    }
  }
  /** The strike: to the aimed spot, as hard as asked — the harder, and the nearer the post or the bar, the more it may stray (wide, over). */
  private penStrike(p: EPlayer) {
    const b = this.ball, a = this.penAim!, err = () => this.rand() + this.rand() - 1;
    p.hit = true;
    const speed = 16 + 12 * a.pow, k = (1.45 - 0.9 * p.at.fin) * (0.35 + 0.9 * a.pow * a.pow);
    const z = a.z + err() * 0.8 * k, h = Math.max(0.15, a.h + err() * 0.6 * k + (a.pow > 0.92 ? 0.3 * this.rand() : 0));
    const D = hyp(this.P.hx - b.x, z - b.z), T = D / speed, dir = Math.atan2(this.P.hx - b.x, z - b.z);
    b.vx = Math.sin(dir) * speed; b.vz = Math.cos(dir) * speed; b.vh = (h - b.h + 0.5 * 9.81 * T * T) / T; b.spin = 0; b.top = 0;
    this.touched(p, false); this.deliberate = false; this.shotBy = p.id; this.shotAt = this.t; this.saveRoll = -1;
    this.stats.shots++;
    this.emit('shot', { who: p.id, team: p.team, d: 'pen' });
    this.penStage = 'flight'; this.penT = 0;
  }
  private penResult(scored: boolean) {
    const k = this.byId.get(this.penKeeper), T = this.penTurn;
    this.pens[T].push(scored);
    const d = scored ? 'goal' : k && this.last === k.id ? 'save' : this.penPost ? 'post' : 'miss';
    this.emit('pen', { team: T, who: this.penTaker, d, sc: this.penScore() });
    // the taker's side runs to him on a goal (a few steps), the keeper's on a save
    if (scored) { const t = this.byId.get(this.penTaker); if (t) { t.st = ST.cheer; t.t = 0; t.d = 2.2; } }
    this.penStage = 'done'; this.penT = 0;
  }
  /** Decided: five each (or one side out of reach of the other before that), then kick for kick. */
  private penOver(): boolean {
    const [a, b] = this.penScore(), na = this.pens[0].length, nb = this.pens[1].length;
    let over = false;
    if (na <= 5 && nb <= 5) over = a + (5 - na) < b || b + (5 - nb) < a || (na === 5 && nb === 5 && a !== b);
    else over = na === nb && a !== b;
    if (over) this.penWinner = a > b ? 0 : 1;
    return over;
  }
  /** The goal's scorer while it is celebrated (−1: none). */
  get celebrating() { return this.phase === 'goal' ? this.scorer : -1; }
  /** A keeper dives (campAi.ts): toward `z` across his goal at height `h`, for `d` seconds. */
  dive(p: EPlayer, z: number, h: number, d: number) {
    if (!p.keeper || p.st !== ST.free) return;
    const top = 4.2 + 2.2 * p.skill, need = z - p.z, v = clamp(need / Math.max(0.12, d), -top, top);
    p.st = ST.dive; p.t = 0; p.d = Math.max(0.55, d + 0.35); p.dz = z; p.dh = h; p.side = need >= 0 ? 1 : -1; p.hit = false;
    p.vx = 0; p.vz = v;
  }
  private emit(k: EEventKind, o: Partial<EEvent>) { this.events.push({ k, t: this.t, ...o }); }
}

const V2 = { x: 0, z: 0 }, V3 = { x: 0, z: 0, h: 0 };

/**
 * Close control: the touch a body makes of the ball now, or null (out of reach, or no touch due). The ball is never attached: it is played in
 * touches and rolls by itself between them.
 * - Running: each touch plays the ball to a point just ahead of where the body will be at the next one, along its FACING — close at a jog, a little
 *   further at full pace (never out of the foot's reach for long: KEEP), more often the faster the body goes. A turn, or a ball that has drifted
 *   or is level with the body, is touched at once: the ball is dragged round with the body, cut round the side of the foot, never through it.
 * - Standing: a ball that arrives is trapped (its pace taken off, drawn in to rest a step ahead); a ball at rest is left alone.
 */
export const CTL = { reach: 1.05, trapReach: 1.35, moving: 0.6, lead: 0.42, rest: 0.55, trap: 0.15, drift: 0.5, turned: 0.4, gapMin: 0.15, gapMax: 0.4 } as const;
const PLAN = { kind: 'touch' as 'touch' | 'trap', dx: 0, dz: 0, speed: 0 };
const STEER = { x: 0, z: 0, vx: 0, vz: 0, f: 0 };
export function ctlTouch(p: { x: number; z: number; f: number; vx: number; vz: number }, b: Ball, since: number, turned: number, long: boolean | number = false, top: number = FOOT.low) {
  if (b.net || b.h > top) return null;
  const fx = Math.sin(p.f), fz = Math.cos(p.f), P = PLAN;
  const foot = hyp(b.x - (p.x + fx * FOOT.fwd), b.z - (p.z + fz * FOOT.fwd));
  const sp = hyp(p.vx, p.vz), bs = hyp(b.vx, b.vz);
  if (foot > (sp < CTL.moving ? CTL.trapReach : CTL.reach)) return null;
  if (sp < CTL.moving) {
    if (bs < 0.5 || since < 0.1) return null;
    let dx = b.vx / bs, dz = b.vz / bs, speed = bs * CTL.trap;
    const ex = p.x + fx * CTL.rest - b.x, ez = p.z + fz * CTL.rest - b.z, e = hyp(ex, ez);
    if (e > 0.25) { dx += ex / e; dz += ez / e; const l = hyp(dx, dz); if (l < 1e-3) { dx = ex / e; dz = ez / e; } else { dx /= l; dz /= l; } speed = Math.max(speed, Math.min(e * 2.5, 1.5)); }
    P.kind = 'trap'; P.dx = dx; P.dz = dz; P.speed = speed;
    return P;
  }
  const gap = clamp(0.42 - 0.04 * sp, CTL.gapMin, CTL.gapMax);
  const rx = b.x - p.x, rz = b.z - p.z, ahead = rx * fx + rz * fz, lat = rx * fz - rz * fx;
  if (since < gap && !(since >= 0.05 && (foot >= CTL.drift || turned > CTL.turned || ahead <= 0.1))) return null;
  let tx: number, tz: number;
  const lead = CTL.lead + (long ? 0.6 * Math.min(1, sp / BODY.run) * (long === true ? 1 : long) : 0);
  if (ahead > 0.1) { tx = p.x + fx * (sp * gap + lead); tz = p.z + fz * (sp * gap + lead); }
  else {
    const side = lat >= 0 ? 1 : -1, fwd = sp * gap * 0.5 + CTL.lead + 0.55, out = side * Math.max(Math.abs(lat), 0.45);
    tx = p.x + fz * out + fx * fwd; tz = p.z - fx * out + fz * fwd;
  }
  let dx = tx - b.x, dz = tz - b.z; const D = hyp(dx, dz);
  if (D < 0.05) { dx = fx; dz = fz; } else { dx /= D; dz /= D; }
  P.kind = 'touch'; P.dx = dx; P.dz = dz;
  P.speed = clamp((D + 0.5 * ROLL * (b.grip ?? 1) * gap * gap) / gap, 1, 10);
  if (ahead <= 0.1) P.speed = clamp(Math.max(P.speed, sp + 1.5), 1, 10);
  return P;
}
/**
 * The teammate a person's pass goes to, as the pass line shows it (src/game/grandCamp.ts), from what a client sees: the best placed within the
 * cone of the stick (wider with the stick let go), nearer and freer first, the keeper last; nobody that way: the best placed anywhere. The pass
 * then carries his number, so the man the line points at is the man who gets it (unless an opponent cuts it out).
 */
export function passPick(bodies: readonly { id: number; team: 0 | 1 | null; x: number; z: number; keeper: boolean }[], me: number, team: 0 | 1, bx: number, bz: number, aim: number, still: boolean, fallback = true, moving = 0.85): number {
  for (const any of fallback ? [false, true] : [false]) {
    const cone = any ? 4 : still ? 1.5 : moving;
    let best = -1, score = Infinity;
    for (const q of bodies) {
      if (q.id === me || q.team !== team) continue;
      const dx = q.x - bx, dz = q.z - bz, d = hyp(dx, dz);
      if (d < 2 || d > 34) continue;
      const ang = Math.abs(wrap(Math.atan2(dx, dz) - aim));
      if (ang > cone) continue;
      let open = 5;
      for (const o of bodies) if (o.team !== null && o.team !== team) open = Math.min(open, hyp(o.x - q.x, o.z - q.z));
      const sc = ang * (still || any ? 4 : 9) + d * 0.12 - open * 0.25 + (q.keeper ? (!still && !any && Math.sin(aim) * (team === 0 ? 1 : -1) < -0.55 ? 0.3 : 4) : 0);
      if (sc < score) { score = sc; best = q.id; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
/**
 * A set piece's receiver (a throw-in, a corner, a free kick, a kick-off): with the stick at rest the best man for it — free of markers, the line
 * to him clear, a sensible distance, a little further up — and with the stick pushed the best one that way (the stick only chooses among them,
 * it does not need to point exactly). -1: nobody.
 */
export function setPick(bodies: readonly { id: number; team: 0 | 1 | null; x: number; z: number; keeper: boolean }[], me: number, team: 0 | 1, bx: number, bz: number, aim: number, still: boolean, up: 1 | -1): number {
  let best = -1, score = -Infinity;
  for (const q of bodies) {
    if (q.id === me || q.team !== team || q.keeper) continue;
    const dx = q.x - bx, dz = q.z - bz, D = hyp(dx, dz);
    if (D < 2.5 || D > 30) continue;
    let open = 6, risk = 0;
    for (const o of bodies) {
      if (o.team === null || o.team === team) continue;
      open = Math.min(open, hyp(o.x - q.x, o.z - q.z));
      const t = ((o.x - bx) * dx + (o.z - bz) * dz) / D;
      if (t > 0.8 && t < D - 0.5 && Math.abs((o.x - bx) * dz - (o.z - bz) * dx) / D < 1.1) risk += 1;
    }
    let sc = Math.min(open, 5) * 0.55 - risk * 1.4 - Math.abs(D - 9) * 0.09 + (dx * up) * 0.06;
    if (!still) { const ang = Math.abs(wrap(Math.atan2(dx, dz) - aim)); if (ang > 1.4) continue; sc -= ang * 3.2; }
    if (sc > score) { score = sc; best = q.id; }
  }
  return best;
}
/** Keeps a body `r` m from a spot: moved out along the line from it, a short step a tick (walked back, never thrown). */
function pushOut(p: EPlayer, cx: number, cz: number, r: number, away: number, PITCH: PitchDims) {
  const dx = p.x - cx, dz = p.z - cz, d = hyp(dx, dz);
  if (d >= r) return;
  const ux = d > 1e-3 ? dx / d : away, uz = d > 1e-3 ? dz / d : 0, step = Math.min(r - d, 0.14);
  p.x += ux * step; p.z += uz * step;
  // against the curb: along it instead
  if (Math.abs(p.z) > PITCH.ez - 0.3) { p.z = Math.sign(p.z) * (PITCH.ez - 0.3); p.x += (dx >= 0 ? 1 : -1) * step; }
  if (Math.abs(p.x) > PITCH.ex - 0.3) { p.x = Math.sign(p.x) * (PITCH.ex - 0.3); p.z += (dz >= 0 ? 1 : -1) * step; }
}
