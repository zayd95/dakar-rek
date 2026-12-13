import * as THREE from 'three';

const across = new THREE.Vector3(),
  up = new THREE.Vector3(),
  yAxis = new THREE.Vector3(0, 1, 0);
const white = new THREE.Color(0xffffff),
  amber = new THREE.Color(0xff9747);
const lightDir = new THREE.Vector3();
/** A shadow texel stays over the same patch of asphalt as the camera follows a car.
 * Round in the plane of the light, never in street axes or in the depth direction. */
export function snapLight(out: THREE.Vector3, pos: THREE.Vector3, dir: THREE.Vector3, pitch: number) {
  out.copy(pos);
  if (!pitch) return;
  across.crossVectors(yAxis, dir).normalize();
  up.crossVectors(dir, across);
  for (const v of [across, up]) {
    const d = pos.dot(v);
    out.addScaledVector(v, Math.round(d / pitch) * pitch - d);
  }
}
export function configureSun(sun: THREE.DirectionalLight, size: number) {
  const s = sun.shadow,
    half = size > 1024 ? 50 : 38;
  Object.assign(s.camera, { left: -half, right: half, bottom: -half, top: half, near: 1, far: 205 });
  s.camera.updateProjectionMatrix();
  s.normalBias = size > 1024 ? 0.024 : 0.035;
  s.bias = -0.00012;
}
export function lightStreet(
  sun: THREE.DirectionalLight,
  hemi: THREE.HemisphereLight,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  sky: THREE.Color,
  night: boolean,
  day: number,
  low: number,
  cloud: number,
  wet: number,
) {
  if (night) lightDir.set(-0.35, 0.85, 0.3);
  else lightDir.set(dir.x, Math.max(0.22, dir.y), dir.z);
  lightDir.normalize();
  const s = sun.shadow;
  snapLight(sun.target.position, pos, lightDir, sun.castShadow ? (2 * s.camera.right) / s.mapSize.x : 0);
  sun.position.copy(sun.target.position).addScaledVector(lightDir, 90);
  const warmth = night ? 0 : Math.max(low, 1 - Math.min(1, dir.y * 1.65));
  sun.color.set(night ? 0xa5bcff : 0xfff3e2).lerp(amber, warmth * 0.86);
  sun.intensity = (night ? 0.55 : 0.92 + 1.65 * day) * (1 - 0.76 * cloud);
  hemi.intensity = night ? 1.02 : 0.93 + 0.43 * day + 0.22 * cloud;
  hemi.color.copy(sky);
  if (!night) hemi.color.lerp(white, 0.61 - 0.16 * cloud);
  hemi.groundColor.set(night ? 0x2a2620 : 0xbca181).multiplyScalar(1 - 0.35 * wet);
}
