/**
 * Grand Camp — the teams' entrance, filmed (pure: a plan made once, then read at a time; nothing of the DOM, of three.js or of the match's
 * engine — the match waits, or its server holds the kick-off, while this is shown: src/game/grandCamp.ts).
 *
 * Five shots, cut as a broadcast cuts them, on the stadium the match is played in and with the bodies that will play it:
 *   1. `tunnel`  — both sides wait in two files where they come out (the passage through the stand of a full ground; outside the gate of a
 *                  neighbourhood ground): they hop on their toes, roll their necks, clap — each his own way;
 *   2. `walk`    — they walk out side by side between the people and the flags;
 *   3. `face`    — the captains and the men to watch, close: a fist on the heart, a finger to the sky, hands on the hips;
 *   4. `versus`  — both sides in one line before the stand, the two names on the screen;
 *   5. `kickoff` — every man in his place; the camera goes to the one the match is played with.
 * A rematch has the short one (the walk, the names, the kick-off). Which camera films each shot, who is shown first, what each man does while
 * he waits: drawn from the match's seed — two matches do not open the same way.
 *
 * Frame: the pitch's (x along it, z across, metres from its centre; y above the grass). A body's facing is atan2(x, z) of where it looks.
 */
export interface EntranceGate { kind: 'tunnel' | 'gate'; x: number; side: 1 | -1; z: number; half: number; depth: number }
export interface EntrancePlayer { sid: number; team: 0 | 1; keeper: boolean; star?: boolean; x: number; z: number; f: number }
export interface EntranceInput {
  seed: number; mode: 'full' | 'short';
  /** The time there is for it (an online match: the server's hold before the kick-off); unset: the mode's own length. */
  total?: number;
  hx: number; hz: number; gate: EntranceGate;
  players: readonly EntrancePlayer[];
  /** The body the person steers (their side's captain here), or null. */
  me: number | null;
  /** The touchline the match's camera films from (the last shot starts on that side). */
  camSide: 1 | -1;
}
export type ShotKind = 'tunnel' | 'walk' | 'face' | 'versus' | 'kickoff';
export interface Shot { kind: ShotKind; t0: number; t1: number; variant: number; who: number }
export interface EntrancePose { x: number; z: number; f: number; vx: number; vz: number; move: string | null; mt: number }
export interface EntranceCam { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number }

/** The lengths (s): the whole entrance is between eight and twelve seconds, a rematch's about four. */
export const ENTRANCE = { tunnel: 2.2, walk: 2.7, face: 1.25, versus: 1.8, kickoff: 1.3, shortWalk: 1.7, shortVersus: 1.4, shortKickoff: 1.1, walkSpeed: 1.5, gap: 1.15 } as const;
/** What a man does while he waits (src/game/footballClips.ts), in the file and in the line; what the one the camera is on does. */
export const WAITING = ['IntroBounce', 'IntroNeck', 'IntroClap', 'IntroShake', null] as const;
export const IN_LINE = ['IntroHips', null, 'IntroNeck', null] as const;
export const FEATURED = ['IntroFocus', 'IntroPoint', 'IntroClap', 'IntroHips'] as const;

const mix = (a: number, b: number) => { let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; return (h >>> 0) / 4294967296; };
const smooth = (u: number) => { const k = u < 0 ? 0 : u > 1 ? 1 : u; return k * k * (3 - 2 * k); };

export class Entrance {
  readonly shots: Shot[] = [];
  readonly total: number;
  /** Each side's first man (the person's own body for their side; else its best player), and the men shown close. */
  readonly captains: [number, number];
  readonly featured: number[] = [];
  private order: [EntrancePlayer[], EntrancePlayer[]];
  private idx = new Map<number, { p: EntrancePlayer; i: number }>();

  constructor(readonly o: EntranceInput) {
    const by = (t: 0 | 1) => o.players.filter(p => p.team === t);
    const cap = (t: 0 | 1) => { const L = by(t), mine = L.find(p => p.sid === o.me), star = L.find(p => p.star), out = L.find(p => !p.keeper); return (mine ?? star ?? out ?? L[0])?.sid ?? -1; };
    this.captains = [cap(0), cap(1)];
    // the files: the captain, the keeper, then the others
    const file = (t: 0 | 1) => by(t).slice().sort((a, b) => (a.sid === this.captains[t] ? -2 : a.keeper ? -1 : 0) - (b.sid === this.captains[t] ? -2 : b.keeper ? -1 : 0) || a.sid - b.sid);
    this.order = [file(0), file(1)];
    for (const t of [0, 1] as const) this.order[t].forEach((p, i) => this.idx.set(p.sid, { p, i }));
    // who is shown close: the person's side first or the other, by the match; its star too when the side has one who is not its captain
    const mineT = (o.players.find(p => p.sid === o.me)?.team ?? 0) as 0 | 1, first = mix(o.seed, 11) < 0.5 ? mineT : ((1 - mineT) as 0 | 1);
    for (const t of [first, (1 - first) as 0 | 1]) if (this.captains[t] >= 0) this.featured.push(this.captains[t]);
    const extra = by((1 - mineT) as 0 | 1).find(p => p.star && !this.featured.includes(p.sid)) ?? by(mineT).find(p => p.star && !this.featured.includes(p.sid));
    if (extra && mix(o.seed, 12) < 0.6) this.featured.push(extra.sid);

    const V = (k: number, n: number) => Math.floor(mix(o.seed, k) * n) % n;
    const plan: [ShotKind, number, number, number][] = [];
    const full = () => {
      plan.push(['tunnel', ENTRANCE.tunnel, V(1, 3), -1], ['walk', ENTRANCE.walk, V(2, 3), -1]);
      const each = this.featured.length > 2 ? ENTRANCE.face * 0.8 : ENTRANCE.face;
      this.featured.forEach((sid, i) => plan.push(['face', each, V(20 + i, 2), sid]));
      plan.push(['versus', ENTRANCE.versus, V(3, 2), -1], ['kickoff', ENTRANCE.kickoff, 0, -1]);
    };
    const short = () => plan.push(['walk', ENTRANCE.shortWalk, V(2, 3), -1], ['versus', ENTRANCE.shortVersus, V(3, 2), -1], ['kickoff', ENTRANCE.shortKickoff, 0, -1]);
    if (o.total !== undefined && o.total < 3.2) plan.push(['kickoff', Math.max(0.6, o.total), 0, -1]);
    else if (o.mode === 'short' || (o.total !== undefined && o.total < 7.5)) short();
    else full();
    const own = plan.reduce((s, q) => s + q[1], 0), k = o.total !== undefined ? o.total / own : 1;
    let t = 0;
    for (const [kind, len, variant, who] of plan) { this.shots.push({ kind, t0: t, t1: t + len * k, variant, who }); t += len * k; }
    this.total = t;
  }

  shotAt(t: number): Shot { for (const s of this.shots) if (t < s.t1) return s; return this.shots[this.shots.length - 1]; }
  /** How much of the two names is on the screen (0 … 1). */
  card(t: number): number { const s = this.shotAt(t); return s.kind !== 'versus' ? 0 : Math.min(1, (t - s.t0) / 0.25, (s.t1 - t) / 0.22); }
  /** How far the camera has gone over to the match's own (0 … 1): the last shot. */
  blend(t: number): number { const s = this.shotAt(t); return s.kind !== 'kickoff' ? 0 : smooth((t - s.t0) / Math.max(0.01, s.t1 - s.t0 - 0.05)); }

  /** A man's place in the line before the stand. */
  private lineSpot(sid: number): { x: number; z: number; f: number } {
    const q = this.idx.get(sid)!, s = this.o.gate.side;
    // (the first side on the picture's left, as its name is on the screen: the camera films them from the stand they face)
    return { x: (q.p.team === 0 ? -s : s) * (1.0 + q.i * 1.05), z: s * this.o.hz * 0.45, f: s > 0 ? 0 : Math.PI };
  }
  /** His place in the file, `walked` metres on from where he waits. */
  private fileSpot(sid: number, walked: number): { x: number; z: number; f: number } {
    const q = this.idx.get(sid)!, g = this.o.gate, s = g.side;
    return { x: g.x + (q.p.team === 0 ? -0.75 : 0.75), z: s * (g.z + 1.2 + q.i * ENTRANCE.gap - walked), f: s > 0 ? Math.PI : 0 };
  }
  private walked(s: Shot, t: number): number { return 2.4 + ENTRANCE.walkSpeed * (t - s.t0); }

  /** Where a body is and what it does at `t`. */
  pose(sid: number, t: number): EntrancePose {
    const q = this.idx.get(sid), s = this.shotAt(t), o = this.o;
    if (!q) return { x: 0, z: 0, f: 0, vx: 0, vz: 0, move: null, mt: 0 };
    const own = mix(o.seed, sid * 13 + 5), ph = own * 3;
    switch (s.kind) {
      case 'tunnel': { const p = this.fileSpot(sid, 0); return { ...p, vx: 0, vz: 0, move: WAITING[Math.floor(mix(o.seed + 3, sid) * WAITING.length) % WAITING.length], mt: t + ph }; }
      case 'walk': { const p = this.fileSpot(sid, this.walked(s, t)); return { ...p, vx: 0, vz: -o.gate.side * ENTRANCE.walkSpeed, move: null, mt: 0 }; }
      case 'face': case 'versus': {
        const p = this.lineSpot(sid), on = s.kind === 'face' && s.who === sid;
        const move = on ? FEATURED[Math.floor(mix(o.seed + 7, sid) * FEATURED.length) % FEATURED.length] : IN_LINE[Math.floor(mix(o.seed + 5, sid) * IN_LINE.length) % IN_LINE.length];
        return { ...p, vx: 0, vz: 0, move, mt: on ? t - s.t0 + 0.2 : t + ph };
      }
      default: return { x: q.p.x, z: q.p.z, f: q.p.f, vx: 0, vz: 0, move: null, mt: 0 };
    }
  }

  /** The camera at `t` (the last shot's is where the hand-over to the match's camera starts from). */
  camera(t: number): EntranceCam {
    const s = this.shotAt(t), o = this.o, g = o.gate, sd = g.side, u = (t - s.t0) / Math.max(0.01, s.t1 - s.t0), e = smooth(u);
    const flip = mix(o.seed, 31) < 0.5 ? 1 : -1;
    switch (s.kind) {
      case 'tunnel': {
        if (s.variant === 0) { const back = Math.min(g.depth - 1.4, 10.5); return { px: g.x + 0.25 * flip, py: 1.62, pz: sd * (g.z + back - 1.1 * e), lx: g.x, ly: 1.3, lz: sd * (g.z - 7), fov: 42 }; }      // behind them, toward the light
        if (s.variant === 1) return { px: g.x - 0.95 * flip, py: 1.12 + 0.12 * e, pz: sd * (g.z - 1.9 + 0.7 * e), lx: g.x + 0.25 * flip, ly: 1.45, lz: sd * (g.z + 3.2), fov: 38 };                    // at the mouth, low, on the captains
        return { px: g.x + (g.half - 0.55) * flip, py: 1.5, pz: sd * (g.z + 0.3 + 0.9 * e), lx: g.x - 0.5 * flip, ly: 1.38, lz: sd * (g.z + 4.4 + 0.9 * e), fov: 36 };                                 // along the file
      }
      case 'walk': {
        const lead = sd * (g.z + 1.2 - this.walked(s, t));                                             // where the captains are
        if (s.variant === 0) return { px: g.x + 3.4 * flip, py: 0.85 + 0.35 * e, pz: sd * (g.z - 10.5), lx: g.x, ly: 1.3, lz: sd * (g.z - 1.5), fov: 40 };                                           // from the pitch: they come at us
        if (s.variant === 1) return { px: g.x + (7 - 2.5 * e) * flip, py: 5.2 - 0.9 * e, pz: sd * (g.z - 24 + 3 * e), lx: g.x, ly: 1.6, lz: sd * (g.z - 1), fov: 30 };                                // from across the pitch, a long lens: the stand, its people, the two files under them
        return { px: g.x + 10.5 * flip, py: 3.7, pz: lead - sd * 1.5, lx: g.x, ly: 1.2, lz: lead + sd * 1.4, fov: 30 };                                                                              // beside them, going with them
      }
      case 'face': {
        const p = this.lineSpot(s.who), k = (s.variant ? 1 : -1) * flip;
        return { px: p.x + k * (0.62 - 0.1 * e), py: 1.6, pz: p.z + sd * (2.05 - 0.3 * e), lx: p.x, ly: 1.5, lz: p.z, fov: 25 };
      }
      case 'versus': {
        const n = Math.max(this.order[0].length, this.order[1].length), w = 2 * (1.0 + n * 1.05), d = Math.min(0.72 * w + 1.5, o.hz * 0.55 - 0.5), z = sd * o.hz * 0.45;
        return { px: (s.variant ? 1 : -1) * (1.6 - 3.2 * e), py: 2.3 + 0.5 * s.variant, pz: z + sd * d, lx: 0, ly: -0.6, lz: z, fov: 40 };   // (the line in the upper half of the picture: the names go under it)
      }
      default: return { px: 0, py: Math.max(14, o.hx * 0.42), pz: o.camSide * (o.hz + 4), lx: 0, ly: 0, lz: 0, fov: 40 };
    }
  }
}
