import * as THREE from 'three';
import { BEACH, KERB } from './track';
import { LIGHT, ROAD, ROAD_GLSL } from './stuff';
import { groundTile } from './paint';

/**
 * The whole ground in one piece and one draw: a strip of 2 m rows that follows the rider, its corners placed by the graphics chip from the road's picture (stuff.ts), its
 * tarmac, sand, pavers, paint, shade of the houses, beach and sea mixed for each pixel from how far across the road it is. The heights are track.ts' own (`profile`).
 */
const ROWS = 138, K = 16;
export class GroundStrip {
  readonly mesh: THREE.Mesh; private u;
  constructor() {
    const pos = new Float32Array(ROWS * K * 3), idx: number[] = []; for (let r = 0; r < ROWS; r++) for (let k = 0; k < K; k++) { const i = (r * K + k) * 3; pos[i] = k; pos[i + 1] = r; if (r < ROWS - 1 && k < K - 1) { const a = r * K + k; idx.push(a, a + K, a + 1, a + 1, a + K, a + K + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); this.u = { value: 0 };
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...LIGHT, ...ROAD, uFrom: this.u, uTile: { value: groundTile() } }, vertexShader: /* glsl */ `
#include <common>
${ROAD_GLSL}
uniform float uFrom; uniform vec3 uEye; uniform vec2 uFog; uniform vec3 uSun; varying vec2 vRd; varying vec4 vA; varying vec4 vC; varying vec4 vF; varying vec2 vS;
float sm(float a, float b, float x) { float k = clamp((x - a) / (b - a), 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }
void main() {
  float s = uFrom + position.y * 2.0, k = position.x; vec4 P = rd(s, 0), A = rd(s, 1), C = rd(s, 2); float h = A.x, bL = C.z;
  // knots across: sea … beach … pavement … kerb … middle … kerb … pavement … yards
  float eL = h + A.z, d;
  if (k < 0.5) d = -C.x - mix(16.0, 420.0, bL); else if (k < 1.5) d = -C.x - mix(10.0, 60.0, bL); else if (k < 2.5) d = -C.x - 3.0; else if (k < 3.5) d = -C.x + 3.0 * bL; else if (k < 4.5) d = mix(-C.x, -eL - 0.6 - 6.5, bL); else if (k < 5.5) d = -eL - 0.6 - 4.4 * bL; else if (k < 6.5) d = -eL - 0.6 - 2.1 * bL; else if (k < 7.5) d = -eL - 0.6 * bL; else if (k < 8.5) d = -h - 0.12; else if (k < 9.5) d = -h + 0.15; else if (k < 10.5) d = 0.0; else if (k < 11.5) d = h - 0.15; else if (k < 12.5) d = h + 0.12; else if (k < 13.5) d = h + A.y; else if (k < 14.5) d = A.w + 4.0; else d = A.w + 26.0;
  float a = abs(d), y = a > h - 0.15 ? ${KERB.toFixed(3)} * sm(h - 0.15, h + 0.12, a) : 0.0; if (d < 0.0 && bL > 0.01) { float e = -d - h - A.z - ${BEACH.from.toFixed(2)}; if (e > 0.0) y -= bL * (${BEACH.drop.toFixed(2)} * sm(0.0, ${BEACH.over.toFixed(2)}, e) + min(max(0.0, e - ${BEACH.over.toFixed(2)}), 34.0) * ${BEACH.slope.toFixed(4)}); }
  vec3 w = onRoad(P, -d, y, 0.0); vRd = vec2(s, d); vA = A; vC = C; vec2 right = vec2(-cos(P.w), sin(P.w)); vS = vec2(dot(uSun.xz, right), dot(uSun.xz, vec2(sin(P.w), cos(P.w))));
  vF.xyz = w; vF.w = distance(w, uEye); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`, fragmentShader: /* glsl */ `
#include <common>
uniform sampler2D uTile; uniform vec3 uSun, uSunC, uSky, uBounce, uHaze, uHazeSun, uEye; uniform vec2 uFog; uniform float uTime, uNight, uWet, uDust, uShade;
varying vec2 vRd; varying vec4 vA; varying vec4 vC; varying vec4 vF; varying vec2 vS;
float line(float x, float w) { float f = fwidth(x) * 0.75; return 1.0 - smoothstep(w - f, w + f, abs(x)); }
void main() {
  float s = vRd.x, d = vRd.y, h = vA.x, a = abs(d); vec4 near = texture2D(uTile, vec2(d, s) * 0.25), far = texture2D(uTile, vec2(d, s) * 0.0431 + 0.37), mid = texture2D(uTile, vec2(d * 0.11, s * 0.07));
  float blot = far.a, n = mid.a, sand = vC.y, lum = near.r * 1.25 + 0.36;
  // tarmac: sun-bleached, mended, darker where wheels pass
  vec3 tar = mix(vec3(0.088, 0.083, 0.080), vec3(0.152, 0.141, 0.128), smoothstep(0.35, 0.68, blot)) * lum; tar *= 1.0 - 0.34 * smoothstep(0.54, 0.6, n) * step(0.5, fract(s * 0.021 + blot));
  vec3 snd = mix(vec3(0.43, 0.262, 0.125), vec3(0.56, 0.372, 0.198), far.a) * (near.g * 0.55 + 0.72);
  vec3 pav = mix(vec3(0.285, 0.222, 0.162), vec3(0.385, 0.298, 0.21), far.a) * (near.b * 0.75 + 0.42);
  // paint on the road
  float P = vC.w, on = 0.0; if (P > 1.5) { float q = fract(s / 9.0) < 0.42 ? 1.0 : 0.0; on = max(max(line(d - 4.9, 0.07), line(d - 1.5, 0.07)), max(line(d + 1.9, 0.07), line(d + 5.3, 0.07))) * q; on = max(on, line(a - h + 0.4, 0.08)); } else if (P > 0.8) { float q = fract(s / 7.0) < 0.45 ? 1.0 : 0.0; on = max(line(abs(d) - 0.14, 0.06), line(a - 3.35, 0.06) * q); on = max(on, line(a - h + 0.35, 0.06)); } else if (P > 0.3) on = line(d, 0.06) * (fract(s / 6.0) < 0.4 ? 0.8 : 0.0);
  tar = mix(tar, vec3(0.72, 0.68, 0.58), on * (0.45 + 0.5 * near.r) * smoothstep(0.75, 0.4, n));
  // sand drifts in from the edges, and lies in sheets on the back streets
  float edge = smoothstep(1.6 + sand * 3.0, 0.0, h - a + (n - 0.5) * 3.4) * (0.35 + 0.65 * smoothstep(0.3, 0.7, blot)), sheet = smoothstep(1.02 - sand, 1.32 - sand, blot * 0.62 + n * 0.5 + 0.12);
  vec3 road = mix(tar, snd, clamp(max(edge * 0.85, sheet), 0.0, 1.0));
  float walk = d > 0.0 ? vA.y : vA.z, onWalk = smoothstep(h - 0.02, h + 0.1, a); vec3 side = mix(pav, snd, clamp(smoothstep(0.42, 0.72, far.a * 0.6 + n * 0.5) + smoothstep(walk - 0.4, walk + 0.5, a - h) + sand * 0.7, 0.0, 1.0)); side = mix(side, vec3(0.80, 0.76, 0.67) * lum, line(a - h - 0.11, 0.1) * (1.0 - sand * 0.7));
  vec3 c = mix(road, side, onWalk); float shine = uWet * (0.55 + 0.45 * smoothstep(0.62, 0.35, n)) * (1.0 - onWalk * 0.5), sea = 0.0;
  // the beach and the sea
  if (vC.z > 0.02 && d < 0.0) { float e = -d - h - vA.z - 0.4, b = smoothstep(0.0, 0.8, e) * vC.z; vec3 bs = mix(vec3(0.50, 0.325, 0.165), vec3(0.62, 0.425, 0.235), far.a) * (near.g * 0.5 + 0.74); c = mix(c, bs, b); float w = -d - vC.x + 3.4 + sin(uTime * 0.55 + s * 0.05) * 1.3 + sin(s * 0.21 + uTime * 0.3) * 0.5; float wet = smoothstep(-3.2, 0.2, w); c = mix(c, c * vec3(0.55, 0.5, 0.46), wet * b); shine = mix(shine, 0.5, wet * b);
    if (w > 0.0) { float deep = smoothstep(0.0, 46.0, w), rip = texture2D(uTile, vec2(d * 0.03 + uTime * 0.012, s * 0.021 - uTime * 0.02)).a + texture2D(uTile, vec2(d * 0.07 - uTime * 0.02, s * 0.05)).a; c = mix(vec3(0.075, 0.33, 0.33), vec3(0.012, 0.10, 0.20), deep) * (0.72 + rip * 0.36); float f1 = smoothstep(0.55, 0.0, abs(w - 0.45) - 0.12 * rip), f2 = smoothstep(1.2, 0.0, abs(w - 9.0 - sin(uTime * 0.5) * 3.0 - rip * 3.0)) * smoothstep(0.85, 1.12, rip); c = mix(c, vec3(0.94, 0.95, 0.92), clamp(f1 * 0.9 + f2 * 0.75, 0.0, 1.0)); shine = 0.35 + deep * 0.3; sea = 1.0; } }
  // the shade of the houses: their height, seen along the sun
  float l = vS.x, lit = 1.0; float hb = P > 0.8 ? 13.0 : 6.0, cell = floor((s + vS.y * 5.0) / 11.0), hh = hb * (0.45 + 0.8 * fract(sin(cell * 12.9898) * 43758.5)); float reach = abs(l) / uSun.y; if (l > 0.02) { float g = (vA.w - d) / max(reach, 0.01); lit = smoothstep(-0.35, 0.35, g - hh); } else if (l < -0.02 && vC.z < 0.5) { float g = (vC.x + d) / max(reach, 0.01); lit = smoothstep(-0.35, 0.35, g - hh); } lit = mix(1.0, lit, step(0.5, uSun.y * 2.0));
  vec3 light = uSunC * (uSun.y * 0.82 + 0.18) * mix(uShade * 0.55, 1.0, lit) + uSky; c *= light;
  vec3 v = normalize(uEye - vF.xyz); float fr = pow(1.0 - max(v.y, 0.0), 4.0); vec3 rf = mix(uHaze, uHazeSun, 0.2); c = mix(c, rf, clamp(shine * (0.12 + fr * 0.85), 0.0, 0.85)); if (shine > 0.05) { vec3 H = normalize(v + uSun); float sp = pow(max(0.0, H.y - (sea > 0.5 ? 0.02 * near.r : 0.0)), sea > 0.5 ? 260.0 : 120.0); c += uSunC * sp * shine * (sea > 0.5 ? 0.9 * step(0.5, near.r) : 0.35) * lit; }
  // lamps' pools at night
  if (uNight > 0.01) { float z = mod(s - 9.0, 24.0); z = min(z, 24.0 - z); float q = length(vec2(z, (a - h + 1.5) * 1.1)); c += c * vec3(5.2, 3.3, 1.4) * uNight * exp(-q * q * 0.045); }
  float k = clamp((vF.w - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0); k = 1.0 - (1.0 - k) * (1.0 - k); k = max(k, uDust * clamp(vF.w / 60.0, 0.0, 1.0) * 0.8); vec3 hz = mix(uHaze, uHazeSun, pow(max(0.0, dot(-v, uSun)), 5.0)); gl_FragColor = vec4(mix(c, hz, k), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.name = 'ground';
  }
  update(s: number) { this.u.value = Math.max(0, Math.floor((s - 16) / 2) * 2); }
}
