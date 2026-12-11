import type { Tactic } from '../multiplayer/campTactics';
import type { Surface } from '../game/footballSim';
import type { PitchDims } from '../game/footballSim';
import { FORMATS, type CampFormat } from '../multiplayer/campFormats';
import type { Archetype } from '../multiplayer/campEngine';
import type { HubId } from '../core/types';
import { CampMatch, CAMP_KEEPER_SID, isAiSid } from '../multiplayer/campMatch';
import { ENGINE_DT } from '../multiplayer/campEngine';
import { CAMP_MATCH, campSurface, wrapAngle, type CampAction, type CampBody, type CampEvent } from '../multiplayer/campProtocol';
import type { CampView, CampViewPlayer } from './campClient';
import { rng } from '../core/rng';

/**
 * Grand Camp 2: a match played on this device — one person and the AI (« Match solo »). No server, no money: the same match object the server runs
 * (src/multiplayer/campMatch.ts) stepped here at the engine's own rate, so the football is the same game online and off.
 *
 * `CampFeed` is what the world's side (src/game/grandCamp.ts) draws and plays a match through, wherever it runs: this local match, or the server's
 * (src/online/campClient.ts, adapted in grandCamp.ts).
 */
export interface FeedPlayer { sid: number; team: 0 | 1; keeper: boolean; ai: boolean; name: string; look: number; app?: string | null; tag?: string }
export interface CampFeed {
  readonly kind: 'local' | 'online';
  readonly hub: HubId;
  teams(): [string, string];
  /** My pitch number (null: not on the pitch). */
  me(): number | null;
  cast(): FeedPlayer[];
  view(): CampView | null;
  /** My body now (a solo match: where the engine has it; the server's: predicted from my unanswered sticks), fresh at every call. */
  body(): CampBody | null;
  /** The stick, an action, the buttons held (1 SPRINT, 2 « Sortie gardien »). */
  input(mx: number, mz: number, f: number, a?: CampAction, p?: number, hold?: number, to?: number): void;
  onEvent(fn: (e: CampEvent) => void): () => void;
  /** The pitch played on (its measures: the street's, or Grand Camp's larger ones). */
  pitch(): PitchDims;
}

/** First names of the neighbourhood's players (the AI's bodies). */
export const CAMP_AI_NAMES = ['Modou', 'Ibou', 'Pape', 'Cheikh', 'Mamadou', 'Ousmane', 'Lamine', 'Babacar', 'Assane', 'Moussa', 'Khadim', 'Abdou', 'Saliou', 'Idrissa', 'Fallou', 'Demba', 'Aliou', 'Serigne', 'Malick', 'Youssou', 'Sadio', 'Kalidou', 'Ismaïla', 'Gana'] as const;
/** The name and the look of an AI's body, the same on every device of a match (from the match's seed and the pitch number). */
export function campAiPlayer(seed: number, sid: number): { name: string; look: number } {
  const r = rng((seed | 0) * 31 + sid * 7919);
  r();
  return { name: CAMP_AI_NAMES[Math.floor(r() * CAMP_AI_NAMES.length)], look: Math.floor(r() * 12) };
}

export interface LocalOptions {
  hub: HubId; perSide: number; level: 0 | 1 | 2; team: 0 | 1;
  /** Petit Camp or Grand Camp's format (src/multiplayer/campFormats.ts); my side's shape. */
  format?: CampFormat; formation?: string;
  /** Grand Camp: my side's way of playing (src/multiplayer/campTactics.ts). */
  tactic?: Tactic;
  /** The ground's own (a Grand Camp stadium's sand or grass); else the district's. */
  surface?: Surface;
  name: string; look: number; app?: string | null;
  seed?: number; seconds?: number; goals?: number; teams?: [string, string];
  /** Petit Camp: the ball comes back off the walls; a keeper each (and the bigger goal). */
  walls?: boolean; keepers?: boolean;
  /** The kind of footballer I am (src/multiplayer/campEngine.ts ARCHETYPES; none: the striker's place). */
  arch?: Archetype;
}
export const LOCAL_SID = 1;

export class LocalCamp implements CampFeed {
  readonly kind = 'local' as const;
  readonly hub: HubId;
  readonly match: CampMatch;
  readonly seed: number;
  readonly level: 0 | 1 | 2;
  private names: [string, string];
  private players: FeedPlayer[];
  private listeners = new Set<(e: CampEvent) => void>();
  private acc = 0; private seq = 0;
  /** The bodies one engine step ago (drawn between the two). */
  private prev = new Map<number, { x: number; z: number; f: number }>(); private prevBall = { x: 0, z: 0, h: 0 };

  constructor(readonly o: LocalOptions) {
    this.hub = o.hub; this.level = o.level;
    this.seed = o.seed ?? ((Date.now() & 0x7fffffff) || 1);
    this.names = o.teams ?? ['Rouge', 'Jaune'];
    this.match = new CampMatch([{ sid: LOCAL_SID, team: o.team, ...(o.arch ? { arch: o.arch } : {}) }], { seed: this.seed, court: o.hub, ...(o.walls !== undefined ? { walls: o.walls } : {}), ...(o.keepers !== undefined ? { keepers: o.keepers } : {}), ...(o.format ? { format: o.format } : { perSide: o.perSide }), level: o.level, ...(o.tactic ? { tactic: (o.team === 0 ? [o.tactic, null] : [null, o.tactic]) as [Tactic | null, Tactic | null] } : {}), surface: o.surface ?? (o.format && FORMATS[o.format].experience === 'grand' ? 'turf' : campSurface(o.hub)), hz: 60,
      ...(o.seconds !== undefined || !o.format ? { seconds: o.seconds ?? CAMP_MATCH.seconds } : {}), ...(o.goals !== undefined || !o.format ? { goals: o.goals ?? CAMP_MATCH.goals } : {}),
      ...(o.formation && o.format ? { formation: [o.formation, FORMATS[o.format].formations[(this.seed >>> 3) % Math.max(1, FORMATS[o.format].formations.length)] ?? o.formation] as [string, string] } : {}) });
    const used = new Set<string>();
    this.players = this.match.cast.map(c => {
      if (!c.ai) return { sid: c.sid, team: c.team, keeper: false, ai: false, name: o.name, look: o.look, app: o.app ?? null };
      let a = campAiPlayer(this.seed, c.sid);
      for (let i = 1; used.has(a.name) && i < 30; i++) a = campAiPlayer(this.seed + i, c.sid);
      used.add(a.name);
      return { sid: c.sid, team: c.team, keeper: c.keeper, ai: true, name: a.name, look: a.look };
    });
    this.remember();
    for (const e of this.match.events) this.tell(e);
  }
  teams() { return this.names; }
  /** The body I steer now (it changes: a pass's receiver, CHANGER). */
  me() { return this.match.bodyOf(LOCAL_SID); }
  cast() { return this.players; }
  onEvent(fn: (e: CampEvent) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  pitch(): PitchDims { return this.match.sim.P; }
  private tell(e: CampEvent) { for (const fn of [...this.listeners]) { try { fn(e); } catch { /* a listener's error is its own */ } } }
  get over() { return this.match.stage === 'over'; }

  input(mx: number, mz: number, f: number, a?: CampAction, p = 0.6, hold = 0, to = -1) { this.match.input(LOCAL_SID, ++this.seq, mx, mz, wrapAngle(f), a, p, hold, to); }
  /** Advances the match by `dt` seconds of the frame (a hidden tab's long frame is not caught up: a quarter of a second at most). */
  step(dt: number) {
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= ENGINE_DT) {
      this.acc -= ENGINE_DT;
      this.remember();
      for (const e of this.match.stepOnce()) this.tell(e);
    }
  }
  body(): CampBody | null { const p = this.match.sim.get(this.me()); return p ? { x: p.x, z: p.z, vx: p.vx, vz: p.vz, f: p.f } : null; }
  private remember() {
    const s = this.match.sim;
    for (const p of s.players) { const q = this.prev.get(p.id); if (q) { q.x = p.x; q.z = p.z; q.f = p.f; } else this.prev.set(p.id, { x: p.x, z: p.z, f: p.f }); }
    this.prevBall.x = s.ball.x; this.prevBall.z = s.ball.z; this.prevBall.h = s.ball.h;
  }
  view(): CampView {
    const s = this.match.sim, u = Math.min(1, this.acc / ENGINE_DT), b = s.ball, B = this.prevBall;
    const L = (a: number, c: number) => a + (c - a) * u;
    // a cut (a kick-off's places, the ball put on a spot) is not drawn as a glide
    const jump = (ax: number, az: number, cx: number, cz: number) => Math.hypot(cx - ax, cz - az) > 1.5;
    const players: CampViewPlayer[] = s.players.map(p => {
      const q = this.prev.get(p.id) ?? p, j = jump(q.x, q.z, p.x, p.z);
      return { sid: p.id, team: p.team, x: j ? p.x : L(q.x, p.x), z: j ? p.z : L(q.z, p.z), vx: p.vx, vz: p.vz, f: j ? p.f : wrapAngle(q.f + wrapAngle(p.f - q.f) * u),
        st: p.st, t: p.t, d: p.d, k: p.k, side: p.side, hit: p.hit, lx: p.lx, lz: p.lz };
    });
    const mine = this.me(), me = players.find(p => p.sid === mine) ?? null, bj = jump(B.x, B.z, b.x, b.z);
    return {
      k: s.tick, phase: this.match.phase, clock: s.clock, half: s.half, score: this.match.score,
      ball: { x: bj ? b.x : L(B.x, b.x), z: bj ? b.z : L(B.z, b.z), h: bj ? b.h : L(B.h, b.h), vx: b.vx, vz: b.vz, vh: b.vh }, players,
      me: me ? { x: me.x, z: me.z, vx: me.vx, vz: me.vz, f: me.f } : null, own: s.owner, ownTeam: s.ownerTeam() ?? -1, taker: s.setPiece() ? s.taker : -1, ctl: [[LOCAL_SID, mine]],
    };
  }
}
export { isAiSid, CAMP_KEEPER_SID };
