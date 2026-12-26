import * as THREE from 'three';
import { LIGHT } from './stuff';

/** Dust, smoke, sparks, splinters, feathers, water, confetti: one set of little cards that face the eye, one draw. Nothing is made while it plays. */
export type Puff = 'dust' | 'smoke' | 'spark' | 'chip' | 'feather' | 'water' | 'paper' | 'fire' | 'star';
const LOOK: Record<Puff, { shape: number; life: number; size: number; grow: number; g: number; drag: number; a: number; cols: number[]; glow: number }> = {
  dust: { shape: 0, life: 0.8, size: 0.35, grow: 2.2, g: -0.4, drag: 2.2, a: 0.42, cols: [0xd9b182, 0xcfa574], glow: 0 }, smoke: { shape: 0, life: 0.9, size: 0.3, grow: 2.6, g: -0.8, drag: 2, a: 0.34, cols: [0xe8e4dc, 0xd8d3c8], glow: 0 }, spark: { shape: 1, life: 0.42, size: 0.11, grow: -0.1, g: 13, drag: 0.5, a: 1, cols: [0xffd36a, 0xff9a2e, 0xfff3c0], glow: 1 },
  chip: { shape: 2, life: 1, size: 0.13, grow: 0, g: 13, drag: 0.4, a: 1, cols: [0xb98f52, 0xd6a860, 0x8a6240], glow: 0 }, feather: { shape: 2, life: 1.7, size: 0.1, grow: 0, g: 1.4, drag: 2.6, a: 1, cols: [0xf6f1e6, 0xe0a05a, 0xc9742e], glow: 0 }, water: { shape: 0, life: 0.6, size: 0.16, grow: 0.9, g: 11, drag: 0.7, a: 0.75, cols: [0xd9e6e6, 0xf4f8f6, 0xb8c6c2], glow: 0 },
  paper: { shape: 2, life: 2.2, size: 0.12, grow: 0, g: 2.2, drag: 1.6, a: 1, cols: [0x1f8a55, 0xf2c230, 0xd6332a, 0xf6f1e6], glow: 0 }, fire: { shape: 0, life: 0.13, size: 0.13, grow: -0.5, g: -1, drag: 1, a: 0.95, cols: [0xffb13a, 0xff6a1f, 0xfff0b0], glow: 1 }, star: { shape: 1, life: 0.5, size: 0.16, grow: -0.1, g: 0, drag: 2, a: 1, cols: [0xffe27a, 0xffffff], glow: 1 } };
const MAX = 260;
export class Puffs {
  readonly mesh: THREE.Mesh; private p = new Float32Array(MAX * 3); private v = new Float32Array(MAX * 3); private life = new Float32Array(MAX); private kind: Puff[] = new Array(MAX).fill('dust'); private size = new Float32Array(MAX); private rot = new Float32Array(MAX); private col = new Float32Array(MAX * 3); private i = 0;
  private aPos: THREE.InstancedBufferAttribute; private aCol: THREE.InstancedBufferAttribute; private aEx: THREE.InstancedBufferAttribute; private c = new THREE.Color(); private geo: THREE.InstancedBufferGeometry;
  constructor() {
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const mk = (n: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.aPos = mk('iPos'); this.aCol = mk('iCol'); this.aEx = mk('iEx'); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...LIGHT }, vertexShader: /* glsl */ `
attribute vec4 iPos, iCol, iEx; varying vec2 vU; varying vec4 vC; varying vec2 vX; uniform vec3 uSunC, uSky;
void main() { vU = position.xy; vX = iEx.xy; float c = cos(iEx.z), s = sin(iEx.z); vec2 q = mat2(c, s, -s, c) * (position.xy * vec2(1.0, iEx.x > 1.5 ? 0.55 + 0.45 * sin(iEx.z * 2.3) : 1.0)); vec3 light = iEx.y > 0.5 ? vec3(1.6) : (uSunC * 0.42 + uSky * 0.72); vC = vec4(iCol.rgb * light, iCol.a); vec4 m = viewMatrix * vec4(iPos.xyz, 1.0); m.xy += q * iPos.w; gl_Position = projectionMatrix * m; }`, fragmentShader: /* glsl */ `
#include <common>
varying vec2 vU; varying vec4 vC; varying vec2 vX; void main() { float r = length(vU), a = vX.x < 0.5 ? smoothstep(1.0, 0.0, r) : vX.x < 1.5 ? smoothstep(1.0, 0.2, r + abs(vU.x * vU.y) * 3.0) : 1.0; a *= vC.a; if (a < 0.01) discard; gl_FragColor = vec4(vC.rgb, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vX.y * 0.8)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 70;
  }
  clear() { this.life.fill(0); }
  /** n of them at a point, thrown along (vx, vy, vz) with `spread` m/s of disorder. */
  burst(kind: Puff, x: number, y: number, z: number, n: number, vx: number, vy: number, vz: number, spread: number, scale = 1, tint?: number) {
    const L = LOOK[kind]; for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % MAX, j = i * 3; this.kind[i] = kind; this.life[i] = L.life * (0.7 + Math.random() * 0.6); this.p[j] = x + (Math.random() - 0.5) * 0.2; this.p[j + 1] = y + (Math.random() - 0.5) * 0.1; this.p[j + 2] = z + (Math.random() - 0.5) * 0.2; this.v[j] = vx + (Math.random() - 0.5) * spread * 2; this.v[j + 1] = vy * (0.5 + Math.random() * 0.8) + (Math.random() - 0.3) * spread * 0.6; this.v[j + 2] = vz + (Math.random() - 0.5) * spread * 2; this.size[i] = L.size * scale * (0.7 + Math.random() * 0.7); this.rot[i] = Math.random() * 6.28; this.c.setHex(tint ?? L.cols[(Math.random() * L.cols.length) | 0]); this.col[j] = this.c.r; this.col[j + 1] = this.c.g; this.col[j + 2] = this.c.b; }
  }
  update(dt: number, _cam: THREE.Camera) {
    let n = 0; const P = this.aPos.array as Float32Array, C = this.aCol.array as Float32Array, X = this.aEx.array as Float32Array; for (let i = 0; i < MAX; i++) { if (this.life[i] <= 0) continue; const L = LOOK[this.kind[i]], j = i * 3; this.life[i] -= dt; if (this.life[i] <= 0) continue; const q = Math.exp(-L.drag * dt); this.v[j] *= q; this.v[j + 1] = this.v[j + 1] * q - L.g * dt; this.v[j + 2] *= q; this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt; this.size[i] = Math.max(0.005, this.size[i] + L.grow * dt * 0.4); this.rot[i] += dt * (L.shape === 2 ? 9 : 1.2) * (i % 2 ? 1 : -1); const k = Math.min(1, this.life[i] / L.life), o = n * 4; P[o] = this.p[j]; P[o + 1] = this.p[j + 1]; P[o + 2] = this.p[j + 2]; P[o + 3] = this.size[i]; C[o] = this.col[j]; C[o + 1] = this.col[j + 1]; C[o + 2] = this.col[j + 2]; C[o + 3] = L.a * Math.min(1, k * 2.2); X[o] = L.shape; X[o + 1] = L.glow; X[o + 2] = this.rot[i]; X[o + 3] = 0; n++; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; if (n) this.aPos.needsUpdate = this.aCol.needsUpdate = this.aEx.needsUpdate = true;
  }
}
