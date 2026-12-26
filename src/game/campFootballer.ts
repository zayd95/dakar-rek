/**
 * Camp's footballers (the character overhaul): three rigged bodies from Meshy (public/assets/footballers, built by
 * scripts/camp/build-footballers.mjs) — A the tall lean striker, B the powerful centre-back, C the slim playmaker — each with four levels of
 * detail (hi for close-ups, 6k triangles in play, 2.2k far, 0.9k very far / low-end), sharing one 24-bone skeleton and one animation set.
 *
 * - The kit is the game's: the colour texture keeps the skin, the face, the hair, and only the shading of the clothes; a mask says which texel is
 *   the shirt, the shorts, the socks or the boots, and the shader paints each in the colour this player wears (`KitSpec`). The number on the back
 *   is a decal carried by the upper spine.
 * - The movement is motion capture for the run and the walk (each body's own, from its rigging), blended by speed on one phase so the feet keep
 *   their rhythm, played at the rate the ground speed asks (no sliding), turned toward the direction of travel at the hips when a player runs
 *   sideways or backs off, leaned into turns and into acceleration; the football moves are the library of src/game/footballClips.ts, scrubbed by
 *   the match's own clock of each move (the strike lands on the frame the ball leaves the foot).
 * - Far bodies are drawn with fewer triangles and animated less often; the hi body only where the camera is close (the start screen).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { rimLight } from '../minigames/showLight';
import { bindData, buildLibrary, type BindData, type ClipDef } from './footballClips';

export type BodyId = 'A' | 'B' | 'C';
export const BODY_IDS: readonly BodyId[] = ['A', 'B', 'C'];
type Lod = 'hi' | '6k' | '2k' | '1k';
const LODS: readonly Lod[] = ['hi', '6k', '2k', '1k'];
/** What a player wears: colours of each garment (0xRRGGBB), the number on the back (null: none), its colour. */
export interface KitSpec { shirt: number; shorts: number; socks: number; boots: number; number: number | null; ink?: number }

// ------------------------------------------------------------------ loading (once; the bodies' LODs and textures, the clips)
interface BodyAsset { lods: Partial<Record<Lod, THREE.Object3D>>; base: THREE.Texture; mask: THREE.Texture; bind: BindData; lib: Map<string, { clip: THREE.AnimationClip; def: ClipDef }>; run: THREE.AnimationClip; walk: THREE.AnimationClip; runSpeed: number; walkSpeed: number }
const assets = new Map<BodyId, BodyAsset>();
let loading: Promise<boolean> | null = null;
/** Whether the footballers can be drawn now (loaded). */
export const footballersReady = () => assets.size === BODY_IDS.length;
/** Loads the three bodies (`hi`: also the close-up detail). Resolves false when the files are missing (the old bodies are then used). */
export function loadFootballers(hi = false, base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'): Promise<boolean> {
  if (loading) return loading;
  const dir = `${base}assets/footballers/`, gl = new GLTFLoader(), tl = new THREE.TextureLoader();
  const tex = (f: string, srgb: boolean) => tl.loadAsync(dir + f).then(t => { t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; });
  loading = (async () => {
    try {
      const anims = await gl.loadAsync(dir + 'anims.glb');
      await Promise.all(BODY_IDS.map(async id => {
        const want: Lod[] = hi ? ['hi', '6k', '2k', '1k'] : ['6k', '2k', '1k'];
        const [baseT, maskT, ...gltfs] = await Promise.all([tex(`${id}_base.jpg`, true), tex(`${id}_mask.png`, false), ...want.map(l => gl.loadAsync(`${dir}${id}_${l}.glb`))]);
        const lods: Partial<Record<Lod, THREE.Object3D>> = {}; want.forEach((l, i) => { lods[l] = gltfs[i].scene; });
        const ref = lods['6k']!, bind = bindData(ref);
        const run = anims.animations.find(a => a.name === `Run_${id}`)!, walk = anims.animations.find(a => a.name === `Walk_${id}`)!;
        assets.set(id, { lods, base: baseT, mask: maskT, bind, lib: buildLibrary(bind), run, walk, runSpeed: strideSpeed(ref, run), walkSpeed: strideSpeed(ref, walk) });
      }));
      return true;
    } catch (e) { console.warn('footballers not loaded', e); assets.clear(); return false; }
  })();
  return loading;
}
/** The ground speed a locomotion clip is made for (m/s): how fast a planted foot travels back under the body (sampled once). */
function strideSpeed(scene: THREE.Object3D, clip: THREE.AnimationClip): number {
  const o = cloneSkinned(scene), mx = new THREE.AnimationMixer(o), a = mx.clipAction(clip); a.play();
  const foot = o.getObjectByName('LeftFoot')!, hips = o.getObjectByName('Hips')!, n = 40, dt = clip.duration / n, P: { y: number; z: number }[] = [];
  const v = new THREE.Vector3(), h = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { mx.setTime(i * dt); o.updateMatrixWorld(true); foot.getWorldPosition(v); hips.getWorldPosition(h); P.push({ y: v.y, z: v.z - h.z }); }
  const low = Math.min(...P.map(p => p.y)); let best = 0;
  for (let i = 1; i < P.length; i++) if (P[i].y < low + 0.04 && P[i - 1].y < low + 0.04) best = Math.max(best, (P[i - 1].z - P[i].z) / dt);
  mx.stopAllAction();
  return best > 0.3 ? best : clip.name.startsWith('Run') ? 5 : 1.4;
}

// ------------------------------------------------------------------ the kit shader (one program for every footballer; colours per player)
const KIT_KEY = 'campKit1';
function kitMaterial(a: BodyAsset): THREE.MeshStandardMaterial & { userData: { kit: Record<string, { value: THREE.Color | THREE.Texture }> } } {
  const m = new THREE.MeshStandardMaterial({ map: a.base, roughness: 0.78, metalness: 0 }) as THREE.MeshStandardMaterial & { userData: { kit: Record<string, { value: THREE.Color | THREE.Texture }> } };
  const u = { kitMask: { value: a.mask as THREE.Color | THREE.Texture }, kitShirt: { value: new THREE.Color() }, kitShorts: { value: new THREE.Color() }, kitSocks: { value: new THREE.Color() }, kitBoots: { value: new THREE.Color() } };
  m.userData.kit = u;
  m.customProgramCacheKey = () => KIT_KEY;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D kitMask; uniform vec3 kitShirt, kitShorts, kitSocks, kitBoots;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 km = texture2D(kitMask, vMapUv).rgb;
        float low = clamp(km.b * 2.0, 0.0, 1.0), sock = clamp(km.b * 2.0 - 1.0, 0.0, 1.0);
        float w = clamp(km.r + km.g + low, 0.0, 1.0);
        vec3 kit = (km.r * kitShirt + km.g * kitShorts + low * mix(kitBoots, kitSocks, sock)) / max(km.r + km.g + low, 1e-3);
        float shade = clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.2158, 0.25, 1.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, kit * shade, w);
      }`);
  };
  return rimLight(m, KIT_KEY);
}
const numberTex = new Map<string, THREE.CanvasTexture>();
function numberTexture(n: number, ink: number): THREE.CanvasTexture {
  const key = `${n}/${ink}`; let t = numberTex.get(key); if (t) return t;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d')!; g.font = "400 104px 'CT Anton', 'Arial Narrow', Impact, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#' + ink.toString(16).padStart(6, '0'); g.fillText(String(n), 64, 70);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; numberTex.set(key, t); return t;
}
const lumOf = (c: number) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
let plateGeo: THREE.PlaneGeometry | null = null;

// ------------------------------------------------------------------ one footballer
/** What the body is doing this frame (from the match's view of it). */
export interface Drive {
  /** Velocity (m/s, world, the pitch's axes) and facing (rad: the direction the body looks, atan2(x, z)). */
  vx: number; vz: number; f: number;
  /** The move being played (a library clip name, `_L` for the left foot), its progress 0–1; null: running free. */
  move: string | null; u: number;
  /** An upper-body layer over the run (a celebration's arms, a keeper's hands), or null. */
  layer: string | null;
  /** On the ball (the dribble's carriage). */
  dribble: boolean;
}

const V = new THREE.Vector3(), Q = new THREE.Quaternion(), QY = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Footballer {
  readonly group = new THREE.Group();
  readonly id: BodyId;
  private a: BodyAsset;
  private root: THREE.Object3D;
  private meshes: Partial<Record<Lod, THREE.SkinnedMesh>> = {};
  private lod: Lod = '6k';
  private mat: ReturnType<typeof kitMaterial>;
  private mixer: THREE.AnimationMixer;
  private act = new Map<string, THREE.AnimationAction>();
  private hips: THREE.Bone; private spine: THREE.Bone; private chest: THREE.Bone; private neck: THREE.Bone;
  private phase = 0; private sp = 0; private acc = 0; private turn = 0; private lastF = 0; private hipYaw = 0;
  private moveW = 0; private moveName: string | null = null; private layerW = 0; private layerName: string | null = null; private dribW = 0;
  private since = 0;
  private scale: number;
  private plate: THREE.Mesh | null = null;

  /** `id`: the body; `scale`: its height against its own (0.94–1.06: variety); `hi`: the close-up detail allowed. */
  constructor(id: BodyId, kit: KitSpec, scale = 1, private hiAllowed = false) {
    const a = assets.get(id); if (!a) throw new Error('footballers not loaded');
    this.id = id; this.a = a; this.scale = scale;
    this.root = cloneSkinned(a.lods['6k']!);
    this.group.add(this.root);
    this.group.scale.setScalar(scale);
    this.mat = kitMaterial(a);
    const bones = new Map<string, THREE.Bone>(); this.root.traverse(o => { if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone); });
    this.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.material = this.mat; m.castShadow = true; m.frustumCulled = false; this.meshes['6k'] = m; } });
    // the other levels of detail: their geometry on this body's skeleton (same bone names, their own inverse binds)
    for (const l of LODS) {
      if (l === '6k' || !a.lods[l] || (l === 'hi' && !hiAllowed)) continue;
      let src: THREE.SkinnedMesh | null = null; a.lods[l]!.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) src = o as THREE.SkinnedMesh; });
      if (!src) continue;
      const s = src as THREE.SkinnedMesh, m = new THREE.SkinnedMesh(s.geometry, this.mat);
      const sk = new THREE.Skeleton(s.skeleton.bones.map(b => bones.get(b.name)!), s.skeleton.boneInverses);
      this.meshes['6k']!.parent!.add(m); m.bind(sk, s.bindMatrix); m.castShadow = l !== '1k'; m.frustumCulled = false; m.visible = false;
      this.meshes[l] = m;
    }
    this.hips = bones.get('Hips')!; this.spine = bones.get('Spine02')!; this.chest = bones.get('Spine')!; this.neck = bones.get('neck')!;
    this.mixer = new THREE.AnimationMixer(this.root);
    for (const [name, clip] of [['Run', a.run], ['Walk', a.walk]] as const) this.action(name, clip);
    for (const [name, { clip }] of a.lib) this.action(name, clip);
    this.setKit(kit);
  }
  private action(name: string, clip: THREE.AnimationClip) {
    const x = this.mixer.clipAction(clip); x.play(); x.setEffectiveWeight(0); x.timeScale = 0; x.setLoop(THREE.LoopRepeat, Infinity); this.act.set(name, x);
  }
  /** The kit worn: the garments' colours, the number on the back. */
  setKit(k: KitSpec) {
    const u = this.mat.userData.kit;
    (u.kitShirt.value as THREE.Color).setHex(k.shirt); (u.kitShorts.value as THREE.Color).setHex(k.shorts); (u.kitSocks.value as THREE.Color).setHex(k.socks); (u.kitBoots.value as THREE.Color).setHex(k.boots);
    if (this.plate) { this.plate.removeFromParent(); (this.plate.material as THREE.Material).dispose(); this.plate = null; }
    if (k.number === null) return;
    const ink = k.ink ?? (lumOf(k.shirt) > 0.55 ? 0x16181d : 0xf4f2ea);
    const p = this.plate = new THREE.Mesh(plateGeo ??= new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshLambertMaterial({ map: numberTexture(k.number, ink), transparent: true, alphaTest: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    p.name = 'campNumber'; p.renderOrder = 1;
    // on the upper back: placed in the bind pose from the mesh's own back (its rearmost point at the shoulder blades), then carried by the spine
    this.group.updateMatrixWorld(true);
    const back = backPoint(this.meshes['6k']!, this.group);
    this.group.add(p); p.position.copy(back); p.rotation.set(0.06, Math.PI, 0); p.updateMatrixWorld(true); this.chest.attach(p);
  }
  /** Shows the level of detail for a camera `dist` metres away (with some hysteresis), `low`: a low-end device's budget. */
  private pickLod(dist: number, low: boolean) {
    const want: Lod = this.hiAllowed && this.meshes.hi && dist < 5 ? 'hi' : dist < (low ? 9 : 16) ? '6k' : dist < (low ? 22 : 34) ? '2k' : '1k';
    if (want === this.lod) return;
    const order = LODS.indexOf(want) - LODS.indexOf(this.lod), edge = [5, low ? 9 : 16, low ? 22 : 34][Math.min(LODS.indexOf(want), LODS.indexOf(this.lod))];
    if (order > 0 && dist < edge + 1.5) return;                                           // (going coarser: only well past the edge)
    for (const l of LODS) { const m = this.meshes[l]; if (m) m.visible = l === want; }
    if (this.meshes[want]) this.lod = want;
    if (this.plate) this.plate.visible = want !== '1k';
  }

  /**
   * Places and animates the body. `x, z`: the feet (world), `d`: the drive. `camDist`: metres to the camera (LOD, update rate); `low`: a low-end budget.
   */
  update(dt: number, x: number, y: number, z: number, d: Drive, camDist: number, low = false) {
    this.group.position.set(x, y, z);
    this.group.rotation.y = d.f;
    this.pickLod(camDist, low);
    // far bodies: animated at half or a third of the frame rate (the time owed is kept)
    this.since += dt;
    const every = camDist > 40 ? 3 : camDist > 22 ? 2 : 1;
    if (++this.frame % every !== 0) return;
    const step = this.since; this.since = 0;
    this.animate(step, d);
  }
  private frame = 0;

  private animate(dt: number, d: Drive) {
    const a = this.a, sp = Math.hypot(d.vx, d.vz), k = 1 - Math.exp(-dt * 10);
    this.acc += ((sp - this.sp) / Math.max(dt, 1e-3) - this.acc) * (1 - Math.exp(-dt * 6)); this.sp += (sp - this.sp) * k;
    const s = this.sp / this.scale;                                                        // (a smaller body takes more steps for the same speed)
    // the direction of travel against the facing: forward, sideways, backing off
    const rel = sp > 0.4 ? wrap(Math.atan2(d.vx, d.vz) - d.f) : 0, back = Math.abs(rel) > 1.95;
    const fwdRel = back ? wrap(rel + Math.PI) : clamp(rel, -1.1, 1.1);
    this.hipYaw += (fwdRel * 0.8 - this.hipYaw) * (1 - Math.exp(-dt * 8));
    // the turn rate (lean into it)
    const om = dt > 0 ? wrap(d.f - this.lastF) / dt : 0; this.lastF = d.f; this.turn += (clamp(om, -6, 6) - this.turn) * (1 - Math.exp(-dt * 6));
    // locomotion weights: idle / walk / run, one phase for both cycles
    const wRun = clamp((s - 2.2) / 1.6, 0, 1), wWalk = clamp(s / 0.6, 0, 1) * (1 - wRun), wIdle = 1 - clamp(s / 0.5, 0, 1);
    const stride = (1 - wRun) * a.walkSpeed * a.walk.duration + wRun * a.runSpeed * a.run.duration;  // metres per cycle
    this.phase = (this.phase + (back ? -1 : 1) * (s * dt) / Math.max(0.5, stride) + 1) % 1;
    // the move and the layer: eased in fast (the match is already doing it), out a little slower
    if (d.move !== this.moveName && d.move) { this.moveName = d.move; }
    this.moveW = clamp(this.moveW + (d.move ? dt / 0.07 : -dt / 0.16), 0, 1);
    if (d.layer) this.layerName = d.layer;
    this.layerW = clamp(this.layerW + (d.layer ? dt / 0.2 : -dt / 0.3), 0, 1);
    this.dribW += ((d.dribble ? 1 : 0) - this.dribW) * (1 - Math.exp(-dt * 5));
    const mw = this.moveW, lw = this.layerW * (1 - mw);
    for (const [name, x] of this.act) {
      let w = 0;
      if (name === this.moveName) { w = mw; x.time = clamp(d.u, 0, 1) * x.getClip().duration * 0.999; }
      else if (name === 'Run') { w = wRun * (1 - mw); x.time = this.phase * x.getClip().duration; }
      else if (name === 'Walk') { w = wWalk * (1 - mw); x.time = this.phase * x.getClip().duration; }
      else if (name === 'Idle') { w = wIdle * (1 - mw); x.time = (performance.now() / 1000) % x.getClip().duration; }
      else if (name === this.layerName) { w = lw; x.time = (performance.now() / 1000) % x.getClip().duration; }
      x.setEffectiveWeight(w);
    }
    if (mw <= 0) this.moveName = d.move;
    this.mixer.update(0);
    // on top of the captured motion: the hips turned toward the travel (the chest kept on the facing), the lean into speed-ups and turns,
    // a footballer's carriage on the ball (a little lower, over it), the body sized
    const free = 1 - mw;
    if (free > 0) {
      const lean = clamp(this.acc * 0.025, -0.12, 0.2) * free + 0.05 * clamp(s / 6, 0, 1) * free + 0.12 * this.dribW * free;
      const roll = clamp(-this.turn * this.sp * 0.03, -0.3, 0.3) * free;
      QY.setFromAxisAngle(UP, this.hipYaw * free);
      this.hips.quaternion.premultiply(QY);
      this.spine.quaternion.premultiply(Q.setFromAxisAngle(UP, -this.hipYaw * 0.6 * free));
      this.chest.quaternion.premultiply(Q.setFromAxisAngle(UP, -this.hipYaw * 0.4 * free));
      this.hips.quaternion.premultiply(Q.setFromAxisAngle(AZ, roll));
      this.spine.quaternion.premultiply(Q.setFromAxisAngle(AX, lean));
      this.neck.quaternion.premultiply(Q.setFromAxisAngle(AX, 0.18 * this.dribW * free - lean * 0.5));
      this.hips.position.y -= 3 * this.dribW * free;
    }
  }
  dispose() {
    this.mixer.stopAllAction(); this.group.removeFromParent(); this.mat.dispose();
    if (this.plate) (this.plate.material as THREE.Material).dispose();
    for (const l of LODS) if (l !== '6k' && this.meshes[l]) this.meshes[l]!.skeleton.dispose();
  }
  /** Checks: the level of detail drawn, the move playing. */
  info() { const pw = this.plate ? this.plate.getWorldPosition(new THREE.Vector3()) : null; return { plate: pw ? [+pw.x.toFixed(2), +pw.y.toFixed(2), +pw.z.toFixed(2), this.plate!.visible] : null, id: this.id, lod: this.lod, move: this.moveName, moveW: +this.moveW.toFixed(2), layer: this.layerName, phase: +this.phase.toFixed(2), speed: +this.sp.toFixed(2) }; }
  static strides() { return Object.fromEntries([...assets].map(([id, a]) => [id, { run: +a.runSpeed.toFixed(2), walk: +a.walkSpeed.toFixed(2) }])); }
}

/** The middle of a body's upper back in its bind pose (in the group's frame): the shirt's rearmost point level with the upper spine. */
function backPoint(m: THREE.SkinnedMesh, group: THREE.Object3D): THREE.Vector3 {
  const pos = m.geometry.getAttribute('position'), mw = m.matrixWorld, inv = group.matrixWorld.clone().invert();
  const spine = m.skeleton.bones.find(b => b.name === 'Spine01')!, sp = spine.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  const at = (i: number) => m.getVertexPosition(i, V).applyMatrix4(mw).applyMatrix4(inv);   // (skinned: where the bones put it)
  let minZ = Infinity;
  for (let i = 0; i < pos.count; i++) { at(i); if (Math.abs(V.x - sp.x) > 0.07 || V.y < sp.y + 0.02 || V.y > sp.y + 0.16) continue; if (V.z < minZ) minZ = V.z; }
  return new THREE.Vector3(sp.x, sp.y + 0.09, (Number.isFinite(minZ) ? minZ : sp.z - 0.13) - 0.012);
}
