import * as THREE from 'three';
import { rng } from '../core/rng';

/**
 * A wall of people: the city's own avatars, photographed in five moments (public/assets/minigames/foule.webp, made by scripts/minigames/crowd-capture.ts), standing as cards that face the
 * camera. Hundreds of them for one draw call and two triangles each: at more than four metres they read as people, which boxes never did. They breathe, clap on the beat, jump, raise their
 * arms, each at his own moment. `mood` 0–1 by side; `burst` for a moment of madness.
 */
export interface Spot3 { x: number; y: number; z: number; side: 0 | 1 }
const N = 14, K = 5, W = 1.12, H = 1.94;
let sheet: Promise<THREE.Texture | null> | null = null;
export const loadWall = () => (sheet ??= new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}assets/minigames/foule.webp`).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { shared: true }; return t; }).catch(() => null));

export class CrowdWall {
  readonly mesh: THREE.InstancedMesh; private readonly u: Record<string, { value: unknown }>; private readonly to = [0.1, 0.1]; private readonly cur = [0.1, 0.1]; private readonly bang = [0, 0];
  constructor(spots: readonly Spot3[], o: { map: THREE.Texture | null; seed?: number; tint?: number; back?: number }) {
    const R = rng(o.seed ?? 5), g = new THREE.PlaneGeometry(W, H).translate(0, H / 2 + 0.33, 0), n = spots.length, a = new Float32Array(n * 4), M = new THREE.Matrix4(); g.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4));
    this.u = { time: { value: 0 }, beat: { value: 0 }, mood: { value: new THREE.Vector2(0.1, 0.1) }, bang: { value: new THREE.Vector2() } };
    const m = new THREE.MeshLambertMaterial({ map: o.map, color: o.tint ?? 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide }); m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aP; uniform float time, beat; uniform vec2 mood, bang; float hh(float n){ return fract(sin(n) * 43758.5453); }')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
        float side = aP.w, md = mix(mood.x, mood.y, side), bg = mix(bang.x, bang.y, side), slot = floor(time * (.55 + .5 * aP.z) + aP.z * 17.), pick = hh(aP.z * 91. + slot * 7.31), row = 0.;
        float loud = clamp(md + bg, 0., 1.2); float on = step(.5, fract(beat + aP.z * .12));
        if (pick < loud * .42) row = 3.; else if (pick < loud * .75) row = 4.; else if (pick < loud * 1.5 + .1) row = 1. + on;
        #ifdef USE_MAP
          vMapUv = vec2((aP.x + (aP.y > .5 ? 1. - uv.x : uv.x)) / ${N}., 1. - (row + clamp(1. - uv.y, .012, .985)) / ${K}.);
        #endif`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., .35, .94);')
        .replace('#include <begin_vertex>', `
        vec3 at = instanceMatrix[3].xyz; vec2 to = normalize((inverse(modelMatrix) * vec4(cameraPosition, 1.)).xz - at.xz); float hop = abs(sin((beat + aP.z * .25) * 3.14159)) * (.03 * step(1., row) + .15 * step(3., row) * min(1., loud)), sway = sin(time * (1.1 + aP.z) + aP.z * 40.) * .025;
        vec3 transformed = vec3(position.x + sway * (position.y - .3), position.y * (.94 + .1 * aP.z) + hop, 0.); transformed = vec3(to.y * transformed.x, transformed.y, -to.x * transformed.x);`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.); gl_Position = projectionMatrix * mvPosition; if (mvPosition.z > -1.9) gl_Position = vec4(2., 2., 2., 1.);');
      // the light on a card is the light on a person: from the side it comes from, softer
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .55, .15))), diffuseColor.rgb, .62) * 1.2;   // a step back from the two men: less colour, less fuss');
    }; m.customProgramCacheKey = () => 'crowd-wall-4';
    this.mesh = new THREE.InstancedMesh(g, m, n); spots.forEach((s, i) => { M.makeTranslation(s.x, s.y, s.z); this.mesh.setMatrixAt(i, M); a.set([Math.floor(R() * N), R() < 0.5 ? 1 : 0, R(), s.side], i * 4); }); this.mesh.frustumCulled = false; this.mesh.visible = !!o.map; this.mesh.castShadow = this.mesh.receiveShadow = false;
  }
  mood(k: number, side?: 0 | 1) { if (side === undefined) this.to[0] = this.to[1] = k; else this.to[side] = k; }
  burst(k: number, side?: 0 | 1) { if (side !== 1) this.bang[0] = Math.max(this.bang[0], k); if (side !== 0) this.bang[1] = Math.max(this.bang[1], k); }
  update(dt: number, beat: number) { for (let i = 0; i < 2; i++) { this.cur[i] += (this.to[i] - this.cur[i]) * Math.min(1, dt * 2.5); this.bang[i] = Math.max(0, this.bang[i] - dt * 0.35); } (this.u.time.value as number) += dt; this.u.beat.value = beat % 64; (this.u.mood.value as THREE.Vector2).set(this.cur[0], this.cur[1]); (this.u.bang.value as THREE.Vector2).set(this.bang[0], this.bang[1]); }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); this.mesh.removeFromParent(); }
}
