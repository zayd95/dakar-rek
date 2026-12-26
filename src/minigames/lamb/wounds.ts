import * as THREE from 'three';
import { rimLight } from '../showLight';
import type { Wrestler } from '../../actors/humanoid';

/**
 * What a bout leaves on a man, drawn in his skin: cuts that run, bruises that swell (the skin itself rises), blood smeared on the fists, sand stuck on the back he fell on, sweat that
 * makes the muscles shine. A wound is a point of the body at rest (before the bones move it), so it stays on him; the shader does the rest (ten wounds, one material, no texture).
 * With blood off, nothing is red: the bruises, the swelling, the sweat and the sand stay.
 */
export const BLOOD = { value: 1 };
const MAX = 12;
export type Spot = readonly [number, number, number];
/** Points of the body at rest (y up, z ahead, +x his left). */
export const SPOTS = { eyeL: [0.036, 1.7, 0.14], eyeR: [-0.036, 1.7, 0.14], browL: [0.045, 1.722, 0.142], browR: [-0.045, 1.722, 0.142], nose: [0, 1.664, 0.165], lip: [0.012, 1.632, 0.15], cheekL: [0.055, 1.66, 0.125], cheekR: [-0.055, 1.66, 0.125], ribL: [0.13, 1.2, 0.1], ribR: [-0.13, 1.2, 0.1], chest: [0.03, 1.38, 0.13], thighL: [0.12, 0.72, 0.08], thighR: [-0.12, 0.72, 0.08] } as const satisfies Record<string, Spot>;

export class Skin {
  private n = 0; private readonly pos: THREE.Vector4[]; private readonly kind: THREE.Vector4[]; readonly mat: THREE.MeshStandardMaterial;
  private readonly u: Record<string, { value: unknown }>; sweat = 0; sand = 0; private readonly grow: { i: number; to: number; r: number; run: number; at: number }[] = [];
  constructor(w: Wrestler) {
    this.pos = Array.from({ length: MAX }, () => new THREE.Vector4(0, -9, 0, 0)); this.kind = Array.from({ length: MAX }, () => new THREE.Vector4());
    const body = w.rda?.body, old = body?.material as THREE.MeshLambertMaterial | undefined; const mean = (body?.userData.rdaFaceMean as number[] | undefined) ?? [1, 1, 1];
    const m = this.mat = new THREE.MeshStandardMaterial({ map: old?.map ?? null, vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide }); if (old) m.color.copy(old.color).multiplyScalar(1.45);
    const u = this.u = { wPos: { value: this.pos }, wKind: { value: this.kind }, sweat: { value: 0 }, sandK: { value: 0 }, blood: BLOOD, faceGain: { value: new THREE.Vector3(...mean.map(x => 1 / Math.max(1e-3, x))) }, fist: { value: 0 }, ripped: { value: 0.8 } };
    m.customProgramCacheKey = () => 'lamb-skin-2';
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute float faceW; varying float vFaceW; varying vec3 vRest; uniform vec4 wPos[${MAX}]; uniform vec4 wKind[${MAX}];`)
        .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
        vFaceW = faceW; vRest = transformed;
        for (int i = 0; i < ${MAX}; i++) { if (wKind[i].y > 0.0) { vec3 q = (transformed - wPos[i].xyz) / (wPos[i].w * 1.35); transformed += objectNormal * 0.011 * wKind[i].y * exp(-dot(q, q) * 2.2); } }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying float vFaceW; varying vec3 vRest; uniform vec4 wPos[${MAX}]; uniform vec4 wKind[${MAX}]; uniform float sweat, sandK, blood, fist; uniform vec3 faceGain;
        float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float gWet, gSand; uniform float ripped;
        float g1(float x, float c, float w) { float q = (x - c) / w; return exp(-q * q); }
        // the muscles under the skin, in metres: what the mesh is too coarse to carry
        float relief(vec3 p) {
          float ax = abs(p.x), front = smoothstep(.0, .05, p.z), back = smoothstep(.01, -.05, p.z), arm = smoothstep(.155, .185, ax) * smoothstep(1.5, 1.44, p.y + (ax - .17) * .5), torso = (1. - arm) * smoothstep(.96, 1.02, p.y) * smoothstep(1.56, 1.5, p.y), h = 0.;
          // chest: two plates with a hard lower edge, the groove between them, the collar bones
          float edge = 1.305 + .055 * smoothstep(.07, .16, ax) + .012 * smoothstep(.05, .0, ax), plate = smoothstep(edge - .012, edge + .022, p.y) * smoothstep(1.47, 1.40, p.y) * smoothstep(.17, .13, ax) * smoothstep(.0, .022, ax);
          h += torso * front * (.0085 * plate + .004 * g1(p.y, 1.485 - .10 * ax, .010) * smoothstep(.02, .04, ax));
          // belly: the middle line and the steps, for a lean man
          float bend = p.y + ax * ax * 3.2 + .006 * sin(p.x * 31.), side = 1. - pow(ax / .074, 4.), cell = .5 + .5 * cos((bend - 1.071) * 6.2832 / (.062 + .02 * smoothstep(1.1, 1.22, p.y))); float abd = max(side, 0.) * (.35 + .65 * sqrt(cell)) * smoothstep(0., .03, ax) * smoothstep(.99, 1.08, p.y) * smoothstep(1.30, 1.25, p.y); h += torso * front * ripped * .0046 * abd;
          float rib = sin((p.y * 1.0 + ax * .85) * 150.) * .5 + .5; h += torso * ripped * .0022 * rib * smoothstep(.10, .125, ax) * smoothstep(1.13, 1.17, p.y) * smoothstep(1.31, 1.27, p.y);
          // back: the spine's furrow between two cords, the blades, the wings that go down to the waist
          h += torso * back * (-.0075 * g1(p.x, 0., .013) + .006 * g1(ax, .036, .020) * smoothstep(1.42, 1.3, p.y) + .0065 * g1(p.y - .25 * ax, 1.375, .05) * g1(ax, .105, .035) - .0045 * g1(p.y + .35 * ax + 1.6 * (ax - .1) * (ax - .1), 1.315, .022) * smoothstep(.03, .08, ax) * smoothstep(.19, .14, ax) + .005 * g1(p.y + 1.1 * ax, 1.44, .055) * smoothstep(.05, .1, ax));
          // arms: the shoulder's cap ends in a point, biceps ahead, triceps behind, the forearm's two bundles
          float u = 1.44 - p.y, s = (p.z - .026) / .05; h += arm * (.0055 * smoothstep(.128 - .05 * s * s, .108 - .05 * s * s, u) + .0045 * g1(u, .165, .055) * smoothstep(.1, .5, s) + .004 * g1(u, .15, .06) * smoothstep(-.1, -.5, s) - .0035 * g1(s, .0, .16) * g1(u, .19, .06) + .0035 * g1(u, .315, .05) * smoothstep(.05, .35, s) - .0025 * g1(s, .1, .14) * g1(u, .35, .07));
          // legs: over the knee, and the calf in two
          float leg = smoothstep(.60, .57, p.y); h += leg * (.005 * g1(p.y, .545, .035) * front * (1. - g1(ax, .105, .012)) + .005 * back * smoothstep(.27, .31, p.y) * smoothstep(.45, .40, p.y) * (1. - g1(ax, .105, .011)) + .003 * front * g1(ax, .105, .012) * smoothstep(.42, .36, p.y));
          return h;
        }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float hh = relief(vRest) * 1.25 * (1. - vFaceW); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2); normal = normalize(abs(det) * normal - gr); }`)
        .replace('#include <map_fragment>', `#ifdef USE_MAP
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * texture2D(map, vMapUv).rgb * faceGain, vFaceW);
        #endif`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.), pow(clamp(vColor.rgb, 0., 1.), vec3(1.4)), .75);
        {
          float grain = n3(vRest * 46.), fine = n3(vRest * 190.), wet = 0., bruise = 0.;
          for (int i = 0; i < ${MAX}; i++) {
            if (wKind[i].x <= 0. && wKind[i].y <= 0.) continue; vec3 d = vRest - wPos[i].xyz; float r = wPos[i].w, l = length(d);
            bruise = max(bruise, wKind[i].y * smoothstep(r * 1.9, r * .3, l + (grain - .5) * r * .7));
            // the cut, and what runs from it: down the body, thinner and broken as it goes
            float cut = smoothstep(r * .62, r * .2, length(d * vec3(.55, 1.7, 1.)) + (grain - .5) * r * .5);
            float run = wKind[i].z, side = d.x + sin(vRest.y * 60. + wKind[i].w * 9.) * .0035 + (n3(vec3(wKind[i].w * 7., vRest.y * 26., 3.)) - .5) * .012, down = -d.y;
            float drip = step(0., down) * smoothstep(run, run * .72, down) * smoothstep(.0035 + .010 * (1. - down / max(run, .001)), .0015, abs(side) - .0045 * grain) * step(abs(d.z), .11);
            float drip2 = step(0., down) * smoothstep(run * .55, run * .4, down) * smoothstep(.0075, .002, abs(side - .017 * (wKind[i].w > .5 ? 1. : -1.))) * step(abs(d.z), .1);
            wet = max(wet, wKind[i].x * max(cut, max(drip, drip2 * .9)));
          }
          // the fists that hit
          float hands = step(.36, abs(vRest.x)) ; hands = 0.;
          wet = max(wet, fist * hands);
          bruise *= 1. - .3 * fine; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.62, .34, .42) + vec3(.035, .0, .012), bruise * .85);
          vec3 red = mix(vec3(.30, .008, .006), vec3(.13, .004, .004), fine * .6 + grain * .3);
          diffuseColor.rgb = mix(diffuseColor.rgb, red, clamp(wet, 0., 1.) * blood * .94);
          gWet = clamp(wet, 0., 1.) * blood;
          float where = smoothstep(.06, -.05, vRest.z) * .85 + .15 + smoothstep(.62, .5, vRest.y) * .25, stuck = sandK * where * smoothstep(.40, .78, n3(vRest * 13.) * .55 + grain * .2 + fine * .35) * (1. - gWet) * .8; gSand = stuck;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .27, .14), stuck);
        }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        { float drops = smoothstep(.56, .8, n3(vRest * 120.)); roughnessFactor = mix(roughnessFactor, .30 - .1 * drops, sweat * (.55 + .45 * n3(vRest * 9.))); roughnessFactor = mix(roughnessFactor, .16, gWet); roughnessFactor = mix(roughnessFactor, .95, gSand); }`);
    };
    rimLight(m, 'lamb'); m.userData.rim = true;
    if (body) { const g = body.geometry; if (!g.getAttribute('faceW')) g.setAttribute('faceW', g.getAttribute('_facew')); body.material = m; }
  }
  /** How lean he is: 1 every muscle drawn, 0 smooth under the weight. */
  lean(k: number) { this.u.ripped.value = k; }
  /** A new wound, or an old one that opens further. `cut` 0–1 blood, `swell` 0–1 bruise, `r` its size (m), `run` how far it runs (m). */
  mark(at: Spot, cut: number, swell: number, r = 0.022, run = 0.1) {
    let i = this.pos.findIndex((p, k) => k < Math.min(this.n, MAX) && Math.hypot(p.x - at[0], p.y - at[1], p.z - at[2]) < 0.02); if (i < 0) { i = this.n % MAX; this.n++; this.pos[i].set(at[0], at[1], at[2], r); this.kind[i].set(0, 0, 0.005, Math.random()); }
    const p = this.pos[i], k = this.kind[i]; p.w = Math.min(0.06, Math.max(p.w, r)); k.x = Math.min(1, k.x + cut); k.y = Math.min(1, k.y + swell); if (cut > 0) this.grow.push({ i, to: Math.min(0.42, k.z + run), r: k.z, run: 0, at: 0 });
  }
  clean() { this.n = 0; this.grow.length = 0; for (let i = 0; i < MAX; i++) { this.pos[i].set(0, -9, 0, 0); this.kind[i].set(0, 0, 0, 0); } this.sweat = this.sand = 0; }
  update(dt: number) {
    for (let k = this.grow.length - 1; k >= 0; k--) { const g = this.grow[k]; g.at += dt; const z = this.kind[g.i]; z.z = Math.max(z.z, g.r + (g.to - g.r) * (1 - Math.exp(-g.at * 0.55))); if (g.at > 7) this.grow.splice(k, 1); }
    this.u.sweat.value = this.sweat; this.u.sandK.value = this.sand;
  }
  dispose() { this.mat.dispose(); }
}

/** Blood and sand in the air and on the ground: drops that fall and stay as stains, soft puffs of dust. Pools, two draw calls and one for the stains. */
export class Mess {
  private readonly drops: THREE.InstancedMesh; private readonly stains: THREE.InstancedMesh; private readonly puffs: THREE.InstancedMesh; private readonly D: { p: THREE.Vector3; v: THREE.Vector3; r: number; on: boolean; red: boolean }[]; private readonly P: { p: THREE.Vector3; v: THREE.Vector3; r: number; t: number; dur: number; a: number }[];
  private di = 0; private si = 0; private pi = 0; private readonly M = new THREE.Matrix4(); private readonly Q = new THREE.Quaternion(); private readonly S = new THREE.Vector3(); private readonly X = new THREE.Vector3(1, 0, 0); private readonly V = new THREE.Vector3(); private readonly alpha: THREE.InstancedBufferAttribute; private readonly red = new THREE.Color(0x5a0a08); private readonly dark = new THREE.Color(); private readonly drop = new THREE.Color();
  constructor(parent: THREE.Object3D, readonly nd = 90, readonly ns = 120, readonly np = 40) {
    this.D = Array.from({ length: nd }, () => ({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), r: 0, on: false, red: true })); this.P = Array.from({ length: np }, () => ({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), r: 0, t: 9, dur: 1, a: 0 }));
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.25 }), nd); this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stains = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: splat(), transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), ns); this.stains.renderOrder = 1; this.stains.receiveShadow = true;
    const pg = new THREE.PlaneGeometry(1, 1); this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(np), 1); pg.setAttribute('aA', this.alpha);
    const pm = new THREE.MeshLambertMaterial({ map: puff(), color: 0xd9ab74, transparent: true, depthWrite: false, emissive: 0x4a2c14, emissiveIntensity: 0.5 }); pm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vA;'); };
    this.puffs = new THREE.InstancedMesh(pg, pm, np); this.puffs.renderOrder = 6;
    for (const m of [this.drops, this.stains, this.puffs]) { m.frustumCulled = false; m.castShadow = false; parent.add(m); } this.clean();
  }
  clean() { this.M.makeScale(0, 0, 0); for (let i = 0; i < this.nd; i++) { this.D[i].on = false; this.drops.setMatrixAt(i, this.M); this.drops.setColorAt(i, this.red); } for (let i = 0; i < this.ns; i++) { this.stains.setMatrixAt(i, this.M); this.stains.setColorAt(i, this.red); } for (let i = 0; i < this.np; i++) { this.P[i].t = 9; this.puffs.setMatrixAt(i, this.M); } this.drops.instanceMatrix.needsUpdate = this.stains.instanceMatrix.needsUpdate = this.puffs.instanceMatrix.needsUpdate = true; }
  /** Drops from a blow: `red` blood, else sweat. (dx, dz) the way the blow went. */
  spray(at: THREE.Vector3, dx: number, dz: number, n: number, red: boolean, force = 1) {
    if (red && !BLOOD.value) red = false;
    for (let k = 0; k < n; k++) { const d = this.D[this.di++ % this.nd], a = Math.random() * 6.283, s = Math.random(); d.on = true; d.red = red; d.p.copy(at); d.v.set(dx * (1.2 + 2.6 * Math.random()) * force + Math.cos(a) * 0.9 * s, 0.7 + 2 * Math.random() * force, dz * (1.2 + 2.6 * Math.random()) * force + Math.sin(a) * 0.9 * s); d.r = red ? 0.006 + 0.012 * Math.random() ** 2 : 0.005 + 0.004 * Math.random(); this.drops.setColorAt((this.di - 1) % this.nd, red ? this.drop.set(0x7a0d0a) : this.drop.set(0xe8d8c4)); } if (this.drops.instanceColor) this.drops.instanceColor.needsUpdate = true;
  }
  stain(x: number, z: number, r: number, wet = false) {
    if (wet && !BLOOD.value) return; const i = this.si++ % this.ns; this.Q.setFromAxisAngle(this.V.set(0, 1, 0), Math.random() * 6.283); this.M.compose(this.V.set(x, 0.012 + (i % 10) * 0.0006, z), this.Q, this.S.set(r, 1, r * (0.75 + 0.5 * Math.random()))); this.stains.setMatrixAt(i, this.M); this.stains.setColorAt(i, wet ? this.dark.copy(this.red).multiplyScalar(0.7 + 0.6 * Math.random()) : this.dark.set(0x7d5a36)); this.stains.instanceMatrix.needsUpdate = true; this.stains.instanceColor!.needsUpdate = true;
  }
  dust(x: number, y: number, z: number, n: number, force = 1, vx = 0, vz = 0) {
    for (let k = 0; k < n; k++) { const p = this.P[this.pi++ % this.np], a = Math.random() * 6.283, s = (0.4 + Math.random()) * force; p.p.set(x + Math.cos(a) * 0.12, y + 0.05, z + Math.sin(a) * 0.12); p.v.set(Math.cos(a) * s + vx, 0.25 + 0.5 * Math.random() * force, Math.sin(a) * s + vz); p.r = 0.18 + 0.22 * Math.random() * force; p.t = 0; p.dur = 0.7 + 0.9 * Math.random(); p.a = 0.24 + 0.3 * Math.min(1, force * 0.6); }
  }
  update(dt: number, cam: THREE.Camera) {
    let any = false; for (let i = 0; i < this.nd; i++) { const d = this.D[i]; if (!d.on) continue; any = true; d.v.y -= 9 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y <= 0.02) { d.on = false; if (d.red && d.r > 0.009) this.stain(d.p.x, d.p.z, d.r * (6 + 8 * Math.random()), true); this.M.makeScale(0, 0, 0); } else this.M.compose(d.p, this.Q.setFromUnitVectors(this.X, this.V.copy(d.v).normalize()), this.S.set(d.r * 2.1, d.r, d.r)); this.drops.setMatrixAt(i, this.M); } if (any) this.drops.instanceMatrix.needsUpdate = true; this.drops.visible = any;
    any = false; for (let i = 0; i < this.np; i++) { const p = this.P[i]; if (p.t > p.dur) { if (this.alpha.array[i] !== 0) { (this.alpha.array as Float32Array)[i] = 0; any = true; } continue; } any = true; p.t += dt; const u = Math.min(1, p.t / p.dur), dr = Math.exp(-2.6 * dt); p.v.multiplyScalar(dr); p.p.addScaledVector(p.v, dt); const s = p.r * (1 + 2.6 * u); this.M.compose(p.p, cam.quaternion, this.S.set(s, s, s)); this.puffs.setMatrixAt(i, this.M); (this.alpha.array as Float32Array)[i] = p.a * Math.min(1, u * 8) * (1 - u) ** 1.6; } if (any) { this.puffs.instanceMatrix.needsUpdate = true; this.alpha.needsUpdate = true; } this.puffs.visible = any;
  }
}
const canvas = (s: number, f: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = c.height = s; f(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const splat = () => canvas(128, g => { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, d = 26 + 9 * r(); g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); } g.fill(); for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = 30 + 28 * r(); g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1 + 4 * r() * (1 - d / 64), 0, 7); g.fill(); } });
const puff = () => canvas(64, g => { for (let i = 0; i < 9; i++) { const a = i * 2.4, x = 32 + Math.cos(a) * (i * 1.6), y = 32 + Math.sin(a) * (i * 1.6), q = g.createRadialGradient(x, y, 0, x, y, 17); q.addColorStop(0, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } });
