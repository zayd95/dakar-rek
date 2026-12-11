/**
 * The footballers' action library (src/game/campFootballer.ts plays it): every move a match asks for, keyed by hand on the Meshy skeleton the three
 * footballers share (24 bones: Hips, Spine02 → Spine01 → Spine → neck → Head, Left/Right Shoulder → Arm → ForeArm → Hand, Left/Right UpLeg → Leg →
 * Foot → ToeBase). The locomotion is motion capture (each body's own Walk and Run from its rigging); these are the football moves around it.
 *
 * A pose is written in anatomical terms in the body's frame (x to the player's left, y up, z forward), each joint turned from its bind pose
 * relative to its parent — so a knee bends the same way whatever the thigh is doing. Right-footed moves are mirrored for the left foot (`mirror`).
 * Each move has its contact (`contact`, the share of the clip at which the foot meets the ball or the hands release it): the player scrubs the
 * clip by the match's own clock of that move (wind-up → contact → follow-through), so the strike is on the frame the ball leaves — never late.
 * Clips that name only upper-body joints (a celebration's arms, a keeper's ready hands) play over the run.
 */
import * as THREE from 'three';

export type Bone = 'Hips' | 'Spine02' | 'Spine01' | 'Spine' | 'neck' | 'Head' |
  'LeftShoulder' | 'LeftArm' | 'LeftForeArm' | 'LeftHand' | 'RightShoulder' | 'RightArm' | 'RightForeArm' | 'RightHand' |
  'LeftUpLeg' | 'LeftLeg' | 'LeftFoot' | 'LeftToeBase' | 'RightUpLeg' | 'RightLeg' | 'RightFoot' | 'RightToeBase';
/** A joint's turn from its bind pose, degrees about the body's axes [x: left, y: up, z: forward]. */
export type Turn = [number, number, number];
export interface Pose { turn: Partial<Record<Bone, Turn>>; /** The hips moved from their bind place (cm, the rig's units). */ hips?: [number, number, number] }
export interface ClipDef { name: string; dur: number; loop?: boolean; contact?: number; keys: [number, Pose][] }

// ------------------------------------------------------------------ anatomical helpers (signs checked in the lab: tools/footballer-lab.html)
// Limbs are aimed, not turned: a thigh or an upper arm is pointed along a direction made from its angles (flexion forward, abduction out, from
// hanging straight down), in its parent's frame (the pelvis, the chest); knees and elbows bend about their own hinge (across the limb and the
// body's forward); feet point down or up about the shin's hinge. So a big move (an arm overhead, a leg in a slide) stays on the body's plane
// and is the same on both sides.
type Side = 'L' | 'R';
const S = (s: Side) => (s === 'L' ? 'Left' : 'Right');
/** A leg: hip flexion (+ forward) / abduction (+ out) / external rotation (+ toes out), knee flexion, ankle (+ toes down). */
function leg(s: Side, hipFlex: number, knee: number, ankle = 0, abd = 0, rot = 0): Partial<Record<Bone, Turn>> {
  return { [`${S(s)}UpLeg`]: [hipFlex, abd, rot], [`${S(s)}Leg`]: [knee, 0, 0], [`${S(s)}Foot`]: [ankle, 0, 0] } as Partial<Record<Bone, Turn>>;
}
/** An arm: forward flexion from hanging (+ forward and up), abduction from hanging (+ out to the side), elbow flexion. */
function arm(s: Side, forward: number, elbow: number, out = 0): Partial<Record<Bone, Turn>> {
  return { [`${S(s)}Arm`]: [forward, out + 8, 0], [`${S(s)}ForeArm`]: [elbow, 0, 0] } as Partial<Record<Bone, Turn>>;
}
/** The trunk: flexion (+ forward, shared over the three spine joints), twist (+ chest to the left), side bend (+ to the left); the head's nod. */
function trunk(flex: number, twist = 0, side = 0, nod = 0): Partial<Record<Bone, Turn>> {
  const f = flex / 3, t = twist / 3, b = -side / 3;
  return { Spine02: [f, t, b], Spine01: [f, t, b], Spine: [f, t, b], Head: [nod, -twist * 0.3, 0] };
}
const pose = (hips: [number, number, number] | undefined, ...parts: Partial<Record<Bone, Turn>>[]): Pose => ({ turn: Object.assign({}, ...parts), ...(hips ? { hips } : {}) });
/** The ready stance: knees soft, arms relaxed at the sides, elbows a little bent. */
const READY = (dip = 0): Pose => pose([0, -4 - dip, 0], leg('L', 12, 22, -10, 4, 8), leg('R', 12, 22, -10, 4, 8), arm('L', 8, 28, 6), arm('R', 8, 28, 6), trunk(8, 0, 0, 4));

// ------------------------------------------------------------------ the library (right-footed; mirror() for the left)
export const CLIPS: ClipDef[] = [
  // standing, breathing, the weight shifting a little from foot to foot
  { name: 'Idle', dur: 3.2, loop: true, keys: [[0, READY()], [1.6, pose([0.8, -4.6, 0], leg('L', 13, 24, -11, 4, 8), leg('R', 11, 20, -9, 4, 8), arm('L', 9, 30, 6), arm('R', 7, 26, 6), trunk(9.5, 0, 0, 5))], [3.2, READY()]] },
  // a short pass with the inside of the foot: the plant, the leg drawn back turned out, swept through the ball, the follow-through
  { name: 'Pass', dur: 0.62, contact: 0.44, keys: [
    [0, READY(2)],
    [0.16, pose([0, -8, -2], leg('L', 18, 30, -12, 4, 6), leg('R', -26, 62, 22, 8, 38), arm('L', 10, 30, 42), arm('R', 25, 34, 14), trunk(10, -10, 0, 14))],
    [0.27, pose([0, -8, 2], leg('L', 16, 28, -12, 4, 6), leg('R', 22, 18, 4, 4, 48), arm('L', 12, 30, 48), arm('R', 18, 34, 18), trunk(16, 6, 0, 18))],
    [0.42, pose([0, -6, 6], leg('L', 14, 22, -10, 4, 6), leg('R', 42, 28, 6, 2, 34), arm('L', 8, 30, 30), arm('R', 10, 30, 14), trunk(12, 8, 0, 12))],
    [0.62, READY()],
  ] },
  // a long ball (a cross, a clearance, a lob): bigger back-swing, the body leaning back, a long follow-through
  { name: 'Long', dur: 0.8, contact: 0.42, keys: [
    [0, READY(2)],
    [0.2, pose([0, -10, -4], leg('L', 22, 34, -14, 6, 4), leg('R', -38, 92, 34, 10, 18), arm('L', 20, 34, 70), arm('R', -10, 40, 30), trunk(4, -16, 4, 6))],
    [0.34, pose([0, -9, 2], leg('L', 20, 30, -14, 6, 4), leg('R', 30, 18, 30, 4, 20), arm('L', 24, 32, 66), arm('R', 10, 36, 26), trunk(-6, 8, 6, 2))],
    [0.52, pose([0, -5, 8], leg('L', 12, 20, -6, 4, 4), leg('R', 72, 30, 26, 0, 14), arm('L', 16, 32, 50), arm('R', 20, 34, 20), trunk(-4, 14, 4, 0))],
    [0.8, READY()],
  ] },
  // a driven shot with the laces: the plant beside the ball, the knee over it, the ankle locked, the follow-through and the hop onto the kicking foot
  { name: 'Shot', dur: 0.82, contact: 0.4, keys: [
    [0, READY(2)],
    [0.2, pose([0, -11, -4], leg('L', 24, 36, -14, 4, 2), leg('R', -42, 104, 36, 6, 6), arm('L', 30, 34, 72), arm('R', -18, 44, 26), trunk(10, -14, 0, 18))],
    [0.33, pose([0, -10, 4], leg('L', 22, 32, -14, 4, 2), leg('R', 30, 22, 38, 2, 4), arm('L', 30, 32, 70), arm('R', 8, 40, 24), trunk(20, 6, 0, 22))],
    [0.5, pose([0, -2, 14], leg('L', 6, 44, 30, 2, 2), leg('R', 78, 34, 30, 0, 2), arm('L', 20, 32, 52), arm('R', 24, 36, 20), trunk(16, 12, 0, 12))],
    [0.66, pose([0, -6, 16], leg('L', -6, 40, 26, 2, 2), leg('R', 26, 22, 2, 2, 4), arm('L', 12, 30, 30), arm('R', 14, 30, 12), trunk(10, 6, 0, 8))],
    [0.82, READY()],
  ] },
  // the power shot (« frappe »): a long back-lift with the whole body wound up — the standing leg sunk, the arm flung out, the chest opened — then
  // struck through the ball and carried off the ground by it
  { name: 'PowerShot', dur: 1.0, contact: 0.5, keys: [
    [0, READY(3)],
    [0.16, pose([0, -9, -6], leg('L', 20, 30, -12, 6, 2), leg('R', -20, 70, 20, 8, 6), arm('L', 20, 30, 60), arm('R', -10, 40, 30), trunk(4, -10, 0, 10))],
    [0.34, pose([0, -15, -8], leg('L', 30, 48, -18, 6, 2), leg('R', -58, 124, 40, 10, 8), arm('L', 44, 24, 96), arm('R', -34, 50, 34), trunk(-6, -26, -6, 8))],
    [0.46, pose([0, -12, 2], leg('L', 26, 38, -16, 4, 2), leg('R', 16, 40, 40, 2, 4), arm('L', 36, 30, 80), arm('R', 4, 44, 26), trunk(18, 4, 0, 22))],
    [0.6, pose([0, 6, 18], leg('L', 2, 50, 34, 2, 2), leg('R', 96, 20, 34, -4, 2), arm('L', 10, 36, 40), arm('R', 40, 40, 30), trunk(22, 22, 4, 10))],
    [0.78, pose([0, -8, 22], leg('L', -14, 50, 20, 2, 2), leg('R', 34, 40, 0, 2, 4), arm('L', 12, 30, 30), arm('R', 16, 30, 16), trunk(14, 10, 0, 8))],
    [1.0, READY()],
  ] },
  // the ball thrown back in: both hands behind the head, the back arched, thrown over with the trunk
  { name: 'ThrowIn', dur: 0.9, contact: 0.5, keys: [
    [0, READY()],
    [0.3, pose([0, -4, -4], leg('L', 6, 12, -6), leg('R', -10, 18, 10), arm('L', 165, 115, 8), arm('R', 165, 115, 8), trunk(-16, 0, 0, -16))],
    [0.45, pose([0, -5, 2], leg('L', 8, 14, -6), leg('R', -6, 16, 8), arm('L', 150, 50, 6), arm('R', 150, 50, 6), trunk(6, 0, 0, 0))],
    [0.62, pose([0, -6, 4], leg('L', 10, 16, -6), leg('R', -4, 14, 6), arm('L', 70, 18, 8), arm('R', 70, 18, 8), trunk(22, 0, 0, 14))],
    [0.9, READY()],
  ] },
  // the keeper rolls it out: a long stride onto the left foot, down low, the right arm swung back and bowled through along the grass
  { name: 'GkRoll', dur: 0.9, contact: 0.5, keys: [
    [0, pose([0, -6, 0], leg('L', 14, 26, -10, 4, 6), leg('R', 14, 26, -10, 4, 6), arm('L', 60, 100, 20), arm('R', 60, 100, 20), trunk(10, 0, 0, 8))],
    [0.25, pose([0, -16, 4], leg('L', 52, 70, -18, 4, 4), leg('R', -18, 40, 14, 4, 6), arm('L', 40, 20, 36), arm('R', -50, 12, 14), trunk(34, -14, 0, 18))],
    [0.45, pose([0, -24, 10], leg('L', 62, 92, -22, 4, 4), leg('R', -26, 56, 20, 4, 6), arm('L', 30, 20, 40), arm('R', 30, 8, 8), trunk(46, 6, 0, 24))],
    [0.62, pose([0, -18, 12], leg('L', 52, 72, -18, 4, 4), leg('R', -14, 44, 16, 4, 6), arm('L', 24, 24, 34), arm('R', 62, 10, 8), trunk(36, 10, 0, 16))],
    [0.9, READY()],
  ] },
  // the keeper's long throw: the ball taken back past the ear, the left arm pointing the way, the weight on the back foot — then whipped over
  { name: 'GkThrow', dur: 0.95, contact: 0.48, keys: [
    [0, pose([0, -6, 0], leg('L', 14, 26, -10, 4, 6), leg('R', 14, 26, -10, 4, 6), arm('L', 60, 100, 20), arm('R', 60, 100, 20), trunk(10, 0, 0, 8))],
    [0.32, pose([0, -8, -4], leg('L', 30, 24, -10, 6, 4), leg('R', -14, 30, 10, 6, 8), arm('L', 88, 12, 18), arm('R', 120, 110, 52), trunk(-8, -32, -6, -4))],
    [0.46, pose([0, -8, 4], leg('L', 28, 22, -10, 6, 4), leg('R', -8, 26, 14, 6, 8), arm('L', 60, 20, 30), arm('R', 150, 30, 24), trunk(6, 12, 4, 6))],
    [0.62, pose([0, -9, 10], leg('L', 22, 26, -10, 6, 4), leg('R', 6, 40, 20, 6, 8), arm('L', 20, 30, 34), arm('R', 50, 12, 14), trunk(24, 24, 6, 14))],
    [0.95, READY()],
  ] },
  // the keeper kicks it out of his hands: held out, let drop, the right leg swung right through it high, the arms flung wide for the balance
  { name: 'GkPunt', dur: 1.0, contact: 0.5, keys: [
    [0, pose([0, -6, 0], leg('L', 14, 26, -10, 4, 6), leg('R', 14, 26, -10, 4, 6), arm('L', 60, 100, 20), arm('R', 60, 100, 20), trunk(10, 0, 0, 8))],
    [0.28, pose([0, -6, 6], leg('L', 26, 30, -10, 4, 4), leg('R', -34, 84, 30, 6, 6), arm('L', 70, 30, 24), arm('R', 70, 30, 24), trunk(6, -6, 0, 18))],
    [0.48, pose([0, -4, 10], leg('L', 16, 22, -8, 4, 4), leg('R', 52, 18, 40, 2, 4), arm('L', 40, 24, 70), arm('R', 20, 30, 50), trunk(-6, 6, 0, 16))],
    [0.66, pose([0, 4, 16], leg('L', 2, 26, 30, 4, 4), leg('R', 104, 10, 40, -2, 4), arm('L', 30, 24, 84), arm('R', 10, 30, 62), trunk(-14, 10, 0, 6))],
    [1.0, READY()],
  ] },
  // a standing block tackle: the lunge, the inside of the foot across the ball, the weight low behind it
  { name: 'Tackle', dur: 0.6, contact: 0.4, keys: [
    [0, READY(2)],
    [0.2, pose([4, -14, 2], leg('L', 30, 60, -16, 10, 6), leg('R', 20, 30, 6, 18, 40), arm('L', 18, 40, 46), arm('R', 6, 36, 34), trunk(22, -8, -6, 12))],
    [0.4, pose([8, -18, 6], leg('L', 36, 72, -18, 12, 6), leg('R', 46, 12, 4, 26, 50), arm('L', 24, 40, 52), arm('R', 2, 34, 40), trunk(26, -10, -10, 16))],
    [0.6, READY(2)],
  ] },
  // a slide: down on the hip with the trunk back, the tackling leg straight out, the other folded under, a hand down
  { name: 'Slide', dur: 1.0, contact: 0.35, keys: [
    [0, READY(4)],
    [0.18, pose([0, -40, 8], { Hips: [-30, 0, 10] }, leg('L', 40, 70, 10, 18, 10), leg('R', 70, 10, 30, 4, 10), arm('L', 30, 30, 50), arm('R', 50, 30, 40), trunk(10, 0, 4, 10))],
    [0.35, pose([0, -78, 10], { Hips: [-62, 0, 18] }, leg('L', 30, 100, 20, 24, 20), leg('R', 96, 6, 34, 2, 10), arm('L', -20, 20, 70), arm('R', 60, 30, 40), trunk(26, 0, 6, 22))],
    [0.75, pose([0, -80, 6], { Hips: [-66, 0, 16] }, leg('L', 32, 104, 20, 24, 20), leg('R', 90, 8, 30, 2, 10), arm('L', -24, 20, 72), arm('R', 50, 30, 40), trunk(28, 0, 6, 22))],
    [1.0, pose([0, -30, 0], { Hips: [-10, 0, 4] }, leg('L', 40, 90, -10, 8, 6), leg('R', 40, 60, -10, 6, 6), arm('L', 20, 30, 40), arm('R', 20, 30, 40), trunk(20, 0, 0, 8))],
  ] },
  // knocked down: on the back, knees up — then up again
  { name: 'Down', dur: 2.0, keys: [
    [0, pose([0, -20, -10], { Hips: [-30, 0, 0] }, leg('L', 30, 40, 0, 10), leg('R', 20, 30, 0, 10), arm('L', 40, 30, 60), arm('R', 40, 30, 60), trunk(-10, 0, 0, -10))],
    [0.35, pose([0, -86, -30], { Hips: [-88, 0, 0] }, leg('L', 60, 80, 0, 14), leg('R', 40, 60, 0, 10), arm('L', 20, 40, 70), arm('R', 30, 60, 50), trunk(8, 0, 0, 20))],
    [1.4, pose([0, -84, -30], { Hips: [-86, 0, 0] }, leg('L', 70, 100, 0, 14), leg('R', 50, 70, 0, 12), arm('L', 10, 40, 70), arm('R', 40, 70, 50), trunk(10, 0, 0, 22))],
    [1.75, pose([0, -48, -6], { Hips: [-20, 0, 0] }, leg('L', 90, 130, -20, 10), leg('R', 70, 110, -10, 8), arm('L', 40, 30, 40), arm('R', 40, 30, 40), trunk(40, 0, 0, 10))],
    [2.0, READY(2)],
  ] },
  // knocked off balance: the lurch, the arms thrown out, the catch step
  { name: 'Stumble', dur: 0.6, keys: [
    [0, READY()],
    [0.18, pose([3, -10, 6], leg('L', 30, 40, -10, 10), leg('R', -20, 30, 10, 6), arm('L', 40, 40, 80), arm('R', 60, 30, 70), trunk(24, 10, 10, 10))],
    [0.38, pose([-2, -8, 4], leg('L', -10, 24, 6, 4), leg('R', 34, 40, -14, 8), arm('L', 30, 30, 60), arm('R', 20, 30, 50), trunk(14, -6, -4, 6))],
    [0.6, READY()],
  ] },
  // a first touch: the side of the foot offered to the ball, then drawn back to kill it
  { name: 'Trap', dur: 0.42, contact: 0.5, keys: [
    [0, READY()],
    [0.18, pose([0, -6, 0], leg('L', 14, 26, -10, 4, 6), leg('R', 28, 40, 4, 8, 50), arm('L', 12, 30, 30), arm('R', 12, 30, 22), trunk(14, 0, 0, 24))],
    [0.3, pose([0, -6, -2], leg('L', 14, 26, -10, 4, 6), leg('R', 8, 34, 6, 6, 44), arm('L', 10, 30, 26), arm('R', 10, 30, 20), trunk(16, 0, 0, 26))],
    [0.42, READY()],
  ] },
  // the outside of the foot: the knee turned in, the ball taken away from the body's line with the little-toe side
  { name: 'TrapOutside', dur: 0.4, contact: 0.5, keys: [
    [0, READY()],
    [0.17, pose([-2, -6, 0], leg('L', 14, 26, -10, 4, 6), leg('R', 24, 36, 10, 2, -22), arm('L', 14, 30, 34), arm('R', 10, 30, 18), trunk(12, 8, -4, 22))],
    [0.29, pose([-3, -6, 1], leg('L', 14, 26, -10, 4, 6), leg('R', 14, 30, 8, 10, -26), arm('L', 12, 30, 30), arm('R', 10, 30, 18), trunk(12, 10, -4, 22))],
    [0.4, READY()],
  ] },
  // the sole: the foot lifted and set on top of the ball, the ball killed under it
  { name: 'TrapSole', dur: 0.44, contact: 0.5, keys: [
    [0, READY()],
    [0.18, pose([0, -5, -1], leg('L', 12, 22, -8, 4, 6), leg('R', 46, 58, -18, 2, 6), arm('L', 10, 30, 30), arm('R', 10, 30, 26), trunk(12, 0, 0, 26))],
    [0.3, pose([0, -6, 0], leg('L', 14, 26, -10, 4, 6), leg('R', 34, 40, -8, 2, 6), arm('L', 10, 30, 26), arm('R', 10, 30, 22), trunk(14, 0, 0, 28))],
    [0.44, READY()],
  ] },
  // the thigh: the knee raised to meet a dropping ball, given with it so the ball falls at the feet
  { name: 'TrapThigh', dur: 0.46, contact: 0.45, keys: [
    [0, READY()],
    [0.17, pose([0, -3, 0], leg('L', 8, 16, -6, 4, 6), leg('R', 78, 84, -6, 2, 4), arm('L', 16, 30, 44), arm('R', 16, 30, 40), trunk(2, 0, 0, 20))],
    [0.3, pose([0, -5, 0], leg('L', 12, 22, -8, 4, 6), leg('R', 52, 64, 0, 2, 4), arm('L', 12, 30, 36), arm('R', 12, 30, 32), trunk(8, 0, 0, 26))],
    [0.46, READY()],
  ] },
  // the chest: leaning back under it, the arms out, the chest given to take the pace off, then over the ball as it drops
  { name: 'TrapChest', dur: 0.5, contact: 0.4, keys: [
    [0, READY()],
    [0.18, pose([0, -3, -3], leg('L', 10, 18, -6, 6, 8), leg('R', 10, 18, -6, 6, 8), arm('L', 20, 34, 62), arm('R', 20, 34, 62), trunk(-18, 0, 0, -12))],
    [0.32, pose([0, -6, 0], leg('L', 14, 26, -10, 5, 8), leg('R', 14, 26, -10, 5, 8), arm('L', 14, 30, 44), arm('R', 14, 30, 44), trunk(10, 0, 0, 22))],
    [0.5, READY()],
  ] },
  // a step-over: the leg circled over the ball from inside to out, the body selling the other way
  { name: 'Stepover', dur: 0.62, keys: [
    [0, READY(2)],
    [0.18, pose([2, -9, 0], leg('L', 16, 34, -12, 4, 6), leg('R', 40, 70, 10, -14, -10), arm('L', 10, 34, 40), arm('R', 14, 30, 30), trunk(14, 10, 6, 16))],
    [0.34, pose([-4, -10, 0], leg('L', 16, 34, -12, 4, 6), leg('R', 34, 60, 10, 26, 10), arm('L', 8, 30, 30), arm('R', 16, 30, 50), trunk(14, -12, -8, 16))],
    [0.48, pose([-6, -8, 0], leg('L', 12, 26, -10, 8, 6), leg('R', 6, 22, -6, 22, 6), arm('L', 8, 30, 46), arm('R', 10, 30, 34), trunk(12, -14, -8, 14))],
    [0.62, READY()],
  ] },
  // a drag-back: the sole on the ball, rolled back under the body
  { name: 'Dragback', dur: 0.55, keys: [
    [0, READY(2)],
    [0.16, pose([0, -8, 2], leg('L', 18, 34, -12, 4, 6), leg('R', 34, 46, -26, 4, 4), arm('L', 12, 30, 40), arm('R', 12, 30, 30), trunk(16, 0, 0, 22))],
    [0.34, pose([0, -8, -4], leg('L', 16, 34, -12, 4, 6), leg('R', 2, 40, -20, 4, 4), arm('L', 10, 30, 36), arm('R', 10, 30, 30), trunk(12, 0, 0, 20))],
    [0.55, READY()],
  ] },
  // a quick knock past a man (also the nutmeg): a short push with the outside of the foot
  { name: 'Knock', dur: 0.4, contact: 0.45, keys: [
    [0, READY()],
    [0.15, pose([0, -7, 0], leg('L', 16, 30, -10, 4, 6), leg('R', 6, 50, 20, -6, -22), arm('L', 12, 30, 34), arm('R', 10, 30, 30), trunk(16, -6, 0, 18))],
    [0.25, pose([0, -7, 4], leg('L', 16, 30, -10, 4, 6), leg('R', 30, 24, 14, -10, -30), arm('L', 12, 30, 34), arm('R', 10, 30, 30), trunk(16, 4, 0, 18))],
    [0.4, READY()],
  ] },
  // the street's moves (Petit Camp) -----------------------------------------------------------
  // a sole roll: the sole on top of the ball, dragged across the body, the weight following
  { name: 'SoleRoll', dur: 0.5, keys: [
    [0, READY(2)],
    [0.16, pose([3, -8, 0], leg('L', 16, 32, -12, 6, 6), leg('R', 38, 48, -24, -8, 0), arm('L', 10, 30, 44), arm('R', 12, 30, 36), trunk(14, 6, 6, 20))],
    [0.32, pose([-4, -8, 0], leg('L', 14, 30, -12, 6, 6), leg('R', 30, 44, -22, 22, 6), arm('L', 10, 30, 36), arm('R', 14, 30, 50), trunk(12, -8, -6, 20))],
    [0.5, READY()],
  ] },
  // the elastico: the outside of the foot shows one way, the inside snaps it back — one quick flick of the ankle and the knee
  { name: 'Elastico', dur: 0.56, keys: [
    [0, READY(2)],
    [0.14, pose([-3, -9, 0], leg('L', 16, 34, -12, 4, 6), leg('R', 30, 40, 16, 20, 26), arm('L', 8, 30, 34), arm('R', 16, 30, 56), trunk(14, -12, -8, 16))],
    [0.26, pose([4, -10, 0], leg('L', 18, 36, -12, 4, 6), leg('R', 34, 46, 6, -16, -28), arm('L', 14, 30, 54), arm('R', 10, 30, 30), trunk(14, 14, 10, 16))],
    [0.4, pose([6, -8, 0], leg('L', 12, 26, -10, 8, 6), leg('R', 10, 24, -6, -14, -10), arm('L', 12, 30, 44), arm('R', 8, 30, 30), trunk(12, 12, 8, 14))],
    [0.56, READY()],
  ] },
  // the roulette: one sole pulls the ball back, the body turns over it, the other sole takes it on (the body's turn is the match's)
  { name: 'Roulette', dur: 0.7, keys: [
    [0, READY(2)],
    [0.18, pose([0, -9, 2], leg('L', 16, 34, -12, 4, 6), leg('R', 36, 44, -26, 4, 0), arm('L', 14, 36, 60), arm('R', 14, 36, 60), trunk(14, 10, 0, 18))],
    [0.38, pose([0, -11, 0], leg('L', 20, 40, -14, 10, 0), leg('R', 10, 50, -10, 12, 0), arm('L', 20, 40, 70), arm('R', 20, 40, 70), trunk(10, 0, 0, 10))],
    [0.54, pose([0, -9, 2], leg('L', 36, 44, -26, 4, 0), leg('R', 16, 34, -12, 4, 6), arm('L', 14, 36, 60), arm('R', 14, 36, 60), trunk(14, -10, 0, 18))],
    [0.7, READY()],
  ] },
  // the rainbow: the ball rolled up the standing calf and heeled over the head — both feet leave the ground
  { name: 'Rainbow', dur: 0.6, keys: [
    [0, READY(4)],
    [0.15, pose([0, -12, -2], leg('L', 14, 44, -16, 4, 4), leg('R', -6, 40, -22, 2, 0), arm('L', -10, 30, 30), arm('R', -10, 30, 30), trunk(22, 0, 0, 24))],
    [0.3, pose([0, 10, 0], leg('L', -10, 70, 20, 4, 0), leg('R', -14, 96, 26, 4, 0), arm('L', 30, 40, 56), arm('R', 30, 40, 56), trunk(18, 0, 0, 10))],
    [0.45, pose([0, 2, 2], leg('L', 20, 30, -8, 4, 4), leg('R', 10, 50, 0, 4, 0), arm('L', 20, 34, 50), arm('R', 20, 34, 50), trunk(6, 0, 0, -10))],
    [0.6, READY()],
  ] },
  // the sombrero: the toe under the ball, scooped up and over the man in front
  { name: 'Sombrero', dur: 0.5, keys: [
    [0, READY(2)],
    [0.14, pose([0, -10, -2], leg('L', 16, 36, -12, 4, 6), leg('R', 4, 56, -30, 0, 0), arm('L', 14, 30, 40), arm('R', -10, 30, 30), trunk(18, -6, 0, 22))],
    [0.26, pose([0, -5, 3], leg('L', 14, 26, -10, 4, 6), leg('R', 52, 30, 34, 0, 0), arm('L', -6, 30, 36), arm('R', 24, 30, 44), trunk(4, 6, 0, -6))],
    [0.5, READY()],
  ] },
  // keeping it up: the instep under the ball, the eyes on it
  { name: 'Juggle', dur: 0.5, keys: [
    [0, READY(2)],
    [0.16, pose([0, -8, 0], leg('L', 14, 30, -10, 4, 6), leg('R', 10, 46, -10, 0, 0), arm('L', 10, 34, 46), arm('R', 10, 34, 46), trunk(14, 0, 0, 24))],
    [0.3, pose([0, -4, 2], leg('L', 12, 24, -8, 4, 6), leg('R', 44, 36, 26, 0, 0), arm('L', 6, 34, 54), arm('R', 6, 34, 54), trunk(8, 0, 0, 20))],
    [0.5, READY()],
  ] },
  // a keeper's set position (arms only, over any footwork) and a full dive to the right (mirrored for the left)
  { name: 'KeeperReady', dur: 1, loop: true, keys: [[0, pose(undefined, arm('L', 50, 60, 56), arm('R', 50, 60, 56), trunk(18, 0, 0, -6))], [1, pose(undefined, arm('L', 50, 60, 56), arm('R', 50, 60, 56), trunk(18, 0, 0, -6))]] },
  { name: 'Dive', dur: 1.1, keys: [
    [0, pose([0, -14, 0], leg('L', 30, 50, -14, 14, 10), leg('R', 30, 50, -14, 14, 10), arm('L', 50, 60, 56), arm('R', 50, 60, 56), trunk(18, 0, 0, -6))],
    [0.22, pose([-40, 4, 0], { Hips: [0, 0, 40] }, leg('L', 10, 20, 10, 30), leg('R', 20, 40, 0, 4), arm('L', 150, 10, 30), arm('R', 160, 10, 10), trunk(4, 0, 20, -10))],
    [0.42, pose([-110, -40, 0], { Hips: [0, 0, 84] }, leg('L', 10, 20, 10, 20), leg('R', 20, 50, 0, 10), arm('L', 170, 10, 40), arm('R', 175, 6, 20), trunk(0, 0, 14, -6))],
    [0.8, pose([-120, -82, 0], { Hips: [0, 0, 88] }, leg('L', 30, 50, 10, 10), leg('R', 40, 70, 0, 10), arm('L', 150, 30, 40), arm('R', 160, 30, 30), trunk(10, 0, 6, 0))],
    [1.1, pose([-120, -80, 0], { Hips: [0, 0, 86] }, leg('L', 40, 70, 10, 10), leg('R', 50, 80, 0, 10), arm('L', 120, 60, 40), arm('R', 130, 60, 30), trunk(16, 0, 4, 8))],
  ] },
  // a keeper with the ball held to the chest; an outfield player waiting to throw in (both hands up behind the head)
  { name: 'HoldBall', dur: 1, loop: true, keys: [[0, pose(undefined, arm('L', 60, 110, 20), arm('R', 60, 110, 20), trunk(6, 0, 0, 8))], [1, pose(undefined, arm('L', 62, 112, 20), arm('R', 62, 112, 20), trunk(7, 0, 0, 8))]] },
  { name: 'HoldThrow', dur: 1, loop: true, keys: [[0, pose(undefined, arm('L', 160, 110, 8), arm('R', 160, 110, 8), trunk(-6, 0, 0, -8))], [1, pose(undefined, arm('L', 158, 108, 8), arm('R', 158, 108, 8), trunk(-5, 0, 0, -8))]] },
  // celebrations: the aeroplane (arms only, over the run), the fist pump, the knee slide, the leap
  { name: 'CheerPlane', dur: 1.2, loop: true, keys: [[0, pose(undefined, arm('L', 0, 6, 96), arm('R', 0, 6, 96), trunk(-6, 0, 8, -14))], [0.6, pose(undefined, arm('L', 4, 6, 100), arm('R', -4, 6, 92), trunk(-6, 0, -8, -14))], [1.2, pose(undefined, arm('L', 0, 6, 96), arm('R', 0, 6, 96), trunk(-6, 0, 8, -14))]] },
  { name: 'CheerFist', dur: 1.0, loop: true, keys: [
    [0, pose([0, -8, 0], leg('L', 14, 26, -10, 8), leg('R', 14, 26, -10, 8), arm('L', 20, 40, 10), arm('R', 60, 140, 10), trunk(14, -10, 0, 10))],
    [0.3, pose([0, -12, 0], leg('L', 20, 36, -12, 8), leg('R', 20, 36, -12, 8), arm('L', 20, 40, 10), arm('R', 20, 150, 4), trunk(26, -16, 0, 20))],
    [0.6, pose([0, -8, 0], leg('L', 14, 26, -10, 8), leg('R', 14, 26, -10, 8), arm('L', 20, 40, 10), arm('R', 70, 140, 10), trunk(10, -8, 0, 4))],
    [1.0, pose([0, -8, 0], leg('L', 14, 26, -10, 8), leg('R', 14, 26, -10, 8), arm('L', 20, 40, 10), arm('R', 60, 140, 10), trunk(14, -10, 0, 10))],
  ] },
  // the volley: side-on to the ball, the striking leg cocked high behind and out, the chest leaning away from it, swung through level with the hip
  { name: 'Volley', dur: 0.8, contact: 0.42, keys: [
    [0, READY(2)],
    [0.2, pose([0, -6, -2], leg('L', 18, 30, -12, 6, 4), leg('R', -30, 92, 30, 30, 10), arm('L', 40, 30, 82), arm('R', -12, 40, 50), trunk(4, -22, 14, 10))],
    [0.42, pose([0, 2, 6], leg('L', 10, 20, 20, 4, 2), leg('R', 72, 18, 34, 38, -10), arm('L', 30, 30, 92), arm('R', 10, 36, 62), trunk(-6, 18, 22, 6))],
    [0.6, pose([0, -4, 10], leg('L', 4, 36, 20, 2, 2), leg('R', 40, 40, 10, 14, 0), arm('L', 20, 30, 50), arm('R', 14, 32, 30), trunk(8, 10, 8, 6))],
    [0.8, READY()],
  ] },
  // arms thrown wide to the stands, the chest out, a little bounce
  { name: 'CheerArms', dur: 1.2, loop: true, keys: [
    [0, pose([0, -6, 0], leg('L', 10, 18, -8, 8, 8), leg('R', 10, 18, -8, 8, 8), arm('L', 30, 14, 118), arm('R', 30, 14, 118), trunk(-10, 0, 0, -14))],
    [0.6, pose([0, -11, 0], leg('L', 16, 30, -10, 8, 8), leg('R', 16, 30, -10, 8, 8), arm('L', 44, 20, 132), arm('R', 44, 20, 132), trunk(-16, 0, 0, -20))],
    [1.2, pose([0, -6, 0], leg('L', 10, 18, -8, 8, 8), leg('R', 10, 18, -8, 8, 8), arm('L', 30, 14, 118), arm('R', 30, 14, 118), trunk(-10, 0, 0, -14))],
  ] },
  // the sabar's steps: a knee thrown high and out, then the other, the arms beating time low — the drums are for him
  { name: 'CheerSabar', dur: 0.9, loop: true, keys: [
    [0, pose([0, -10, 0], leg('L', 62, 92, -10, 22, 12), leg('R', 6, 22, -6, 6, 6), arm('L', 44, 92, 40), arm('R', -12, 62, 30), trunk(10, 10, -6, 6))],
    [0.22, pose([0, -5, 0], leg('L', 14, 24, -8, 8, 8), leg('R', 10, 22, -8, 6, 6), arm('L', 10, 70, 34), arm('R', 10, 70, 34), trunk(6, 0, 0, 4))],
    [0.45, pose([0, -10, 0], leg('L', 6, 22, -6, 6, 6), leg('R', 62, 92, -10, 22, 12), arm('L', -12, 62, 30), arm('R', 44, 92, 40), trunk(10, -10, 6, 6))],
    [0.67, pose([0, -5, 0], leg('L', 10, 22, -8, 6, 6), leg('R', 14, 24, -8, 8, 8), arm('L', 10, 70, 34), arm('R', 10, 70, 34), trunk(6, 0, 0, 4))],
    [0.9, pose([0, -10, 0], leg('L', 62, 92, -10, 22, 12), leg('R', 6, 22, -6, 6, 6), arm('L', 44, 92, 40), arm('R', -12, 62, 30), trunk(10, 10, -6, 6))],
  ] },
  // ---- before the match (src/game/campEntrance.ts): what a man does while he waits to go out, each his own way
  // on his toes: small hops, the arms shaken loose
  { name: 'IntroBounce', dur: 0.72, loop: true, keys: [
    [0, pose([0, -3, 0], leg('L', 8, 16, -12, 4, 6), leg('R', 8, 16, -12, 4, 6), arm('L', 6, 24, 8), arm('R', 6, 24, 8), trunk(6, 0, 0, 0))],
    [0.18, pose([0, 3, 0], leg('L', 4, 8, 22, 4, 6), leg('R', 4, 8, 22, 4, 6), arm('L', 12, 34, 14), arm('R', 4, 18, 10), trunk(4, 3, 0, -2))],
    [0.36, pose([0, -4, 0], leg('L', 10, 20, -14, 4, 6), leg('R', 10, 20, -14, 4, 6), arm('L', 6, 24, 8), arm('R', 6, 24, 8), trunk(7, 0, 0, 0))],
    [0.54, pose([0, 3, 0], leg('L', 4, 8, 22, 4, 6), leg('R', 4, 8, 22, 4, 6), arm('L', 4, 18, 10), arm('R', 12, 34, 14), trunk(4, -3, 0, -2))],
    [0.72, pose([0, -3, 0], leg('L', 8, 16, -12, 4, 6), leg('R', 8, 16, -12, 4, 6), arm('L', 6, 24, 8), arm('R', 6, 24, 8), trunk(6, 0, 0, 0))],
  ] },
  // the neck rolled one way then the other, the shoulders let go
  { name: 'IntroNeck', dur: 2.6, loop: true, keys: [
    [0, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 4, 14, 6), arm('R', 4, 14, 6), trunk(4, 0, 0, 0))],
    [0.65, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 2, 10, 10), arm('R', 6, 18, 4), trunk(4, 8, 7, 8))],
    [1.3, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 4, 14, 6), arm('R', 4, 14, 6), trunk(2, 0, 0, -12))],
    [1.95, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 6, 18, 4), arm('R', 2, 10, 10), trunk(4, -8, -7, 8))],
    [2.6, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 4, 14, 6), arm('R', 4, 14, 6), trunk(4, 0, 0, 0))],
  ] },
  // two claps in front of the chest, a word for the others
  { name: 'IntroClap', dur: 1.3, loop: true, keys: [
    [0, pose([0, -4, 0], leg('L', 8, 14, -8, 6, 8), leg('R', 8, 14, -8, 6, 8), arm('L', 46, 86, 22), arm('R', 46, 86, 22), trunk(6, 0, 0, -4))],
    [0.16, pose([0, -5, 0], leg('L', 9, 16, -8, 6, 8), leg('R', 9, 16, -8, 6, 8), arm('L', 52, 92, -8), arm('R', 52, 92, -8), trunk(8, 0, 0, 0))],
    [0.34, pose([0, -4, 0], leg('L', 8, 14, -8, 6, 8), leg('R', 8, 14, -8, 6, 8), arm('L', 46, 86, 24), arm('R', 46, 86, 24), trunk(6, 0, 0, -4))],
    [0.5, pose([0, -5, 0], leg('L', 9, 16, -8, 6, 8), leg('R', 9, 16, -8, 6, 8), arm('L', 52, 92, -8), arm('R', 52, 92, -8), trunk(8, 0, 0, 0))],
    [0.8, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 10, 30, 10), arm('R', 10, 30, 10), trunk(4, 10, 0, -6))],
    [1.3, pose([0, -4, 0], leg('L', 8, 14, -8, 6, 8), leg('R', 8, 14, -8, 6, 8), arm('L', 46, 86, 22), arm('R', 46, 86, 22), trunk(6, 0, 0, -4))],
  ] },
  // a leg shaken out, then the other
  { name: 'IntroShake', dur: 1.6, loop: true, keys: [
    [0, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 4, 16, 8), arm('R', 4, 16, 8), trunk(4, 0, 0, 2))],
    [0.25, pose([0, -3, -2], leg('L', 4, 8, -6, 6, 8), leg('R', 34, 46, 20, 10, 10), arm('L', 8, 20, 14), arm('R', 0, 12, 10), trunk(4, 4, 3, 4))],
    [0.45, pose([0, -3, -2], leg('L', 4, 8, -6, 6, 8), leg('R', 24, 62, 34, 12, 4), arm('L', 8, 20, 14), arm('R', 0, 12, 10), trunk(4, 4, 3, 4))],
    [0.8, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 4, 16, 8), arm('R', 4, 16, 8), trunk(4, 0, 0, 2))],
    [1.05, pose([0, -3, 2], leg('L', 34, 46, 20, 10, 10), leg('R', 4, 8, -6, 6, 8), arm('L', 0, 12, 10), arm('R', 8, 20, 14), trunk(4, -4, -3, 4))],
    [1.25, pose([0, -3, 2], leg('L', 24, 62, 34, 12, 4), leg('R', 4, 8, -6, 6, 8), arm('L', 0, 12, 10), arm('R', 8, 20, 14), trunk(4, -4, -3, 4))],
    [1.6, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 4, 16, 8), arm('R', 4, 16, 8), trunk(4, 0, 0, 2))],
  ] },
  // hands on the hips, the chin up: a look along the other side's line, and back
  { name: 'IntroHips', dur: 3.0, loop: true, keys: [
    [0, pose([0, -3, 0], leg('L', 5, 8, -5, 9, 10), leg('R', 5, 8, -5, 9, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(0, 0, 0, -6))],
    [1.0, pose([0, -3, 0], leg('L', 5, 8, -5, 9, 10), leg('R', 5, 8, -5, 9, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(0, 16, 0, -4))],
    [2.0, pose([0, -3, 0], leg('L', 5, 8, -5, 9, 10), leg('R', 5, 8, -5, 9, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(2, -12, 0, -2))],
    [3.0, pose([0, -3, 0], leg('L', 5, 8, -5, 9, 10), leg('R', 5, 8, -5, 9, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(0, 0, 0, -6))],
  ] },
  // the fist on the heart, the eyes ahead, a slow nod
  { name: 'IntroFocus', dur: 2.4, keys: [
    [0, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 6, 20, 6), trunk(2, 0, 0, 2))],
    [0.5, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 44, 128, -14), trunk(-2, 0, 0, -6))],
    [1.2, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 46, 130, -14), trunk(0, 0, 0, 8))],
    [1.8, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 46, 130, -14), trunk(-2, 0, 0, -6))],
    [2.4, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 40, 120, -10), trunk(0, 0, 0, 0))],
  ] },
  // a finger to the sky, a look up after it, then the eyes back on the match
  { name: 'IntroPoint', dur: 2.2, keys: [
    [0, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 6, 20, 6), trunk(2, 0, 0, 2))],
    [0.55, pose([0, -2, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 6, 16, 8), arm('R', 166, 8, 10), trunk(-8, 0, 0, -22))],
    [1.3, pose([0, -2, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 6, 16, 8), arm('R', 170, 6, 8), trunk(-10, 0, 0, -26))],
    [2.2, pose([0, -3, 0], leg('L', 5, 8, -5, 7, 8), leg('R', 5, 8, -5, 7, 8), arm('L', 4, 14, 6), arm('R', 10, 24, 6), trunk(2, 0, 0, -2))],
  ] },
  // a goal against: hands to the head, a look at the grass, a look at the sky
  { name: 'Dejected', dur: 2.6, loop: true, keys: [
    [0, pose([0, -5, 0], leg('L', 8, 14, -6, 6, 8), leg('R', 8, 14, -6, 6, 8), arm('L', 150, 128, 34), arm('R', 150, 128, 34), trunk(16, 0, 0, 26))],
    [1.3, pose([0, -3, 0], leg('L', 6, 10, -6, 6, 8), leg('R', 6, 10, -6, 6, 8), arm('L', 156, 124, 40), arm('R', 156, 124, 40), trunk(2, 0, 0, -14))],
    [2.6, pose([0, -5, 0], leg('L', 8, 14, -6, 6, 8), leg('R', 8, 14, -6, 6, 8), arm('L', 150, 128, 34), arm('R', 150, 128, 34), trunk(16, 0, 0, 26))],
  ] },
  // … or hands on the hips, the head down, a slow shake of it
  { name: 'DejectedHips', dur: 2.2, loop: true, keys: [
    [0, pose([0, -4, 0], leg('L', 6, 10, -6, 8, 10), leg('R', 6, 10, -6, 8, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(12, 6, 0, 28))],
    [1.1, pose([0, -4, 0], leg('L', 6, 10, -6, 8, 10), leg('R', 6, 10, -6, 8, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(14, -6, 0, 30))],
    [2.2, pose([0, -4, 0], leg('L', 6, 10, -6, 8, 10), leg('R', 6, 10, -6, 8, 10), arm('L', -14, 78, 44), arm('R', -14, 78, 44), trunk(12, 6, 0, 28))],
  ] },
  { name: 'CheerKnees', dur: 1.6, keys: [
    [0, READY()],
    [0.4, pose([0, -58, -10], leg('L', -20, 120, 30, 10), leg('R', -20, 120, 30, 10), arm('L', 120, 20, 70), arm('R', 120, 20, 70), trunk(-20, 0, 0, -26))],
    [1.6, pose([0, -60, -12], leg('L', -22, 122, 30, 10), leg('R', -22, 122, 30, 10), arm('L', 140, 20, 60), arm('R', 140, 20, 60), trunk(-24, 0, 0, -30))],
  ] },
  { name: 'CheerLeap', dur: 1.1, loop: true, keys: [
    [0, pose([0, -14, 0], leg('L', 26, 50, -14, 6), leg('R', 26, 50, -14, 6), arm('L', 20, 60, 20), arm('R', 20, 60, 20), trunk(20, 0, 0, 10))],
    [0.35, pose([0, 30, 0], leg('L', 40, 70, 30, 6), leg('R', 10, 30, 30, 6), arm('L', 20, 50, 20), arm('R', 170, 10, 10), trunk(-10, -8, 0, -20))],
    [0.7, pose([0, -12, 0], leg('L', 24, 46, -12, 6), leg('R', 24, 46, -12, 6), arm('L', 20, 60, 20), arm('R', 60, 120, 10), trunk(16, 0, 0, 8))],
    [1.1, pose([0, -14, 0], leg('L', 26, 50, -14, 6), leg('R', 26, 50, -14, 6), arm('L', 20, 60, 20), arm('R', 20, 60, 20), trunk(20, 0, 0, 10))],
  ] },
];

// ------------------------------------------------------------------ building the clips for one body's bind pose
const D2R = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
/** A body's bind data (in the armature's frame): each bone's local and world rest rotation, its parent, its direction to its first child. */
export interface BindData { local: Map<string, THREE.Quaternion>; world: Map<string, THREE.Quaternion>; parent: Map<string, string | null>; dir: Map<string, THREE.Vector3>; order: string[]; hips: THREE.Vector3 }
export function bindData(root: THREE.Object3D): BindData {
  const local = new Map<string, THREE.Quaternion>(), world = new Map<string, THREE.Quaternion>(), parent = new Map<string, string | null>(), dir = new Map<string, THREE.Vector3>(), order: string[] = [];
  const hipsBone = root.getObjectByName('Hips'), arm = hipsBone?.parent; if (!hipsBone || !arm) throw new Error('footballer: no Hips');
  const pos = new Map<string, THREE.Vector3>();
  const walk = (o: THREE.Object3D, pw: THREE.Quaternion, pp: THREE.Vector3, pm: THREE.Matrix4, par: string | null) => {
    const isBone = (o as THREE.Bone).isBone;
    const m = pm.clone().multiply(new THREE.Matrix4().compose(o.position, o.quaternion, o.scale)), w = pw.clone().multiply(o.quaternion);
    if (isBone) { local.set(o.name, o.quaternion.clone()); world.set(o.name, w.clone()); parent.set(o.name, par); order.push(o.name); pos.set(o.name, new THREE.Vector3().setFromMatrixPosition(m)); }
    for (const c of o.children) walk(c, isBone ? w : pw, pp, isBone ? m : pm, isBone ? o.name : par);
  };
  for (const c of arm.children) walk(c, new THREE.Quaternion(), new THREE.Vector3(), new THREE.Matrix4(), null);
  for (const n of order) { const kid = order.find(k => parent.get(k) === n); if (kid) dir.set(n, pos.get(kid)!.clone().sub(pos.get(n)!).normalize()); }
  return { local, world, parent, dir, order, hips: hipsBone.position.clone() };
}
/** A direction from hanging straight down: abducted `abd` degrees out (to the side `sx`: +1 left, −1 right), then flexed `flex` forward. */
function aimDir(flex: number, abd: number, sx: number, out: THREE.Vector3) {
  const a = abd * D2R, f = flex * D2R;
  const x = sx * Math.sin(a), y = -Math.cos(a);
  return out.set(x, y * Math.cos(f), -y * Math.sin(f)).normalize();
}
const QE = new THREE.Quaternion(), QS = new THREE.Quaternion(), QT = new THREE.Quaternion(), EU = new THREE.Euler(), VA = new THREE.Vector3(), VB = new THREE.Vector3(), H = new THREE.Vector3();
/**
 * One key's local rotations: every bone's world rotation is its parent's change times its own turn E times its bind (W' = Δparent · E · W), so a
 * turn is in its parent's frame as posed. E: the trunk's and hips' turns about the body's axes; a thigh or upper arm swung from its bind
 * direction to the aimed one (a thigh then twisted about it); a knee, elbow or ankle turned about its hinge.
 */
function solve(b: BindData, p: Pose, out: Map<string, THREE.Quaternion>) {
  const delta = new Map<string, THREE.Quaternion>();
  for (const n of b.order) {
    const par = b.parent.get(n), dp = (par && delta.get(par)) || new THREE.Quaternion(), t = p.turn[n as Bone];
    QE.identity();
    if (t) {
      const side = n.startsWith('Left') ? 1 : -1;
      if (/UpLeg$/.test(n) || /Arm$/.test(n) && !/ForeArm$/.test(n)) {
        const bind = b.dir.get(n) ?? VB.set(0, -1, 0);
        aimDir(t[0], t[1], side, VA);
        QS.setFromUnitVectors(bind.clone().normalize(), VA);
        if (/UpLeg$/.test(n) && t[2]) QS.premultiply(QT.setFromAxisAngle(VA, side * t[2] * D2R));
        QE.copy(QS);
      } else if (/Leg$|ForeArm$/.test(n)) {
        const bd = b.dir.get(n) ?? VB.set(0, -1, 0); H.crossVectors(bd, Z).normalize();
        QE.setFromAxisAngle(H, (/ForeArm$/.test(n) ? 1 : -1) * t[0] * D2R);
      } else if (/Foot$/.test(n)) {
        QE.setFromAxisAngle(X, t[0] * D2R);
      } else QE.setFromEuler(EU.set(t[0] * D2R, t[1] * D2R, t[2] * D2R, 'YXZ'));
    }
    const d = dp.clone().multiply(QE); delta.set(n, d);
    // local' = (Δparent·Wparent)⁻¹ · (Δ·W)
    const W = b.world.get(n)!, Wp = par ? b.world.get(par)! : new THREE.Quaternion();
    const posedParent = (par ? delta.get(par)! : new THREE.Quaternion()).clone().multiply(Wp);
    out.set(n, posedParent.invert().multiply(d.clone().multiply(W)));
  }
}
const swapSide = (n: string) => n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : n;
/** The same move with the other foot: sides swapped, mirrored across the body's middle (the trunk's twist and side bend, the hips' x). */
export function mirror(c: ClipDef): ClipDef {
  const flip = (k: string, v: Turn): Turn => /Spine|Head|Hips|neck/.test(k) ? [v[0], -v[1], -v[2]] : v;
  return { ...c, name: c.name + '_L', keys: c.keys.map(([t, p]) => [t, { turn: Object.fromEntries(Object.entries(p.turn).map(([k, v]) => [swapSide(k), flip(k, v!)])) as Pose['turn'], ...(p.hips ? { hips: [-p.hips[0], p.hips[1], p.hips[2]] as [number, number, number] } : {}) }]) };
}
/** One clip, for one body (its bind pose): a quaternion track per joint the clip moves (and those below it), the hips' place when any key moves them. */
export function buildClip(c: ClipDef, b: BindData): THREE.AnimationClip {
  let hips = false; const named = new Set<string>();
  for (const [, p] of c.keys) { for (const k of Object.keys(p.turn)) named.add(k); if (p.hips) hips = true; }
  // the bones a clip drives: those it names (an upper-body clip leaves the legs to the run)
  const bones = b.order.filter(n => named.has(n));
  const times = c.keys.map(([t]) => t), vals = new Map<string, number[]>(bones.map(n => [n, []])), q = new Map<string, THREE.Quaternion>();
  for (const [, p] of c.keys) { solve(b, p, q); for (const n of bones) { const r = q.get(n)!; vals.get(n)!.push(r.x, r.y, r.z, r.w); } }
  const tracks: THREE.KeyframeTrack[] = bones.map(n => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, vals.get(n)!));
  if (hips) {
    const hv: number[] = [];
    for (const [, p] of c.keys) { const h = p.hips ?? [0, 0, 0]; hv.push(b.hips.x + h[0], b.hips.y + h[1], b.hips.z + h[2]); }
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hv));
  }
  return new THREE.AnimationClip(c.name, c.dur, tracks);
}
/** Every clip of the library (and the left-footed mirrors of the one-footed moves) for one body. */
export const ONE_FOOTED = new Set(['Pass', 'Long', 'Shot', 'PowerShot', 'Tackle', 'Slide', 'Volley', 'Trap', 'TrapOutside', 'TrapSole', 'TrapThigh', 'Stepover', 'Dragback', 'Knock', 'Dive', 'Stumble', 'SoleRoll', 'Elastico', 'Roulette', 'Rainbow', 'Sombrero', 'Juggle']);
export function buildLibrary(b: BindData): Map<string, { clip: THREE.AnimationClip; def: ClipDef }> {
  const m = new Map<string, { clip: THREE.AnimationClip; def: ClipDef }>();
  for (const c of CLIPS) { m.set(c.name, { clip: buildClip(c, b), def: c }); if (ONE_FOOTED.has(c.name)) { const mc = mirror(c); m.set(mc.name, { clip: buildClip(mc, b), def: mc }); } }
  return m;
}
