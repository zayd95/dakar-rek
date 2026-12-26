import { LOOKS, showLight, type Moment } from '../minigames/showLight';
import { Entrance } from './campEntrance';
import { Captions, type CaptionVars } from './campCaptions';
import { MatchStory, TRAIT_LABEL, goalStory, penStakes } from './campStory';
import { TACTICS, TACTIC_LABEL, TACTIC_LINE, isTactic, type Tactic } from '../multiplayer/campTactics';
import * as THREE from 'three';
import { readPad } from '../core/gamepad';
import { padMenuOpen } from './campPadNav';
import type { GameCtx, GameModule } from './modules';
import type { HubWorld } from '../world/types';
import type { HubId } from '../core/types';
import type { Target } from '../interact/types';
import type { MenuItem } from '../ui/sheet';
import { hubLayout } from '../world/builder';
import { Humanoid, humanoidReady } from '../actors/humanoid';
import { BALL_R, PITCH, type PitchDims } from './footballSim';
import { ballMesh, football, PITCH_FEET, PITCH_GRASS } from './football';
import { campHooks, campSession } from '../online/campSession';
import { onlineHooks } from '../online/api';
import { PITCH_ID } from '../online/meetups';
import type { CampClient, CampView, CampViewPlayer } from '../online/campClient';
import { LocalCamp, campAiPlayer, type CampFeed, type FeedPlayer } from '../online/campLocal';
import { CAMP_KEEPER_SID } from '../multiplayer/campMatch';
import { KICK_KINDS, MANUAL, PASS_CONE, POWER_SHOT, SKILL_KINDS, ST, STYLE, passPick, setPick } from '../multiplayer/campEngine';
import type { CampAction, CampEvent, CampLobbyView } from '../multiplayer/campProtocol';
import { TOUCH_SKILL, touchSkill } from '../multiplayer/campTouch';
import { TEAM_COLORS, clockText, momentOf, resultView, scoreText } from '../ui/phone/apps/campText';
import { phoneHooks } from '../ui/phoneHooks';
import { HUB_NAMES } from '../world/content';
import { newPoseMem, poseClip, poseLean, poseState, posed, type PoseMem } from './campPose';
import { CampSound } from './campSound';
import { BOOTS, KEEPER_COLORS, SHORTS_COLORS, SOCK_COLORS, campKit, dressKit, kitNumber } from './campKit';
import { BODY_IDS, Footballer, footballersReady, loadFootballers, type BodyId, type Drive, type KitSpec } from './campFootballer';
import { CLIPS } from './footballClips';
import { cheerKind } from './campPose';
import { CampHud } from './campHud';
import { CampFx } from './campFx';
import { CampCommentary } from './campVoices';
import { CampCrowd } from './campCrowd';
import { miniGames } from '../minigames/host';
import { STADIUMS, buildStadium, type Stadium } from './campStadium';
import { buildBoards, buildCourt, type Court } from './campCourt';
import { CampPause } from './campPause';
import { camRig, loadCam, stickYaw, type CampExperience, type CamPrefs, type CamRig } from './campCamera';
import { ARCH_TEXT, ARCHETYPES, type Archetype } from './campArchetypes';
import { isArchetype } from '../multiplayer/campEngine';
import { CAMP_FORMATS, COURTS, FORMATS, isCampFormat, pitchFor, type CampFormat } from '../multiplayer/campFormats';
export type { CampFormat };
import { fovFor } from '../core/view';
import './grandCamp.css';

/**
 * Grand Camp 2 in the street: the match drawn and played on the district's football pitch — every district has one (src/world/builder.ts), the
 * football is the same everywhere (src/multiplayer/campEngine.ts).
 *
 * - Two ways a match gets here, drawn and played by the same code through a `CampFeed` (src/online/campLocal.ts): a « Match solo » against the AI
 *   run on this device (`LocalCamp`: no server, no money), or the players' match run by the server (src/online/campClient.ts), where the AI fills
 *   the places nobody holds. At the pitch, « Grand Camp » offers both.
 * - While a match of mine is played on this pitch the NPCs' match and the kickabout step aside (football.ts `book`).
 * - I play my TEAM: the stick goes every frame (`pilot`) to the body I steer now — the match says which (after my pass: its receiver; in defence:
 *   the one best placed, or the next at CHANGER) — and that body is where the match has it (a solo match: at once; the server's: predicted from
 *   my unanswered sticks, src/online/campClient.ts). The street's own body is put away for the match.
 * - Every body — the one I steer, my teammates', the opponents', the keepers' — is drawn doing what the match says (src/game/campPose.ts). People
 *   wear their own look in their team's shirt; the AI's bodies are the neighbourhood's players (a name and a look from the match's seed).
 * - The camera is a broadcast's (`camera`): high on one touchline, following the ball along the pitch a little ahead of the play, the body I steer
 *   kept in the picture; it never turns, so the stick always means the same thing.
 * - The controls: the stick and four buttons that never move. With the ball: PASSE · PROFONDEUR · TIR (held to dose it) · SPRINT (a short tap: a
 *   technical move). Without it: CHANGER · GARDIEN (held: he comes out) · TACLE · SPRINT (held: pressing, the body helped onto the carrier).
 *   Keys E · R · F · Shift (C: technique, Q: changer); a controller's A · Y · B/X · RT (LB: changer, LT: technique).
 */
const NEAR_M = 12, AWAY_M = 40;
const MAKE_PER_FRAME = 2, GLIDE = 0.05;
/** TIR held this long is a full-power shot (s). */
const SHOT_FULL = 0.4;
/** A tap of □ is already a proper strike (a placed one); held, it grows to the full one. */
const SHOT_TAP = 0.45;
const LEVELS = ['Facile', 'Normal', 'Difficile'] as const;
/** The ball is drawn larger than life (read from the match's camera, on a phone). */
const BALL_SCALE = 1.45;
const PREF = 'dakarrek.camp.solo';
/** Where Grand Camp's stadium stands: far outside every district (nothing of the street's life reaches it), its own sand and walls round it. */
const STADIUM = { x: 0, z: 2000 } as const;
/** Where Petit Camp's courts stand: their own place too, away from the stadium. */
const COURT = { x: 2400, z: 0 } as const;
/** The boards put round an open court for « rebonds »: [planks, rail and posts]. */
const BOARD_LOOK: Record<string, [number, number]> = { pikine: [0x1f7f86, 0xf3ead6], corniche: [0xf1ede2, 0xc8553d], almadies: [0x2d5fa8, 0xf4c542] };
/** Where a court's people stand: rows along the touchlines [metres beyond the line (+z / −z), the step's height]. */
const COURT_ROWS: Record<string, readonly (readonly [number, number])[]> = {
  pikine: [[4.2, 0], [5.1, 0], [-4.2, 0], [-5.1, 0]], plateau: [[2.2, 0], [3.2, 0], [-2.2, 0], [-3.2, 0]], corniche: [[5.7, 0.38], [6.6, 0.78], [-6.4, 0]],
  mermoz: [[1.4, 0], [-1.5, 0]], almadies: [[4.4, 0], [5.4, 0], [-4.2, 0]],
};
/** The dots of a set piece's flight. */
const ARC_N = 14;
/** Each ground's best hour. */
const BEST_MOMENT: Record<HubId, Moment> = { pikine: 'aprem', plateau: 'nocturne', corniche: 'coucher', mermoz: 'nocturne', almadies: 'coucher' };
const LIGHT_AT = new THREE.Vector3();
const ASSIST = ['Assistée', 'Semi-assistée', 'Manuelle'] as const;
const ASSIST_DETAIL = ['✕ trouve le coéquipier visé, à chaque fois', 'Seulement un coéquipier dans la direction du stick · ✕ tenu pour doser', 'Le long du stick · ✕ tenu pour doser'] as const;
/** ✕ (○) held this long is the strongest pass, semi-assisted or manual (s). */
const PASS_FULL = 0.45;
/** The touchline the camera stands on, by district (+1: the +z side, my team then attacks to the right). */
const CAM_SIDE: Partial<Record<HubId, 1 | -1>> = {};
/** The pad: the four symbols (✕ □ ○ △, never changing) and three small pills. */
type PadKey = 'x' | 'sq' | 'ci' | 'tr' | 'sprint' | 'skill' | 'switch' | 'doff';
const SKILL_CLIP: Record<string, string> = { stepover: 'Stepover', dragback: 'Dragback', knock: 'Knock', nutmeg: 'Knock', soleroll: 'SoleRoll', elastico: 'Elastico', roulette: 'Roulette', rainbow: 'Rainbow', sombrero: 'Sombrero', juggle: 'Juggle' };
/** The Style line's words (src/multiplayer/campEngine.ts award). */
const STYLE_TEXT: Record<string, string> = { stepover: 'Faux-Lion', nutmeg: 'Petit pont', dragback: 'Reflux', soleroll: 'La Vague', elastico: 'Sabar', roulette: 'Mbalax', rainbow: 'Gorée', sombrero: 'Baobab', juggle: 'Jongle', knock: 'Coup de rein',
  passe: 'Passe', mur: 'Une-deux sur le mur', talonnade: 'Talonnade', interception: 'Interception', tacle: 'Tacle', contre: 'Contre', esquive: 'Esquive', but: 'But', volee: 'Volée', frappe: 'Frappe', 'but-mur': 'But sur le mur', 'but-pont': 'Entre les jambes',
  'geste-but': 'Geste et but', 'but-doff': 'But DOFF', 'casse-doff': 'Doff cassé' };
/** The street's word for a chain (×2 … ×5), in Wolof: lovely, yes yes, a wonder, he is mad. */
const CHEERS = ['Rafet na !', 'Waaw waaw !', 'Kéémaan !', 'Dafa doff !'] as const;
/** A solo match's two sides: the district's own team (the navétanes' ASC) and its neighbours. */
export const SOLO_TEAMS: Partial<Record<HubId, [string, string]>> = { pikine: ['ASC Pikine', 'Thiaroye'], plateau: ['ASC Plateau', 'Médina'], corniche: ['ASC Corniche', 'Fann'], mermoz: ['ASC Mermoz', 'Ouakam'], almadies: ['ASC Ngor', 'Yoff'] };
interface FbBody { fb: Footballer; key: string; seen: number; st: number; foot: '' | '_L'; lastOwn: number; trapT: number; trapFoot: '' | '_L'; trapClip: string; trapLen: number; power: boolean; volley: boolean }
const CONTACT = new Map(CLIPS.map(c => [c.name, c.contact ?? 0.4])), CLIP_DUR = new Map(CLIPS.map(c => [c.name, c.dur]));
const hash01 = (n: number, k: number) => { let x = (n * 374761393 + k * 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
/** A pitch number's body: the three footballers spread over the squad (a keeper more often the big one). */
function bodyFor(sid: number, keeper: boolean): BodyId { const h = hash01(sid, 17); return keeper ? (h < 0.6 ? 'B' : 'A') : BODY_IDS[Math.floor(h * 3)]; }
/** The street's own clothes (Petit Camp): each shirt the team's colour, the rest whatever they came in. */
const STREET_SHORTS = [0x1c1c1f, 0x2b3a55, 0x5a5f66, 0xe8e4da, 0x1f3d2c, 0x3a2c22];
const STREET_SOCKS = [0xf4f2ea, 0x1c1c1f, 0x8a8f96, 0xf4f2ea, 0x1c1c1f];
function kitFor(sid: number, team: 0 | 1, keeper: boolean, grand: boolean): KitSpec {
  const pick = <T,>(L: readonly T[], k: number) => L[Math.floor(hash01(sid, k) * L.length)];
  if (grand) return keeper
    ? { shirt: KEEPER_COLORS[team], shorts: 0x1c1c1f, socks: KEEPER_COLORS[team], boots: pick(BOOTS, 5), number: 1 }
    : { shirt: TEAM_COLORS[team], shorts: SHORTS_COLORS[team], socks: SOCK_COLORS[team], boots: pick(BOOTS, 5), number: kitNumber(sid, false) };
  // the street: the shirt in the team's colour (a bib, an old replica: its shade varies), shorts and socks their own, few numbers
  const c = new THREE.Color(keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team]).offsetHSL(0, (hash01(sid, 6) - 0.5) * 0.12, (hash01(sid, 7) - 0.5) * 0.12).getHex();
  return { shirt: c, shorts: pick(STREET_SHORTS, 8), socks: pick(STREET_SOCKS, 9), boots: pick(BOOTS, 10), number: hash01(sid, 11) < 0.35 ? kitNumber(sid, keeper) : null };
}
interface Body { sid: number; h: Humanoid; key: string; mem: PoseMem; seen: number; p: CampViewPlayer | null; fn: (h: Humanoid) => void }

const BW = new THREE.Vector3(), AXIS = new THREE.Vector3(), QB = new THREE.Quaternion(), CF = new THREE.Vector3(), CL = new THREE.Vector3(), IP = new THREE.Vector3(), IQ = new THREE.Quaternion();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The controller's own blue, faded: mine — my ring and its facing notch, the pass line from me. The man it goes to stays white. */
const PAD_BLUE = 0x78bdf2;
/** An angle brought into −π…π. */
const wrapA = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
class GrandCamp implements GameModule {
  readonly name = 'grandCamp';
  private ctx!: GameCtx;
  private pitch: { x: number; z: number } | null = null; private hub: HubId | null = null;
  private group: THREE.Group | null = null;
  private ball: THREE.Mesh | null = null; private halo: THREE.Mesh | null = null; private blob: THREE.Mesh | null = null; private ring: THREE.Mesh | null = null; private mark: THREE.Mesh | null = null; private target: THREE.Mesh | null = null;
  private bodies = new Map<number, Body>();
  private view: CampView | null = null;
  /** The match being played here now, wherever it runs; the solo one. */
  private feed: CampFeed | null = null; private local: LocalCamp | null = null; private cast = new Map<number, FeedPlayer>();
  private live = false;
  private face = 0; private stickMag = 0; private act: { a: CampAction; p: number; to?: number } | null = null;
  /** The teammate my pass would go to now (the pass line's end; -1: none). */
  private passTo = -1; private guideAt = -9; private guideA = 0;
  /** A set piece's flight drawn as a few dots in the air (a throw-in's arc, a corner's cross), and how visible it is now. */
  private arc: THREE.Points | null = null; private arcA = 0;
  /** ✕ or ○ held for a pass's weight (semi-assisted, manual): since how long (s; −1 nothing held), which. */
  private passHold = -1; private passKind: 'pass' | 'lob' = 'pass'; private passBy = new Set<string>();
  private line: THREE.Mesh | null = null; private arrow: THREE.Mesh | null = null;
  private hold = -1; private holdBy = new Set<string>();
  private glide = { tx: NaN, tz: NaN, tf: 0, t0: 0, x: 0, z: 0, f: 0, sid: -1 };
  private team: 0 | 1 | null = null;
  /** SPRINT and GARDIEN held (by what), when SPRINT went down, the team that last had the ball. */
  private sprintBy = new Set<string>(); private keeperBy = new Set<string>(); private clock = 0; private lastTeam: -1 | 0 | 1 = -1;
  private pad: HTMLElement | null = null; private padShown = false; private padKey = '';
  private offEvent: (() => void) | null = null; private boundFeed: CampFeed | null = null;
  private wasPlay = false; private resultShown: string | null = null; private awayT = 0; private unreadyAsked = false; private overAt = 0; private localOverT = 0;
  private cam = { x: 0, z: 0, d: 18, ok: false, shake: 0, close: false, cx: 0, cy: 8, cz: 0, lx: 0, lz: 0, pro: false, pen: false };
  /** The notch on my ring that shows which way my body faces (turned smoothly to it). */
  private dirTip: THREE.Mesh | null = null; private tipYaw = 0;
  /** The checks' slow motion (debug only: 1 is the match's own pace). */
  private slowK = 1;
  /** After a goal: whose celebration the camera goes close to, until when (the module's clock, s). */
  private goalCam: { who: number; team: 0 | 1; until: number } | null = null;
  private near0 = -1;
  /** What the commentator, the teammates and the touchline say (cues for the voice bank). */
  private talk = new CampCommentary();
  /** Grand Camp: the commentator's words shown (src/game/campCaptions.ts), the match's film (src/game/campStory.ts), a goal's held breath. */
  private caps = new Captions(); private capAt = -99; private capPrio = 0; private story = new MatchStory(); private slowT = 0;
  /** A line of the commentator's on the screen — one at a time: a new one waits its turn unless it matters more than the one being read. */
  private say(cue: string, vars: CaptionVars = {}, prio = 1): boolean {
    if (!this.live || this.demo || !this.hud || this.dims().street) return false;
    if (this.clock - this.capAt < 5 && prio <= this.capPrio) return false;
    const t = this.caps.pick(cue, vars); if (!t) return false;
    this.hud.caption(t); this.capAt = this.clock; this.capPrio = prio;
    return true;
  }
  /** The people round the pitch (src/game/campCrowd.ts): made the first time a match or the start screen needs them on this pitch. */
  private crowd: CampCrowd | null = null; private crowdAt = ''; private titleOn = false;
  /** Grand Camp's stadium (built for the format played, outside the city: STADIUM) and the district's own pitch, to come back to. */
  private stadium: Stadium | null = null; private stadiumFor = ''; private cityPitch: { x: number; z: number } | null = null;
  private sound = new CampSound();
  /** The match's own screen (scoreboard, banners, the goal card, the mini-map) and its dust and flashes. */
  private hud: CampHud | null = null; private fx: CampFx | null = null; private turnF = 0; private turnV = 0; private shotAt = 0;
  private lastBall = { vx: 0, vz: 0, vh: 0 };
  /** The goal nets (football.ts draws them): their rest shape, and the bulge of a ball in one (where, how deep, since when). */
  private net: { mesh: THREE.Mesh; rest: Float32Array; x: number; y: number; z: number; t: number } | null = null;
  private pads: Record<PadKey, boolean> = { x: false, sq: false, ci: false, tr: false, sprint: false, skill: false, switch: false, doff: false };
  /** Petit Camp's Style as the events told it: each side's points, its DOFF meter, until when its DOFF burns (ms, this device's clock). */
  private sty = { style: [0, 0] as [number, number], meter: [0, 0] as [number, number], burn: [0, 0] as [number, number] };
  private emberT = 0; private doffKey = ''; private frappeAt = -9; private mySkillAt = -9e9;
  private skillTouch: { id: number; x: number; y: number; sid: number | null } | null = null;
  private pendingDoff = false;
  private doffFeedbackAt = -Infinity;
  private requestDoff() {
    if (!this.live || !this.dims().street) return;
    const t = this.myTeam(), v = this.view;
    if (t === null || !v) return;
    if (this.doffReady() && v.phase === 'play' && v.ownTeam !== 1 - t) { this.pendingDoff = true; return; }
    const now = performance.now();
    if (now - this.doffFeedbackAt < 1100) return;
    this.doffFeedbackAt = now;
    this.hud?.banner(this.sty.burn[t] > now ? 'DOFF actif' : !this.doffReady() ? `DOFF · ${Math.floor(this.sty.meter[t] * 100)} %` : 'Récupère le ballon', 'good');
  }
  private doffReady() { const t = this.myTeam(); return t !== null && !!this.dims().street && this.sty.meter[t] >= 1 && this.sty.burn[t] < performance.now(); }
  private containBy = new Set<string>();
  /** Grand Camp's shootout as the events tell it: each side's kicks, whose kick now (its taker), whether it is struck, how the last one went. */
  private pen: { kicks: [boolean[], boolean[]]; team: 0 | 1; who: number; shot: boolean; res: string | null } | null = null;
  /** The stick on the ground (world x, z; length ≤ 1): it aims a penalty. */
  private stickW = { x: 0, z: 0 };
  /** My move just made, waiting to be named on screen (its Style, if any, names it). */
  private skPend: { d: string } | null = null;
  /** How many moves I have made on this device (GESTE is taught until a few have been made), and the controller's / keyboard's word said once. */
  private gestes = (() => { try { return Number(localStorage.getItem('dakarrek.camp.gestes') ?? '0') || 0; } catch { return 9; } })();
  private gesteSaid = false; private gesteKey = '';
  /** When the ball was last at my feet (the match's clock, s): a button pressed a beat after is still an attacking one. */
  private myBallAt = -9;
  private aim: THREE.Mesh | null = null; private aimA = 0;
  private pitchT: Target | null = null;
  /** The solo match's settings, and the passing settings (every match): the pass line shown; the help with a pass — 0 assisted (the teammate the
   *  line shows, every time), 1 semi-assisted (only a teammate the stick points at, the button held for the weight), 2 manual (along the stick, as
   *  hard as it was held). Whatever is chosen, the man a pass runs to is helped to it. */
  private prefs = { level: 1 as 0 | 1 | 2, side: 5 as 3 | 5, guide: true, assist: 0 as 0 | 1 | 2, arch: 'striker' as Archetype, format: 'petit5' as CampFormat, formation: '', moment: '' as Moment | '', mode: 'first5' as 'first5' | 'timed' | 'practice', walls: true, keepers: false as boolean, hints: true, tactic: 'possession' as Tactic };   // (Petit Camp has no keepers: `keepers` stays false)
  /** Checks: what this device sent and saw. */
  private log = { sent: { pass: 0, through: 0, lob: 0, dribble: 0, shot: 0, switch: 0, tackle: 0, slide: 0 } as Record<CampAction, number>, taps: { x: 0, sq: 0, ci: 0, tr: 0, sprint: 0, skill: 0, switch: 0 } as Record<PadKey, number>, switches: 0, moments: [] as string[], made: 0, kicks: 0, gaps: [] as number[], lastGoal: null as string | null, results: 0, solo: 0 };

  init(ctx: GameCtx) {
    // the standalone game: the footballers loaded at once (the start screen's match uses them); in the city, at the first match
    try { if (import.meta.env?.VITE_CAMP_STANDALONE === '1') void loadFootballers(ctx.quality() === 'high'); } catch { /* tests */ }
    this.ctx = ctx;
    try {
      const p = JSON.parse(localStorage.getItem(PREF) ?? 'null') as { level?: number; side?: number; guide?: boolean; assist?: number; arch?: string; format?: string; moment?: string; formation?: string; mode?: string; walls?: boolean; keepers?: boolean; hints?: boolean; tactic?: string } | null;
      if (p) { if (p.level === 0 || p.level === 1 || p.level === 2) this.prefs.level = p.level; if (p.side === 3 || p.side === 5) this.prefs.side = p.side; if (typeof p.guide === 'boolean') this.prefs.guide = p.guide; if (p.moment === 'aprem' || p.moment === 'coucher' || p.moment === 'nocturne') this.prefs.moment = p.moment; if (p.assist === 0 || p.assist === 1 || p.assist === 2) this.prefs.assist = p.assist; if (isArchetype(p.arch)) this.prefs.arch = p.arch; if (isCampFormat(p.format)) this.prefs.format = p.format; if (typeof p.formation === 'string') this.prefs.formation = p.formation; if (p.mode === 'first5' || p.mode === 'timed' || p.mode === 'practice') this.prefs.mode = p.mode; if (typeof p.walls === 'boolean') this.prefs.walls = p.walls; if (typeof p.hints === 'boolean') this.prefs.hints = p.hints; if (isTactic(p.tactic)) this.prefs.tactic = p.tactic; }
    } catch { /* defaults */ }
    campHooks.atPitch = () => this.atPitch(NEAR_M);
    campHooks.goToPitch = () => { const hub = campSession.client?.state.lobby?.terms.hub ?? this.hub ?? 'corniche'; onlineHooks.goToPlace?.({ id: PITCH_ID, hub, name: `Terrain de foot · ${placeName(hub)}`, icon: '⚽' }); };
    campHooks.playNow = () => {};
    campHooks.hub = () => this.hub;
    // while the match is played, the action button is the pad's: no other target takes it; at the pitch, « Grand Camp » offers a match
    ctx.interactions.add({ name: 'grandCamp', collect: (space, x, z, out) => this.focus(space, x, z, out), exclusive: () => this.live });
    this.makePad();
    if (typeof addEventListener === 'function') {
      const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && !!e.target.closest('input,textarea,select,[contenteditable="true"]');
      // E/J ✕ · F/K □ · G/L ○ · R/I △ · Shift sprint · C geste · Q changer (J K L I: the diamond under the right hand)
      const KEYS: Record<string, PadKey> = { KeyE: 'x', KeyJ: 'x', KeyF: 'sq', KeyK: 'sq', KeyG: 'ci', KeyL: 'ci', KeyR: 'tr', KeyI: 'tr', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'skill', KeyQ: 'switch', KeyV: 'doff' };
      addEventListener('keydown', e => { if (this.intro && !e.repeat && !typing(e)) { this.skipIntro(); return; } if ((e.code === 'Escape' || e.code === 'KeyP') && this.live && !this.demo && !e.repeat && !typing(e)) { this.pause(); return; } const k = KEYS[e.code]; if (!k || !this.live || e.repeat || typing(e)) return; this.down(k, 'key'); });
      addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) this.up(k, 'key'); });
      addEventListener('blur', () => this.letGo());
    }
  }

  hubLoaded(ctx: GameCtx, hub: HubWorld) {
    this.ctx = ctx;
    this.dropBodies(); this.freeBall();
    this.crowd?.dispose(); this.crowd = null; this.crowdAt = '';
    if (this.local && this.local.hub !== hub.id) this.endSolo();
    const sp = hubLayout(hub.id).specials.find(s => s.kind === 'pitch');
    this.pitch = sp ? { x: sp.x, z: sp.z } : null; this.cityPitch = this.pitch; this.hub = hub.id;
    this.stadium?.dispose(); this.stadium = null; this.stadiumFor = '';
    this.group = null; this.view = null; this.net = null;
    if (!sp) return;
    const g = new THREE.Group(); g.name = 'grand_camp';
    g.userData.lodPrio = 0.45;
    this.ball = ballMesh(ctx.quality() !== 'low'); this.ball.name = 'grand_camp_ball'; this.ball.visible = false; this.ball.userData.noLod = true;
    this.ball.scale.setScalar(BALL_SCALE);                                           // read from the match's camera: a little larger than life
    const flat = (r0: number, r1: number, color: number, opacity: number) => {
      const m = new THREE.Mesh(r0 > 0 ? new THREE.RingGeometry(r0, r1, 28) : new THREE.CircleGeometry(r1, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.noLod = true; m.renderOrder = 2;
      return m;
    };
    this.blob = flat(0, 0.2, 0x000000, 0.32); this.ring = flat(0.52, 0.72, PAD_BLUE, 0.95); this.target = flat(0.45, 0.53, 0xffffff, 0.45); this.halo = flat(0.38, 0.52, 0xfff6c4, 0.8); this.thru = flat(0.5, 0.74, 0xffd24a, 0.9);
    { const m = this.ball.material as THREE.MeshLambertMaterial; if (m.emissive) m.emissive.setHex(0x4a4a4a); }   // read at night too
    // the way my body faces: a small notch on the ring's outer edge, in the ring's own white — part of the ring, not a floating arrow
    {
      const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute([-0.2, 0, 0.68, 0.2, 0, 0.68, 0, 0, 1.04], 3));
      this.dirTip = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: PAD_BLUE, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
      this.dirTip.visible = false; this.dirTip.userData.noLod = true; this.dirTip.renderOrder = 2;
    }
    this.mark = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.mark.rotation.x = Math.PI; this.mark.visible = false; this.mark.userData.noLod = true;
    // the pass line: a dashed ribbon on the ground from my feet to the teammate a pass would go to, an arrowhead at his end
    {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8; const c2 = cv.getContext('2d');
      if (c2) { c2.fillStyle = 'rgba(255,255,255,1)'; c2.fillRect(0, 0, 38, 8); }
      const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
      this.line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: PAD_BLUE, transparent: true, opacity: 0, depthWrite: false }));
      const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute([-0.18, 0, -0.16, 0.18, 0, -0.16, 0, 0, 0.18], 3));
      this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: PAD_BLUE, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      for (const m of [this.line, this.arrow]) { m.visible = false; m.userData.noLod = true; m.renderOrder = 3; }
      const ap = new THREE.BufferGeometry(); ap.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(ARC_N * 3), 3));
      this.arc = new THREE.Points(ap, new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, transparent: true, opacity: 0, depthWrite: false }));
      this.arc.visible = false; this.arc.userData.noLod = true; this.arc.renderOrder = 3; this.arc.frustumCulled = false;
    }
    g.add(this.ball, this.blob, this.halo, this.ring, this.dirTip!, this.target, this.mark, this.line!, this.arrow!, this.arc!, this.thru!);
    ctx.extra.add(g);
    this.group = g;
    this.fx = new CampFx(g, ctx.quality() === 'low' ? 'low' : ctx.quality() === 'high' ? 'high' : 'medium');
  }

  // ------------------------------------------------------------------ where the player is
  private edgeDist(x: number, z: number) { const p = this.pitch!, D = this.dims(); return Math.hypot(Math.max(0, Math.abs(x - p.x) - D.ex), Math.max(0, Math.abs(z - p.z) - D.ez)); }
  /** The pitch played on now (the street's when no match: the district's own). */
  private dims(): PitchDims { return this.feed?.pitch() ?? this.local?.pitch() ?? PITCH; }
  /** The time of day played at: the one chosen, else the ground's best hour (floodlights downtown and at Mermoz, the sun going down over the ocean). */
  hourOfPlay(): Moment { return this.prefs.moment || BEST_MOMENT[this.hub ?? 'pikine']; }
  /** The match's own light (src/minigames/showLight.ts), whatever the city's hour: on its ground only. */
  private light(format: CampFormat | null) {
    if (!format) { showLight.clear('camp'); return; }
    const grand = FORMATS[format].experience === 'grand', at = grand ? STADIUM : COURT;
    showLight.set('camp', LOOKS[this.hourOfPlay()], { focus: LIGHT_AT.set(at.x, 0, at.z), radius: grand ? 62 : 30 });
  }
  /** Grand Camp's ground for a format: built (once per format) at STADIUM, the match's centre moved there; Petit Camp: the district's pitch. */
  private venue(ctx: GameCtx, format: CampFormat) {
    const F = FORMATS[format];
    this.light(format);
    if (F.experience === 'grand') {
      this.buildVenue(ctx, format);
      this.pitch = { x: STADIUM.x, z: STADIUM.z };
      ctx.player.place(STADIUM.x - 4, STADIUM.z + F.pitch.ez + 2, Math.PI);
    } else if (!ctx.scene || typeof document === 'undefined') this.backHome();      // (no picture — the checks: the district's own ground)
    else {
      if (this.stadium) this.stadium.group.visible = false;
      this.showCourt(ctx, format);
      this.pitch = { x: COURT.x, z: COURT.z };
      ctx.player.place(COURT.x - 4, COURT.z + F.pitch.ez + 6, Math.PI);
    }
  }
  /** Petit Camp's court of the district (src/game/campCourt.ts), built once per format and district at COURT — its own place, nothing of the
   *  city's big pitch in it. */
  private court: Court | null = null; private courtFor = '';
  private showCourt(ctx: GameCtx, format: CampFormat | null) {
    if (!ctx.scene || typeof document === 'undefined') return;                     // (no picture: the checks)
    if (!format || !this.hub) { if (this.court) this.court.group.visible = false; return; }
    const key = `${format}:${this.hub}:${this.prefs.walls}:${this.prefs.keepers}`;
    if (!this.court || this.courtFor !== key) {
      this.court?.dispose();
      // (an open court is built as it is — its run-off, its lines — and, with « rebonds », boards are put round it)
      const CP = pitchFor(format, this.hub, { walls: this.prefs.walls, keepers: this.prefs.keepers }), open = !COURTS[this.hub]?.walls;
      this.court = buildCourt(this.hub, open ? { ...CP, walls: undefined, round: undefined } : CP, COURT.x, COURT.z, ctx.quality()); this.court.group.position.y = PITCH_GRASS;
      if (open && CP.walls) { const B = buildBoards(CP, BOARD_LOOK[this.hub]?.[0] ?? 0x8a6a45, BOARD_LOOK[this.hub]?.[1] ?? 0xe9e2d0), c0 = this.court; c0.group.add(B.group); const d0 = c0.dispose.bind(c0); c0.dispose = () => { B.dispose(); d0(); }; }
      this.courtFor = key; ctx.extra.add(this.court.group);
    }
    this.court.group.visible = true; this.court.night(this.hourOfPlay() === 'nocturne');
  }
  /** The district's stadium for a Grand Camp format (built once per format and district, shown). */
  private buildVenue(ctx: GameCtx, format: CampFormat) {
    const key = `${format}:${this.hub}`, F = FORMATS[format];
    if (!this.stadium || this.stadiumFor !== key) { this.stadium?.dispose(); this.stadium = buildStadium(F.pitch, STADIUM.x, STADIUM.z, ctx.quality(), STADIUMS[this.hub ?? 'pikine']); this.stadiumFor = key; ctx.extra.add(this.stadium.group); }
    this.stadium.group.visible = true; this.stadium.night(this.hourOfPlay() === 'nocturne');
    this.showCourt(ctx, null);
  }
  /** The start screen's ground for a format: Grand Camp's stadium of the district (built, shown), else the district's pitch; its centre and size. */
  titleVenue(format: CampFormat): { x: number; z: number; hx: number; hz: number; stadium: boolean } | null {
    const ctx = this.ctx, F = FORMATS[format];
    if (!ctx || !this.cityPitch) return null;
    this.light(format);
    if (F.experience === 'grand') { this.buildVenue(ctx, format); return { x: STADIUM.x, z: STADIUM.z, hx: F.pitch.hx, hz: F.pitch.hz, stadium: true }; }
    if (this.stadium) this.stadium.group.visible = false;
    this.showCourt(ctx, format);
    return { x: COURT.x, z: COURT.z, hx: F.pitch.hx, hz: F.pitch.hz, stadium: false };
  }
  /** The name of the ground a format is played on here. */
  venueName(format: CampFormat): string { return FORMATS[format].experience === 'grand' ? STADIUMS[this.hub ?? 'pikine'].name : COURTS[this.hub ?? 'pikine']?.name ?? `Terrain de ${placeName(this.hub)}`; }
  /** Back to the district's own pitch (the stadium hidden, kept for the next match). */
  private backHome() {
    this.light(null);
    const away = this.stadium?.group.visible || this.court?.group.visible;
    if (this.court) this.court.group.visible = false;
    if (away) { if (this.stadium) this.stadium.group.visible = false; if (this.cityPitch && this.ctx) this.ctx.player.place(this.cityPitch.x - 6, this.cityPitch.z + PITCH.ez + 2, Math.PI); }
    this.pitch = this.cityPitch;
  }
  /** Camp's start screen closed in the city: its ground and its light go. */
  leaveGround() { this.backHome(); }
  /** In the street of this district, within `m` metres of its pitch's grass (a server's match: the district it was organized in). */
  atPitch(m: number): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.pitch || ctx.space() !== 'street') return false;
    const hub = campSession.client?.state.lobby?.terms.hub;
    if (hub && campSession.mine && ctx.world()?.id !== hub) return false;
    return this.edgeDist(ctx.player.pos.x, ctx.player.pos.z) <= m;
  }
  get playing() { return this.live; }
  drawsTag(tag: string | undefined): boolean {
    const c = campSession.client;
    return this.live && this.feed?.kind === 'online' && !!tag && !!c && tag !== c.state.me && c.onPitch(tag);
  }

  /** At the pitch: « Grand Camp » — a solo match against the AI, or the phone's lobby for a match with friends. */
  private focus(space: string, x: number, z: number, out: Target[]) {
    // only on the pitch itself (its grass and run-off), and after anything else in reach: a bus stop or a stall beside the pitch keeps its own prompt
    if (this.live || !this.pitch || space !== 'street' || this.ctx.player.seated() || this.edgeDist(x, z) > 0.3) return;
    const t = this.pitchT ?? (this.pitchT = { id: 'grandcamp:pitch', name: 'Grand Camp', kind: 'spot', space: 'street', x: 0, y: 1.1, z: 0, radius: 3, bias: 2.5,
      affordances: () => [{ id: 'play', verb: 'use' as const, label: 'Jouer un match', icon: '⚽', detail: 'Camp · le foot du quartier', run: () => { if (!this.enter?.()) this.offer(); } }] });
    t.x = x; t.z = z; out.push(t);
  }
  /** The preview build: the match offered as soon as the player stands at the pitch. */
  previewOffer() { if (!this.live && this.pitch && this.ctx.mode() === 'play') this.offer(); }
  /** The standalone game's start screen (src/game/campTitle.ts): back to it after a match (null: the city's way — stay at the pitch). */
  home: (() => void) | null = null;
  /** The city's way in: Camp's own start screen (src/game/campTitle.ts `visit`), from any pitch; false when it cannot open (the sheet then). */
  enter: (() => boolean) | null = null;
  /** What a solo match won in the city: called once with its result, returns the lines to show (null: the standalone game, nothing to win). */
  prize: ((r: { won: boolean; draw: boolean; level: 0 | 1 | 2; goals: number; against: number; grand: boolean; practice: boolean }) => [string, string][]) | null = null;
  /** The solo match's settings and the passing settings, as the start screen shows and changes them (kept on the device). */
  soloPrefs() { return { ...this.prefs }; }
  setSoloPrefs(p: Partial<GrandCamp['prefs']>) {
    Object.assign(this.prefs, p);
    try { localStorage.setItem(PREF, JSON.stringify(this.prefs)); } catch { /* this session only */ }
  }
  /** The start screen's sound (src/game/campTitle.ts): the pitch's neighbourhood and its people murmuring (null: silence). */
  titleAmbience(hub: HubId | null) {
    if (hub) this.sound.surface(hub === 'mermoz' ? 'turf' : hub === 'plateau' ? 'concrete' : 'sand');
    this.sound.ambience(hub); this.sound.murmur(!!hub);
    this.titleOn = !!hub;
  }
  /** The people round the pitch: there during a match and behind the start screen, gone otherwise (their crowd is kept for the next time). */
  private people(ctx: GameCtx, dt: number, on: boolean) {
    const w = ctx.world();
    // (one crowd per place: the district's pitch, or the stadium of the format played — made again when the place changes)
    const at = this.stadium?.group.visible ? `stade:${this.stadiumFor}` : this.court?.group.visible ? `court:${this.courtFor}` : 'city';
    if (this.crowd && this.crowdAt !== at) { this.crowd.dispose(); this.crowd = null; }
    if (on && !this.crowd && this.pitch && this.hub && w && w.id === this.hub) {
      const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, st = at.startsWith('stade') ? this.stadium : null, ct = at.startsWith('court');
      const D = this.dims(), rows = ct ? (COURT_ROWS[this.hub] ?? COURT_ROWS.pikine).map(([dz, y]) => ({ z: Math.sign(dz) * (D.hz + Math.abs(dz)), side: (dz > 0 ? 1 : -1) as 1 | -1, y: PITCH_GRASS + y })) : null;
      this.crowd = new CampCrowd({ hub: this.hub, cx: this.pitch.x, cz: this.pitch.z, colliders: st || ct ? [] : w.colliders, ground: 0.1, ...(st ? { dims: D, terraces: st.terraces, entrance: st.entrance } : rows ? { dims: D, terraces: rows, count: { low: 22, medium: 40, high: 60 }[ctx.quality()] } : {}) }, ctx.quality(), mobile);
      this.crowdAt = at;
      ctx.extra.add(this.crowd.group);
    }
    if (!this.crowd) return;
    this.crowd.group.visible = on;
    if (!on) return;
    const v = this.view, pt = this.pitch;
    this.crowd.tension(v && v.phase === 'play' ? clamp((Math.abs(v.ball.x) - 10) / 8, 0, 1) : v && v.phase === 'shootout' ? (this.pen && !this.pen.res ? 1 : 0.35) : 0);
    this.crowd.update(dt, ctx.camera, v && pt ? { x: pt.x + v.ball.x, z: pt.z + v.ball.z } : null);
  }
  /** A match of mine is being played (or its result shown). */
  get busy() { return (this.live || !!this.local) && !this.demo; }
  private offer() {
    const ctx = this.ctx, P = this.prefs, save = () => { try { localStorage.setItem(PREF, JSON.stringify(P)); } catch { /* this session only */ } };
    const done = () => { ctx.hud.closeModal(); ctx.setMode('play'); };
    const items: MenuItem[] = [
      { icon: '⚽', label: 'Match solo', detail: `${FORMATS[P.format].experience === 'grand' ? 'Grand Camp' : 'Petit Camp'} · ${FORMATS[P.format].label} avec l’IA · niveau ${LEVELS[P.level]}`, onPick: () => { done(); this.wide(); this.startSolo(); } },
      { icon: '🎚️', label: `Niveau : ${LEVELS[P.level]}`, detail: 'Changer la force des adversaires', onPick: () => { P.level = ((P.level + 1) % 3) as 0 | 1 | 2; save(); this.offer(); } },
      { icon: '👥', label: `Format : ${FORMATS[P.format].experience === 'grand' ? 'Grand Camp' : 'Petit Camp'} ${FORMATS[P.format].label}`, detail: 'Petit Camp 3 c 3 · 5 c 5 au quartier — Grand Camp 7 c 7 · 11 c 11 au stade', onPick: () => { P.format = CAMP_FORMATS[(CAMP_FORMATS.indexOf(P.format) + 1) % CAMP_FORMATS.length]; if (P.format === 'petit3' || P.format === 'petit5') P.side = P.format === 'petit3' ? 3 : 5; save(); this.offer(); } },
      ...(FORMATS[P.format].formations.length ? [{ icon: '📋', label: `Système : ${FORMATS[P.format].formations.includes(P.formation) ? P.formation : FORMATS[P.format].formations[0]}`, detail: 'L’organisation de ton équipe', onPick: () => { const L = FORMATS[P.format].formations, i = L.indexOf(P.formation); P.formation = L[(i + 1) % L.length]; save(); this.offer(); } }] : []),
      { icon: '🧍', label: `Ton joueur : ${ARCH_TEXT[P.arch].name}`, detail: `${ARCH_TEXT[P.arch].plus} · ${ARCH_TEXT[P.arch].minus}`, onPick: () => { P.arch = ARCHETYPES[(ARCHETYPES.indexOf(P.arch) + 1) % ARCHETYPES.length]; save(); this.offer(); } },
      { icon: '➰', label: `Guide de passe : ${P.guide ? 'Oui' : 'Non'}`, detail: 'La ligne discrète vers le coéquipier visé', onPick: () => { P.guide = !P.guide; save(); this.offer(); } },
      { icon: '🎯', label: `Aide à la passe : ${ASSIST[P.assist]}`, detail: ASSIST_DETAIL[P.assist], onPick: () => { P.assist = ((P.assist + 1) % 3) as 0 | 1 | 2; save(); this.offer(); } },
    ];
    if (campSession.enabled) items.push({ icon: '📱', label: 'Jouer avec des amis', detail: 'Créer un match, rejoindre une équipe, inviter (téléphone)', onPick: () => { done(); phoneHooks.openPhone?.('grandcamp'); } });
    items.push({ icon: '👀', label: 'Pas maintenant', onPick: done });
    ctx.menu(`Grand Camp · ${placeName(this.hub)}`, 'Le foot du quartier : toi, tes coéquipiers, un ballon.', items);
  }
  /** A solo match on this pitch, now: me and the AI. */
  startSolo(o: Partial<{ level: 0 | 1 | 2; side: 3 | 5 | 7; seed: number; seconds: number; goals: number; arch: Archetype; format: CampFormat; formation: string; tactic: Tactic; rematch: boolean }> = {}): boolean {
    const ctx = this.ctx;
    if (!this.cityPitch || !this.hub || this.live || this.local || (campSession.mine && campSession.playing())) return false;
    const prof = campSession.profile();
    // the format: asked, else Petit Camp at the side count asked, else the saved one
    const format: CampFormat = o.format ?? (o.side === 3 ? 'petit3' : o.side === 5 ? 'petit5' : o.side === 7 ? 'grand7' : this.prefs.format), F = FORMATS[format];
    const formation = o.formation ?? (F.formations.includes(this.prefs.formation) ? this.prefs.formation : F.formations[0]);
    this.venue(ctx, format);
    this.local = new LocalCamp({ hub: this.hub, teams: SOLO_TEAMS[this.hub] ?? ['Rouge', 'Jaune'], perSide: F.perSide, format, ...(formation ? { formation } : {}), ...(F.experience === 'grand' ? { surface: STADIUMS[this.hub].surface === 'sand' ? 'sand' as const : 'turf' as const } : {}), level: o.level ?? (F.experience === 'petit' && this.prefs.mode === 'practice' ? 0 : this.prefs.level), ...(F.experience === 'grand' ? { tactic: o.tactic ?? this.prefs.tactic } : {}), team: 0, arch: o.arch ?? this.prefs.arch, name: prof?.name ?? 'Toi', look: prof?.look ?? 0, app: prof?.app ?? null,
      ...(o.seed !== undefined ? { seed: o.seed } : {}), ...(F.experience === 'petit' ? { walls: this.prefs.walls, keepers: this.prefs.keepers } : {}),
      // Petit Camp: « Premier à 5 » (the street's way: no clock to speak of) or a timed match
      ...(o.seconds !== undefined ? { seconds: o.seconds } : F.experience === 'petit' ? { seconds: this.prefs.mode === 'timed' ? 240 : 900 } : {}),
      ...(o.goals !== undefined ? { goals: o.goals } : F.experience === 'petit' ? { goals: this.prefs.mode === 'first5' ? 5 : 99 } : {}) });
    this.localOverT = 0; this.log.solo++; this.story.reset(); this.headline = ''; this.capAt = -99; this.slowT = 0;
    // (Grand Camp: the teams come out first — the whole entrance, or a rematch's short one)
    this.endIntro(false); if (F.experience === 'grand') this.introWant = o.rematch ? 'short' : 'full';
    if (ctx.player.seated()) ctx.player.standUp(true);
    return true;
  }
  private endSolo() { this.oppTac = undefined; this.local = null; this.localOverT = 0; this.demo = false; this.backHome(); }
  /** A demo match behind the start screen and the camera's settings: the real engine, every body played by the AI (mine dropped to it), no screen of its own. */
  private demo = false; private demoFmt: CampFormat | null = null;
  startDemo(format: CampFormat): boolean {
    if (this.local && !this.demo) return false;
    if (this.demo && this.demoFmt === format && this.local && !this.local.over) return true;
    if (this.demo) this.stopDemo();
    const F = FORMATS[format];
    if (!this.cityPitch || !this.hub || this.live || (campSession.mine && campSession.playing())) return false;
    const formation = F.formations.includes(this.prefs.formation) ? this.prefs.formation : F.formations[0];
    this.venue(this.ctx, format);
    this.local = new LocalCamp({ hub: this.hub, teams: SOLO_TEAMS[this.hub] ?? ['Rouge', 'Jaune'], perSide: F.perSide, format, ...(formation ? { formation } : {}), ...(F.experience === 'grand' ? { surface: STADIUMS[this.hub].surface === 'sand' ? 'sand' as const : 'turf' as const } : {}), level: 2, team: 0, arch: this.prefs.arch, name: 'Démo', look: 0 });
    this.local.match.drop(1);
    this.demo = true; this.demoFmt = format; this.localOverT = 0;
    return true;
  }
  /** The demo match stopped (the start screen gives way to a real match, or a format changes). */
  stopDemo() {
    if (!this.demo) return;
    this.demo = false; this.demoFmt = null; this.local = null; this.localOverT = 0; this.goalCam = null; this.oppTac = undefined;
    if (this.live) { this.stop(this.ctx); this.live = false; this.feed = null; this.dropBodies(); }   // (at once: a real match can start in the same frame)
  }
  get demoOn() { return this.demo; }
  /** The demo match as the start screen films it: the pitch's centre in the world and the match drawn (pitch space). */
  demoShot(): { x: number; z: number; v: CampView } | null { return this.demo && this.live && this.view && this.pitch ? { x: this.pitch.x, z: this.pitch.z, v: this.view } : null; }
  /** The camera settings of the experience being played (or the demo's): Petit Camp and Grand Camp keep theirs. */
  experience(): CampExperience { return this.dims().hx > PITCH.hx + 1 ? 'grand' : 'petit'; }
  /** The settings panel changed a value: the next frame films with it (nothing to rebuild). */
  camChanged() { this.cam.ok = false; }

  // ------------------------------------------------------------------ the frame
  update(ctx: GameCtx, dt: number) {
    this.clock += dt; this.hud?.tick();                                         // (the screen's timers run on the game's time: a paused game pauses them)
    const c = campSession.enabled ? campSession.client : null;
    const l = c?.state.lobby ?? null, mine = !!c && !!campSession.mine && c.state.match === campSession.mine;
    const here = !!this.pitch && ctx.space() === 'street' && ctx.mode() !== 'scene';
    const online = mine && campSession.playing() && here && ctx.world()?.id === (l?.terms.hub ?? this.hub);
    const solo = !!this.local && here && ctx.world()?.id === this.local.hub;
    if (solo) this.readOpp(ctx);
    if (this.local && !solo && ctx.world() && ctx.world()!.id !== this.local.hub) this.endSolo();
    const playing = online || solo;
    // the feed: the server's match first (a solo match gives way to it)
    if (online && this.feed?.kind !== 'online') { if (this.local) this.endSolo(); this.feed = new OnlineFeed(c!); }
    else if (!online && solo && this.feed !== this.local) this.feed = this.local;
    else if (!playing) this.feed = null;
    if (this.feed !== this.boundFeed) { this.sty = { style: [0, 0], meter: [0, 0], burn: [0, 0] }; this.doffKey = ''; this.skillTouch = null; this.pendingDoff = false; this.boundFeed = this.feed; this.offEvent?.(); this.offEvent = this.feed ? this.feed.onEvent(e => this.onEvent(e)) : null; this.cast.clear(); }
    if (playing && !this.live) this.kickoff(ctx);
    if (!playing && this.live) this.stop(ctx);
    this.live = playing;
    football.book(playing ? this.ballFn : null);
    if (mine && l) this.lobbyCare(ctx, l, dt);
    this.result(ctx);
    this.showPad(playing && !this.demo && !this.intro && !this.introWant);
    this.drawBand(playing && !this.demo, l);
    this.sound.murmur(playing);
    this.people(ctx, dt, here && (playing || this.titleOn));
    if (!playing || !this.feed) { if (this.bodies.size || this.fbs.size) this.dropBodies(); this.hideMarks(); this.fx?.update(dt); return; }
    if (this.local && this.feed === this.local) {
      // Practice only: refill after activation ends, so the player can learn DOFF without grinding Style.
      if (!this.demo && this.local.match.sim.street && this.prefs.mode === 'practice' && !this.local.match.sim.doffOn(0)) {
        this.local.match.sim.doff[0].m = 1; this.sty.meter[0] = 1;
      }
      if (this.intro || this.introWant) { /* the teams are coming out: the match waits for them */ }
      else if (ctx.mode() === 'play' || this.local.over || this.demo) { this.slowT = Math.max(0, this.slowT - dt); this.local.step(dt * this.slowK * (this.slowT > 0 ? 0.4 : 1)); }          // (a menu, the phone: the solo match waits)
      if (this.demo && this.local.over) { const f = this.demoFmt; this.stopDemo(); if (f) this.startDemo(f); return; }
      if (this.local.over) { this.localOverT += dt; if (this.localOverT > 3.2 && ctx.mode() === 'play') this.soloResult(); }
    }
    this.gamepad();
    const v = this.feed.view();
    this.view = v;
    if (!v) return;
    if (!this.cast.size || this.cast.size !== this.feed.cast().length) { this.cast.clear(); for (const p of this.feed.cast()) this.cast.set(p.sid, p); }
    if (this.hold >= 0) { this.hold += dt; if (this.hold >= SHOT_FULL) this.fireShot(); }               // (held to the full: struck at once, no wait for the release)
    if (this.passHold >= 0) { this.passHold += dt; if (this.passKind === 'lob' && this.keeperHas() && this.passHold >= 0.55) { this.passBy.clear(); this.passHold = -1; this.pass('lob', 1); } }
    if (v.ownTeam !== -1) this.lastTeam = v.ownTeam;
    if (v.own >= 0 && v.own === this.feed.me()) this.myBallAt = this.clock;
    if (this.introWant) this.beginIntro(v);
    if (this.intro) this.introTick(dt, v);
    this.drawBodies(this.intro ? this.introView(v) : v, dt);
    this.drawBall(v, dt);
    if (this.demo || this.intro) { for (const m of [this.halo, this.ring, this.dirTip, this.mark, this.target, this.line, this.arrow, this.arc]) if (m) m.visible = false; this.passTo = -1; if (v.me) { this.glide.x = v.me.x; this.glide.z = v.me.z; } } else this.drawMarks(v, dt);
    this.taps(v);
    this.netSwing(dt);
    this.drawExtras(v, dt);
  }

  /** Steers the body I have now: the stick, the buttons held and an action to the match; the body where the match has it. */
  pilot(_ctx: GameCtx, _dt: number, move: { x: number; z: number }) {
    const feed = this.feed;
    if (!this.live || !this.pitch || !feed) return null;
    this.stickMag = Math.hypot(move.x, move.z); this.stickW.x = move.x; this.stickW.z = move.z;
    if (this.stickMag > 0.12) this.face = Math.atan2(move.x, move.z);
    this.autoSprint(move, _dt);
    // DOFF has priority for one frame, without overwriting a queued pass, shot or skill.
    const a = this.pendingDoff ? { a: 'doff' as CampAction, p: 0.5, to: undefined } : this.act;
    if (this.pendingDoff) this.pendingDoff = false; else this.act = null;
    feed.input(move.x, move.z, this.face, a?.a, a?.p, this.holdBits(), a?.to);
    if (a) this.log.sent[a.a] = (this.log.sent[a.a] ?? 0) + 1;
    const p = feed.kind === 'local' ? this.view?.me ?? feed.body() : feed.body();
    if (!p) return null;
    const g = this.glide, sid = feed.me() ?? -1, now = performance.now();
    const swapped = sid !== g.sid;
    if (swapped) { if (g.sid >= 0) this.log.switches++; g.sid = sid; }
    if (feed.kind === 'local') { g.x = p.x; g.z = p.z; g.f = p.f; g.tx = p.x; return { x: this.pitch.x + p.x, z: this.pitch.z + p.z, facing: p.f, speed: Math.hypot(p.vx, p.vz) }; }
    // eased onto the predicted body every frame (it moves at every snapshot and every stick sent: never waited for)
    const far = swapped || !Number.isFinite(g.tx) || Math.hypot(p.x - g.x, p.z - g.z) > 3;
    const k = far ? 1 : 1 - Math.exp(-Math.min(0.1, Math.max(0.001, (now - g.t0) / 1000)) / GLIDE);
    g.tx = p.x; g.tz = p.z; g.tf = p.f; g.t0 = now;
    g.x += (p.x - g.x) * k; g.z += (p.z - g.z) * k; g.f += wrapPi(p.f - g.f) * k;
    return { x: this.pitch.x + g.x, z: this.pitch.z + g.z, facing: g.f, speed: Math.hypot(p.vx, p.vz) };
  }

  /**
   * The match's camera: on one touchline, close and fairly low (the players large, as a street-football game shows them), always looking across
   * the pitch so the stick's « right » is always the same goal. It follows the ball a little ahead of where it goes, keeps the body I steer in the
   * picture, slides toward the goal when a team attacks it, and draws back a little when the play spreads out (a long ball); never abruptly.
   * After a goal it goes down close to the scorer for the celebration, then cuts back. Nothing on its own touchline hides the pitch (near plane).
   */
  camera(ctx: GameCtx, dt: number): boolean {
    if (this.intro && this.live && this.view && this.pitch) return this.introCam(ctx, dt);
    return this.matchCam(ctx, dt);
  }
  private matchCam(ctx: GameCtx, dt: number): boolean {
    const v = this.view, pt = this.pitch;
    if (!this.live || !v || !pt) { this.cam.ok = false; return false; }
    const D = this.dims(), portrait = innerHeight > innerWidth;
    // the player's camera (src/game/campCamera.ts): the preset fitted to this ground's size, their height and zoom
    const CP = loadCam(this.experience()), T = camRig(CP, D.hx, portrait);
    const side = this.camSide(), cam = this.cam, b = v.ball;
    cam.shake = Math.max(0, cam.shake - dt);
    const sh = CP.fx && cam.shake > 0 ? Math.sin(cam.shake * 60) * 0.1 * cam.shake : 0;
    // a goal: close on the scorer while the match celebrates (skippable)
    const g = this.goalCam, scorer = g && v.phase === 'goal' && this.clock < g.until ? v.players.find(q => q.sid === g.who) : null;
    if (scorer) {
      const d = this.dirOf(g!.team), k = 1 - Math.exp(-dt * 4);
      const tx = scorer.x - d * 2.2, tz = scorer.z + side * 4.6;
      cam.cx += (tx - cam.cx) * k; cam.cz += (tz - cam.cz) * k; cam.cy += (2.0 - cam.cy) * k;
      CF.set(pt.x + cam.cx, PITCH_GRASS + cam.cy + sh, pt.z + cam.cz);
      CL.set(pt.x + scorer.x, PITCH_GRASS + 1.15, pt.z + scorer.z);
      this.lens(ctx, 46, 0.3);
      ctx.camera.position.copy(CF); ctx.camera.lookAt(CL);
      ctx.follow.yaw = side > 0 ? Math.PI : 0;
      cam.close = true;
      return true;
    }
    if (v.phase === 'shootout') return this.penCam(ctx, dt, v, D, sh);
    cam.pen = false;
    if (CP.preset === 'pro' || CP.preset === 'street') return this.proCam(ctx, dt, v, D, T, CP, side, sh);
    cam.pro = false;
    // where to look: the ball, a little ahead of a pass; pulled toward my body; toward the goal a team is attacking
    const sp = Math.hypot(b.vx, b.vz), lead = Math.min(0.5, 3.5 / Math.max(sp, 1));
    let fx = b.x + b.vx * lead, fz = b.z + b.vz * lead;
    if (v.me) { const dx = this.glide.x - fx, dz = this.glide.z - fz; fx += clamp(dx * 0.3, -4, 4); fz += clamp(dz * 0.25, -3, 3); }
    // the ball at my feet: the teammate the pass line points at is brought into the picture too
    const pass = this.passTo >= 0 ? v.players.find(q => q.sid === this.passTo) : null;
    if (pass) { fx += clamp((pass.x - fx) * 0.35, -6, 6); fz += clamp((pass.z - fz) * 0.45, -6, 6); }
    const att = v.ownTeam !== -1 ? v.ownTeam : this.lastTeam;
    if (att === 0 || att === 1) { const d = this.dirOf(att), deep = b.x * d - 5; if (deep > 0) fx += d * Math.min(4.5, deep * 0.45); }
    const edge = T.edge;
    fx = clamp(fx, -D.hx + edge, D.hx - edge); fz = clamp(fz, -D.hz + 3, D.hz - (pass ? 1 : 3));
    // how far: the base distance, more as my body and the ball part, more for a ball in flight, less at a restart
    const spread = v.me ? Math.hypot(this.glide.x - b.x, this.glide.z - b.z) : 0;
    let dist = T.dist + (CP.fx ? clamp((spread - 9) * 0.3, 0, 5) + (b.h > 1.5 ? 2 : 0) : 0) + (v.phase === 'half' || v.phase === 'over' ? 8 : 0) - (v.phase === 'restart' ? 2 : 0);
    const cut = !cam.ok || cam.close || Math.hypot(fx - cam.x, fz - cam.z) > 22;
    const k = cut ? 1 : 1 - Math.exp(-dt * 2.6), kd = cut ? 1 : 1 - Math.exp(-dt * 1.2);
    cam.x += (fx - cam.x) * k; cam.z += (fz - cam.z) * k; cam.d += (dist - cam.d) * kd; cam.ok = true; cam.close = false;
    dist = cam.d;
    const el = T.el * Math.PI / 180, hor = Math.cos(el) * dist, up = Math.sin(el) * dist;
    // the camera stays on its touchline's side of the play: it slides across with it, less than it does
    const camZ = cam.z * T.follow + side * hor;
    CF.set(pt.x + cam.x, PITCH_GRASS + up + sh, pt.z + camZ);
    CL.set(pt.x + cam.x, PITCH_GRASS + 0.5, pt.z + cam.z * T.follow + (cam.z - cam.z * T.follow));
    cam.cx = cam.x; cam.cz = camZ; cam.cy = up;
    // nothing between the camera and the pitch: what stands on its touchline beyond the curb is not drawn
    const beyond = camZ * side - D.ez - (this.stadium?.group.visible || this.court?.group.visible ? 99 : 0);   // (the stadium's own people are not in the way: its terraces sit back)
    this.lens(ctx, T.fov, beyond > 0 ? Math.max(0.3, Math.hypot(beyond, up) * 0.82 - 1.2) : 0.3);
    ctx.camera.position.copy(CF); ctx.camera.lookAt(CL);
    ctx.follow.yaw = stickYaw(CP.preset, side, 1);
    return true;
  }
  /**
   * Penalties: low behind the spot and a little to one side, the goal filling the picture — the taker's run, the keeper's line, the net. The stick's
   * up is toward the goal (its right the picture's right): it aims the kick, and it chooses the keeper's side. When the ball is in, it eases in.
   */
  private penCam(ctx: GameCtx, dt: number, v: CampView, D: PitchDims, sh: number): boolean {
    const cam = this.cam, pt = this.pitch!, spot = D.hx - (D.hx > 40 ? 11 : 9), done = !!this.pen?.res;
    const tx = spot - (done ? 5.2 : 7.4), ty = done ? 1.9 : 2.35, tz = done ? 0.6 : 1.1;
    const k = !cam.ok || !cam.pen ? 1 : 1 - Math.exp(-dt * 2.2);
    cam.cx += (tx - cam.cx) * k; cam.cy += (ty - cam.cy) * k; cam.cz += (tz - cam.cz) * k; cam.ok = true; cam.close = true; cam.pen = true;
    CF.set(pt.x + cam.cx, PITCH_GRASS + cam.cy + sh, pt.z + cam.cz);
    CL.set(pt.x + D.hx + 0.5, PITCH_GRASS + 1.05, pt.z + (done ? clamp(v.ball.z * 0.3, -1.5, 1.5) : 0));
    this.lens(ctx, D.hx > 40 ? 38 : 42, 0.3);
    ctx.camera.position.copy(CF); ctx.camera.lookAt(CL);
    ctx.follow.yaw = Math.PI / 2;
    return true;
  }
  /**
   * « Pro »: behind the body I steer (none: the ball), looking down the pitch toward the goal my team attacks, a little toward the ball. It never
   * turns — it slides with the play, eased — so the picture never swings; the stick's up is toward that goal. Behind a goal line, what stands
   * between the camera and the pitch (the net, a board) is not drawn.
   */
  private proCam(ctx: GameCtx, dt: number, v: CampView, D: PitchDims, T: CamRig, CP: CamPrefs, side: 1 | -1, sh: number): boolean {
    const cam = this.cam, pt = this.pitch!, b = v.ball, team = this.myTeam() ?? (this.lastTeam === 1 ? 1 : 0), d = this.dirOf(team as 0 | 1);
    const street = CP.preset === 'street';
    let sx = v.me ? this.glide.x : b.x, sz = v.me ? this.glide.z : b.z;
    // « Rue »: the play is followed, not the body — the ball a little ahead of where it goes, drawn toward me and toward the goal under attack
    if (street) {
      const sp = Math.hypot(b.vx, b.vz), lead = Math.min(0.45, 3 / Math.max(sp, 1));
      sx = b.x + b.vx * lead; sz = b.z + b.vz * lead;
      if (v.me) { sx += clamp((this.glide.x - sx) * 0.35, -4, 4); sz += clamp((this.glide.z - sz) * 0.35, -3, 3); }
      const att = v.ownTeam !== -1 ? v.ownTeam : this.lastTeam;
      if (att === 0 || att === 1) sx += this.dirOf(att) * 1.5;
      sx = clamp(sx, -D.hx + 3, D.hx - 2); sz = clamp(sz, -D.hz + 1, D.hz - 1);
    }
    // the point looked at: ahead of me toward the goal, drawn toward the ball (a pass away: both in the picture)
    const lx = street ? sx + d * 2.5 : sx + d * 7 + clamp((b.x - sx) * 0.35, -6, 6), lz = street ? sz * 0.5 : sz * 0.9 + clamp((b.z - sz) * 0.4, -5, 5);
    const cut = !cam.ok || cam.close || !cam.pro || Math.hypot(sx - cam.x, sz - cam.z) > 18;
    const k = cut ? 1 : 1 - Math.exp(-dt * (street ? 2.6 : 3.2)), kl = cut ? 1 : 1 - Math.exp(-dt * 2.4);
    cam.x += (sx - cam.x) * k; cam.z += (sz - cam.z) * k; cam.lx += (lx - cam.lx) * kl; cam.lz += (lz - cam.lz) * kl;
    cam.ok = true; cam.close = false; cam.pro = true;
    // « Rue »: the camera draws in as the play nears the goal attacked and back out toward one's own; it slides across half as far as the
    // play does and turns the rest of the way to it (a slow pan: the ball stays near the middle of the picture, the court's shape stays readable)
    const prog = clamp((cam.x * d + D.hx) / (2 * D.hx), 0, 1), want = street ? T.dist * (1.14 - 0.3 * prog) + (CP.fx && b.h > 1.5 ? 1 : 0) : T.dist + (CP.fx && b.h > 1.5 ? 1.5 : 0);
    cam.d = cut ? want : cam.d + (want - cam.d) * (1 - Math.exp(-dt * 1.6));
    const el = T.el * Math.PI / 180, dist = cam.d, hor = Math.cos(el) * dist, up = Math.sin(el) * dist;
    const px = cam.x - d * hor, pz = street ? cam.lz : clamp(cam.z * 0.85, -D.hz, D.hz);
    CF.set(pt.x + px, PITCH_GRASS + up + sh, pt.z + pz);
    CL.set(pt.x + cam.lx, PITCH_GRASS + 0.9, pt.z + (street ? cam.z * 0.94 : cam.lz));
    cam.cx = px; cam.cz = pz; cam.cy = up;
    const behind = Math.abs(px) - D.hx;
    this.lens(ctx, T.fov, behind > 0 ? Math.max(0.3, behind + 0.4) : 0.3);
    ctx.camera.position.copy(CF); ctx.camera.lookAt(CL);
    ctx.follow.yaw = stickYaw('pro', side, d as 1 | -1);
    void street;
    return true;
  }
  private lens(ctx: GameCtx, fov: number, near: number) {
    if (this.near0 < 0) this.near0 = ctx.camera.near;
    if (ctx.camera.fov !== fov || Math.abs(ctx.camera.near - near) > 0.05) { ctx.camera.fov = fov; ctx.camera.near = near; ctx.camera.updateProjectionMatrix(); }
  }
  private dirOf(team: 0 | 1) { return team === 0 ? 1 : -1; }
  private camSide(): 1 | -1 { const s = (this.hub && CAM_SIDE[this.hub]) || 1; return this.myTeam() === 1 ? (-s as 1 | -1) : s; }
  private myTeam(): 0 | 1 | null { const me = this.feed?.me(); return me === null || me === undefined ? null : this.cast.get(me)?.team ?? this.team; }

  /** Kick-off (or back on the pitch after a reload): standing up, the walk handed to the match, the pad. */
  private kickoff(ctx: GameCtx) {
    if (ctx.player.seated()) ctx.player.standUp(true);
    const feed = this.feed!, me = feed.me(), mine = me !== null ? feed.cast().find(p => p.sid === me) : null;
    this.glide.tx = NaN; this.glide.sid = -1; this.letGo(); this.act = null; this.cam.ok = false; this.lastTeam = -1;
    this.team = mine?.team ?? null;
    // an online Grand Camp match: to the stadium (a solo one is already there: startSolo)
    if (feed.kind === 'online') { const f = campSession.client?.state.format; if (isCampFormat(f)) this.venue(ctx, f); }
    if (this.demo) { if (this.hub) this.sound.ambience(this.hub); return; }
    document.body.classList.add('camp-play'); document.body.classList.toggle('camp-solo', this.feed?.kind === 'local');
    if (this.hub) { this.sound.surface(this.hub === 'mermoz' ? 'turf' : this.hub === 'plateau' ? 'concrete' : 'sand'); this.sound.ambience(this.hub); }
    if (!this.wasPlay) {
      this.wasPlay = true;
      const team = mine ? feed.teams()[mine.team] : 'tiens', back = (feed.view()?.clock ?? 0) > 3;
      const hello = () => { if (!this.live) return; ctx.toast(back ? `⚽ De retour sur le terrain avec les ${team}` : `⚽ Coup d’envoi ! Tu joues avec les ${team}`); this.tips(ctx); };
      if (this.introWant || this.intro) this.introAfter.push(hello); else hello();
    }
  }
  private stop(ctx: GameCtx) {
    this.endIntro(false);
    document.body.classList.remove('camp-play', 'camp-solo');
    if (!this.local) this.backHome();   // (the city gets its big pitch back; the football game keeps the small one)
    this.sound.ambience(null);
    this.letGo(); this.act = null; this.cam.ok = false;
    this.hideMarks();
    { const f = fovFor(innerWidth, innerHeight); if (this.near0 > 0) { ctx.camera.near = this.near0; this.near0 = -1; } ctx.camera.fov = f; ctx.camera.updateProjectionMatrix(); }
    ctx.follow.snapBehind(ctx.player.facing());
  }
  private letGo() { this.skillTouch = null; this.pendingDoff = false; this.holdBy.clear(); this.hold = -1; this.passBy.clear(); this.passHold = -1; this.sprintBy.clear(); this.keeperBy.clear(); this.containBy.clear(); }
  /** A phone: the whole screen, on its side, where the browser allows it (asked at a tap; an iPhone's browser has no such thing). */
  private wide() {
    if (typeof document === 'undefined' || !document.body.classList.contains('touch')) return;
    try {
      const el = document.documentElement as HTMLElement & { requestFullscreen?: () => Promise<void> };
      const lock = () => { try { void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')?.catch(() => {}); } catch { /* not here */ } };
      if (!document.fullscreenElement && el.requestFullscreen) void el.requestFullscreen().then(lock, () => {}); else lock();
    } catch { /* not here */ }
  }
  /** The first matches: how it is played, in two lines (then never again on this device). */
  private tips(ctx: GameCtx) {
    let n = 0;
    try { n = Number(localStorage.getItem('dakarrek.camp.tips3') ?? '0') || 0; if (n >= 2) return; localStorage.setItem('dakarrek.camp.tips3', String(n + 1)); } catch { return; }
    const lines = ['Avec le ballon : ✕ passe · □ tir (maintiens pour la force) · ○ centre · △ profondeur', 'Sans le ballon : ✕ maintenu pour contenir · □ tacle · ○ tacle glissé · CHANGER de joueur'];
    lines.forEach((l, i) => setTimeout(() => { if (this.live) ctx.toast(l); }, 3500 + i * 6500));
  }
  private hideMarks() { for (const m of [this.ball, this.halo, this.blob, this.ring, this.dirTip, this.mark, this.target, this.line, this.arrow, this.arc, this.thru]) if (m) m.visible = false; this.passTo = -1; }
  /** « △ »: where the through ball was put, for a moment — a sand ring on the grass that the runner and the ball meet at. */
  private thru: THREE.Mesh | null = null; private thruAt: { x: number; z: number; t: number } | null = null;
  private drawThru() {
    const m = this.thru, pt = this.pitch, a = this.thruAt; if (!m || !pt) return;
    const age = a ? this.clock - a.t : 9; m.visible = !!a && age < 1.4;
    if (!m.visible || !a) return;
    const k = age < 0.18 ? age / 0.18 : 1;
    m.position.set(pt.x + a.x, PITCH_GRASS + 0.025, pt.z + a.z); m.scale.setScalar((0.6 + 0.4 * k) * (1 + 0.08 * Math.sin(age * 14)));
    (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * k * Math.min(1, (1.4 - age) / 0.4);
  }

  /** A solo match's end: the score, another one or not. */
  private soloResult() {
    const ctx = this.ctx, L = this.local; if (!L) return;
    const sc = L.match.score, won = L.match.winner === 0, draw = L.match.winner === null;
    const done = () => { ctx.hud.closeModal(); ctx.setMode('play'); };
    this.localOverT = -1e9; this.log.results++;
    // the shared result card (src/minigames/host.ts): cowries by the level won at, the goals as the record, what the neighbourhood pays
    if (typeof document !== 'undefined' && ctx.scene) {
      const me = L.o.team, G = sc[me], A = sc[1 - me], grand = FORMATS[L.o.format ?? 'petit5'].experience === 'grand', practice = !grand && this.prefs.mode === 'practice';
      const again = (up: boolean) => () => { if (up) this.setSoloPrefs({ level: Math.min(2, L.level + 1) as 1 | 2 }); this.endSolo(); this.stop(ctx); this.live = false; this.startSolo({ rematch: true }); };
      const rows: [string, string][] = [['Niveau', LEVELS[L.level]], ['Terrain', this.venueName(L.o.format ?? 'petit5')], ...(this.prize?.({ won, draw, level: L.level, goals: G, against: A, grand, practice }) ?? [])];
      miniGames.card('camp', { score: won ? [0.4, 0.7, 0.95][L.level] : draw ? 0.36 : 0.1, points: G, head: scoreText(['', ''], sc).trim() || `${G} – ${A}`, line: this.headline || (won ? 'Le quartier chante ton nom.' : draw ? 'Personne n’a voulu lâcher.' : 'La revanche est à toi quand tu veux.'), rows },
        [{ label: 'Quitter', run: () => { this.endSolo(); this.home?.(); } }, won && L.level < 2 ? { label: `En ${LEVELS[L.level + 1].toLowerCase()}`, run: again(true) } : { label: won ? 'Rejouer' : 'Revanche', run: again(false) }]);
      return;
    }
    ctx.menu(draw ? 'Match nul' : won ? 'Victoire !' : 'Défaite', `${scoreText(L.teams(), sc)} · niveau ${LEVELS[L.level]}${this.headline ? ` — ${this.headline}` : ''}`, [
      { icon: '🔁', label: won ? 'Rejouer' : 'Revanche', detail: won ? 'Même terrain, un autre adversaire' : 'Même terrain, mêmes règles — un autre match', onPick: () => { done(); this.endSolo(); this.stop(ctx); this.live = false; this.startSolo({ rematch: true }); } },
      ...(won && L.level < 2 ? [{ icon: '🔥', label: `Rejouer en ${LEVELS[L.level + 1]}`, onPick: () => { done(); this.prefs.level = (L.level + 1) as 1 | 2; this.endSolo(); this.stop(ctx); this.live = false; this.startSolo({ rematch: true }); } }] : []),
      this.home ? { icon: '🏠', label: 'Menu principal', detail: 'Changer de terrain, de format, de niveau', onPick: () => { done(); this.endSolo(); this.home?.(); } }
        : { icon: '🚪', label: 'Quitter le terrain', onPick: () => { done(); this.endSolo(); } },
    ]);
  }
  /** The pause (the scoreboard's pause button, Échap): resume, the camera, leave a solo match. A solo match waits; an online one goes on. */
  private pauseUi = new CampPause();
  /** The phone turned upright during a match (src/game/campRotate.ts): a solo match waits, frozen where it is, and goes on when it is turned back
   *  (an online one cannot wait: it goes on, the screen asks to turn the phone). Nothing is reset, nothing is pressed for the player. */
  private rotHeld = false;
  holdForRotate(on: boolean) {
    const ctx = this.ctx; if (!ctx) return;
    if (on) {
      this.letGo();
      if (this.live && this.feed?.kind === 'local' && !this.demo && ctx.mode() === 'play') { ctx.setMode('busy'); this.rotHeld = true; }
    } else if (this.rotHeld) { this.rotHeld = false; if (ctx.mode() === 'busy' && !this.pauseUi.open) ctx.setMode('play'); }
  }
  private oppTac: Tactic | undefined = undefined; private headline = '';

  // ------------------------------------------------------------------ the teams' entrance (Grand Camp: src/game/campEntrance.ts)
  /** The entrance being shown, its clock; the one asked for (made when the match's first picture is there); what waits for its end. */
  private intro: Entrance | null = null; private introT = 0; private introWant: 'full' | 'short' | null = null; private introTotal: number | undefined = undefined;
  private introEl: HTMLDivElement | null = null; private introAfter: (() => void)[] = []; private introShot = '';
  private beginIntro(v: CampView) {
    const st = this.stadium, feed = this.feed, mode = this.introWant; this.introWant = null;
    if (!st || !feed || !mode || this.demo || this.dims().street || typeof document === 'undefined' || !document.body?.classList) { this.introTotal = undefined; return this.endIntro(false); }
    const D = this.dims(), sim = this.local?.match.sim ?? null, seed = this.local?.seed ?? (parseInt((campSession.mine ?? '1').slice(0, 8), 16) | 0);
    this.intro = new Entrance({ seed, mode, ...(this.introTotal !== undefined ? { total: this.introTotal } : {}), hx: D.hx, hz: D.hz, gate: st.entrance, me: feed.me(), camSide: this.camSide(),
      players: v.players.map(p => { const c = this.cast.get(p.sid); return { sid: p.sid, team: (c?.team ?? p.team ?? 0) as 0 | 1, keeper: !!c?.keeper || p.sid >= CAMP_KEEPER_SID, star: !!sim?.get(p.sid)?.star, x: p.x, z: p.z, f: p.f }; }) });
    this.introT = 0; this.introTotal = undefined; this.introShot = '';
    // the screen: two bands as a film's, the names for the « versus », a name under a face — and a touch anywhere goes straight to the kick-off
    const T = feed.teams(), F = FORMATS[this.local?.o.format ?? (isCampFormat(campSession.client?.state.format) ? campSession.client!.state.format as CampFormat : 'grand11')];
    const el = this.introEl = document.createElement('div'); el.className = 'cin';
    const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`, mine = this.local ? TACTIC_LABEL[this.prefs.tactic] : '', theirs = sim ? sim.tacticOf((1 - (this.local?.o.team ?? 0)) as 0 | 1) : null;
    el.innerHTML = `<i class="cin-bar t"></i><i class="cin-bar b"></i>
      <div class="cin-vs"><span class="cin-sub"></span><div class="cin-row"><b class="cin-t0" style="--c:${css(TEAM_COLORS[0])}"></b><em>contre</em><b class="cin-t1" style="--c:${css(TEAM_COLORS[1])}"></b></div><span class="cin-st"></span></div>
      <div class="cin-tag"><b></b><small></small></div><span class="cin-skip">Toucher pour passer</span>`;
    el.querySelector('.cin-sub')!.textContent = `Navétanes · ${F.label} · ${STADIUMS[this.hub ?? 'pikine'].name}`;
    el.querySelector('.cin-t0')!.textContent = T[0]; el.querySelector('.cin-t1')!.textContent = T[1];
    el.querySelector('.cin-st')!.textContent = mine && theirs ? ((this.local?.o.team ?? 0) === 0 ? `${mine} · ${TACTIC_LABEL[theirs]}` : `${TACTIC_LABEL[theirs]} · ${mine}`) : '';
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.skipIntro(); });
    (document.getElementById('ui') ?? document.body).appendChild(el);
    document.body.classList.add('camp-intro');
    this.sound.entrance('warm');
  }
  /** A touch, a key, a button: straight to the kick-off (the camera still goes over to the match's, quickly). */
  skipIntro() { if (this.intro) this.introT = Math.max(this.introT, this.intro.total - 0.45); }
  private introTick(dt: number, v: CampView) {
    const I = this.intro; if (!I) return;
    this.introT += dt;
    // an online match: its server kicks off when it does — the entrance is over by then, whatever is left of it
    if (this.feed?.kind === 'online' && (v.phase !== 'kickoff' || v.clock > 0.3)) this.skipIntro();
    if (this.introT >= I.total) return this.endIntro(true);
    const s = I.shotAt(this.introT), el = this.introEl, key = `${s.kind}:${s.who}`;
    if (el) { el.querySelector<HTMLElement>('.cin-vs')!.style.opacity = String(I.card(this.introT)); el.classList.toggle('out', s.kind === 'kickoff'); }
    if (key === this.introShot) return;
    this.introShot = key;
    // each shot's own sound and people: the ground heard from inside, far off — then the drums and the stands as they come out
    if (s.kind === 'tunnel') this.sound.duck(s.t1 - s.t0);
    if (s.kind === 'walk') { this.sound.duck(0); this.sound.entrance('out'); this.crowd?.welcome(true); }
    if (s.kind === 'versus') this.sound.crowd('clap');
    const tag = el?.querySelector<HTMLElement>('.cin-tag');
    if (tag) {
      const c = s.kind === 'face' ? this.cast.get(s.who) : null, tr = c ? this.local?.match.sim.get(s.who)?.trait : null, me = s.who === this.feed?.me();
      tag.classList.toggle('on', !!c);
      if (c) { tag.querySelector('b')!.textContent = c.name ?? ''; tag.querySelector('small')!.textContent = [this.feed!.teams()[c.team], me ? 'capitaine' : tr ? TRAIT_LABEL[tr] : I.captains.includes(s.who) ? 'capitaine' : ''].filter(Boolean).join(' · '); }
    }
  }
  private endIntro(whistle: boolean) {
    const had = !!this.intro; this.intro = null; this.introWant = null; this.introShot = '';
    this.introEl?.remove(); this.introEl = null;
    if (typeof document !== 'undefined') document.body?.classList?.remove('camp-intro');
    if (had) { this.sound.duck(0); this.crowd?.welcome(false); if (whistle && this.live) this.sound.whistle(1); }
    for (const fn of this.introAfter.splice(0)) fn();
  }
  /** The match's bodies where the entrance puts them. */
  private introView(v: CampView): CampView {
    const I = this.intro!, t = this.introT;
    return { ...v, own: -1, ownTeam: -1, players: v.players.map(p => { const q = I.pose(p.sid, t); return { ...p, x: q.x, z: q.z, f: q.f, vx: q.vx, vz: q.vz, st: ST.free, t: 0, d: 0 }; }) };
  }
  private introDrive(sid: number): Omit<Drive, 'f'> {
    const q = this.intro!.pose(sid, this.introT), dur = q.move ? CLIP_DUR.get(q.move) ?? 1 : 1, once = q.move === 'IntroFocus' || q.move === 'IntroPoint';
    return { vx: q.vx, vz: q.vz, layer: null, dribble: false, move: q.move, u: q.move ? (once ? Math.min(1, q.mt / dur) : (q.mt % dur) / dur) : 0 };
  }
  /** The entrance's camera; in its last shot it goes over to the match's own (already placed: `matchCam`). */
  private introCam(ctx: GameCtx, dt: number): boolean {
    const I = this.intro!, pt = this.pitch; if (!pt) return false;
    const c = I.camera(this.introT), k = I.blend(this.introT);
    CF.set(pt.x + c.px, PITCH_GRASS + c.py, pt.z + c.pz); CL.set(pt.x + c.lx, PITCH_GRASS + c.ly, pt.z + c.lz);
    if (k <= 0) { this.lens(ctx, c.fov, 0.15); ctx.camera.position.copy(CF); ctx.camera.lookAt(CL); this.cam.ok = false; return true; }
    if (!this.matchCam(ctx, dt)) return false;
    const cam = ctx.camera, fov = cam.fov;
    IP.copy(cam.position); IQ.copy(cam.quaternion);
    cam.position.copy(CF); cam.lookAt(CL);
    cam.position.lerp(IP, k); cam.quaternion.slerp(IQ, k);
    cam.fov = c.fov + (fov - c.fov) * k; cam.updateProjectionMatrix();
    return true;
  }
  /** Grand Camp solo: the other side's way of playing, told when it is first seen and when it changes (an AI side reads the score and the clock). */
  private readOpp(ctx: GameCtx) {
    const L = this.local; if (!L || this.demo || this.dims().street || !this.live || this.intro || this.introWant) return;
    const t = L.match.sim.tacticOf((1 - L.o.team) as 0 | 1); if (!t || t === this.oppTac) return;
    const first = this.oppTac === undefined; this.oppTac = t;
    ctx.toast(`${first ? '📋' : '🔁'} ${L.teams()[1 - L.o.team]} ${first ? 'joue' : 'passe en'} : ${TACTIC_LABEL[t]}`);
    if (!first) this.say(`tactic_${t}`, { equipe: L.teams()[1 - L.o.team] }, 2);
    else {
      // (the man to watch on the other side: its best player this match, and what he is)
      const star = L.match.sim.players.find(p => p.team !== L.o.team && p.star), nm = star ? (this.cast.get(star.id)?.name ?? '').split(' ')[0] : '';
      if (star?.trait && nm) setTimeout(() => { if (this.live && this.local === L) this.say('star_intro', { nom: nm, equipe: L.teams()[1 - L.o.team], trait: TRAIT_LABEL[star.trait!] }, 2); }, 6000);
    }
  }
  pause() {
    const ctx = this.ctx, feed = this.feed; if (!this.live || !feed || this.demo || this.pauseUi.open) return;
    if (this.intro) return this.skipIntro();
    const solo = feed.kind === 'local', v = this.view, teams = feed.teams();
    if (solo) ctx.setMode('busy');
    this.letGo();
    this.pauseUi.show({ online: !solo, exp: this.experience(), title: solo ? `${FORMATS[this.local?.o.format ?? 'petit5'].label} · ${LEVELS[this.local?.level ?? 1]}` : 'Grand Camp', score: v ? scoreText(teams, v.score) : '',
      resume: () => { if (solo) ctx.setMode('play'); }, camChanged: () => this.camChanged(),
      // (Grand Camp solo: my side's way of playing can be changed in the match — it is played from the next ball)
      tactic: solo && this.local && this.experience() === 'grand' ? { label: () => TACTIC_LABEL[this.prefs.tactic], line: () => TACTIC_LINE[this.prefs.tactic], next: () => { const t = TACTICS[(TACTICS.indexOf(this.prefs.tactic) + 1) % TACTICS.length]; this.setSoloPrefs({ tactic: t }); this.local?.match.sim.setTactic(this.local.o.team, t); } } : null,
      quit: solo ? () => { ctx.setMode('play'); this.endSolo(); this.home?.(); } : null, quitLabel: this.home ? 'Menu principal' : 'Quitter le match' });
  }

  /** Before kick-off: a ready player who walks away from the pitch is made « Pas prêt » (the fee given back) — nobody is carried to it. */
  private lobbyCare(ctx: GameCtx, l: CampLobbyView, dt: number) {
    const c = campSession.client!;
    if (l.state === 'over') this.wasPlay = false;
    if (l.state !== 'lobby') { this.awayT = 0; return; }
    this.wasPlay = false;
    const seat = l.players.find(p => p.tag === c.state.me);
    const ready = !!seat && (seat.ready || seat.hold === 'held');
    if (!ready || !ctx.world() || this.atPitch(AWAY_M)) { this.awayT = 0; this.unreadyAsked = false; return; }
    this.awayT += dt;
    if (this.awayT < 2.5 || this.unreadyAsked || c.state.status !== 'open') return;
    this.unreadyAsked = true;
    void c.unready().then(r => { if (r.ok) ctx.toast(`Tu t’es éloigné du terrain : tu n’es plus prêt.${l.terms.fee ? ' Ta mise t’est rendue.' : ''}`); else this.unreadyAsked = false; });
  }
  /** The end of the server's match, once its result has arrived (never before). */
  private result(ctx: GameCtx) {
    const c = campSession.client;
    const r = c?.state.result, l = c?.state.lobby;
    if (!c || !r || !l || l.match !== campSession.mine || this.resultShown === l.match) return;
    this.resultShown = l.match; this.log.results++; this.overAt = performance.now();
    const me = l.players.find(p => p.tag === c.state.me);
    const v = resultView(r, { me: c.state.me, team: me?.team ?? null, teams: l.teams, names: t => l.players.find(p => p.tag === t)?.name ?? null });
    const match = l.match;
    ctx.hud.offer({ icon: v.icon, title: v.title, line: [v.score, ...v.lines].filter(Boolean).join(' · '), keep: true,
      actions: [{ label: 'Voir le résultat', primary: true, run: () => { phoneHooks.openPhone?.(`grandcamp:${match}`); } }] }, 20000);
    campSession.shown(match);
  }

  // ------------------------------------------------------------------ the bodies
  // ------------------------------------------------------------------ the footballers (src/game/campFootballer.ts): the new bodies
  private fbs = new Map<number, FbBody>();
  /** The new footballers when their files are loaded (the old bodies: `?bodies=old`, or while they load). */
  private useFootballers() {
    if (typeof location !== 'undefined' && /[?&]bodies=old/.test(location.search)) return false;
    if (!footballersReady()) { void loadFootballers(this.ctx?.quality() === 'high'); return false; }
    return true;
  }
  private drawFootballers(v: CampView, dt: number) {
    const pt = this.pitch!, mySid = this.feed!.me(), cam = this.ctx.camera.position, low = this.ctx.quality() === 'low', frame = performance.now();
    const grand = this.dims().hx > PITCH.hx + 1;
    for (const p of v.players) {
      const who = this.cast.get(p.sid), team = (who?.team ?? p.team ?? 0) as 0 | 1, keeper = !!who?.keeper || p.sid >= CAMP_KEEPER_SID;
      const key = `${team}:${keeper ? 1 : 0}:${grand ? 'g' : 'p'}`;
      let b = this.fbs.get(p.sid);
      if (b && b.key !== key) { b.fb.dispose(); this.fbs.delete(p.sid); b = undefined; }
      if (!b) {
        const id = bodyFor(p.sid, keeper), fb = new Footballer(id, kitFor(p.sid, team, keeper, grand), 0.95 + 0.1 * hash01(p.sid, 41), this.ctx.quality() === 'high');
        fb.group.userData.campSid = p.sid; this.group!.add(fb.group);
        this.fbs.set(p.sid, b = { fb, key, seen: frame, st: -1, foot: '', lastOwn: -1, trapT: 9, trapFoot: '', trapClip: 'Trap', trapLen: 0.42, power: false, volley: false });
      }
      b.seen = frame;
      const mine = !this.intro && p.sid === mySid && v.me && this.glide.sid === p.sid;
      const x = pt.x + (mine ? this.glide.x : p.x), z = pt.z + (mine ? this.glide.z : p.z), f = mine ? this.glide.f : p.f;
      const drive = this.intro ? this.introDrive(p.sid) : this.driveOf(b, p, v, dt, keeper);
      // (a roulette: the body turns once round over the ball, the way it goes out)
      const spin = p.st === ST.skill && SKILL_KINDS[p.k] === 'roulette' && p.d > 0 ? p.side * Math.PI * 2 * (1 - clamp(p.t / p.d, 0, 1)) : 0;
      b.fb.update(dt, x, PITCH_FEET, z, { ...drive, f: f - spin }, cam.distanceTo(b.fb.group.position), low);
    }
    for (const [sid, b] of this.fbs) if (b.seen !== frame) { b.fb.dispose(); this.fbs.delete(sid); }
  }
  private dropFootballers() { for (const b of this.fbs.values()) b.fb.dispose(); this.fbs.clear(); }
  /** What the match says a body is doing, as the footballer's drive: the move and its progress, a layer over the run, the dribble. */
  private driveOf(b: FbBody, p: CampViewPlayer, v: CampView, dt: number, keeper: boolean): Omit<Drive, 'f'> {
    const u = p.d > 0 ? clamp(p.t / p.d, 0, 1) : 0, cont = (n: string) => CONTACT.get(n) ?? 0.4;
    const ballLeft = () => { const dx = v.ball.x - p.x, dz = v.ball.z - p.z; return dx * Math.cos(p.f) - dz * Math.sin(p.f) >= 0; };
    // a new state: which foot (the side the ball is on, the engine's own for a kick)
    if (p.st !== b.st) {
      if (p.st === ST.windup) b.power = !!this.dims().street && KICK_KINDS[p.k] === 'shot' && p.d >= 0.29; else if (p.st !== ST.follow) b.power = false;
      // (a ball struck out of the air: the volley's own swing)
      if (p.st === ST.windup) b.volley = KICK_KINDS[p.k] === 'shot' && v.ball.h > 0.45 && Math.hypot(v.ball.x - p.x, v.ball.z - p.z) < 2.2; else if (p.st !== ST.follow) b.volley = false;
      if (!(b.st === ST.windup && p.st === ST.follow)) b.foot = (p.st === ST.windup ? p.side > 0 : ballLeft()) ? '_L' : '';
      b.st = p.st;
    }
    // a first touch: the ball arriving at a body that was not on it, at pace
    // (how it is received, by what the ball and the body are doing: chest or thigh for one in the air; on the grass, the sole for a slow ball
    // met square, the outside of the foot for one taken away from the body's line, else the inside. On the run the stride is kept: a ball on the
    // grass is taken in it with no stop at all, one in the air with a quick chest or thigh)
    if (v.own === p.sid && b.lastOwn !== p.sid && Math.hypot(v.ball.vx, v.ball.vz) > 2.5 && p.st === ST.free) {
      const bs = Math.hypot(v.ball.vx, v.ball.vz), sp = Math.hypot(p.vx, p.vz), fx = Math.sin(p.f), fz = Math.cos(p.f), left = ballLeft();
      const into = -(v.ball.vx * fx + v.ball.vz * fz) / bs;                              // 1: straight at his chest · 0: across him
      const lat = (v.ball.vx * fz - v.ball.vz * fx) / bs * (left ? -1 : 1);             // > 0: moving away from his centre on that side
      const clip = v.ball.h > 0.75 ? 'TrapChest' : v.ball.h > 0.3 ? 'TrapThigh' : into > 0.6 && bs < 9 ? 'TrapSole' : lat > 0.35 ? 'TrapOutside' : 'Trap';
      const air = clip === 'TrapChest' || clip === 'TrapThigh';
      b.trapFoot = left ? '_L' : ''; b.trapClip = clip; b.trapLen = (CLIP_DUR.get(clip) ?? 0.42) * (sp > 3 ? 0.6 : 1);
      b.trapT = sp > 3 && !air ? 9 : bs > 4 || air ? 0 : 9;
    }
    b.lastOwn = v.own; b.trapT += dt;
    const base = { vx: p.vx, vz: p.vz, layer: null as string | null, dribble: v.own === p.sid && p.st === ST.free, move: null as string | null, u: 0 };
    switch (p.st) {
      case ST.windup: case ST.follow: {
        // (a keeper's ball from his hands: rolled out, thrown overarm, kicked out of them)
        const kind = KICK_KINDS[p.k], clip = kind === 'roll' ? 'GkRoll' : kind === 'punt' ? 'GkPunt' : kind === 'throw' && keeper ? 'GkThrow' : kind === 'shot' ? (b.volley ? 'Volley' : b.power ? 'PowerShot' : 'Shot') : kind === 'lob' || kind === 'clear' ? 'Long' : kind === 'throw' ? 'ThrowIn' : 'Pass';
        const name = clip === 'ThrowIn' || clip.startsWith('Gk') ? clip : clip + b.foot, c = cont(clip);
        return { ...base, move: name, u: p.st === ST.windup ? u * c : c + u * (1 - c) };
      }
      case ST.tackle: return { ...base, move: 'Tackle' + b.foot, u };
      case ST.slide: return { ...base, move: 'Slide' + b.foot, u };
      case ST.down: return { ...base, move: 'Down', u };
      case ST.stun: return { ...base, move: 'Stumble' + b.foot, u };
      case ST.skill: { const n = SKILL_CLIP[SKILL_KINDS[p.k]] ?? 'Knock'; return { ...base, move: n + b.foot, u }; }
      case ST.dive: { const lw = -Math.sin(p.f), left = lw * (p.side > 0 ? 1 : -1) > 0; return { ...base, move: left ? 'Dive_L' : 'Dive', u }; }
      case ST.hold: return { ...base, layer: keeper ? 'HoldBall' : 'HoldThrow' };
      case ST.cheer: {
        const c = cheerKind(p.sid), sp = Math.hypot(p.vx, p.vz);
        if (sp > 1.4 || c === 'plane') return { ...base, layer: 'CheerPlane' };
        const n = c === 'knees' ? 'CheerKnees' : c === 'jump' ? 'CheerLeap' : c === 'sabar' ? 'CheerSabar' : c === 'sky' ? 'CheerArms' : 'CheerFist', dur = CLIP_DUR.get(n) ?? 1;
        return { ...base, move: n, u: n === 'CheerKnees' ? Math.min(1, p.t / dur) : (p.t % dur) / dur };
      }
    }
    // a goal against (or a shootout lost kick by kick): the beaten side's men stop where they are — hands to the head, or on the hips
    if (v.phase === 'goal' && p.st === ST.free && !keeper && this.goalCam && this.goalCam.team !== p.team && Math.hypot(p.vx, p.vz) < 1.6 && this.clock < this.goalCam.until) {
      const n = p.sid % 3 === 0 ? 'DejectedHips' : p.sid % 3 === 1 ? 'Dejected' : null, dur = n ? CLIP_DUR.get(n) ?? 2 : 1;
      if (n) return { ...base, move: n, u: ((this.clock + p.sid * 0.37) % dur) / dur };
    }
    if (b.trapT < b.trapLen - 0.02) return { ...base, move: b.trapClip === 'TrapChest' ? b.trapClip : b.trapClip + b.trapFoot, u: b.trapT / b.trapLen };
    // a keeper's hands ready when the ball comes at his goal
    if (keeper && v.ball.h < 2.5 && Math.abs(v.ball.x - p.x) < 18 && Math.sign(v.ball.vx) === Math.sign(p.x - v.ball.x) && Math.abs(v.ball.vx) > 6) return { ...base, layer: 'KeeperReady' };
    return base;
  }
  private ballAt() { const b = this.view?.ball; return b ? { x: b.x, z: b.z } : { x: 0, z: 0 }; }
  private ballFn = () => this.ballAt();
  private ballWorld(v: CampView, out: THREE.Vector3) { const pt = this.pitch!; return out.set(pt.x + v.ball.x, PITCH_GRASS + Math.max(BALL_R, v.ball.h), pt.z + v.ball.z); }
  private drawBodies(v: CampView, dt: number) {
    if (this.useFootballers()) { if (this.bodies.size) this.dropBodies(); return this.drawFootballers(v, dt); }
    if (this.fbs.size) this.dropFootballers();
    const pt = this.pitch!, mySid = this.feed!.me();
    let made = 0;
    const frame = performance.now();
    for (const p of v.players) {
      let b = this.bodies.get(p.sid);
      const who = this.cast.get(p.sid), team = (who?.team ?? p.team ?? 0) as 0 | 1, key = `${team}:${who?.look ?? 0}:${who?.app ?? ''}:${who?.keeper ? 1 : 0}`;
      if (b && b.key !== key) { this.dropBody(b); this.bodies.delete(p.sid); b = undefined; }
      if (!b) {
        if (made >= MAKE_PER_FRAME || !humanoidReady() || !this.group) continue;
        made++; this.log.made++;
        const h = new Humanoid(campKit(who ? { look: who.look, ...(who.app ? { app: who.app } : {}), ai: who.ai } : { look: 0 }, team, !!who?.keeper, p.sid));
        dressKit(h, team, !!who?.keeper, p.sid);
        h.group.name = 'humanoid_v2'; h.group.userData.campSid = p.sid;
        h.fullRate = true;                                                       // every match body on the planted-foot gait, far ones too (≤ 12 bodies)
        this.group.add(h.group);
        const nb: Body = { sid: p.sid, h, key, mem: newPoseMem(), seen: frame, p: null, fn: () => {} };
        nb.fn = (hh: Humanoid) => { const q = nb.p, vv = this.view; if (q && vv) this.gap(poseState(hh, nb.mem, q, this.ballWorld(vv, BW))); };
        this.bodies.set(p.sid, b = nb);
      }
      b.seen = frame; b.p = p;
      const h = b.h;
      h.group.visible = true;
      // the body I steer: where my own sticks have it (pilot), not where the last snapshot had it
      const mine = p.sid === mySid && v.me && this.glide.sid === p.sid;
      h.group.position.set(pt.x + (mine ? this.glide.x : p.x), PITCH_FEET, pt.z + (mine ? this.glide.z : p.z));
      h.group.rotation.y = mine ? this.glide.f : p.f;
      poseLean(h, b.mem, p, dt, PITCH_FEET);
      h.hold = poseClip(p);
      h.overlay = posed(p) ? b.fn : null;
      h.animate(dt, p.st === ST.slide || p.st === ST.down || p.st === ST.dive ? 0 : Math.hypot(p.vx, p.vz));
    }
    for (const [sid, b] of this.bodies) if (b.seen !== frame) { this.dropBody(b); this.bodies.delete(sid); }
  }
  private gap(g: number | null) { if (g === null) return; this.log.kicks++; this.log.gaps.push(+g.toFixed(3)); if (this.log.gaps.length > 200) this.log.gaps.shift(); }
  // ------------------------------------------------------------------ the ball, the marks
  private drawBall(v: CampView, dt: number) {
    const ball = this.ball, blob = this.blob, pt = this.pitch!;
    if (!ball) return;
    ball.visible = true;
    const h = Math.max(BALL_R, v.ball.h);
    ball.position.set(pt.x + v.ball.x, PITCH_GRASS + h + BALL_R * (BALL_SCALE - 1), pt.z + v.ball.z);
    const sp = Math.hypot(v.ball.vx, v.ball.vz);
    if (sp > 0.01) { AXIS.set(v.ball.vz, 0, -v.ball.vx).divideScalar(sp); QB.setFromAxisAngle(AXIS, (sp * dt) / BALL_R); ball.quaternion.premultiply(QB); }
    const halo = this.halo;
    if (halo) { halo.visible = h < 1.2; halo.position.set(pt.x + v.ball.x, PITCH_GRASS + 0.016, pt.z + v.ball.z); }
    if (blob) { blob.visible = true; blob.position.set(pt.x + v.ball.x, PITCH_GRASS + 0.012, pt.z + v.ball.z); const s = 1 + Math.min(2.2, (h - BALL_R) * 0.5); blob.scale.setScalar(s); (blob.material as THREE.MeshBasicMaterial).opacity = 0.34 / s; }
  }
  /** My ring and marker, the ring of the teammate a pass would go to. */
  private drawMarks(v: CampView, dt: number) {
    const pt = this.pitch!, ring = this.ring, mark = this.mark, tg = this.target, team = this.myTeam();
    if (v.phase === 'shootout' || this.aimA > 0.01) this.drawAim(v, dt);
    if (v.phase === 'shootout') { for (const m of [ring, mark, tg, this.line, this.arrow, this.arc, this.dirTip]) if (m) m.visible = false; this.passTo = -1; return; }
    if (!ring || !mark || !tg || !v.me || team === null) return;
    const col = TEAM_COLORS[team];
    ring.visible = true; mark.visible = true;
    ring.position.set(pt.x + this.glide.x, PITCH_GRASS + 0.02, pt.z + this.glide.z);
    const charge = this.hold >= 0 ? clamp(this.hold / SHOT_FULL, 0, 1) : 0;
    // (Petit Camp: a smaller ring — the court is small and the bodies close together)
    const rs = this.dims().street ? 0.7 : 1;
    ring.scale.setScalar(rs * (1 + charge * 0.55));
    (ring.material as THREE.MeshBasicMaterial).color.setHex(charge > 0 ? 0xf2c12e : PAD_BLUE);
    // the notch turns with my body's real facing (eased, never a snap), and grows and colours with the ring
    const tip = this.dirTip;
    if (tip) {
      const f = v.me.f, jump = !tip.visible;
      this.tipYaw = jump ? f : this.tipYaw + wrapA(f - this.tipYaw) * Math.min(1, dt * 16);
      tip.visible = true; tip.position.copy(ring.position); tip.position.y += 0.002; tip.rotation.set(0, this.tipYaw, 0); tip.scale.setScalar(rs * (1 + charge * 0.55));
      (tip.material as THREE.MeshBasicMaterial).color.setHex(charge > 0 ? 0xf2c12e : PAD_BLUE);
    }
    mark.position.set(pt.x + this.glide.x, PITCH_FEET + 2.3 + Math.sin(performance.now() / 260) * 0.06, pt.z + this.glide.z);
    (mark.material as THREE.MeshBasicMaterial).color.setHex(col);
    // the pass line, while the ball is at my feet: to the teammate a pass would go to now, by where the stick points (src/multiplayer/campEngine.ts
    // passPick — the pass then carries his number, so he is the one who gets it unless an opponent cuts it out)
    const me = this.feed!.me(), has = v.own === me && v.phase === 'play' && this.mode() === 'att';
    const P = this.prefs, prev = this.passTo;
    // a set piece of mine (a throw-in, a corner, a free kick, the kick-off): the best man is offered at once, the stick chooses another, ✕ plays it
    const set = (v.phase === 'restart' || v.phase === 'kickoff') && me !== null && v.taker === me;
    const bodies = () => v.players.map(q => ({ id: q.sid, team: q.team ?? this.cast.get(q.sid)?.team ?? null, x: q.x, z: q.z, keeper: q.sid >= CAMP_KEEPER_SID }));
    if (set && P.assist < 2) this.passTo = setPick(bodies(), me ?? -1, team, v.ball.x, v.ball.z, this.face, this.stickMag < 0.3, this.dirOf(team));
    else this.passTo = has && P.assist < 2 ? passPick(v.players.map(q => ({ id: q.sid, team: q.team ?? this.cast.get(q.sid)?.team ?? null, x: q.x, z: q.z, keeper: q.sid >= CAMP_KEEPER_SID })), me ?? -1, team, v.ball.x, v.ball.z, this.face, this.stickMag < 0.15, P.assist === 0 && (!!this.dims().street || this.stickMag < 0.3), this.dims().street ? undefined : PASS_CONE) : -1;
    if (this.passTo !== prev) this.guideAt = this.clock;
    const to = this.passTo >= 0 ? v.players.find(q => q.sid === this.passTo) ?? null : null, line = this.line, arrow = this.arrow;
    // the guide only when it helps: a moment when the man it shows changes, while the stick is being steered, while a pass is being weighed —
    // thin and faint, fading out when the stick is still (the man a pass goes to is still that one)
    const useful = !!to && (P.guide || set) && (set || this.clock - this.guideAt < 1.1 || this.stickMag > 0.15 || this.passHold >= 0);
    this.guideA += ((useful ? 1 : 0) - this.guideA) * Math.min(1, dt * (useful ? 14 : 4));
    tg.visible = !!to && (P.guide || set) && this.guideA > 0.02;
    if (to) { tg.position.set(pt.x + to.x, PITCH_GRASS + 0.02, pt.z + to.z); tg.scale.setScalar(rs * (set ? 1.25 + 0.12 * Math.sin(this.clock * 5) : 1)); (tg.material as THREE.MeshBasicMaterial).opacity = (set ? 0.8 : 0.6) * this.guideA; }
    this.drawArc(v, set ? to : null, dt);
    if (line && arrow) {
      line.visible = arrow.visible = !!to && P.guide && !set && this.guideA > 0.02;
      (line.material as THREE.MeshBasicMaterial).opacity = 0.68 * this.guideA; (arrow.material as THREE.MeshBasicMaterial).opacity = 0.82 * this.guideA;
      if (to && line.visible) {
        const fx = this.glide.x, fz = this.glide.z, dx = to.x - fx, dz = to.z - fz, D = Math.hypot(dx, dz), ux = dx / (D || 1), uz = dz / (D || 1);
        const a = 0.6, b = Math.max(a + 0.2, D - 0.75), len = b - a, yaw = Math.atan2(dx, dz);
        line.position.set(pt.x + fx + ux * (a + len / 2), PITCH_GRASS + 0.03, pt.z + fz + uz * (a + len / 2));
        line.rotation.set(0, yaw - Math.PI / 2, 0); line.scale.set(len, 1, 0.055);
        const map = (line.material as THREE.MeshBasicMaterial).map; if (map) { map.repeat.set(len / 0.9, 1); map.offset.x = -(this.clock * 1.6) % 1; }
        arrow.position.set(pt.x + fx + ux * b, PITCH_GRASS + 0.03, pt.z + fz + uz * b); arrow.rotation.set(0, yaw, 0);
      }
    }
  }
  /**
   * Our penalty: where the stick aims it, on the goal itself — a thin sand ring on the plane of the posts (across with the stick's side, higher
   * with it pushed up), as the engine reads the stick (src/multiplayer/campEngine.ts `penAsk`); held □ grows it. Gone once it is struck.
   */
  private drawAim(v: CampView, dt: number) {
    const pt = this.pitch, g = this.group; if (!pt || !g) return;
    if (!this.aim) {
      this.aim = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 32), new THREE.MeshBasicMaterial({ color: 0xd8b47f, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      this.aim.rotation.y = -Math.PI / 2; this.aim.renderOrder = 4; this.aim.userData.noLod = true; this.aim.visible = false; g.add(this.aim);
    }
    const team = this.myTeam(), P = this.pen, mine = v.phase === 'shootout' && !!P && team !== null && P.team === team && !P.shot && !P.res;
    this.aimA += ((mine ? 1 : 0) - this.aimA) * Math.min(1, dt * (mine ? 8 : 5));
    const m = this.aim; m.visible = this.aimA > 0.02; if (!m.visible) return;
    const D = this.dims(), post = D.post - 0.32, bar = D.bar - 0.25, s = this.stickW, on = Math.hypot(s.x, s.z) > 0.25;
    const z = on ? clamp(s.z, -1, 1) * post : 0, h = 0.25 + (on ? clamp(s.x, 0, 1) : 0.35) * (bar - 0.25);
    const charge = this.hold >= 0 ? clamp(this.hold / SHOT_FULL, 0, 1) : 0;
    m.position.set(pt.x + D.hx - 0.05, PITCH_GRASS + h, pt.z + z); m.scale.setScalar(1 + 0.08 * Math.sin(this.clock * 6) + charge * 0.6);
    (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * this.aimA; (m.material as THREE.MeshBasicMaterial).color.setHex(charge > 0.85 ? 0xf2c12e : 0xd8b47f);
  }
  /** A set piece's flight to the man offered: dots along it, from the hands (a throw-in's arc) or the ball (a pass along the grass, a cross). */
  private drawArc(v: CampView, to: CampViewPlayer | null, dt: number) {
    const arc = this.arc, pt = this.pitch; if (!arc || !pt) return;
    this.arcA += ((to ? 1 : 0) - this.arcA) * Math.min(1, dt * (to ? 10 : 5));
    arc.visible = this.arcA > 0.02; if (!arc.visible) return;
    (arc.material as THREE.PointsMaterial).opacity = 0.55 * this.arcA;
    if (!to) return;
    const b = v.ball, throwIn = b.h > 1.2, lob = this.passHold >= 0 && this.passKind === 'lob';
    const D = Math.hypot(to.x - b.x, to.z - b.z), h0 = throwIn ? b.h : 0.12, peak = throwIn ? 0.6 + D * 0.05 : lob ? 1.5 + D * 0.18 : 0;
    const pos = arc.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array;
    for (let i = 0; i < ARC_N; i++) {
      const u = (i + 1) / (ARC_N + 1), s = (u + (this.clock * 0.35) % (1 / (ARC_N + 1))) ;
      const w = Math.min(1, s), h = h0 * (1 - w) + 0.3 * w + 4 * peak * w * (1 - w);
      a[i * 3] = pt.x + b.x + (to.x - b.x) * w; a[i * 3 + 1] = PITCH_GRASS + Math.max(0.05, h); a[i * 3 + 2] = pt.z + b.z + (to.z - b.z) * w;
    }
    pos.needsUpdate = true;
  }
  /** A ball in the net: the mesh round it is pushed out and swings back (a few vertices of the nets' one mesh). */
  private netHit(v: CampView) {
    if (this.stadium?.group.visible || this.court?.group.visible) return;         // (the stadium's nets and the small goals' stand still)
    const pt = this.pitch!;
    if (!this.net) {
      const mesh = this.ctx.scene.getObjectByName('football_nets') as THREE.Mesh | undefined;
      if (!mesh?.geometry) return;
      this.net = { mesh, rest: new Float32Array(mesh.geometry.getAttribute('position').array as Float32Array), x: 0, y: 0, z: 0, t: -1 };
    }
    const n = this.net;
    n.x = pt.x + v.ball.x; n.y = PITCH_GRASS + Math.max(0.3, v.ball.h); n.z = pt.z + v.ball.z; n.t = 0;
  }
  private netSwing(dt: number) {
    const n = this.net; if (!n || n.t < 0) return;
    n.t += dt;
    const pos = n.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array, R = n.rest;
    const amp = n.t > 1.6 ? 0 : 0.55 * Math.exp(-n.t * 2.6) * Math.cos(n.t * 13), out = Math.sign(n.x - this.pitch!.x);
    for (let i = 0; i < a.length; i += 3) {
      const d = Math.hypot(R[i] - n.x, R[i + 1] - n.y, R[i + 2] - n.z), deep = Math.min(1, Math.max(0, (Math.abs(R[i] - this.pitch!.x) - PITCH.hx) / 0.5));
      const w = d < 2.4 ? (1 - d / 2.4) ** 2 * deep : 0;
      a[i] = R[i] + out * amp * w; a[i + 1] = R[i + 1] - Math.abs(amp) * 0.25 * w; a[i + 2] = R[i + 2];
    }
    pos.needsUpdate = true;
    if (n.t > 1.6) n.t = -1;
  }
  /** The foot's taps on a dribbled ball (no event says them): heard when the ball's speed jumps on the ground. */
  private taps(v: CampView) {
    const b = v.ball, L = this.lastBall;
    const dv = Math.hypot(b.vx - L.vx, b.vz - L.vz);
    if (dv > 1.6 && b.h < 0.4 && v.phase === 'play' && v.own >= 0) this.sound.kick(0.1);
    if (L.vh < -2 && b.vh > 0.5 && b.h < 0.4) this.sound.kick(0.12);                    // a bounce
    L.vx = b.vx; L.vz = b.vz; L.vh = b.vh;
  }

  /** A match event: the sounds, the moments (a goal, half time, full time), a line for the rest. */
  private onEvent(e: CampEvent) {
    const feed = this.feed, ctx = this.ctx;
    if (!feed || !ctx) return;
    const S = this.sound, me = feed.me();
    switch (e.k) {
      case 'pass': if (e.d !== 'throw' && e.d !== 'gk-throw' && e.d !== 'roll') S.kick(e.d === 'lob' || e.d === 'clear' || e.d === 'punt' ? 0.6 : 0.35); break;
      case 'shot': S.kick(0.95); break;
      case 'tackle': case 'slide': case 'block': S.tackle(); break;
      case 'post': S.post(); break;
      case 'save': S.tackle(); break;
      case 'goal': S.net(); S.crowd('goal'); this.cam.shake = 0.5; if (this.view && this.live) this.netHit(this.view); if (e.who !== undefined && e.team !== undefined) this.goalCam = { who: e.who, team: e.team, until: this.clock + 3.2 }; break;
      case 'out': S.whistle(1); break;
      case 'offside': S.whistle(2); S.react('miss'); break;
      case 'half': S.whistle(2); break;
      case 'full': S.whistle(3); break;
      case 'kickoff':
        // (an online Grand Camp match: its server holds the first kick-off — the entrance fills exactly that time, for everyone)
        if (e.c === 0 && e.d?.startsWith('intro:') && this.feed?.kind === 'online' && !this.intro) { const n = +e.d.slice(6); if (n > 1) { this.introWant = 'full'; this.introTotal = Math.max(0.6, n - 0.5); } }
        if (this.live && !this.intro && !this.introWant) S.whistle(1);
        break;
      case 'skill': if (e.who === me && e.d === 'nutmeg') ctx.toast('🔥 Petit pont !'); break;
    }
    this.moment(e);
    this.crowd?.event(e);
    if (this.live && !this.demo) {
      if (e.k === 'kickoff') S.warmVoices();
      const T = this.feed?.teams() ?? ['', ''], who = e.who !== undefined ? (this.cast.get(e.who)?.name ?? '').split(' ')[0] : '', gs = e.k === 'goal' ? goalStory(e.d) : null;
      for (const c of this.talk.hear(e, this.myTeam(), this.clock)) {
        S.voice(c.cue, c);
        // (the commentator's own lines are read on the screen; the touchline's and the teammates' are sounds)
        if (c.roles?.[0] === 'reporter' && (c.chance === undefined || Math.random() < c.chance)) this.say(c.cue, { ...(who ? { nom: who } : {}), ...(e.team !== undefined ? { equipe: T[e.team] } : {}), ...(gs?.m ? { m: gs.m } : {}) }, c.priority ?? 1);
      }
    }
  }
  /** The match's moments on screen: a banner, the goal card, the result; dust where bodies meet, a flash where a shot is struck. */
  private moment(e: CampEvent) {
    const feed = this.feed, ctx = this.ctx, hud = this.hud, fx = this.fx, v = this.view, pt = this.pitch;
    if (!feed || !ctx || !this.live) return;
    const me = feed.me(), team = this.myTeam(), teams = feed.teams(), ours = e.team !== undefined && e.team === team;
    const name = (sid: number) => this.cast.get(sid)?.name ?? null, short = (sid?: number) => (sid === undefined ? '' : (name(sid) ?? '').split(' ')[0]);
    const body = (sid?: number) => (sid === undefined || !v ? null : v.players.find(q => q.sid === sid) ?? null);
    const dust = (sid: number | undefined, k: number) => { const q = body(sid); if (q && pt) fx?.dust(pt.x + q.x, pt.z + q.z, PITCH_GRASS, k, this.dustColor()); };
    const S = this.sound;
    // the people: a teammate shouting for it, the crowd reacting to what it saw
    if (e.k === 'pass' && ours && e.to !== undefined && e.to !== me && Math.random() < 0.35) S.call('here');
    if (e.k === 'pass' && e.d === 'through' && e.at && ours && !this.demo) { this.thruAt = { x: e.at[0], z: e.at[1], t: this.clock }; S.kick(0.55); }
    // my own move in Petit Camp: always said on screen (and felt, where the phone can buzz) — a move worth no Style is still named
    if (e.k === 'skill' && e.who === me && e.d && !this.demo && !!this.dims().street) {
      const what = e.d; this.skPend = { d: what };
      if (this.gestes < 9) { this.gestes++; try { localStorage.setItem('dakarrek.camp.gestes', String(this.gestes)); } catch { /* not kept */ } }
      try { (navigator as Navigator & { vibrate?: (ms: number) => boolean }).vibrate?.(18); } catch { /* not here */ }
      queueMicrotask(() => { if (this.skPend?.d === what) { this.skPend = null; const L = STYLE_TEXT[what]; if (L) hud?.pop({ text: L, pts: 0, mult: 1, mine: true }); } });
    }
    if (e.k === 'shot') { this.shotAt = performance.now(); if (e.d === 'pen' && this.pen) this.pen.shot = true; }
    if (e.k === 'out' && e.d === 'goal-kick' && performance.now() - this.shotAt < 2500) S.react('miss');
    if (e.k === 'skill' && e.who === me) this.mySkillAt = performance.now();
    if (e.k === 'skill' && (e.d === 'nutmeg' || e.who === me)) { S.react(e.d === 'nutmeg' ? 'nutmeg' : 'dribble'); if (ours && Math.random() < 0.5) S.call('nice'); }
    if ((e.k === 'tackle' || e.k === 'slide') && e.d === 'won') S.react('tackle');
    if (e.k === 'save') S.react('save');
    // our keeper has it in his hands (Grand Camp): the first few times, how to tell him where it goes — the same buttons
    if (ours && !this.demo && !this.dims().street && (e.k === 'catch' || (e.k === 'save' && e.d === 'catch' ))) {
      let n = 0; try { n = Number(localStorage.getItem('dakarrek.camp.gktips') ?? '0') || 0; if (n < 3) localStorage.setItem('dakarrek.camp.gktips', String(n + 1)); } catch { n = 3; }
      if (n < 3) ctx.toast('🧤 Ton gardien a le ballon : ✕ court · ○ moyen (maintenu : long) · □ dégagement · △ profondeur');
    }
    if (e.k === 'post') S.react('post');
    if (e.k === 'goal') { S.react('goal'); S.call('goal'); }
    if (e.k === 'full' && !this.demo) { const sc = e.sc ?? v?.score ?? [0, 0], won = e.team !== undefined && e.d?.startsWith('tab:') ? (e.team === team ? 1 : -1) : team !== null ? Math.sign(sc[team] - sc[1 - team]) : 0; S.react(won > 0 ? 'win' : won < 0 ? 'lose' : 'post'); }
    // Petit Camp's Style: the side's total and meter ride on the event; a moment worth showing is shown
    // Style is reset when a new feed is attached, never on a restart.
    if (e.k === 'style' && e.team !== undefined && e.d) {
      const [what, pts, mult, total, m] = e.d.split(':'), T = e.team, P = +pts || 0, M = +mult || 1;
      this.sty.style[T] = +total || 0; this.sty.meter[T] = (+m || 0) / 100;
      const L = STYLE_TEXT[what], myMove = e.who === me && (SKILL_KINDS as readonly string[]).includes(what);
      if (myMove && this.skPend?.d === what) this.skPend = null;                     // (my move: its name with its points, whatever they are)
      // (a pass is counted on the Style bar, not shouted: the screen is kept for the moves and the goals)
      if (L && !this.demo && what !== 'passe' && (myMove || (ours ? P >= 60 || M >= 2 : P >= 300))) {
        hud?.pop({ text: L, pts: P, mult: M, mine: ours, big: P >= 400, ...(ours && M >= 2 ? { cheer: CHEERS[Math.min(M, 5) - 2] } : {}) });
        if (ours) { S.react(P >= 300 ? 'nutmeg' : 'dribble'); S.combo(M); }
      }
      return;
    }
    if (e.k === 'doff' && e.team !== undefined) {
      const T = e.team;
      if (e.d === 'on') { this.sty.burn[T] = performance.now() + STYLE.doffTime * 1000; this.sty.meter[T] = 0; if (!this.demo) { hud?.banner(ours ? 'DOFF ! Dafa doff !' : `DOFF · ${teams[T]}`, ours ? 'good' : 'bad'); this.cam.shake = 0.5; S.react('goal'); } }
      else { this.sty.burn[T] = 0; if (e.d === 'cut' && !this.demo) hud?.banner(ours ? 'Doff cassé…' : 'Doff cassé !', ours ? 'bad' : 'good'); }
      return;
    }
    if (e.k === 'wall') { if (v && pt) fx?.dust(pt.x + v.ball.x, pt.z + v.ball.z, PITCH_GRASS + 0.3, 0.2, 0xdddddd); return; }
    if (this.demo) return;
    switch (e.k) {
      case 'kickoff': hud?.endGoal(); this.goalCam = null; return;
      case 'shot': if (v && pt) fx?.impact(pt.x + v.ball.x, PITCH_GRASS + Math.max(0.2, v.ball.h), pt.z + v.ball.z, e.d === 'power' ? 2.2 : 1); if (e.d === 'power') { this.cam.shake = 0.45; this.frappeAt = performance.now(); S.kick(1); hud?.pop({ text: 'Frappe', pts: 0, mult: 1, mine: ours, big: true }); } return;
      // (Petit Camp: only the tackles that are mine, or that take the ball from me — the small court has one every few seconds)
      case 'tackle': dust(e.who, 0.6); if (e.d === 'won' && (!this.dims().street || e.who === me || e.to === me)) hud?.banner(e.who === me ? 'Tacle propre !' : `${short(e.who)} récupère !`, ours ? 'good' : 'bad'); return;
      case 'slide': dust(e.who, 1); if (e.d === 'won') hud?.banner('Tacle glissé !', ours ? 'good' : 'bad'); return;
      // (a shot blocked is a moment; a pass that comes off a body is only a sound — it happens all the time)
      case 'block': dust(e.who, 0.35); if (performance.now() - this.shotAt < 1500) hud?.banner(`${short(e.who)} contre !`, ours ? 'good' : 'bad'); return;
      case 'offside': hud?.banner(`Hors-jeu${e.who !== undefined ? ` · ${short(e.who)}` : ''}`, 'neutral'); return;
      case 'steal': if (!this.dims().street || e.who === me) hud?.banner(e.who === me ? 'Interception !' : `${short(e.who)} intercepte !`, ours ? 'good' : 'bad'); return;
      case 'save': {
        // (a ball taken out of the top of the goal is not any save)
        const high = (this.view?.ball.h ?? 0) > 1.25;
        if (high) this.say('save_big', {}, 2);
        hud?.banner(high ? 'Parade !' : 'Quel arrêt !', ours ? 'good' : 'bad'); return;
      }
      case 'post': hud?.banner('Poteau !', 'neutral'); return;
      case 'skill':
        if (!!this.dims().street) return;                                       // (Petit Camp: the Style line says it)
        if (e.d === 'nutmeg') hud?.banner('Petit pont !', ours ? 'good' : 'bad');
        else if (e.who === me) hud?.banner(e.d === 'stepover' ? 'Passement de jambes !' : 'Beau geste !', 'good');
        return;
      case 'half': hud?.banner('Mi-temps', 'neutral'); return;
      case 'shootout': {
        this.pen = { kicks: [[], []], team: e.team ?? 0, who: -1, shot: false, res: null };
        hud?.banner('Tirs au but !', 'neutral'); S.whistle(2); S.crowd('goal'); this.say('pen_start', {}, 3);
        let n = 0; try { n = Number(localStorage.getItem('dakarrek.camp.pentips') ?? '0') || 0; if (n < 2) localStorage.setItem('dakarrek.camp.pentips', String(n + 1)); } catch { n = 2; }
        if (n < 2) { ctx.toast('🎯 Ton tir : vise avec le stick (côté et hauteur) · □ maintenu = puissance'); setTimeout(() => { if (this.live) ctx.toast('🧤 Leur tir : stick du côté choisi + un bouton pour plonger'); }, 4200); }
        return;
      }
      case 'pen': {
        const P = this.pen ??= { kicks: [[], []], team: e.team ?? 0, who: -1, shot: false, res: null }, T = e.team ?? 0;
        if (e.d === 'set') {
          P.team = T; P.who = e.who ?? -1; P.shot = false; P.res = null; S.whistle(1);
          // (the kick that ends it, the kick that must go in: the ground goes quiet, the commentator says what rides on it)
          const stake = penStakes(P.kicks as [boolean[], boolean[]], T);
          if (stake) { S.duck(3.2); hud?.banner(stake === 'win' ? (ours ? 'Balle de match !' : `Balle de match · ${teams[T]}`) : (ours ? 'Tu dois marquer' : `${teams[T]} doit marquer`), stake === 'win' ? (ours ? 'good' : 'bad') : (ours ? 'bad' : 'good')); this.say(stake === 'win' ? 'pen_decisive' : 'pen_must', {}, 3); }
          return;
        }
        P.kicks[T].push(e.d === 'goal'); P.res = e.d ?? 'miss';
        if (e.d === 'goal') { hud?.banner(ours ? 'But !' : `But · ${teams[T]}`, ours ? 'good' : 'bad'); S.net(); S.crowd('goal'); this.cam.shake = 0.3; if (this.view && this.live) this.netHit(this.view); if (pt && ours) fx?.confetti(pt.x + this.dims().hx, pt.z); }
        else hud?.banner(e.d === 'save' ? (ours ? 'Arrêté…' : 'Quel arrêt !') : e.d === 'post' ? 'Poteau !' : (ours ? 'À côté…' : 'À côté !'), ours ? 'bad' : 'good');
        if (e.d !== 'goal') S.react(e.d === 'save' ? 'save' : e.d === 'post' ? 'post' : 'miss');
        S.duck(0); if (Math.random() < 0.7) this.say(e.d === 'goal' ? 'pen_goal' : e.d === 'save' ? 'pen_save' : 'pen_miss', {}, 2);
        return;
      }
      case 'goal': {
        const m = momentOf(e, teams, name, me);
        this.log.moments.push(`goal:${m?.title ?? ''}`); if (this.log.moments.length > 60) this.log.moments.shift();
        this.log.lastGoal = m?.line ?? null; football.cheer();
        const t = e.team ?? 0, sc = e.sc ?? v?.score ?? [0, 0];
        const gs = goalStory(e.d);
        this.story.goal({ team: t, who: e.who !== undefined ? short(e.who) || null : null, clock: e.c / 10, own: !!e.own, tag: gs.tag, sc: [sc[0], sc[1]] });
        // (a goal worth a second look — a volley, a strike from range, a man on his own: the match holds its breath for a moment; solo only)
        if (gs.big && this.local && !this.demo) this.slowT = 0.9;
        // (and the ground answers it twice: the roar, then the hands)
        if (gs.big && !this.demo) setTimeout(() => { if (this.live) this.sound.crowd('clap'); }, 1900);
        hud?.goal({ team: teams[t], color: TEAM_COLORS[t], scorer: e.own ? null : name(e.who ?? -1), line: scoreText(teams, sc as [number, number]), own: !!e.own, mine: !e.own && e.who === me, ...(gs.tag ? { how: gs.tag } : {}) }, () => { this.goalCam = null; hud?.endGoal(); });
        if (pt) fx?.confetti(pt.x + (t === 0 ? 1 : -1) * this.dims().hx, pt.z);
        return;
      }
      case 'full': {
        const sc = (e.sc ?? v?.score ?? [0, 0]) as [number, number], tab = e.d?.startsWith('tab:') ? e.d.slice(4).replace('-', '–') : null;
        // (level, then penalties: the shootout's winners)
        const win = team === null ? null : tab && e.team !== undefined ? e.team === team : sc[0] === sc[1] ? null : sc[team] > sc[1 - team];
        this.log.moments.push('full');
        if (tab && e.team !== undefined) hud?.banner(`${teams[e.team]} gagne aux tirs au but !`, win ? 'good' : 'bad');
        const secs = this.local?.match.seconds ?? FORMATS[this.local?.o.format ?? 'grand7'].seconds, grand = !this.dims().street;
        this.headline = grand && team !== null ? this.story.headline(team, sc, secs, tab ? win === true : null) : '';
        hud?.result({ title: tab ? (win ? 'Victoire aux tirs au but' : 'Défaite aux tirs au but') : win === null ? 'Match nul' : win ? 'Victoire !' : 'Défaite', line: scoreText(teams, sc) + (tab ? ` · t.a.b. ${tab}` : ''), win, ...(grand ? { headline: this.headline, story: this.story.lines(secs, teams) } : {}) });
        return;
      }
    }
  }
  /** The dust a pitch's ground gives (sand, concrete, turf). */
  private dustColor() { return this.hub === 'mermoz' ? 0x8fa877 : this.hub === 'plateau' ? 0xb9bcc0 : this.hub === 'almadies' ? 0xe8dcb8 : 0xd2b98c; }
  /** Per frame: the effects, the mini-map, a puff of dust when the body I steer cuts hard. */
  private drawExtras(v: CampView, dt: number) {
    const pt = this.pitch!; this.fx?.update(dt); this.drawThru();
    // DOFF burns: embers under whoever of that side has the ball, and behind the ball itself when it is struck
    if (!!this.dims().street && !this.demo) {
      const now = performance.now(), hot = this.sty.burn[0] > now ? 0 : this.sty.burn[1] > now ? 1 : -1;
      this.emberT -= dt;
      if (hot >= 0 && this.emberT <= 0) {
        this.emberT = 0.05;
        const o = v.ownTeam === hot ? v.players.find(q => q.sid === v.own) : null;
        if (o) this.fx?.dust(pt.x + o.x, pt.z + o.z, PITCH_GRASS, 0.3, Math.random() < 0.5 ? 0xff7a1a : 0xffd24a);
        if (Math.hypot(v.ball.vx, v.ball.vz) > 9 && this.lastTeam === hot) this.fx?.dust(pt.x + v.ball.x, pt.z + v.ball.z, PITCH_GRASS + v.ball.h, 0.22, 0xffa030);
      }
      // a power shot leaves its wake
      if (now - this.frappeAt < 900 && Math.hypot(v.ball.vx, v.ball.vz) > 12) this.fx?.dust(pt.x + v.ball.x, pt.z + v.ball.z, PITCH_GRASS + v.ball.h, 0.3, 0xffffff);
    }
    const me = this.feed?.me() ?? -1;
    // (Petit Camp filmed down the court shows all of it: no map)
    const lon = !!this.dims().street && ['street', 'pro'].includes(loadCam(this.experience()).preset);
    this.hud?.miniShown(!lon);
    if (!this.demo && !lon) this.hud?.minimap({ hx: this.dims().hx, hz: this.dims().hz, flip: this.camSide() < 0, ball: { x: v.ball.x, z: v.ball.z },
      players: v.players.map(q => ({ x: q.x, z: q.z, team: (q.team ?? this.cast.get(q.sid)?.team ?? 0) as 0 | 1, me: q.sid === me, keeper: q.sid >= CAMP_KEEPER_SID })) });
    // the sound of the play: feet near the camera's point, the crowd rising as the ball nears a goal
    let near = 0; for (const q of v.players) if (Math.hypot(q.x - this.cam.x, q.z - this.cam.z) < 6) near++;
    this.sound.steps(v.me ? Math.hypot(v.me.vx, v.me.vz) : 0, near);
    // (a stadium's pitch: the ground rises as the ball comes into the last third — and stays on edge through the last minutes of a close match)
    { const D = this.dims(), big = !D.street && D.hx > 25, deep = big ? clamp((Math.abs(v.ball.x) - 0.5 * D.hx) / (0.3 * D.hx), 0, 1) : clamp((Math.abs(v.ball.x) - 9) / 9, 0, 1);
      const secs = this.local?.match.seconds ?? 0, tense = big && secs > 0 && v.clock > 0.8 * secs && Math.abs(v.score[0] - v.score[1]) <= 1 ? 0.45 : 0;
      this.sound.excitement(v.phase === 'play' ? Math.max(deep, tense) : v.phase === 'shootout' ? 0.3 : 0); }
    if (v.phase === 'play' && v.ownTeam !== -1 && this.myTeam() !== null) {
      const ours = v.ownTeam === this.myTeam(), hxN = this.dims().street ? 9 : 0.55 * this.dims().hx, near = clamp((v.ball.x * this.dirOf(v.ownTeam) - hxN) / 9, 0, 1);
      const c = this.talk.danger(near, ours); if (c) this.sound.voice(c.cue, c);
    }
    if (v.phase === 'play' && v.ownTeam !== -1 && v.ownTeam !== this.myTeam() && v.ball.x * this.dirOf(v.ownTeam) > 4 && Math.random() < dt * 0.12) this.sound.call('mark');
    const p = v.me; if (!p) return;
    const sp = Math.hypot(p.vx, p.vz), f = Math.atan2(p.vx, p.vz);
    if (sp > 3.2 && this.turnV > 3.2 && Math.abs(wrapPi(f - this.turnF)) > 0.5 * dt * 60 * 0.06) this.fx?.dust(pt.x + this.glide.x, pt.z + this.glide.z, PITCH_GRASS, 0.25, this.dustColor());
    this.turnF = f; this.turnV = sp;
  }

  // ------------------------------------------------------------------ the four buttons, the band
  /** What the buttons are now: mine to play (my team has the ball, or had it last) or theirs to win back. */
  private mode(): 'att' | 'def' {
    const v = this.view, team = this.myTeam();
    if (!v || team === null) return 'att';
    // penalties: our kick, or our keeper's
    if (v.phase === 'shootout') return this.pen && this.pen.team !== team ? 'def' : 'att';
    // the ball was at my feet a beat ago (possession flickering as a man closes): □ is still the shot, ✕ the pass — never a tackle by surprise
    if (v.phase === 'play' && this.clock - this.myBallAt < 0.35) return 'att';
    // a set piece: the side taking it attacks (its taker's side), whoever touched it last
    if ((v.phase === 'restart' || v.phase === 'kickoff') && v.taker >= 0) { const tt = v.players.find(q => q.sid === v.taker)?.team ?? this.cast.get(v.taker)?.team; if (tt === 0 || tt === 1) return tt === team ? 'att' : 'def'; }
    const t = v.ownTeam !== -1 ? v.ownTeam : this.lastTeam;
    return t === -1 || t === team ? 'att' : 'def';
  }
  private tap(a: CampAction, p = 0.5) { if (this.live) this.act = { a, p }; }
  /** A pass or a lob to the teammate the line points at. */
  private pass(a: 'pass' | 'lob', p = a === 'lob' ? 0.6 : 0.5) {
    if (!this.live) return;
    // assisted: the man the line shows; semi-assisted: him if the stick points his way, else along the stick; manual: along the stick (MANUAL)
    const to = this.prefs.assist === 2 || this.passTo < 0 ? (this.prefs.assist === 0 ? -1 : MANUAL) : this.passTo;
    this.act = { a, p, ...(to >= 0 ? { to } : {}) };
  }
  /**
   * A button goes down (a finger, a key, a controller's button: `by`). With the ball (my team's): ✕ pass, □ shot (held to dose), ○ lob or cross,
   * △ through ball. Without it: ✕ held contain, □ standing tackle, ○ slide, △ held the keeper comes out. SPRINT held, GESTE, CHANGER.
   */
  private down(k: PadKey, by: string) {
    if (!this.live) return;
    // penalties: our kick — □ held for the power (✕ ○ △ a placed one), the stick aims; their kick — any of the four, our keeper dives where the stick points
    if (this.view?.phase === 'shootout' && (k === 'x' || k === 'sq' || k === 'ci' || k === 'tr')) {
      if (this.mode() === 'def') this.tap('pass', 0.5);
      else if (k === 'sq') { this.holdBy.add(by); if (this.hold < 0) this.hold = 0; }
      else this.tap('shot', 0.62);
      return;
    }
    const def = this.mode() === 'def';
    switch (k) {
      case 'x': if (def) this.containBy.add(by); else this.weigh('pass', by); break;
      case 'sq': if (def) this.tap('tackle'); else { this.holdBy.add(by); if (this.hold < 0) this.hold = 0; } break;
      // (our keeper has the ball: ○ is his medium ball — held, his long one; struck when let go, or at the full)
      case 'ci': if (def) this.tap('slide', 0.6); else if (this.keeperHas()) { this.passBy.add(by); this.passKind = 'lob'; if (this.passHold < 0) this.passHold = 0; } else this.weigh('lob', by); break;
      case 'tr': if (def) this.keeperBy.add(by); else this.tap('through'); break;
      case 'sprint': this.sprintBy.add(by); break;
      case 'skill': if (this.sprintBy.size && this.doffReady()) this.requestDoff(); else this.tap('dribble'); break;
      case 'doff': this.requestDoff(); break;
      case 'switch': this.tap('switch'); break;
    }
  }
  /** Our keeper has the ball (hands or feet): the buttons speak to him. */
  private keeperHas(): boolean { const v = this.view, t = this.myTeam(); return !!v && t !== null && v.phase === 'play' && v.own >= CAMP_KEEPER_SID && v.ownTeam === t; }
  /** ✕ or ○ with the ball: struck at once (assisted), or held for its weight (semi-assisted, manual: struck when let go). */
  private weigh(a: 'pass' | 'lob', by: string) {
    if (this.prefs.assist === 0) return this.pass(a);
    this.passBy.add(by); this.passKind = a; if (this.passHold < 0) this.passHold = 0;
  }
  private up(k: PadKey, by: string) {
    if ((k === 'x' || k === 'ci') && this.passBy.delete(by) && !this.passBy.size && this.passHold >= 0) {
      const p = clamp(0.2 + 0.8 * this.passHold / PASS_FULL, 0.2, 1); this.passHold = -1; this.pass(this.passKind, p);
    }
    if (k === 'x') this.containBy.delete(by);
    else if (k === 'tr') this.keeperBy.delete(by);
    else if (k === 'sprint') this.sprintBy.delete(by);
    else if (k === 'sq') {
      if (!this.holdBy.delete(by) || this.holdBy.size || this.hold < 0) return;
      this.fireShot();
    }
  }
  /** □ let go (or held to the full): the shot, its power from how long it was held — a tap a placed strike, never a weak roll. */
  private fireShot() {
    const p = SHOT_TAP + (1 - SHOT_TAP) * clamp(this.hold / SHOT_FULL, 0, 1); this.hold = -1;
    if (this.live) this.act = { a: 'shot', p };
  }
  /**
   * The run picks its own pace (no button needed): with the ball, the stick pushed right out and open grass ahead, he lets it out at full pace
   * after a stride; a man in front of him, a turn, the stick eased — back to close control at once. Without it, far from the ball, he runs it
   * down. SPRINT held is still a sprint, always. Sent as the sprint bit (the server's word on the run; the prediction the same).
   */
  private autoSprint(move: { x: number; z: number }, dt: number) {
    const v = this.view, sid = this.feed?.me() ?? -1, team = this.myTeam(), me = v?.me;
    let go = false, now = false;
    if (v && me && team !== null && v.phase === 'play' && this.stickMag > 0.8) {
      const ux = move.x / this.stickMag, uz = move.z / this.stickMag, sp = Math.hypot(me.vx, me.vz);
      if (v.own === sid) {
        let open = true;
        for (const q of v.players) {
          if ((q.team ?? this.cast.get(q.sid)?.team) === team || q.sid >= CAMP_KEEPER_SID) continue;
          const rx = q.x - me.x, rz = q.z - me.z, d = Math.hypot(rx, rz);
          if (d < 8 && (rx * ux + rz * uz) / (d || 1) > 0.2) { open = false; break; }        // (only real open grass: a beginner is not run into the defenders)
        }
        const straight = sp < 2 || (me.vx * ux + me.vz * uz) / sp > 0.75;
        go = open && straight;
      } else if (Math.hypot(v.ball.x - me.x, v.ball.z - me.z) > 7 && (v.ball.vx * (me.x - v.ball.x) + v.ball.vz * (me.z - v.ball.z)) / Math.hypot(me.x - v.ball.x, me.z - v.ball.z) < 3) { go = true; now = true; }   // (not with a pass on its way to me: met at a jog, a clean first touch)
    }
    this.autoT = go ? this.autoT + dt : 0;
    this.autoSpr = go && (now || this.autoT > 0.6);
  }
  private autoT = 0; private autoSpr = false;
  /** The buttons held, as the match reads them: 1 sprint (held, or the run's own), 2 the keeper comes out, 4 contain. */
  private holdBits() { return (this.sprintBy.size || this.autoSpr ? 1 : 0) | (this.keeperBy.size ? 2 : 0) | (this.containBy.size ? 4 : 0); }
  /** A controller, the football games' way: A/✕ pass, X/□ shoot, B/○ lob, Y/△ through ball; RT sprint, LB changer, RB geste. */
  private gamepad() {
    const g = readPad();
    if (!g) return;
    if (this.intro) { if (g.b.some(Boolean)) this.skipIntro(); return; }
    // (a menu over the match — the pause, a result — takes the controller: src/game/campPadNav.ts)
    // (and a button still held from the menu — the ✕ that pressed « Jouer » — is not a pass when the match takes over: only a new press counts)
    if (padMenuOpen()) { for (const k of Object.keys(this.pads) as PadKey[]) if (this.pads[k]) this.up(k, 'pad'); Object.assign(this.pads, { x: g.b[0], ci: g.b[1], sq: g.b[2], tr: g.b[3], switch: g.b[4], skill: g.b[5], sprint: g.b[7] || g.b[6], doff: g.b[10] || g.b[11] }); this.padStart = g.b[9]; return; }
    // (played with a controller — on a TV — the on-screen buttons step aside; a touch or a key brings them back)
    if (typeof document !== 'undefined' && !document.body.classList.contains('camp-ctl') && (g.b.some(Boolean) || Math.hypot(g.lx, g.ly) > 0.5)) {
      document.body.classList.add('camp-ctl');
      const back = () => { document.body.classList.remove('camp-ctl'); removeEventListener('pointerdown', back, true); removeEventListener('keydown', back, true); };
      addEventListener('pointerdown', back, true); addEventListener('keydown', back, true);
    }
    const B = (i: number) => !!g.b[i], P = this.pads;
    const now: Record<PadKey, boolean> = { x: B(0), ci: B(1), sq: B(2), tr: B(3), switch: B(4), skill: B(5), sprint: B(7) || B(6), doff: B(10) || B(11) };
    for (const k of Object.keys(now) as PadKey[]) { if (now[k] && !P[k]) this.down(k, 'pad'); else if (!now[k] && P[k]) this.up(k, 'pad'); }
    Object.assign(P, now);
    const start = B(9); if (start && !this.padStart) this.pause(); this.padStart = start;   // (Start / Options: the pause)
  }
  private padStart = false;
  private makePad() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    const pad = document.createElement('div');
    pad.id = 'campPad'; pad.className = 'cp'; pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', 'Commandes du match');
    const sym: Record<'x' | 'sq' | 'ci' | 'tr', string> = {
      x: '<path d="M7 7 L25 25 M25 7 L7 25"/>', sq: '<rect x="7" y="7" width="18" height="18" rx="2"/>', ci: '<circle cx="16" cy="16" r="9.5"/>', tr: '<path d="M16 6 L26.5 24.5 H5.5 Z"/>',
    };
    const name: Record<PadKey, string> = { x: 'Croix : passe, contenir', sq: 'Carré : tir, tacle', ci: 'Rond : centre, tacle glissé', tr: 'Triangle : profondeur, sortie du gardien', sprint: 'Sprint', skill: 'Geste technique', switch: 'Changer de joueur', doff: 'DOFF' };
    const keyOf: Record<PadKey, string> = { x: 'E', sq: 'F', ci: 'G', tr: 'R', sprint: '⇧', skill: 'C', switch: 'Q', doff: 'V' };
    const btn = (k: 'x' | 'sq' | 'ci' | 'tr') => `<button type="button" class="cp-b cp-${k}" data-a="${k}" aria-label="${name[k]}"><i class="cp-fill" aria-hidden="true"></i><svg viewBox="0 0 32 32" aria-hidden="true">${sym[k]}</svg><kbd aria-hidden="true">${keyOf[k]}</kbd></button>`;
    const pill = (k: 'sprint' | 'skill' | 'switch', label: string) => `<button type="button" class="cp-p cp-${k}" data-a="${k}" aria-label="${name[k]}">${label}<kbd aria-hidden="true">${keyOf[k]}</kbd></button>`;
    pad.innerHTML = btn('tr') + btn('sq') + btn('ci') + btn('x') + pill('switch', 'CHANGER') + pill('sprint', 'SPRINT') + pill('skill', 'GESTE') +
      `<button type="button" class="cp-p cp-doff" data-a="doff" aria-label="DOFF"><i class="cp-doff-m" aria-hidden="true"></i><span>DOFF</span><kbd aria-hidden="true">V</kbd></button>`;
    if (typeof pad.addEventListener !== 'function') return;
    for (const b of pad.querySelectorAll<HTMLButtonElement>('[data-a]')) {
      const a = b.dataset.a as PadKey;
      b.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
        b.classList.add('down');
        this.log.taps[a] = (this.log.taps[a] ?? 0) + 1;
        if (a === 'skill' && e.pointerType === 'touch' && this.dims().street && this.feed?.kind === 'local' && this.mode() === 'att') {
          if (this.skillTouch === null) this.skillTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, sid: this.feed.me() };
          return;
        }
        this.down(a, `p${e.pointerId}`);
      });
      const up = (e: PointerEvent) => {
        const g = this.skillTouch;
        if (a === 'skill' && g?.id === e.pointerId) {
          this.skillTouch = null;
          if (e.type === 'pointerup' && this.live && this.view?.phase === 'play' && g.sid !== null && this.feed?.me() === g.sid && this.view.own === g.sid) {
            this.tap('dribble', TOUCH_SKILL[touchSkill(e.clientX - g.x, e.clientY - g.y)]);
          }
        }
        b.classList.remove('down'); this.up(a, `p${e.pointerId}`); b.blur();
      };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(ev, up);
      b.addEventListener('contextmenu', e => e.preventDefault());
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
    }
    this.pad = pad;
  }
  private showPad(on: boolean) {
    const pad = this.pad; if (!pad) return;
    if (on && !pad.isConnected) { const bar = document.getElementById('actbar'); if (!bar) return; bar.appendChild(pad); }
    if (on !== this.padShown) { this.padShown = on; pad.classList.toggle('on', on); if (!on) this.letGo(); this.padKey = ''; }
    if (!on) return;
    // the look never changes; only the shot's dose fills □, and a held button shows held
    // Petit Camp: the DOFF button fills with the meter, and beats when it is ready
    const df = pad.querySelector<HTMLElement>('.cp-doff'), tm = this.myTeam(), st = !!this.dims().street && tm !== null;
    pad.classList.toggle('touch-freestyle', st && this.feed?.kind === 'local');
    if (df) {
      const burn = st ? clamp((this.sty.burn[tm!] - performance.now()) / (STYLE.doffTime * 1000), 0, 1) : 0, m = st ? (burn > 0 ? burn : this.sty.meter[tm!]) : 0;
      const ready = st && burn <= 0 && m >= 1;
      const key = `${st}|${Math.round(m * 40)}|${burn > 0}|${ready}`;
      if (key !== this.doffKey) { this.doffKey = key; df.classList.toggle('show', st); df.style.setProperty('--m', `${Math.round(m * 100)}%`); df.classList.toggle('ready', ready); df.setAttribute('aria-label', burn > 0 ? 'DOFF actif' : ready ? 'DOFF prêt' : `DOFF ${Math.floor(m * 100)} %`); df.classList.toggle('burn', burn > 0); }
    }
    const sq = pad.querySelector<HTMLElement>('.cp-sq');
    if (sq) { const pct = this.hold >= 0 ? Math.round(clamp(this.hold / SHOT_FULL, 0, 1) * 20) * 5 : 0; sq.style.setProperty('--p', `${pct}%`); sq.classList.toggle('charge', this.hold >= 0); sq.classList.toggle('frappe', st && this.hold >= 0 && SHOT_TAP + (1 - SHOT_TAP) * clamp(this.hold / SHOT_FULL, 0, 1) >= POWER_SHOT); }
    pad.querySelector('.cp-sprint')?.classList.toggle('held', this.sprintBy.size > 0 || this.autoSpr);
    // Petit Camp: GESTE wakes with the ball at my feet, and beats when a man comes at me — the moment for a move; until a few moves have been
    // made, a word says how (on the button with a finger; with a controller or keys, said once: the on-screen pad is not there to point at)
    {
      const v = this.view, me = this.feed?.me() ?? null, sk = pad.querySelector<HTMLElement>('.cp-skill');
      let live = false, now = false;
      if (st && !this.demo && v && v.me && me !== null && v.phase === 'play' && v.own === me) {
        live = true;
        const fx = Math.sin(v.me.f), fz = Math.cos(v.me.f);
        for (const q of v.players) {
          if ((q.team ?? this.cast.get(q.sid)?.team) === tm) continue;
          const dx = q.x - v.me.x, dz = q.z - v.me.z, dd = Math.hypot(dx, dz);
          if (dd < 3.4 && (dx * fx + dz * fz) / (dd || 1) > 0.2) { now = true; break; }
        }
      }
      const teach = now && this.gestes < 3, ctl = typeof document !== 'undefined' && document.body.classList.contains('camp-ctl'), touch = typeof document !== 'undefined' && document.body.classList.contains('touch');
      const key = `${live}|${now}|${teach && !ctl && touch}`;
      if (sk && key !== this.gesteKey) {
        this.gesteKey = key; sk.classList.toggle('live', live); sk.classList.toggle('now', now);
        let tip = pad.querySelector<HTMLElement>('.cp-tip');
        if (!tip) { tip = document.createElement('div'); tip.className = 'cp-tip'; tip.setAttribute('aria-hidden', 'true'); tip.innerHTML = '<b>GESTE</b> tape ou glisse ↑ ← → ↓'; pad.appendChild(tip); }
        tip.classList.toggle('on', teach && !ctl && touch);
      }
      if (teach && (ctl || !touch) && !this.gesteSaid) { this.gesteSaid = true; this.ctx?.toast(ctl ? '🎮 R1 = GESTE : un geste quand un défenseur arrive (le stick choisit lequel)' : '⌨️ C = GESTE : un geste quand un défenseur arrive (la direction choisit lequel)'); }
    }
    const mode = this.mode();
    if (mode === this.padKey) return;
    // the ball changed hands: what was held for the other side lets go (a shot being dosed, contain, the keeper)
    if (mode === 'def' && this.hold >= 0) { this.holdBy.clear(); this.hold = -1; }
    if (mode === 'def' && this.passHold >= 0) { this.passBy.clear(); this.passHold = -1; }
    if (mode === 'att') { this.keeperBy.clear(); this.containBy.clear(); }
    this.padKey = mode; pad.dataset.mode = mode;
  }
  /** The scoreboard (src/game/campHud.ts): a match being played here, or the end of mine (its result shown a few seconds). */
  private drawBand(playing: boolean, l: CampLobbyView | null) {
    if (!this.hud && typeof document !== 'undefined' && document.getElementById('ui')) this.hud = new CampHud(document.getElementById('ui'), { onDoff: () => this.requestDoff(), onQuit: () => this.pause(), now: () => this.clock * 1000 });
    const hud = this.hud; if (!hud) return;
    const c = campSession.client, v = this.view, feed = this.feed;
    const period = (vv: CampView | null) => !vv ? 'Coup d’envoi' : vv.phase === 'shootout' ? 'Tirs au but' : vv.phase === 'over' ? 'Terminé' : vv.phase === 'half' ? 'Mi-temps' : vv.half === 1 ? '1re mi-temps' : '2e mi-temps';
    let teams: [string, string], sc: [number, number], per: string, net = '';
    if (playing && feed?.kind === 'local') { teams = feed.teams(); sc = v?.score ?? [0, 0]; per = period(v); }
    else {
      const recent = !!c?.state.result && performance.now() - this.overAt < 10_000;
      const ours = !!l && (l.match === campSession.mine || l.match === this.resultShown);
      const show = !!c && ours && (playing || (l!.state === 'over' && (recent || !c.state.result)) && this.wasOrIs());
      if (!show) { hud.show(false); return; }
      net = c!.state.status === 'open' ? '' : 'Reconnexion…';
      teams = l!.teams; sc = c!.state.result?.score ?? v?.score ?? [0, 0];
      per = l!.state === 'over' ? (c!.state.result ? 'Terminé' : 'Résultat en attente…') : period(v);
    }
    hud.show(true); hud.setMyTeam(this.myTeam());
    { const now = performance.now(), S = this.sty, street = playing && !!this.dims().street && !this.demo, fr = (i: 0 | 1) => clamp((S.burn[i] - now) / (STYLE.doffTime * 1000), 0, 1);
      hud.style(street ? { style: S.style, meter: S.meter, burn: [fr(0), fr(1)], mine: this.myTeam() } : null);
      // how to: the moves GESTE gives now, by the stick — the bigger ones while a chain is live (or DOFF burns)
      const me = feed?.me() ?? null, mine = street && this.prefs.mode === 'practice' && this.prefs.hints && v && me !== null && v.own === me && v.phase === 'play', tm = this.myTeam();
      hud.hint(!mine ? 'off' : v!.ball.h > 0.45 ? 'air' : now - this.mySkillAt < 1800 || (tm !== null && fr(tm) > 0) ? 'chain' : 'base', feed?.kind === 'local' && typeof document !== 'undefined' && document.body.classList.contains('touch')); }
    hud.pens(this.pen && v && (v.phase === 'shootout' || v.phase === 'over') ? { teams, kicks: this.pen.kicks, turn: v.phase === 'shootout' ? this.pen.team : null } : null);
    hud.score({ teams, colors: [TEAM_COLORS[0], TEAM_COLORS[1]], score: sc, clock: v ? clockText(v.clock) : '0:00', period: per, solo: feed?.kind === 'local', ...(net ? { net } : {}) });
  }
  private wasOrIs() { return this.live || this.wasPlay || (!!this.resultShown && this.resultShown === campSession.client?.state.match) || !!campSession.client?.state.roster; }

  // ------------------------------------------------------------------ cleaning up
  private dropBody(b: Body) {
    const h = b.h, materials = new Set<THREE.Material>(), skeletons = new Set<THREE.Skeleton>();
    h.group.traverse(o => { const m = o as THREE.SkinnedMesh;
      if (m.isMesh) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat instanceof THREE.MeshLambertMaterial) materials.add(mat);
      if (m.isSkinnedMesh) skeletons.add(m.skeleton);
    });
    h.group.removeFromParent();
    for (const mat of materials) mat.dispose(); for (const s of skeletons) s.dispose();
    h.dispose();
  }
  private dropBodies() { for (const b of this.bodies.values()) this.dropBody(b); this.bodies.clear(); this.dropFootballers(); }
  private freeBall() {
    this.fx?.dispose(); this.fx = null;
    const b = this.ball;
    for (const m of [this.blob, this.halo, this.ring, this.target, this.mark, this.line, this.arrow, this.arc, this.thru]) if (m) { m.removeFromParent(); m.geometry.dispose(); ((m.material as THREE.MeshBasicMaterial).map)?.dispose(); (m.material as THREE.Material).dispose(); }
    this.blob = this.halo = this.ring = this.target = this.mark = this.line = this.arrow = this.thru = null; this.arc = null;
    if (!b) return;
    this.ball = null; b.removeFromParent();
    const m = b.material as THREE.MeshLambertMaterial;
    b.geometry.dispose(); m.map?.dispose(); m.dispose();
  }

  // ------------------------------------------------------------------ checks (window.__dakar, ?debug)
  debug(): Record<string, unknown> {
    return {
      grandCamp: {
        /** The touchline's cost: ms per update of its crowd (n updates at 60 Hz, the camera as it is). */
        crowdBench: (n = 120) => { const c = this.crowd, cam = this.ctx?.camera; if (!c || !cam) return null; const t0 = performance.now(); for (let i = 0; i < n; i++) c.update(1 / 60, cam, null); return +((performance.now() - t0) / n).toFixed(3); },
        info: () => {
          const c = campSession.client, v = this.view, s = c?.state, pt = this.pitch;
          const foreign = [...this.bodies.values()].map(b => ({ sid: b.sid, full: b.h.group.visible && (b.h.group.children.find(o => o.name === 'Scene') ?? b.h.group.children[0])?.visible !== false }));
          return {
            enabled: campSession.enabled, mine: campSession.mine, live: this.live, feed: this.feed?.kind ?? null, status: s?.status ?? null, match: s?.match ?? null, state: s?.lobby?.state ?? null, sid: this.feed?.me() ?? s?.sid ?? null, seat: s?.sid ?? null, ctl: v?.ctl ?? [],
            phase: v?.phase ?? null, clock: v ? +v.clock.toFixed(1) : null, score: s?.result?.score ?? v?.score ?? null, result: s?.result ?? null, money: s?.money.map(m => ({ ...m })) ?? [],
            me: v?.me && pt ? { x: +(pt.x + v.me.x).toFixed(2), z: +(pt.z + v.me.z).toFixed(2) } : null, pos: this.ctx ? { x: +this.ctx.player.pos.x.toFixed(2), z: +this.ctx.player.pos.z.toFixed(2) } : null,
            ball: v && pt ? { x: +(pt.x + v.ball.x).toFixed(2), z: +(pt.z + v.ball.z).toFixed(2), own: v.own } : null, pitch: pt, hub: this.hub, passTo: this.passTo, crowd: this.crowd?.info() ?? null,
            players: v?.players.length ?? 0, bodies: this.bodies.size + this.fbs.size, footballers: this.fbs.size, full: foreign.filter(f => f.full).length, figures: foreign.filter(f => !f.full).length,
            pad: this.padShown, padMode: this.padKey, band: typeof document !== 'undefined' ? (document.querySelector<HTMLElement>('.chud.on')?.innerText ?? null) : null, atPitch: this.atPitch(NEAR_M), hold: +this.hold.toFixed(2), autoSprint: this.autoSpr,
            log: { ...this.log, sent: { ...this.log.sent }, taps: { ...this.log.taps }, moments: [...this.log.moments], gaps: this.log.gaps.slice(-20) }, sounds: { ...this.sound.played },
            wire: c ? Object.fromEntries(Object.entries(c.wire).map(([k, w]) => [k, { ...w }])) : {}, events: s?.events.length ?? 0,
          };
        },
        inviteTags: (tags: string[]) => campSession.invite(tags),
        leaveAndForget: async () => { const r = await campSession.leave(); (campSession as unknown as { forget(): void }).forget(); campSession.client?.close(); return r; },
        organize: (terms: Parameters<typeof campSession.create>[0]) => campSession.create(terms),
        /** Scene setting for the checks: the lobbies listed here, a place taken in one, « Prêt », the organizer's « Lancer le match ». */
        list: () => campSession.list(),
        join: async (match: string, team?: 0 | 1) => { campSession.view(match); for (let i = 0; i < 100 && campSession.client?.state.lobby?.match !== match; i++) await new Promise(r => setTimeout(r, 50)); return campSession.join(team); },
        ready: () => campSession.ready(),
        go: () => campSession.client?.go() ?? null,
        lobby: () => campSession.client?.state.lobby ?? null,
        dropSocket: (holdMs = 0) => {
          const c = campSession.client as unknown as { ws: WebSocket | null; attempt: number; drop(code: number, reason: string): void } | null, had = !!c?.ws;
          if (c && holdMs > 0) c.attempt = Math.max(c.attempt, holdMs >= 5000 ? 4 : holdMs >= 2500 ? 3 : 2);
          c?.drop(4003, 'Dropped (check)');
          return had;
        },
        view: () => {
          const v = this.view, pt = this.pitch, f = this.feed; if (!v || !pt || !f) return null;
          return { sid: f.me(), own: v.own, ownTeam: v.ownTeam, taker: v.taker, phase: v.phase, clock: v.clock, score: v.score, ball: { x: pt.x + v.ball.x, z: pt.z + v.ball.z, h: v.ball.h, vx: v.ball.vx, vz: v.ball.vz }, me: v.me ? { x: pt.x + v.me.x, z: pt.z + v.me.z, f: v.me.f } : null,
            players: v.players.map(p => ({ sid: p.sid, team: p.team, x: pt.x + p.x, z: pt.z + p.z, st: p.st, k: KICK_KINDS[p.k] })), team: this.myTeam() };
        },
        /** The match graphics shown on demand (the checks' pictures of the goal and full-time bands). */
        hudShow: (k: 'goal' | 'result' | 'banner') => { const h = this.hud, f = this.feed; if (!h || !f) return false; const T = f.teams();
          if (k === 'goal') h.goal({ team: T[0], color: TEAM_COLORS[0], scorer: 'Moussa Diop', line: scoreText(T, [1, 0]), own: false, mine: false }, () => h.endGoal());
          else if (k === 'result') h.result({ title: 'Victoire !', line: scoreText(T, [2, 1]), win: true }); else h.banner('Petit pont !', 'good'); return true; },
        /** Each match body's gait this frame (the running checks): where it stands, how fast the match moves it, the gait's own reading. */
        footballers: () => [...this.fbs.values()].map(b => { const g = b.fb.group; return { sid: g.userData.campSid as number, x: g.position.x, y: g.position.y, z: g.position.z, f: g.rotation.y, ...b.fb.info() }; }),
        gaits: () => [...this.bodies.values()].map(b => ({ sid: b.sid, x: b.h.group.position.x, z: b.h.group.position.z, f: b.h.group.rotation.y, vx: b.p?.vx ?? 0, vz: b.p?.vz ?? 0, st: b.p?.st ?? 0, g: b.h.gaitInfo(), clip: (b.h as unknown as { clipName: string }).clipName })),
        /** A solo match now (the checks, the preview): the player is put at the pitch first. */
        solo: (o?: Parameters<GrandCamp['startSolo']>[0]) => this.startSolo(o),
        endSolo: () => this.endSolo(),
        /** Slow motion for the checks (a solo match at `k` of its pace; 1: normal). */
        slow: (k: number) => { this.slowK = clamp(k, 0.02, 1); },
        /** The teams' entrance being shown (null: none): its clock, its shot. */
        entrance: () => { const I = this.intro; if (!I) return null; const sh = I.shotAt(this.introT); return { t: this.introT, total: I.total, kind: sh.kind, variant: sh.variant, who: sh.who, u: (this.introT - sh.t0) / (sh.t1 - sh.t0), shots: I.shots.map(q => q.kind) }; },
        skipEntrance: () => this.skipIntro(),
        entranceRaw: () => this.intro,
        /** The solo match's engine itself (the checks stage a shot, a duel). */
        engine: () => this.local?.match.sim ?? null,
        match: () => this.local?.match ?? null,
        /** The solo match's own numbers (the engine's statistics, its events so far). */
        soloStats: () => this.local ? { stats: { ...this.local.match.sim.stats }, score: this.local.match.score, clock: this.local.match.clock, phase: this.local.match.phase, events: this.local.match.events.length } : null,
        /** An action as the pad would ask it (the checks' scripted player). */
        tap: (a: CampAction, p = 0.5) => { this.act = { a, p }; },
        /** A button as a finger has it (the checks' scripted player). */
        btn: (k: PadKey, on: boolean) => { if (on) this.down(k, 'check'); else this.up(k, 'check'); },
        cam: () => ({ ...this.cam, side: this.camSide() }), camP: camRig(loadCam(this.experience()), this.dims().hx), camPrefs: () => loadCam(this.experience()),
        /** The match's screen and sound (checks): the goal card up, the sound's own summary. */
        hudInfo: () => ({ goal: this.hud?.goalShown ?? false }), sound: () => this.sound.info(),
      },
    };
  }
}

/** The server's match as a feed: the roster's people from the lobby (their look, their name), the AI's bodies from the match's seed. */
class OnlineFeed implements CampFeed {
  readonly kind = 'online' as const;
  private list: FeedPlayer[] = []; private n = -1;
  constructor(private c: CampClient) {}
  get hub(): HubId { return this.c.state.lobby?.terms.hub ?? 'corniche'; }
  teams(): [string, string] { return this.c.state.lobby?.teams ?? ['Rouge', 'Jaune']; }
  pitch(): PitchDims { const f = this.c.state.format; return isCampFormat(f) ? pitchFor(f, this.hub) : PITCH; }
  me() { return this.c.body(); }
  cast(): FeedPlayer[] {
    const s = this.c.state, r = s.roster ?? [], l = s.lobby;
    if (r.length === this.n) return this.list;
    this.n = r.length;
    const seed = parseInt((s.match ?? '0').slice(0, 8), 16) | 0, used = new Set<string>();
    this.list = r.map(e => {
      const who = e.tag ? l?.players.find(p => p.tag === e.tag) : undefined;
      if (who && !e.ai) return { sid: e.sid, team: e.team, keeper: false, ai: false, name: who.name, look: who.look, app: who.app ?? null, tag: who.tag };
      let a = campAiPlayer(seed, e.sid);
      for (let i = 1; used.has(a.name) && i < 30; i++) a = campAiPlayer(seed + i, e.sid);
      used.add(a.name);
      return { sid: e.sid, team: e.team, keeper: !!e.keeper, ai: true, name: a.name, look: a.look };
    });
    return this.list;
  }
  view() { return this.c.view(); }
  body() { return this.c.predict(); }
  input(mx: number, mz: number, f: number, a?: CampAction, p?: number, hold?: number, to?: number) { this.c.input(mx, mz, f, a, p, hold, to); }
  onEvent(fn: (e: CampEvent) => void) { return this.c.onEvent(fn); }
}

const placeName = (hub: HubId | null | undefined) => (hub ? (HUB_NAMES[hub] ?? hub).split(' · ')[0] : 'Dakar');

export const grandCamp = new GrandCamp();
