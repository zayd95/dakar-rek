import * as THREE from 'three';
import type { ShowLook } from '../showLight';

/** The sea off Soumbédioune: four small waves and, now and then, one big swell that travels in from the horizon. The same height for the picture (shader) and
 *  for what floats on it (`height`). */
const W: readonly [number, number, number, number, number][] = [[0.86, 0.5, 0.11, 7.5, 1.1], [-0.3, 0.95, 0.085, 4.6, 1.5], [0.6, -0.8, 0.045, 2.5, 2.2], [0.98, 0.2, 0.025, 1.35, 3.1]];
export class Sea {
  readonly mesh: THREE.Mesh; private u; private t = 0;
  /** The swell: how far it still is from the boat along its way (m, > 0 before it), and how tall. */
  swellAt = -999; swellH = 0;
  readonly way = new THREE.Vector2(0.62, 0.78).normalize();
  constructor(L: ShowLook, sunDir: THREE.Vector3, low: boolean, hull: { half: number; len: number }, across = false, clear = false) {
    const n = low ? 84 : 150, g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const f = (v: number) => Math.sign(v) * (Math.abs(v) * 9 + Math.pow(Math.abs(v), 4) * 230); p.setXYZ(i, f(p.getX(i)), 0, f(p.getZ(i))); }
    this.u = { t: { value: 0 }, sw: { value: new THREE.Vector4(999, 0, this.way.x, this.way.y) }, sunDir: { value: sunDir.clone().normalize() }, sunCol: { value: new THREE.Color(L.glow) }, zen: { value: new THREE.Color(L.zenith) }, hor: { value: new THREE.Color(L.horizon) }, haze: { value: new THREE.Color(L.haze) },
      deep: { value: new THREE.Color(0x0b4454) }, shallow: { value: new THREE.Color(0x2f9c94) }, hull: { value: new THREE.Vector2(hull.half, hull.len) }, fog: { value: new THREE.Vector2(...L.fog) } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: clear, vertexShader: `
      uniform float t; uniform vec4 sw; varying vec3 vp; varying float crest; varying vec3 vn; varying float ridge;
      ${`float h(vec2 p, out float r) { float y = 0.; ${W.map(([x, z, a, l, s]) => `y += ${a.toFixed(4)} * sin(dot(p, vec2(${x.toFixed(3)}, ${z.toFixed(3)})) * ${(6.2832 / l).toFixed(4)} - t * ${s.toFixed(3)});`).join(' ')}
        float d = dot(p, sw.zw) + sw.x; r = exp(-d * d / 9.) * step(-900., d); return y + sw.y * r; }`}
      void main() { vec3 p = position; float r, r2; float y = h(p.xz, r), e = .22 + length(p.xz) * .012; float yx = h(p.xz + vec2(e, 0.), r2), yz = h(p.xz + vec2(0., e), r2);
        vn = normalize(vec3(y - yx, e, y - yz)); p.y = y; crest = y; ridge = r * sw.y; vp = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `
      uniform float t; uniform vec3 sunDir, sunCol, zen, hor, haze, deep, shallow; uniform vec2 hull, fog; varying vec3 vp, vn; varying float crest, ridge;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
      void main() {
        ${across ? 'vec2 hp = vp.zx;' : 'vec2 hp = vp.xz;'} float s = clamp(hp.y / hull.y + .5, 0., 1.), hw = (.13 + sin(s * 3.14159) * .94) * hull.x;
        if (abs(hp.x) < hw * .82 && abs(hp.y) < hull.y * .47) discard;
        float dist = length(vp - cameraPosition); vec3 v = (cameraPosition - vp) / dist;
        vec2 q = vp.xz; float k = 1. / (1. + dist * .05);
        vec3 n = normalize(vn + k * .42 * vec3(noise(q * 2.3 + t * vec2(.6, .4)) - .5 + .5 * (noise(q * 6.1 - t * .9) - .5), 0., noise(q * 2.3 + 40. - t * vec2(.3, .7)) - .5 + .5 * (noise(q * 6.1 + 9. + t) - .5)));
        float fr = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.); vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 sky = mix(hor, zen, pow(clamp(r.y, 0., 1.), .55)); float sd = max(dot(r, sunDir), 0.);
        sky += sunCol * (.35 * pow(sd, 6.) + .8 * pow(sd, 60.));
        float back = pow(max(dot(-v, sunDir), 0.), 3.);
        vec3 body = mix(deep, shallow, clamp(.28 + crest * .9 + ridge * .5, 0., 1.)) + shallow * back * clamp(crest * 1.4 + .15, 0., .8) + hor * .06;
        vec3 c = mix(body, sky, clamp(fr * .92, 0., 1.)) + sunCol * 3.2 * pow(sd, 420.) * k * 3.;
        float fo = noise(q * 3.4 + t * .5) * .6 + noise(q * 9. - t * .8) * .4;
        float edge = 1. - smoothstep(.0, .55, abs(hp.x) - hw * .7); edge *= step(abs(hp.y), hull.y * .5);
        float foam = smoothstep(.52, .75, fo + edge * .42 - .12) * edge + smoothstep(.62, .95, fo * .95 + smoothstep(.55, 1.25, ridge) * .42) * smoothstep(.5, .95, ridge);
        foam += smoothstep(.72, .9, fo) * smoothstep(.12, .24, crest) * .5;
        c = mix(c, mix(vec3(1.), hor, .35), clamp(foam, 0., 1.) * .85);
        c = mix(c, mix(hor, haze, .4), smoothstep(fog.x * .6, fog.y * .8, dist));
        ${clear ? '// looking straight down one sees into it; far off it is a mirror\n float a = max(clamp(.36 + fr * 1.15 + foam, 0., 1.), smoothstep(18., 34., dist)); gl_FragColor = vec4(c, a);' : 'gl_FragColor = vec4(c, 1.);'}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false;
    if (clear) { this.mesh.renderOrder = -5; const bed = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b6d74, fog: false })); bed.position.y = -1.9; this.mesh.add(bed); }
  }
  height(x: number, z: number): number {
    let y = 0; for (const [dx, dz, a, l, s] of W) y += a * Math.sin((x * dx + z * dz) * (6.2832 / l) - this.t * s);
    const d = x * this.way.x + z * this.way.y + this.swellAt; return y + this.swellH * Math.exp(-d * d / 9);
  }
  update(dt: number) { this.t += dt; this.u.t.value = this.t; this.u.sw.value.set(this.swellAt, this.swellH, this.way.x, this.way.y); }
}
