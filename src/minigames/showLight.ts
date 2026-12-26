import * as THREE from 'three';
import type { Sky } from '../world/sky';

/**
 * The light of a show: a mini game played in the world's own scene (Camp on its court, the bout in the arena) has its own time of day and its own
 * lighting, as a match on television has, whatever the city's clock says. A game asks for a look with `showLight.set(id, look)` when it opens and lets
 * go with `showLight.clear(id)`; the host (src/main.ts `updateLighting`) calls `apply` last, so nothing of the city's own light has to know.
 *
 * Every look follows the same rule (docs/minigames/LOOK.md): people first. The sun is warm and low enough to model a body, the sky and the ground give
 * enough back that a dark skin never falls to a silhouette, and the far town goes into the dust.
 */
export interface ShowLook {
  /** Where the light comes from (towards it), its colour and strength. */
  sun: [number, number, number]; sunColor: number; sunPower: number;
  /** What the sky and the ground give back. */
  sky: number; ground: number; fill: number;
  zenith: number; horizon: number; haze: number; glow: number;
  fog: [number, number]; exposure: number;
  /** The light along a body's edge (footballers, wrestlers): colour and strength. */
  rim: number; rimPower: number;
}

export type Moment = 'aprem' | 'coucher' | 'nocturne';
export const MOMENTS: readonly Moment[] = ['aprem', 'coucher', 'nocturne'];
export const MOMENT_LABEL: Record<Moment, string> = { aprem: 'Après-midi', coucher: 'Coucher du soleil', nocturne: 'Nocturne' };

export const LOOKS: Record<Moment, ShowLook> = {
  aprem: { sun: [-0.62, 0.72, 0.5], sunColor: 0xffe6bd, sunPower: 3.1, sky: 0xc8dcff, ground: 0xc98a4e, fill: 1.45,
    zenith: 0x2f86d6, horizon: 0xcfe6ee, haze: 0xf6e2bb, glow: 0xfff0d0, fog: [70, 330], exposure: 0.98, rim: 0xffe9c8, rimPower: 0.55 },
  coucher: { sun: [-0.8, 0.36, 0.5], sunColor: 0xffb066, sunPower: 3.5, sky: 0xcdbcff, ground: 0xe58a4a, fill: 1.7,
    zenith: 0x3f5fb0, horizon: 0xffb36b, haze: 0xffd08a, glow: 0xffa050, fog: [55, 290], exposure: 1.08, rim: 0xffb873, rimPower: 0.95 },
  nocturne: { sun: [-0.35, 0.85, 0.42], sunColor: 0xf4f2ff, sunPower: 2.3, sky: 0x7f98e8, ground: 0x6a5a62, fill: 0.95,
    zenith: 0x060b20, horizon: 0x232650, haze: 0x6a3f56, glow: 0x000000, fog: [24, 120], exposure: 1.12, rim: 0xbcd2ff, rimPower: 0.9 },
};

/**
 * The bout's own hour: the end of the afternoon at the arena, when the big fights are fought. The camera films from the −z side (the player's side of the ring), so
 * the sun stands behind it: two bodies modelled by a low warm light, the stands behind them a stop darker, the sky going to copper.
 */
export const LAMB_LOOK: ShowLook = { sun: [-0.55, 0.62, -0.72], sunColor: 0xffc27e, sunPower: 3.3, sky: 0xc4beff, ground: 0xe0924e, fill: 1.55,
  zenith: 0x3b62b4, horizon: 0xffbd7c, haze: 0xffd9a0, glow: 0xffa050, fog: [40, 260], exposure: 1.06, rim: 0xffc890, rimPower: 1.15 };

/**
 * The dibi after dark: the street in blue, the fire giving the light back from below, a lamp on the cook's side. `yaw` turns the lamp with the place (the camera films
 * from the street side, so the lamp stands behind it).
 */
export const grillLook = (yaw: number): ShowLook => ({ sun: turned(0.45, 0.9, 0.75, yaw), sunColor: 0xffd3a0, sunPower: 1.9, sky: 0x8fa4ff, ground: 0xff7a2e, fill: 1.35,
  zenith: 0x0b1436, horizon: 0x54406e, haze: 0x8a5a5e, glow: 0x000000, fog: [16, 110], exposure: 1.12, rim: 0xffa25c, rimPower: 1.1 });
/** The dance floor at its best hour: a key light on the dancer's face from the camera's side, violet from above, the floor's pink from below. */
export const danceLook = (yaw: number): ShowLook => ({ sun: turned(0.5, 0.8, 1, yaw), sunColor: 0xffe0c4, sunPower: 1.7, sky: 0x9a7cff, ground: 0xff5fa0, fill: 1.15,
  zenith: 0x0a0a2a, horizon: 0x2c1f56, haze: 0x4a2a62, glow: 0x000000, fog: [12, 80], exposure: 1.1, rim: 0xff8ad0, rimPower: 1.2 });
const turned = (x: number, y: number, z: number, yaw: number): [number, number, number] => [x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw)];

/** Shared with the footballers' and the wrestlers' materials (`rimLight`): one uniform for everybody. */
export const RIM = { color: { value: new THREE.Color(0xffffff) }, power: { value: 0 } };

/**
 * Adds the edge light to a lit material: the sky wraps round a shoulder, an arm, a head, strongest where the surface turns away from the camera and
 * looks up or toward the light. Costs one `pow` a fragment and no light of its own. Chains an `onBeforeCompile` already there.
 */
export function rimLight<M extends THREE.Material>(m: M, key: string): M {
  const before = m.onBeforeCompile, keyed = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.rimColor = RIM.color; s.uniforms.rimPower = RIM.power;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimColor; uniform float rimPower;')
      .replace('#include <opaque_fragment>', `{
        vec3 rn = normalize(vNormal); vec3 rv = normalize(vViewPosition); if (!gl_FrontFacing) rn = -rn;
        float edge = pow(1.0 - clamp(dot(rn, rv), 0.0, 1.0), 2.6);
        outgoingLight += rimColor * rimPower * edge * (0.45 + 0.55 * clamp(rn.y * 0.7 + 0.5, 0.0, 1.0)) * (0.35 + 0.65 * diffuseColor.rgb * 2.2);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${keyed ? keyed.call(m) : ''}|rim:${key}`;
  return m;
}

interface Rig { scene: THREE.Scene; sky: Sky; sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; renderer: { toneMappingExposure: number }; at: THREE.Vector3 }

class ShowLight {
  private who: string | null = null;
  private look: ShowLook | null = null;
  private dir = new THREE.Vector3();
  private on = false;
  private focus: THREE.Vector3 | null = null; private radius = 60;
  /** `focus`: where the sun's shadow is centred (else the player); `radius`: how far it reaches (m): the smaller, the sharper the shadows. */
  set(who: string, look: ShowLook, o: { focus?: THREE.Vector3; radius?: number } = {}) { this.who = who; this.look = look; this.focus = o.focus ?? null; this.radius = o.radius ?? 60; }
  clear(who: string) { if (this.who === who) { this.who = null; this.look = null; this.focus = null; this.radius = 60; } }
  private reach(sun: THREE.DirectionalLight, r: number) {
    const c = sun.shadow.camera; if (c.right === r) return;
    c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix();
  }
  get active() { return this.look !== null; }
  current() { return this.who; }
  apply(r: Rig) {
    const L = this.look;
    if (!L) { if (this.on) { this.on = false; RIM.power.value = 0; this.reach(r.sun, 60); } return; }
    this.reach(r.sun, this.radius);
    this.on = true;
    const at = this.focus ?? r.at;
    this.dir.set(...L.sun).normalize();
    r.sky.paint(L.zenith, L.horizon, L.haze, L.glow, this.dir, L.glow === 0);
    (r.scene.background as THREE.Color).copy(r.sky.horizon);
    const fog = r.scene.fog as THREE.Fog; fog.color.set(L.haze).lerp(r.sky.horizon, 0.4); fog.near = L.fog[0]; fog.far = L.fog[1];
    r.sun.position.copy(at).addScaledVector(this.dir, 90); r.sun.target.position.copy(at);
    r.sun.color.set(L.sunColor); r.sun.intensity = L.sunPower;
    r.hemi.color.set(L.sky); r.hemi.groundColor.set(L.ground); r.hemi.intensity = L.fill;
    r.renderer.toneMappingExposure = L.exposure;
    RIM.color.value.set(L.rim); RIM.power.value = L.rimPower;
  }
}
export const showLight = new ShowLight();
