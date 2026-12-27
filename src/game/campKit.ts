import * as THREE from 'three';
import { clothMat, type Humanoid, type PersonLook } from '../actors/humanoid';
import { peerLook } from '../multiplayer/avatars';
import { TEAM_COLORS } from '../ui/phone/apps/campText';

/**
 * Grand Camp: how a player is dressed for a match (src/game/grandCamp.ts draws every body through this). People keep their own face, skin and
 * hair (their look); the match gives the kit: the team's shirt, shorts (the v4 rig's own Cloth_Shorts mesh, bare knees), socks and boots painted on
 * the lower legs (a shader on this body's own skin material, by the bind pose's height), a number on the back, a keeper's own colours with long
 * sleeves and gloves (the skin of the arms and hands, by their bone weights). Variety per pitch number (`sid`): the boots, the socks' length and
 * stripe, a headband for some. Only Grand Camp bodies are touched (their own materials and meshes): the Humanoid's defaults are unchanged.
 */
/** A keeper's shirt, per team: a colour neither team wears (lime against red, sky blue against yellow), readable from the broadcast camera. */
export const KEEPER_COLORS: readonly [number, number] = [0x8fd13a, 0x2f8fe0];
/** Each team's shorts (contrasting with its shirt) and socks: red shirts, white shorts, red socks; yellow shirts, green shorts, green socks. */
export const SHORTS_COLORS: readonly [number, number] = [0xf4f2ea, 0x1f7a44];
export const SOCK_COLORS: readonly [number, number] = [0xc8302a, 0x1f7a44];
/** The boots of the street: white sneakers, black boots, neon colours. */
export const BOOTS = [0xf4f2ea, 0x1c1c1f, 0xff6a13, 0x26d0e8, 0xf2e52a, 0xff3b8d, 0xf4f2ea, 0x6af03c];
/** Skin tones, hair and beards for the AI players (they have no look of their own beyond a shirt index): the street's variety. */
const AI_SKINS = [0x3b2216, 0x4e2e1c, 0x5b3420, 0x6b3f25, 0x45291a, 0x7a4a2c];

const hash = (n: number, k: number) => { let x = (n * 374761393 + k * 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };

/** The shirt number a body wears (keepers 1). */
export const kitNumber = (sid: number, keeper: boolean) => keeper ? 1 : 2 + Math.floor(hash(sid, 1) * 17);

/**
 * The look a body is built with: the person's (or an AI player's) look in their team's kit. `sid`: the pitch number (a shirt number, variety).
 * `ai`: an AI player (no identity of its own): its skin, hair and beard vary by `sid` (optional: without it every body keeps its person's look).
 */
export function campKit(p: { look: number; app?: string; ai?: boolean }, team: 0 | 1, keeper: boolean, sid: number): PersonLook {
  const own = peerLook(p);
  const look: PersonLook = { ...own, style: 'tee', top: keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team], pattern: 'uni', accent: 0xffffff,
    bottom: keeper ? 0x1c1c1f : SHORTS_COLORS[team], shoes: BOOTS[Math.floor(hash(sid, 2) * BOOTS.length)],
    // an athlete's build: the rig's own Muscular morph (the shape, not the face)
    muscular: Math.max(own.muscular ?? 0, own.female ? 0.25 : 0.45 + 0.4 * hash(sid, 3)), heavy: Math.min(own.heavy ?? 0, 0.15) };
  if (p.ai && !p.app) {
    look.skin = AI_SKINS[Math.floor(hash(sid, 4) * AI_SKINS.length)];
    const h = hash(sid, 5);
    look.hair = h < 0.3 ? 'none' : h < 0.5 ? 'puff' : 'short';
    look.beard = hash(sid, 6) < 0.3 ? 0x16100d : null;
  }
  // no hats on the pitch (a kufi or a headwrap would hide the headband and read as a spectator)
  look.hat = null;
  return look;
}

/** What a body wears beyond its look (kept for checks: `campKitInfo`). */
interface Dressed { number: number; sock: number; sockTop: number; boots: number; headband: boolean; keeper: boolean }
const dressed = new WeakMap<Humanoid, Dressed>();
export const campKitInfo = (h: Humanoid) => dressed.get(h) ?? null;

const numberTex = new Map<string, THREE.CanvasTexture>();
/** A shirt number as a texture (cached: one per number and colour, shared by every body). */
function numberTexture(n: number, color: number, edge: number) {
  const key = `${n}/${color}/${edge}`;
  let t = numberTex.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!, hex = (v: number) => '#' + v.toString(16).padStart(6, '0');
  g.font = '900 50px system-ui, -apple-system, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = hex(edge); g.strokeText(String(n), 32, 35);
  g.fillStyle = hex(color); g.fillText(String(n), 32, 35);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  numberTex.set(key, t);
  return t;
}
let plateGeo: THREE.PlaneGeometry | null = null, bandGeo: THREE.TorusGeometry | null = null;

/** Luminance (0–1) of a colour: a number in black on a bright shirt, in white on a dark one. */
const lum = (c: number) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;

/**
 * The lower legs' socks, a keeper's long sleeves and gloves, painted on this body's own skin (a material of its own, a copy of the shared one's
 * colour): in the vertex shader, the bind pose's height (`position.y`, metres from the soles) and the weights of the arm and hand bones.
 */
function kitSkin(body: THREE.SkinnedMesh, o: { sock: number; stripe: number; sockTop: number; sleeve: number | null; glove: number | null }) {
  const src = body.material as THREE.MeshLambertMaterial;
  const mat = new THREE.MeshLambertMaterial({ color: src.color.clone(), side: src.side });
  const bones = body.skeleton.bones.map(b => b.name.replace(/\./g, ''));
  const idx = (n: string) => bones.indexOf(n);
  const u = {
    kitSock: { value: new THREE.Color(o.sock) }, kitStripe: { value: new THREE.Color(o.stripe) }, kitSockTop: { value: o.sockTop },
    kitSleeve: { value: new THREE.Color(o.sleeve ?? 0) }, kitSleeveOn: { value: o.sleeve === null ? 0 : 1 },
    kitGlove: { value: new THREE.Color(o.glove ?? 0) }, kitGloveOn: { value: o.glove === null ? 0 : 1 },
    kitArm: { value: new THREE.Vector4(idx('upper_armL'), idx('forearmL'), idx('upper_armR'), idx('forearmR')) },
    kitHand: { value: new THREE.Vector2(idx('handL'), idx('handR')) },
  };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 kitArm; uniform vec2 kitHand;\nvarying float vKitY; varying float vKitArm; varying float vKitHand;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vKitY = position.y; vKitArm = 0.0; vKitHand = 0.0;
#ifdef USE_SKINNING
for (int i = 0; i < 4; i++) {
  float bi = skinIndex[i], bw = skinWeight[i];
  if (abs(bi - kitArm.x) < 0.5 || abs(bi - kitArm.y) < 0.5 || abs(bi - kitArm.z) < 0.5 || abs(bi - kitArm.w) < 0.5) vKitArm += bw;
  if (abs(bi - kitHand.x) < 0.5 || abs(bi - kitHand.y) < 0.5) vKitHand += bw;
}
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 kitSock, kitStripe, kitSleeve, kitGlove; uniform float kitSockTop, kitSleeveOn, kitGloveOn;\nvarying float vKitY; varying float vKitArm; varying float vKitHand;')
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vKitY < kitSockTop) diffuseColor.rgb = (vKitY > kitSockTop - 0.035) ? kitStripe : kitSock;
if (kitSleeveOn > 0.5 && vKitArm > 0.5 && vKitY > 0.9) diffuseColor.rgb = kitSleeve;
if (kitGloveOn > 0.5 && vKitHand > 0.5) diffuseColor.rgb = kitGlove;`);
  };
  mat.customProgramCacheKey = () => 'campKitSkin';
  body.material = mat;
}

/** After the body is built: the shorts instead of the trousers, the socks, a keeper's sleeves and gloves, the number on the back, a headband. */
export function dressKit(h: Humanoid, team: 0 | 1, keeper: boolean, sid: number) {
  if (h.body !== 'v4') return;                                              // the kit is cut for the v4 rig's meshes
  let shorts: THREE.Mesh | null = null, trousers: THREE.Mesh | null = null, skin: THREE.SkinnedMesh | null = null, shoes: THREE.Mesh | null = null;
  h.group.traverse(o => {
    const m = o as THREE.SkinnedMesh; if (!m.isMesh) return;
    if (m.name.startsWith('Cloth_Shorts')) shorts = m;
    else if (m.name.startsWith('Cloth_Trousers')) trousers = m;
    else if (m.name.startsWith('Cloth_Shoes')) shoes = m;
    else if (m.name === 'DR_Body' && m.isSkinnedMesh) skin = m;
  });
  const shirt = keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team];
  const longSocks = keeper || hash(sid, 7) < 0.7;
  const sock = keeper ? shirt : hash(sid, 8) < 0.15 ? 0x16181d : SOCK_COLORS[team];
  const info: Dressed = { number: kitNumber(sid, keeper), sock, sockTop: longSocks ? 0.44 : 0.22, boots: 0, headband: false, keeper };
  if (shorts && trousers) {
    const s = shorts as THREE.Mesh, t = trousers as THREE.Mesh;
    s.material = clothMat(keeper ? 0x1c1c1f : SHORTS_COLORS[team]); s.visible = true; t.visible = false;
  }
  if (shoes) info.boots = ((shoes as THREE.Mesh).material as THREE.MeshLambertMaterial).color?.getHex() ?? 0;
  if (skin) kitSkin(skin, { sock, stripe: hash(sid, 9) < 0.5 ? 0xf4f2ea : shirt, sockTop: info.sockTop, sleeve: keeper ? shirt : null, glove: keeper ? 0xf4f2ea : null });
  // the number on the back, on the chest bone (placed in the rest pose the body is built in, then carried by the bone)
  h.group.updateMatrixWorld(true);
  const chest = h.bone('chest'), head = h.bone('head');   // (placed in the group's own frame: its scale applies)
  if (chest) {
    const ink = lum(shirt) > 0.55 ? 0x16181d : 0xffffff, edge = ink === 0xffffff ? 0x16181d : 0xffffff;
    const plate = new THREE.Mesh(plateGeo ??= new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshLambertMaterial({ map: numberTexture(info.number, ink, edge), transparent: true, alphaTest: 0.4, depthWrite: false }));
    plate.name = 'campNumber';
    plate.position.set(0, 1.33, -0.19); plate.rotation.set(0.1, Math.PI, 0);
    plate.renderOrder = 1; plate.castShadow = false;
    h.group.add(plate); plate.updateMatrixWorld(true); chest.attach(plate);
  }
  // a headband for some (not over a puff of hair: it would sit inside it)
  if (head && !keeper && hash(sid, 10) < 0.3) {
    const band = new THREE.Mesh(bandGeo ??= new THREE.TorusGeometry(0.108, 0.016, 5, 18), new THREE.MeshLambertMaterial({ color: hash(sid, 11) < 0.5 ? 0xf4f2ea : shirt }));
    band.name = 'campHeadband';
    band.position.set(0, 1.86, -0.012); band.rotation.set(Math.PI / 2 + 0.12, 0, 0); band.scale.set(1.05, 1.2, 1);
    h.group.add(band); band.updateMatrixWorld(true); head.attach(band);
    info.headband = true;
  }
  dressed.set(h, info);
}
