import type { PitchDims } from './footballSim';
import * as THREE from 'three';
import { Crowd, defaultLook, type CrowdLook, type CrowdQuality, type CrowdSlot } from '../crowd/crowd';
import { rng } from '../core/rng';
import type { Collider } from '../world/types';
import type { HubId } from '../core/types';
import type { CampEvent } from '../multiplayer/campProtocol';
import { TEAM_COLORS } from '../ui/phone/apps/campText';

/**
 * The people round a Grand Camp pitch while a match is played (and behind the start screen): supporters of each side along the touchlines —
 * some in their team's colours — children at the corners and behind the goals, a few old men at the ends; and the street going by behind them,
 * as it does in that neighbourhood (Pikine's children running and women with a basin, the Corniche's joggers, the Plateau's office workers,
 * Mermoz's students, the Almadies' strollers).
 *
 * They react to the match: a goal (the scorers' side celebrates, the other slumps, the children dance), a near miss or the post (hands up), a
 * save, a tackle, a petit pont (a cheer), the ball near a goal (they lean in). On the reusable instanced crowd (src/crowd/crowd.ts): two or three
 * draw calls, no full bodies on a phone, a few near the camera on a computer; nothing per frame but the crowd's own update.
 */
export interface CampCrowdPlace { hub: HubId; cx: number; cz: number; colliders: readonly Collider[]; ground: number;
  /** Grand Camp's stadium: its pitch and its terraces' steps (src/game/campStadium.ts) — the supporters stand on them, many more of them. */
  dims?: PitchDims; terraces?: readonly { z: number; side: 1 | -1; y: number }[];
  /** How many (else the quality's own count). */
  count?: number;
  /** Where the teams come out (src/game/campStadium.ts): nobody stands in the way through the stand; a few people line the way in. */
  entrance?: { kind: 'tunnel' | 'gate'; x: number; side: 1 | -1; z: number; half: number } }
/** The people who line the teams' way in (shown while they come out: src/game/campEntrance.ts): five either side of it. */
export const ENTRY_PEOPLE = 10;
/** How many watch, by the graphics quality. */
export const CROWD_COUNT: Record<CrowdQuality, number> = { low: 16, medium: 28, high: 40 };
/** A Navétanes crowd on the terraces, by quality. */
export const STAND_COUNT: Record<CrowdQuality, number> = { low: 50, medium: 110, high: 180 };
const PASSERS = 3;

/** The street behind the pitch, by neighbourhood: who goes by (a look), how fast (m/s), how often (s between two). */
type Passer = { speed: number; look: (r: () => number) => CrowdLook; group?: number };
const STREET: Record<HubId, { every: [number, number]; kinds: Passer[] }> = {
  pikine: { every: [9, 20], kinds: [
    { speed: 3.1, look: r => kid(r), group: 2 },                                          // children running past
    { speed: 1.05, look: r => ({ ...defaultLook(r), style: 'dress', wrap: 0xe58a2f, head: 'wrap', headColour: 0xe58a2f }) },   // a woman, a basin's walk
    { speed: 1.25, look: r => defaultLook(r) },
  ] },
  corniche: { every: [8, 18], kinds: [
    { speed: 2.7, look: r => ({ ...defaultLook(r), style: 'tee', shirt: pickOf(r, [0xf2f2ec, 0x2f6fb3, 0xd9322b]), legs: 0x1c1c1f, wrap: null, head: 'hair' }) },   // joggers on the corniche
    { speed: 1.2, look: r => defaultLook(r) },
  ] },
  plateau: { every: [7, 15], kinds: [
    { speed: 1.55, look: r => ({ ...defaultLook(r), style: 'tee', shirt: pickOf(r, [0xf2f2ec, 0x9cc8e8, 0xe8e2d4]), legs: 0x2b2f3a, wrap: null, head: 'hair' }) },   // office workers, brisk
    { speed: 1.3, look: r => defaultLook(r) },
  ] },
  mermoz: { every: [10, 22], kinds: [
    { speed: 1.2, look: r => defaultLook(r), group: 2 },                                  // students, two by two
    { speed: 1.1, look: r => defaultLook(r) },
  ] },
  almadies: { every: [12, 26], kinds: [
    { speed: 0.95, look: r => defaultLook(r), group: 2 },                                 // strollers by the sea
    { speed: 2.6, look: r => ({ ...defaultLook(r), style: 'tee', shirt: 0x1f7a44, legs: 0x1c1c1f, wrap: null, head: 'cap', headColour: 0xf2f2ec }) },
  ] },
};

function pickOf<T>(r: () => number, a: readonly T[]): T { return a[Math.floor(r() * a.length) % a.length]; }
function kid(r: () => number): CrowdLook { return { ...defaultLook(r), child: true, height: 0.55 + r() * 0.13, build: 0.9 }; }

/** Is a spot free to stand on (no wall, bench, tree or railing within `pad` m). */
export function clearSpot(x: number, z: number, cols: readonly Collider[], pad = 0.4) {
  for (const c of cols) if (x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad && (c.y0 ?? 0) < 1.5) return false;
  return true;
}

/**
 * The places round the pitch (world space), most wanted first: the touchlines' middles, then out to the corners and the ends; each tagged by
 * the side it supports ('s0' the north touchline, 's1' the south), 'kids' or 'old'. Spots on a wall, a bench or a tree are left out.
 */
/** The terraces' places: both sides' supporters, front rows first, along most of the touchline (`s0` north, `s1` south as on the street). */
export function standSlots(p: CampCrowdPlace, n: number, seed = 1): CrowdSlot[] {
  const r = rng(seed * 13 + 5), out: CrowdSlot[] = [], D = p.dims!, T = p.terraces!, rows = [...new Set(T.map(t => Math.abs(t.z)))].sort((a, b) => a - b);
  const span = D.hx * 0.82;
  for (let k = 0; out.length < n && k < 4000; k++) {
    const row = rows[Math.min(rows.length - 1, Math.floor(Math.pow(r(), 1.4) * rows.length))], sides = [...new Set(T.map(q => q.side))], side = sides[k % sides.length];
    const t = T.find(q => q.side === side && Math.abs(Math.abs(q.z) - row) < 1e-6); if (!t) continue;
    const x = p.cx + (r() * 2 - 1) * span, z = p.cz + t.z + (r() - 0.5) * 0.3;
    if (out.some(o => Math.hypot(o.x - x, o.z - z) < 0.7)) continue;
    if (p.entrance?.kind === 'tunnel' && p.entrance.side === side && Math.abs(x - p.cx - p.entrance.x) < p.entrance.half + 0.8) continue;   // (the way through the stand)
    out.push({ id: `cs${out.length}`, x, y: t.y, z, yaw: side > 0 ? Math.PI : 0, seated: false, tags: [side < 0 ? 's0' : 's1', x < p.cx ? 'west' : 'east', ...(r() < 0.12 ? ['kids'] : [])] });
  }
  return out;
}
export function crowdSlots(p: CampCrowdPlace, n: number, seed = 1): CrowdSlot[] {
  const r = rng(seed * 31 + p.hub.length), out: CrowdSlot[] = [], { cx, cz, ground } = p;
  const want: { x: number; z: number; tag: string }[] = [];
  // the touchlines (z = ±18.2…20.5), alternating sides, from the halfway line out; then behind the goals (x = ±23…24.5)
  for (let i = 0; i < 26; i++) {
    const k = Math.floor(i / 2), sx = (k % 2 ? 1 : -1) * (1.2 + 2.3 * Math.ceil(k / 2)) + (r() - 0.5) * 0.9;
    const side = i % 2 ? 1 : -1, row = r() < 0.35 ? 1.3 : 0;
    want.push({ x: sx, z: side * (18.3 + row + r() * 0.5), tag: side < 0 ? 's0' : 's1' });
  }
  for (let i = 0; i < 14; i++) { const end = i % 2 ? 1 : -1; want.push({ x: end * (23.1 + r() * 1.3), z: (r() - 0.5) * 18, tag: i % 3 === 0 ? 'old' : 'kids' }); }
  for (const w of want) {
    if (Math.abs(w.x) > 18.5 && Math.abs(w.z) > 15.5) continue;                              // (not on the corners' flags)
    const x = cx + w.x, z = cz + w.z;
    if (!clearSpot(x, z, p.colliders) || out.some(o => Math.hypot(o.x - x, o.z - z) < 0.75)) continue;
    const yaw = Math.atan2(cx + w.x * 0.2 - x, cz - z) + (r() - 0.5) * 0.5;                // facing the pitch, roughly its middle
    const kidHere = w.tag === 'kids' || (r() < 0.15 && w.tag !== 'old');
    out.push({ id: `cc${out.length}`, x, y: ground, z, yaw, seated: false, tags: [w.tag, ...(kidHere ? ['kids'] : []), w.x < 0 ? 'west' : 'east'] });
    if (out.length >= n) break;
  }
  return out;
}

export class CampCrowd {
  readonly crowd: Crowd;
  private passers: { id: string; on: boolean; x: number; z: number; dir: 1 | -1; speed: number; lane: number; until: number }[] = [];
  private next = 4;
  private lanes: number[] = [];
  private t = 0;
  private r = rng(97);
  private shown = 0;

  constructor(readonly place: CampCrowdPlace, quality: CrowdQuality, readonly mobile: boolean) {
    const stands = !!place.terraces?.length, n = place.count ?? (stands ? STAND_COUNT : CROWD_COUNT)[quality];
    const seats = stands ? standSlots(place, n, place.hub.length * 7 + 3) : crowdSlots(place, n, place.hub.length * 7 + 3), r = rng(41);
    const st = STREET[place.hub] ?? STREET.pikine;
    // the people who line the way in: either side of it between the wall and the touchline, turned to the teams as they pass
    const E = place.entrance, entry: CrowdSlot[] = E ? Array.from({ length: ENTRY_PEOPLE }, (_, i) => {
      const k = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      return { id: `ce${i}`, x: place.cx + E.x + k * (E.half + 0.9 + (row % 2) * 0.35), y: place.ground, z: place.cz + E.side * (E.z - 0.7 - row * 0.8), yaw: k > 0 ? -Math.PI / 2 : Math.PI / 2, seated: false, manual: true, tags: ['entry', i % 3 === 0 ? 'kids' : `s${i % 2}`] };
    }) : [];
    const pass: CrowdSlot[] = Array.from({ length: PASSERS * 2 }, (_, i) => ({ id: `cp${i}`, x: place.cx, y: place.ground, z: place.cz, yaw: 0, seated: false, manual: true, tags: ['street'] }));
    const looks = new Map<string, CrowdLook>();
    for (const s of seats) {
      const L = defaultLook(r), tag = s.tags?.[0];
      // supporters: a third wear their side's colours
      if ((tag === 's0' || tag === 's1') && r() < 0.35) { L.style = 'jersey'; L.shirt = TEAM_COLORS[tag === 's0' ? 0 : 1]; L.print = 0; }
      if (s.tags?.includes('kids')) Object.assign(L, kid(r));
      if (tag === 'old') { L.style = 'boubou'; L.head = 'kufi'; }
      looks.set(s.id, L);
    }
    pass.forEach((s, i) => looks.set(s.id, st.kinds[i % st.kinds.length].look(r)));
    entry.forEach((s, i) => { const L = i % 3 === 0 ? kid(r) : defaultLook(r); if (i % 3 !== 0) { L.style = 'jersey'; L.shirt = TEAM_COLORS[i % 2]; L.print = 0; } looks.set(s.id, L); });
    this.entry = entry.map(s => s.id);
    this.crowd = new Crowd([...seats, ...pass, ...entry], { quality, near: mobile ? 0 : 2, nearRadius: 8, name: 'camp', seed: 23, blobs: true, fidget: 0.035, look: s => looks.get(s.id) ?? defaultLook(r) });
    this.shown = seats.length;
    this.crowd.fill(seats.length);
    // a Navétanes crowd: the organised supporters wave their ASC's flag
    if (stands) for (const sl of seats) if (r() < 0.14) { const t = sl.tags?.[0]; this.crowd.giveFlag(sl.id, TEAM_COLORS[t === 's1' ? 1 : 0]); }
    entry.forEach((s, i) => { if (i % 3 !== 0) this.crowd.giveFlag(s.id, TEAM_COLORS[i % 2]); });
    this.passers = pass.map(s => ({ id: s.id, on: false, x: 0, z: 0, dir: 1, speed: 1, lane: 0, until: 0 }));
    // the street behind: a lane along each touchline a few metres out, if it is clear enough to walk
    for (const z of stands ? [] : [-24, 24, -26.5, 26.5]) {
      let ok = 0; for (let x = -30; x <= 30; x += 3) if (clearSpot(place.cx + x, place.cz + z, place.colliders, 0.3)) ok++;
      if (ok >= 15) this.lanes.push(z);
    }
  }
  private entry: string[] = [];
  /**
   * The teams come out (`on`), or the match begins: the people by the way in are there and dance to the drums, the stands are on their feet;
   * then they go back to their places and the ground settles.
   */
  welcome(on: boolean) {
    for (const id of this.entry) { this.crowd.setPresent(id, on); if (on) this.crowd.reactOne(id, 'dance', 14); }
    if (!on) return;
    this.crowd.react('all', 'celebrate', { share: 0.55, seconds: 6 });
    this.crowd.react('kids', 'dance', { share: 0.9, seconds: 9 });
  }
  get group(): THREE.Group { return this.crowd.group; }
  get size() { return this.shown; }

  /** What happened on the pitch: the people answer. `mine`: the side of the person playing (null: watching). */
  event(e: CampEvent) {
    const c = this.crowd, at = (x: number) => ({ x: this.place.cx + x, z: this.place.cz });
    switch (e.k) {
      case 'goal': {
        const t = e.own ? 1 - (e.team ?? 0) : e.team ?? 0, x = (t === 0 ? 1 : -1) * 20;
        c.react(`s${t}`, 'celebrate', { share: 0.9, seconds: 5, origin: at(x), speed: 9 });
        c.react(`s${1 - t}`, 'slump', { share: 0.6, seconds: 3.5 });
        c.react('kids', 'dance', { share: 0.8, seconds: 5 });
        c.react('old', 'applause', { share: 0.7, seconds: 3 });
        break;
      }
      case 'post': c.react('all', 'fall', { share: 0.7, seconds: 1.8 }); break;
      case 'save': c.react('all', 'applause', { share: 0.45, seconds: 2.4 }); break;
      case 'skill': if (e.d === 'nutmeg') { c.react('all', 'shout', { share: 0.6, seconds: 2 }); c.react('kids', 'celebrate', { share: 0.6, seconds: 2 }); } break;
      case 'tackle': case 'slide': if (e.d === 'won') c.react(`s${e.team ?? 0}`, 'shout', { share: 0.45, seconds: 1.6 }); break;
      case 'out': if (e.d === 'goal-kick') c.react('all', 'grab', { share: 0.4, seconds: 1.4 }); break;
      case 'half': c.react('all', 'applause', { share: 0.5, seconds: 3 }); break;
      case 'full': c.react('all', 'applause', { share: 0.8, seconds: 6 }); c.react('kids', 'dance', { share: 0.7, seconds: 6 }); break;
    }
  }
  /** How tense it is (0…1: the ball near a goal): the people lean in. */
  tension(x: number) { this.crowd.setTension(Math.max(0, Math.min(1, x)) * 0.5); }

  update(dt: number, camera: THREE.Camera, focus: { x: number; z: number } | null) {
    this.t += dt;
    this.street(dt);
    this.crowd.setCamera(camera);
    if (focus) this.crowd.setFocus(focus.x, focus.z);
    this.crowd.update(dt);
  }
  /** Now and then someone goes by along the street behind a touchline (two together, sometimes). */
  private street(dt: number) {
    const st = STREET[this.place.hub] ?? STREET.pikine;
    if (this.lanes.length && this.t > this.next) {
      const k = st.kinds[Math.floor(this.r() * st.kinds.length) % st.kinds.length], n = k.group ?? 1;
      const free = this.passers.filter(p => !p.on);
      if (free.length >= n) {
        const lane = this.lanes[Math.floor(this.r() * this.lanes.length) % this.lanes.length], dir: 1 | -1 = this.r() < 0.5 ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const p = free[i]; Object.assign(p, { on: true, x: -dir * (34 + i * 1.1), z: lane + i * 0.7, dir, speed: k.speed * (0.92 + this.r() * 0.16), lane });
          this.crowd.setPresent(p.id, true);
        }
      }
      this.next = this.t + st.every[0] + this.r() * (st.every[1] - st.every[0]);
    }
    for (const p of this.passers) {
      if (!p.on) continue;
      p.x += p.dir * p.speed * dt;
      if (Math.abs(p.x) > 36) { p.on = false; this.crowd.setPresent(p.id, false); continue; }
      this.crowd.move(p.id, this.place.cx + p.x, this.place.ground, this.place.cz + p.z, p.dir > 0 ? Math.PI / 2 : -Math.PI / 2, p.speed);
    }
  }
  /** For the checks and the debug panel. */
  info() { return { watching: this.shown, passing: this.passers.filter(p => p.on).length, lanes: this.lanes.length, reacting: this.crowd.reacting, draws: this.crowd.drawCalls() }; }
  dispose() { this.crowd.group.removeFromParent(); this.crowd.dispose(); }
}
