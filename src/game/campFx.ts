import * as THREE from 'three';

/**
 * Grand Camp's small effects in the world (src/game/grandCamp.ts drives them): a puff of the pitch's dust (a sharp turn, a tackle, a slide, a
 * heavy touch, a landing), a white flash where the ball is struck hard (a ring and a few streaks), a burst of paper at the goal on a goal.
 *
 * - Each kind of effect is ONE mesh (an instanced, camera-facing quad: one draw call), its particles kept in a fixed pool made once (no
 *   allocation per effect), simulated on the CPU, written into the instance attributes; a mesh with nothing alive is hidden.
 * - depthWrite off (they never hide each other or the players' outlines), depthTest on (a body in front hides a puff behind it).
 * - Coordinates are the world's (the caller adds the pitch's centre); the group given is at the world's origin.
 * - `setQuality('low')` spawns about half as many particles.
 */

export type FxQuality = 'low' | 'medium' | 'high';
/** The shapes the quads draw (fragment shader). */
const SH_SOFT = 0, SH_RING = 1, SH_STREAK = 2, SH_PAPER = 3, SH_FLASH = 4;
/** Sand by default (the street pitches); a grass pitch passes its own colour. */
export const SAND = 0xd2b98c;
const QMUL: Record<FxQuality, number> = { low: 0.45, medium: 0.75, high: 1 };
const CONFETTI_COLS = [0x1f9d55, 0xf2c12e, 0xd9322b, 0xfff7e0];

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iCol;
attribute vec4 iMisc;   // size (m), stretch (x:y), shape, angle (rad)
varying vec2 vUv;
varying vec4 vCol;
varying float vShape;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float ang = iMisc.w;
  float shape = iMisc.z;
  // a streak lies along its motion as seen on the screen
  if (shape > 1.5 && shape < 2.5) { vec3 d = (modelViewMatrix * vec4(iVel, 0.0)).xyz; if (dot(d.xy, d.xy) > 1e-6) ang = atan(d.y, d.x); }
  vec2 q = position.xy * vec2(iMisc.x * max(iMisc.y, 1.0), iMisc.x);
  // a paper flips as it falls
  if (shape > 2.5 && shape < 3.5) q.y *= abs(cos(ang * 1.7)) * 0.85 + 0.15;
  float c = cos(ang), s = sin(ang);
  mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  gl_Position = projectionMatrix * mv;
  vUv = uv; vCol = iCol; vShape = shape;
}`;
const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
varying float vShape;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a;
  if (vShape < 0.5) { a = smoothstep(1.0, 0.15, r); a *= a; }                                       // a soft puff
  else if (vShape < 1.5) { a = smoothstep(0.55, 0.74, r) * smoothstep(1.0, 0.84, r); }               // a ring
  else if (vShape < 2.5) { a = smoothstep(1.0, 0.0, abs(p.y)) * smoothstep(1.0, 0.3, abs(p.x)); }   // a streak
  else if (vShape < 3.5) { a = 1.0; }                                                                // a paper
  else { a = smoothstep(1.0, 0.0, r); a = a * a * (1.0 + 2.0 * smoothstep(0.35, 0.0, r)); }          // a flash
  a *= vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb, min(a, 1.0));
  #include <colorspace_fragment>
}`;

/** A pool of particles drawn by one instanced quad mesh. */
export class FxPool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** Alive now. */
  n = 0;
  readonly cap: number;
  // the simulation: position, velocity, age, life, size from/to, colour, alpha, drag, gravity, stretch, shape, angle, spin, fade-in share, floor
  private p: Float32Array; private v: Float32Array; private age: Float32Array; private life: Float32Array; private s0: Float32Array; private s1: Float32Array;
  private col: Float32Array; private a0: Float32Array; private drag: Float32Array; private grav: Float32Array; private str: Float32Array; private shape: Float32Array;
  private ang: Float32Array; private spin: Float32Array; private fin: Float32Array;
  private aPos: THREE.InstancedBufferAttribute; private aVel: THREE.InstancedBufferAttribute; private aCol: THREE.InstancedBufferAttribute; private aMisc: THREE.InstancedBufferAttribute;

  constructor(cap: number, blending: THREE.Blending, name: string) {
    this.cap = cap;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv'));
    const mk = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(3); this.aVel = mk(3); this.aCol = mk(4); this.aMisc = mk(4);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iVel', this.aVel); g.setAttribute('iCol', this.aCol); g.setAttribute('iMisc', this.aMisc);
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true, blending, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
    const f = (k: number) => new Float32Array(cap * k);
    this.p = f(3); this.v = f(3); this.age = f(1); this.life = f(1); this.s0 = f(1); this.s1 = f(1); this.col = f(3); this.a0 = f(1); this.drag = f(1); this.grav = f(1);
    this.str = f(1); this.shape = f(1); this.ang = f(1); this.spin = f(1); this.fin = f(1);
  }

  /** A particle (false: the pool is full, nothing spawned). `fin`: the share of its life spent fading in. */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c: THREE.Color, a0: number,
    o: { drag?: number; grav?: number; stretch?: number; shape?: number; ang?: number; spin?: number; fin?: number } = {}): boolean {
    if (this.n >= this.cap) return false;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b; this.a0[i] = a0;
    this.drag[i] = o.drag ?? 0; this.grav[i] = o.grav ?? 0; this.str[i] = o.stretch ?? 1; this.shape[i] = o.shape ?? SH_SOFT;
    this.ang[i] = o.ang ?? 0; this.spin[i] = o.spin ?? 0; this.fin[i] = o.fin ?? 0.08;
    return true;
  }

  private copy(to: number, from: number) {
    for (let k = 0; k < 3; k++) { this.p[to * 3 + k] = this.p[from * 3 + k]; this.v[to * 3 + k] = this.v[from * 3 + k]; this.col[to * 3 + k] = this.col[from * 3 + k]; }
    this.age[to] = this.age[from]; this.life[to] = this.life[from]; this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from]; this.a0[to] = this.a0[from];
    this.drag[to] = this.drag[from]; this.grav[to] = this.grav[from]; this.str[to] = this.str[from]; this.shape[to] = this.shape[from];
    this.ang[to] = this.ang[from]; this.spin[to] = this.spin[from]; this.fin[to] = this.fin[from];
  }

  update(dt: number) {
    if (this.n === 0) { if (this.mesh.visible) this.mesh.visible = false; return; }
    const P = this.p, V = this.v;
    for (let i = 0; i < this.n;) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.n--; if (i !== this.n) this.copy(i, this.n); continue; }
      const k = Math.exp(-this.drag[i] * dt);
      V[i * 3] *= k; V[i * 3 + 1] = V[i * 3 + 1] * k - this.grav[i] * dt; V[i * 3 + 2] *= k;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (P[i * 3 + 1] < 0.02) { P[i * 3 + 1] = 0.02; if (V[i * 3 + 1] < 0) { V[i * 3 + 1] = 0; V[i * 3] *= 0.6; V[i * 3 + 2] *= 0.6; this.spin[i] *= 0.3; } }
      this.ang[i] += this.spin[i] * dt;
      i++;
    }
    const pos = this.aPos.array as Float32Array, vel = this.aVel.array as Float32Array, col = this.aCol.array as Float32Array, misc = this.aMisc.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const t = this.age[i] / this.life[i], e = 1 - (1 - t) * (1 - t);
      const fin = this.fin[i], fade = (fin > 0 ? Math.min(1, t / fin) : 1) * Math.pow(1 - t, 1.4);
      pos[i * 3] = P[i * 3]; pos[i * 3 + 1] = P[i * 3 + 1]; pos[i * 3 + 2] = P[i * 3 + 2];
      vel[i * 3] = V[i * 3]; vel[i * 3 + 1] = V[i * 3 + 1]; vel[i * 3 + 2] = V[i * 3 + 2];
      col[i * 4] = this.col[i * 3]; col[i * 4 + 1] = this.col[i * 3 + 1]; col[i * 4 + 2] = this.col[i * 3 + 2]; col[i * 4 + 3] = this.a0[i] * fade;
      misc[i * 4] = this.s0[i] + (this.s1[i] - this.s0[i]) * e; misc[i * 4 + 1] = this.str[i]; misc[i * 4 + 2] = this.shape[i]; misc[i * 4 + 3] = this.ang[i];
    }
    for (const a of [this.aPos, this.aVel, this.aCol, this.aMisc]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
  }

  clear() { this.n = 0; this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** A small deterministic random (no Math.random: the same effects for the same calls, and tests). */
function rng(seed = 0x9e3779b9) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class CampFx {
  readonly dustPool: FxPool;
  readonly hitPool: FxPool;
  readonly paperPool: FxPool;
  private q = 1;
  private rnd = rng();
  private readonly C = new THREE.Color();
  private readonly W = new THREE.Color(0xffffff);
  private readonly CC = CONFETTI_COLS.map(c => new THREE.Color(c));

  constructor(readonly group: THREE.Group, quality: FxQuality = 'medium') {
    this.dustPool = new FxPool(260, THREE.NormalBlending, 'campFx_dust');
    this.hitPool = new FxPool(64, THREE.AdditiveBlending, 'campFx_hit');
    this.paperPool = new FxPool(140, THREE.NormalBlending, 'campFx_paper');
    group.add(this.dustPool.mesh, this.hitPool.mesh, this.paperPool.mesh);
    this.setQuality(quality);
  }

  setQuality(q: FxQuality) { this.q = QMUL[q] ?? 1; }

  /** A puff of the pitch's dust at a foot (y: its height, usually 0). `strength` 0..1 (a turn ~0.3, a tackle ~0.6, a slide 1); `color`: the surface. */
  dust(x: number, z: number, y = 0, strength = 0.5, color: number = SAND) {
    const s = Math.max(0.05, Math.min(1.5, strength)), R = this.rnd;
    const n = Math.max(2, Math.round((4 + 12 * s) * this.q));
    const base = this.C.set(color);
    const br = base.r, bg = base.g, bb = base.b;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, sp = (0.5 + R() * 1.3) * (0.5 + s), up = 0.25 + R() * 0.8 * s;
      // kicked-up dust reads lighter than the ground it comes from (dry, in the sun), a little lighter or darker grain by grain
      const j = 0.92 + R() * 0.16, w = 0.38;
      this.C.setRGB(Math.min(1, (br + (1 - br) * w) * j), Math.min(1, (bg + (1 - bg) * w) * j), Math.min(1, (bb + (1 - bb) * w) * j * 0.97));
      const sz = (0.22 + R() * 0.2) * (0.7 + 0.6 * s);
      this.dustPool.spawn(x + Math.cos(a) * 0.12, y + 0.05 + R() * 0.12, z + Math.sin(a) * 0.12, Math.cos(a) * sp, up, Math.sin(a) * sp,
        0.55 + R() * 0.5 + 0.25 * s, sz, sz * (2.4 + R()), this.C, 0.55 + 0.25 * s,
        { drag: 3.2, grav: -0.25, ang: R() * 6.283, spin: (R() - 0.5) * 1.5, fin: 0.12, shape: SH_SOFT });
    }
  }

  /** A hard strike of the ball at (x, y, z): a flash, a ring and a few streaks. `strength` 0..1. */
  impact(x: number, y: number, z: number, strength = 1) {
    const s = Math.max(0.2, Math.min(1.5, strength)), R = this.rnd, H = this.hitPool, W = this.W;
    H.spawn(x, y, z, 0, 0, 0, 0.12, 0.9 * s, 0.4 * s, W, 0.95, { shape: SH_FLASH, fin: 0 });
    H.spawn(x, y, z, 0, 0, 0, 0.3, 0.25, 1.6 * s, W, 0.9, { shape: SH_RING, fin: 0 });
    const n = Math.max(2, Math.round(7 * s * this.q));
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, sp = 4 + R() * 5 * s;
      H.spawn(x, y, z, Math.cos(a) * sp, 1 + R() * 3, Math.sin(a) * sp, 0.16 + R() * 0.14, 0.07, 0.05, W, 0.85, { shape: SH_STREAK, stretch: 5, drag: 6, grav: 4, fin: 0 });
    }
  }

  /** A short burst of paper in Senegal's colours at a goal (x, z: the goal mouth). */
  confetti(x: number, z: number) {
    const R = this.rnd, n = Math.round(110 * this.q);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, sp = 1 + R() * 3.2;
      const c = this.CC[i % this.CC.length];
      this.paperPool.spawn(x + (R() - 0.5) * 1.2, 2.2 + R() * 0.6, z + (R() - 0.5) * 4, Math.cos(a) * sp, 3 + R() * 4, Math.sin(a) * sp,
        1.6 + R() * 1.0, 0.13, 0.11, c, 1, { shape: SH_PAPER, stretch: 1.6, drag: 1.6, grav: 5.5, ang: R() * 6.283, spin: (R() - 0.5) * 14, fin: 0 });
    }
  }

  update(dt: number) {
    const d = Math.min(Math.max(dt, 0), 0.1);
    this.dustPool.update(d); this.hitPool.update(d); this.paperPool.update(d);
  }

  /** Alive particles, all kinds (tests, a debug line). */
  get alive() { return this.dustPool.n + this.hitPool.n + this.paperPool.n; }
  clear() { this.dustPool.clear(); this.hitPool.clear(); this.paperPool.clear(); }
  dispose() { this.dustPool.dispose(); this.hitPool.dispose(); this.paperPool.dispose(); }
}
