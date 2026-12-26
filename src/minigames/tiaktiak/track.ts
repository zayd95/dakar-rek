/**
 * The road of « Tiak Tiak Turbo », as numbers only (no three.js). Everything that plays lives in the road's own frame: `s` metres along it, `d` metres across it
 * (+ = right). The road is a list of zones (a district's street: its widths, lanes, pavements, its sea) strung on one curve; `pose` puts (s, d) in the world, and the
 * vertex shader (scene.ts) reads the same numbers from a texture, so a street is drawn once and bent along any curve.
 *
 * World: y up, yaw 0 faces +z, forward = (sin yaw, cos yaw), right = (−cos yaw, sin yaw); a right turn lowers the yaw.
 */
export type ZoneId = 'plateau' | 'marche' | 'medina' | 'corniche' | 'vdn' | 'pikine' | 'yoff';
export interface Lane { d: number; dir: 1 | -1 }
export interface Zone {
  id: ZoneId; name: string;
  /** Half width of the carriageway; pavement right / left; where the walls stand, right / left. */
  half: number; walkR: number; walkL: number; limR: number; limL: number;
  lanes: readonly Lane[];
  /** 0 asphalt … 1 sand on the carriageway. */
  sand: number;
  /** 1: the left side goes down to the beach. */
  beach: number;
  /** Traffic's own speed (m/s). */
  pace: number;
  /** Vehicles per 100 m of lane at chaos 1. */
  dense: number;
}
const two = (a: number): Lane[] => [{ d: a, dir: 1 }, { d: -a, dir: -1 }];
const four = (a: number, b: number): Lane[] => [{ d: a, dir: 1 }, { d: b, dir: 1 }, { d: -a, dir: -1 }, { d: -b, dir: -1 }];
export const ZONES: Record<ZoneId, Zone> = {
  plateau: { id: 'plateau', name: 'Plateau', half: 6.8, walkR: 3.4, walkL: 3.4, limR: 10.2, limL: 10.2, lanes: four(1.7, 5.0), sand: 0, beach: 0, pace: 9, dense: 1.5 },
  marche: { id: 'marche', name: 'Marché Sandaga', half: 4.6, walkR: 3.2, walkL: 3.2, limR: 7.8, limL: 7.8, lanes: two(2.2), sand: 0.25, beach: 0, pace: 6.5, dense: 1.5 },
  medina: { id: 'medina', name: 'Médina', half: 4.4, walkR: 2.2, walkL: 2.2, limR: 6.6, limL: 6.6, lanes: two(2.1), sand: 0.35, beach: 0, pace: 7.5, dense: 1.3 },
  corniche: { id: 'corniche', name: 'Corniche Ouest', half: 6.8, walkR: 3.6, walkL: 3.4, limR: 10.4, limL: 33, lanes: four(1.7, 5.0), sand: 0, beach: 1, pace: 12, dense: 1.35 },
  vdn: { id: 'vdn', name: 'VDN', half: 8.6, walkR: 2.6, walkL: 0.9, limR: 11.2, limL: 9.4, lanes: [{ d: 6.6, dir: 1 }, { d: 3.2, dir: 1 }, { d: -0.2, dir: 1 }, { d: -3.6, dir: 1 }, { d: -7.0, dir: 1 }], sand: 0, beach: 0, pace: 13.5, dense: 1.25 },
  pikine: { id: 'pikine', name: 'Pikine', half: 5.0, walkR: 2.4, walkL: 2.4, limR: 7.4, limL: 7.4, lanes: two(2.4), sand: 0.75, beach: 0, pace: 7, dense: 1.4 },
  yoff: { id: 'yoff', name: 'Yoff', half: 5.4, walkR: 2.6, walkL: 3.0, limR: 8.0, limL: 30, lanes: two(2.6), sand: 0.9, beach: 1, pace: 8, dense: 1.1 },
};

/** One stretch: its zone, its length (a multiple of CHUNK), how much it turns (degrees, + right) and climbs (m). */
export interface Leg { zone: ZoneId; len: number; turn?: number; climb?: number }
export const CHUNK = 48;
/** Metres of open crossroads at a change of zone. */
export const CROSS = 14;
export const MAXLEN = 16384;

export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** A small generator: same seed, same street on every phone. */
export function rng(seed: number) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export type Rnd = () => number;

export interface Pose { x: number; y: number; z: number; yaw: number }

/** The drop to the beach: from the pavement's edge down 2.4 m over 6 m, then a slow slope to the water. The shader has the same lines (scene.ts, GROUND). */
export const BEACH = { drop: 2.3, from: 0.6, over: 6.5, slope: 0.028 };
export const KERB = 0.13;

export class Track {
  readonly len: number;
  readonly x: Float32Array; readonly z: Float32Array; readonly y: Float32Array; readonly yaw: Float32Array; readonly k: Float32Array;
  readonly half: Float32Array; readonly walkR: Float32Array; readonly walkL: Float32Array; readonly limR: Float32Array; readonly limL: Float32Array; readonly sand: Float32Array; readonly beach: Float32Array;
  readonly legs: { zone: Zone; s0: number; s1: number }[] = [];
  readonly zone: Uint8Array; private zones: Zone[] = [];
  constructor(legs: readonly Leg[]) {
    let L = 0; for (const l of legs) L += l.len; const n = Math.min(MAXLEN, Math.round(L)) + 1; this.len = n - 1;
    const f = () => new Float32Array(n); this.x = f(); this.z = f(); this.y = f(); this.yaw = f(); this.k = f(); this.half = f(); this.walkR = f(); this.walkL = f(); this.limR = f(); this.limL = f(); this.sand = f(); this.beach = f(); this.zone = new Uint8Array(n);
    // the curve: each leg turns by easing its curvature in and out (no kink under the wheels), and climbs by an eased slope
    let s = 0, yaw = 0, x = 0, z = 0, y = 0; const put = (i: number) => { this.x[i] = x; this.z[i] = z; this.yaw[i] = yaw; this.y[i] = y; };
    put(0);
    for (const l of legs) {
      const zone = ZONES[l.zone], N = Math.round(l.len), s0 = s; let zi = this.zones.indexOf(zone); if (zi < 0) { this.zones.push(zone); zi = this.zones.length - 1; }
      const last = this.legs[this.legs.length - 1]; if (last && last.zone === zone) last.s1 = s + N; else this.legs.push({ zone, s0, s1: s + N });
      const turn = (l.turn ?? 0) * Math.PI / 180, ramp = Math.min(20, N * 0.3), body = N - ramp;   // trapezoid of curvature: area = turn
      let py = 0;
      for (let i = 0; i < N && s < n - 1; i++, s++) {
        const u = i + 0.5, e = Math.min(1, u / ramp, (N - u) / ramp), kk = turn / body * e, h = (l.climb ?? 0) * smooth(0, N, i + 1);
        const mid = yaw - kk / 2; x += Math.sin(mid); z += Math.cos(mid); yaw -= kk; y += h - py; py = h;
        this.k[s] = kk; this.zone[s] = zi; put(s + 1);
      }
    }
    for (let i = 0; i < n; i++) { const o = this.zones[this.zone[Math.min(i, n - 2)]]; this.half[i] = o.half; this.walkR[i] = o.walkR; this.walkL[i] = o.walkL; this.limR[i] = o.limR; this.limL[i] = o.limL; this.sand[i] = o.sand; this.beach[i] = o.beach; }
    // widths ease from one zone to the next over the crossroads between them
    for (const a of [this.half, this.walkR, this.walkL, this.limR, this.limL, this.sand, this.beach]) this.legs.forEach((g, i) => { if (!i) return; const j = g.s0, v0 = a[Math.max(0, j - CROSS)], v1 = a[Math.min(n - 1, j + CROSS)]; if (v0 !== v1) for (let m = -CROSS; m <= CROSS; m++) if (j + m >= 0 && j + m < n) a[j + m] = lerp(v0, v1, smooth(-CROSS, CROSS, m)); });
  }
  at(a: Float32Array, s: number) { const i = clamp(s, 0, this.len - 0.001), j = i | 0; return a[j] + (a[j + 1] - a[j]) * (i - j); }
  zoneAt(s: number): Zone { return this.zones[this.zone[clamp(s | 0, 0, this.len - 1)]]; }
  /** Is this stretch the open crossroads between two zones? */
  crossAt(s: number) { for (const g of this.legs) if (g.s0 > 0 && Math.abs(s - g.s0) < CROSS) return true; return false; }
  /** Height across the road, over the road's own height: kerb, pavement, the way down to the sand. */
  profile(s: number, d: number): number {
    const h = this.at(this.half, s), a = Math.abs(d); if (a <= h - 0.15) return 0;
    const up = KERB * smooth(h - 0.15, h + 0.12, a);
    if (d > 0) return up;
    const b = this.at(this.beach, s); if (b < 0.01) return up;
    const e = -d - h - this.at(this.walkL, s) - BEACH.from; if (e <= 0) return up;
    return up - b * (BEACH.drop * smooth(0, BEACH.over, e) + Math.max(0, e - BEACH.over) * BEACH.slope);
  }
  height(s: number, d: number) { return this.at(this.y, s) + this.profile(s, d); }
  pose(s: number, d: number, o: Pose): Pose {
    const i = clamp(s, 0, this.len - 0.001), j = i | 0, f = i - j, over = s - i;
    const yaw = this.yaw[j] + (this.yaw[j + 1] - this.yaw[j]) * f, sn = Math.sin(yaw), cs = Math.cos(yaw);
    o.x = this.x[j] + (this.x[j + 1] - this.x[j]) * f + sn * over - cs * d; o.z = this.z[j] + (this.z[j + 1] - this.z[j]) * f + cs * over + sn * d;
    o.y = this.y[j] + (this.y[j + 1] - this.y[j]) * f; o.yaw = yaw; return o;
  }
  curv(s: number) { return this.k[clamp(s | 0, 0, this.len - 1)]; }
}

/** An endless round through the districts: a zone for 6–10 chunks, turns that a scooter can drift, never two laps on itself. */
export function wander(seed: number, len = MAXLEN - CHUNK * 8, first: ZoneId = 'plateau'): Leg[] {
  const r = rng(seed), out: Leg[] = []; let L = 0, head = 0, z = first; const NEXT: Record<ZoneId, ZoneId[]> = {
    plateau: ['marche', 'corniche'], marche: ['medina', 'plateau'], medina: ['corniche', 'vdn', 'marche'], corniche: ['yoff', 'medina', 'vdn'], vdn: ['pikine', 'yoff', 'plateau'], pikine: ['vdn', 'marche'], yoff: ['corniche', 'vdn'] };
  let prev: ZoneId = first;
  while (L < len) {
    const legs = zoneLegs(z, r, head); for (const g of legs) { out.push(g); L += g.len; head += g.turn ?? 0; }
    const opts = NEXT[z].filter(q => q !== prev); prev = z; z = opts[Math.floor(r() * opts.length)] ?? NEXT[z][0];
  }
  return out;
}
/** A few legs of one zone: straights to weave in, corners to drift; `head` keeps the whole walk from closing on itself. */
export function zoneLegs(z: ZoneId, r: Rnd, head: number, chunks = 6 + Math.floor(r() * 4)): Leg[] {
  const out: Leg[] = []; let n = 0, h = head; const wide = z === 'corniche' || z === 'yoff' || z === 'vdn';
  while (n < chunks) {
    const st = Math.min(chunks - n, n === 0 ? 2 : 1 + Math.floor(r() * 2)); out.push({ zone: z, len: st * CHUNK, turn: wide ? (r() - 0.5) * 16 : 0, climb: z === 'corniche' ? (r() - 0.5) * 5 : 0 }); n += st; if (n >= chunks) break;
    const sg = h > 60 ? -1 : h < -60 ? 1 : r() < 0.5 ? -1 : 1, t = wide ? 38 + r() * 26 : 62 + r() * 28, two = wide ? 2 : 1;   // city corners: about 90° in one chunk (radius 25–35 m)
    out.push({ zone: z, len: two * CHUNK, turn: sg * t }); h += sg * t; n += two;
  }
  return out;
}
