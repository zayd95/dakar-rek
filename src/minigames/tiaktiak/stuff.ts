import * as THREE from 'three';
import { MAXLEN, type Track } from './track';

/**
 * The materials: one light for everything (the sky's, the sun's, the haze), written by hand so that a phone pays only for what is seen. All the lighting is done at the
 * corners; a pixel reads one picture and mixes the haze. `road`: built in the street's own metres and bent along the road by the graphics chip (the road is a picture of
 * numbers, `RoadMap`), so a street of forty pieces is never rebuilt. `inst`: many copies. `rig`: one rider, stiff parts moved by a few matrices.
 */
export const LIGHT = {
  uSun: { value: new THREE.Vector3(0.45, 0.72, 0.3).normalize() }, uSunC: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uBounce: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uHazeSun: { value: new THREE.Color() },
  uFog: { value: new THREE.Vector2(60, 250) }, uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uEye: { value: new THREE.Vector3() }, uDust: { value: 0 }, uShade: { value: 0.4 },
};
/** The drawing buffer's size (px). */
export const VIEW = { value: new THREE.Vector2(1, 1) };
/** The road as a picture: 2048 metres a line, three lines a stretch: (x, z, y, yaw), (half, pavement right, pavement left, wall right), (wall left, sand, beach, paint). */
export class RoadMap {
  readonly tex: THREE.DataTexture; private d: Float32Array<ArrayBuffer>; readonly rows: number;
  constructor() { this.rows = Math.ceil((MAXLEN + 1) / 2048) * 3; this.d = new Float32Array(2048 * this.rows * 4); this.tex = new THREE.DataTexture(this.d, 2048, this.rows, THREE.RGBAFormat, THREE.FloatType); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; }
  write(t: Track) {
    const n = t.len + 1; for (let i = 0; i < this.rows / 3 * 2048; i++) { const j = Math.min(i, n - 1), q = i - j, b = (i / 2048 | 0) * 3 * 2048 * 4 + (i % 2048) * 4, c = b + 8192, e = c + 8192, D = this.d; if (i > n + 400) break; D[b] = t.x[j] + Math.sin(t.yaw[j]) * q; D[b + 1] = t.z[j] + Math.cos(t.yaw[j]) * q; D[b + 2] = t.y[j]; D[b + 3] = t.yaw[j]; D[c] = t.half[j]; D[c + 1] = t.walkR[j]; D[c + 2] = t.walkL[j]; D[c + 3] = t.limR[j]; D[e] = t.limL[j]; D[e + 1] = t.sand[j]; D[e + 2] = t.beach[j]; const z = t.zoneAt(j); D[e + 3] = z.id === 'vdn' ? 2 : z.id === 'plateau' || z.id === 'corniche' ? 1 : z.id === 'medina' ? 0.5 : 0; }
    this.tex.needsUpdate = true;
  }
}
export const ROAD = { uRoad: { value: null as THREE.DataTexture | null } };
export const ROAD_GLSL = /* glsl */ `
uniform highp sampler2D uRoad;
vec4 rd(float s, int row) { float i = clamp(floor(s), 0.0, ${MAXLEN - 1}.0), f = clamp(s - i, 0.0, 1.0); ivec2 a = ivec2(int(i) & 2047, (int(i) >> 11) * 3 + row); float j = i + 1.0; ivec2 b = ivec2(int(j) & 2047, (int(j) >> 11) * 3 + row); return mix(texelFetch(uRoad, a, 0), texelFetch(uRoad, b, 0), f); }
vec3 onRoad(vec4 P, float x, float y, float z) { float c = cos(P.w), s = sin(P.w); return vec3(P.x + c * x + s * z, P.z + y, P.y - s * x + c * z); }
`;
const LIT = /* glsl */ `
uniform vec3 uSun, uSunC, uSky, uBounce, uHaze, uHazeSun, uEye; uniform vec2 uFog; uniform float uTime, uNight, uDust;
varying vec3 vCol; varying vec2 vUv; varying vec4 vFog;
vec3 lit(vec3 n) { float d = dot(n, uSun); return uSunC * max(0.0, d * 0.82 + 0.18) + mix(uBounce, uSky, n.y * 0.5 + 0.5); }
void haze(vec3 w) { vec3 v = w - uEye; float l = length(v), k = clamp((l - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0); k = 1.0 - (1.0 - k) * (1.0 - k); k = max(k * 0.985, uDust * clamp(l / 60.0, 0.0, 1.0) * 0.8); float s = pow(max(0.0, dot(v / max(l, 0.01), uSun)), 5.0); vFog = vec4(mix(uHaze, uHazeSun, s), k); }
`;
export interface StuffOpts { map: THREE.Texture | null; mode: 'road' | 'inst' | 'mesh' | 'rig'; cut?: number; linear?: boolean; glow?: THREE.Texture | null; wheels?: boolean; folk?: boolean; wind?: boolean; side?: THREE.Side; bones?: number; shine?: number }
export function stuff(o: StuffOpts): THREE.ShaderMaterial {
  const D: Record<string, string | number> = {}; if (o.mode === 'road') D.ROAD = 1; if (o.mode === 'inst') D.INST = 1; if (o.mode === 'rig') D.RIG = o.bones ?? 16; if (o.cut) D.CUT = o.cut.toFixed(2); if (o.linear) D.LINEAR = 1; if (o.glow) D.GLOW = 1; if (o.wheels) D.WHEELS = 1; if (o.folk) D.FOLK = 1; if (o.wind) D.WIND = 1; if (o.shine) D.SHINE = o.shine.toFixed(2); if (!o.map) D.NOMAP = 1;
  const m = new THREE.ShaderMaterial({
    defines: D, side: o.side ?? THREE.FrontSide, uniforms: { ...LIGHT, ...ROAD, uMap: { value: o.map }, uGlow: { value: o.glow ?? null }, uS0: { value: 0 }, uB: { value: [] as THREE.Matrix4[] }, uTint: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `
#include <common>
${LIT}
#if defined(ROAD)
${ROAD_GLSL}
uniform float uS0;
#endif
#ifdef RIG
uniform mat4 uB[RIG]; attribute float bone; uniform vec3 uTint;
#endif
attribute vec3 color;
#if defined(ROAD)
attribute float anchor;
#endif
#ifdef WHEELS
attribute vec4 wheel; attribute vec4 iAnim; varying float vLamp;
#endif
#ifdef FOLK
attribute vec4 iAnim; attribute vec4 iLook; attribute float bone; varying float vPrint;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
#endif
varying float vShine;
void main() {
  vec3 p = position, n = normal; vUv = uv; vec3 c = color; vShine = 0.0;
#ifndef LINEAR
  c *= c;
#endif
#ifdef WHEELS
  if (wheel.w > 0.5) { vec3 q = p - wheel.xyz; float a = iAnim.x, cs = cos(a), sn = sin(a); q.yz = mat2(cs, sn, -sn, cs) * q.yz; p = q + wheel.xyz; }
  vLamp = iAnim.y;
#endif
#ifdef FOLK
  // a walker: legs and arms swing about hip and shoulder, the body bobs; a leap throws them out; iAnim = phase, swing, leap, raise
  float ph = iAnim.x, sw = iAnim.y, lp = iAnim.z, up = iAnim.w, sg = p.x > 0.0 ? 1.0 : -1.0;
  if (bone > 0.5 && bone < 1.5) { vec3 h = vec3(0.09 * sg, 0.9, 0.0); p -= h; mat2 r = rot((sin(ph) * sg * sw + lp * sg * 0.9)); p.yz = r * p.yz; n.yz = r * n.yz; p += h; }
  if (bone > 1.5 && bone < 2.5) { vec3 h = vec3(0.21 * sg, 1.42, 0.0); p -= h; mat2 r = rot(-sin(ph) * sg * sw * 0.8 - up * (2.3 + 0.35 * sin(ph * 2.0 + sg)) - lp * 2.2); p.yz = r * p.yz; n.yz = r * n.yz; p += h; }
  if (bone > 2.5 && bone < 3.5) { p.z += sin(ph) * sw * 0.16 * (1.1 - p.y) * (p.x > 0.0 ? 1.0 : -1.0); }
  if (bone > 3.5 && bone < 4.5) { vec3 h = vec3(p.x, 0.42, p.z > 0.0 ? 0.26 : -0.26); p -= h; mat2 r = rot(sin(ph + (p.x > 0.0 ? 0.0 : 3.1) + (h.z > 0.0 ? 0.0 : 1.6)) * sw); p.yz = r * p.yz; p += h; }
  p.y += abs(sin(ph)) * 0.05 * sw;
  if (c.r > 0.98 && c.g < 0.02 && c.b > 0.98) { c = iLook.rgb; vPrint = iLook.a; } else vPrint = -1.0;
#endif
#ifdef ROAD
  vec4 P = rd(uS0 + anchor, 0); vec3 w = onRoad(P, p.x, p.y, p.z - anchor); float ca = cos(P.w), sa = sin(P.w); n = vec3(ca * n.x + sa * n.z, n.y, -sa * n.x + ca * n.z);
  #ifdef WIND
  w.xz += (sin(uTime * 1.7 + w.x * 0.35 + w.z * 0.2) * 0.07 + sin(uTime * 4.3 + w.x * 1.7) * 0.025) * clamp(p.y - 2.0, 0.0, 3.0);
  #endif
#elif defined(INST)
  mat4 M = modelMatrix * instanceMatrix; vec3 w = (M * vec4(p, 1.0)).xyz; n = normalize(mat3(M) * n);
#elif defined(RIG)
  mat4 M = modelMatrix * uB[int(bone + 0.5)]; vec3 w = (M * vec4(p, 1.0)).xyz; n = normalize(mat3(M) * n); if (c.r > 0.98 && c.g < 0.02 && c.b > 0.98) c = uTint;
#else
  vec3 w = (modelMatrix * vec4(p, 1.0)).xyz; n = normalize(mat3(modelMatrix) * n);
#endif
  vCol = c * lit(n);
#ifdef SHINE
  vec3 e = normalize(uEye - w); vShine = pow(max(0.0, dot(reflect(-uSun, n), e)), 24.0) * SHINE + pow(1.0 - max(0.0, dot(n, e)), 3.0) * 0.14 * SHINE;
#endif
  haze(w); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
    fragmentShader: /* glsl */ `
#include <common>
uniform sampler2D uMap, uGlow; uniform float uNight, uFlash; varying vec3 vCol; varying vec2 vUv; varying vec4 vFog; varying float vShine;
#ifdef WHEELS
varying float vLamp;
#endif
#ifdef FOLK
varying float vPrint;
#endif
void main() {
  vec4 t = vec4(1.0);
#ifndef NOMAP
  vec2 q = vUv;
  t = texture2D(uMap, q);
#endif
#ifdef CUT
  if (t.a < CUT) discard; t.rgb /= max(t.a, 0.5);
#endif
  vec3 c = t.rgb * vCol + vShine;
#ifdef GLOW
  c += texture2D(uGlow, vUv).rgb * (uNight * 1.6
  #ifdef WHEELS
  + vLamp
  #endif
  );
#endif
  c = mix(c, vec3(1.0, 0.96, 0.85), uFlash);
  gl_FragColor = vec4(mix(c, vFog.rgb, vFog.a), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  if (o.mode === 'road') m.onBeforeRender = (_r, _s, _c, _g, obj) => { m.uniforms.uS0.value = (obj as THREE.Object3D).userData.s0 ?? 0; m.uniformsNeedUpdate = true; };
  if (o.mode === 'rig') m.onBeforeRender = (_r, _s, _c, _g, obj) => { const u = (obj as THREE.Object3D).userData; m.uniforms.uB.value = u.bones; m.uniforms.uTint.value = u.tint; m.uniforms.uFlash.value = u.flash ?? 0; m.uniformsNeedUpdate = true; };
  return m;
}
/** A shadow thrown flat on the ground by the sun: drawn once a pixel (each is at the same depth, and only what is nearer passes). */
export function castShadow(mode: 'inst' | 'rig', bones = 16): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    defines: mode === 'inst' ? { INST: 1 } : { RIG: bones }, transparent: true, depthWrite: true, depthFunc: THREE.LessDepth, uniforms: { ...LIGHT, uView: VIEW, uB: { value: [] as THREE.Matrix4[] }, uG: { value: 0 } },
    vertexShader: /* glsl */ `uniform vec3 uSun, uEye; uniform vec2 uFog; varying float vK; flat varying float vG;
#ifdef RIG
uniform mat4 uB[RIG]; attribute float bone; uniform float uG;
#else
attribute vec4 iAnim;
#endif
void main() {
#ifdef RIG
  vec3 w = (modelMatrix * uB[int(bone + 0.5)] * vec4(position, 1.0)).xyz; float g = uG;
#else
  vec3 w = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; float g = iAnim.w;
#endif
  float h = max(0.0, w.y - g); w.xz -= uSun.xz / uSun.y * h; w.y = g + 0.025; vG = g; vK = 1.0 - clamp((distance(w, uEye) - uFog.x) / (uFog.y - uFog.x) * 1.6, 0.0, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    // the depth is worked out from the pixel alone, so that every layer of one shadow lands on exactly the same value and only the first is kept
    fragmentShader: /* glsl */ `uniform float uShade; uniform vec3 uEye; uniform mat4 projectionMatrix; uniform vec2 uView; varying float vK; flat varying float vG;
void main() { if (vK < 0.02) discard; vec2 n = gl_FragCoord.xy / uView * 2.0 - 1.0; vec3 q = vec3((n.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (n.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0), d = vec3(dot(viewMatrix[0].xyz, q), dot(viewMatrix[1].xyz, q), dot(viewMatrix[2].xyz, q)); float t = (vG + 0.03 - uEye.y) / min(d.y, -0.0005); gl_FragDepth = clamp((-projectionMatrix[2][2] * t + projectionMatrix[3][2]) / t * 0.5 + 0.5, 0.0, 1.0) - 0.00002; gl_FragColor = vec4(0.09, 0.05, 0.03, uShade * vK); }` });
  if (mode === 'rig') m.onBeforeRender = (_r, _s, _c, _g, obj) => { const u = (obj as THREE.Object3D).userData; m.uniforms.uB.value = u.bones; m.uniforms.uG.value = u.ground; m.uniformsNeedUpdate = true; };
  return m;
}
