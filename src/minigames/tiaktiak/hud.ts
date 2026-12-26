import * as THREE from 'three';
import { load } from './figures';
import { CARGOS, type CargoId } from './content';
import { LIGHT, stuff } from './stuff';
import { sheet } from './paint';

/**
 * The screen, drawn by the graphics chip in the same picture as the street: letters from one sheet, panels and gauges worked out in the shader, one draw. No page element
 * is touched while one plays (that is what makes a phone's page stutter). Everything is asked for again each frame, in screen points: `text`, `rect`, `arc`, `icon`, `button`.
 */
const N = 1024, MAXQ = 900; type Font = 'big' | 'txt';
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;!?’\'«»()+-×/%&•°éèêëàâäùûüîïôöçñóÉÈÊËÀÂÇÙÛÎÏÔŒœÓ–→←▲▼★✓❚♪·…';
interface Glyph { u: number; v: number; w: number; h: number; a: number }
const SIZE = { big: 74, txt: 40 } as const; const FACE = { big: "400 74px 'CT Anton', Anton, Impact, sans-serif", txt: "700 40px Inter, -apple-system, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif" } as const;
export interface Hit { id: string; x: number; y: number; w: number; h: number }
const col = new THREE.Color(); const cache = new Map<string, [number, number, number]>();
const rgb = (c: string) => { let v = cache.get(c); if (!v) { col.set(c); v = [col.r, col.g, col.b]; cache.set(c, v); } return v; };

export class Hud {
  w = 390; h = 844; /** What the phone keeps for itself. */ safe = { t: 0, r: 0, b: 0, l: 0 }; hits: Hit[] = []; alpha = 1;
  private glyphs = { big: new Map<string, Glyph>(), txt: new Map<string, Glyph>() }; private tex: THREE.CanvasTexture; private icons: THREE.WebGLRenderTarget; private iconAt = new Map<CargoId, number>(); private drawn = false;
  private pos = new Float32Array(MAXQ * 12); private uv = new Float32Array(MAXQ * 8); private c = new Float32Array(MAXQ * 16); private k = new Float32Array(MAXQ * 16); private q = 0; private geo = new THREE.BufferGeometry(); /** Goes in the street's own scene, drawn last: one picture, one draw more. */ readonly mesh: THREE.Mesh; private m: THREE.ShaderMaterial;
  constructor() {
    const cv = document.createElement('canvas'); cv.width = N; cv.height = N; const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; let x = 2, y = 2;
    for (const f of ['big', 'txt'] as const) { g.font = FACE[f]; const H = Math.round(SIZE[f] * 1.42); for (const ch of CHARS) { if (this.glyphs[f].has(ch)) continue; const a = Math.max(2, g.measureText(ch).width), w = Math.ceil(a) + 6; if (x + w > N) { x = 2; y += H + 2; } g.fillText(ch, x + 3, y + SIZE[f] * 1.1); this.glyphs[f].set(ch, { u: x / N, v: y / N, w: w, h: H, a }); x += w + 2; } x = 2; y += H + 2; }
    this.tex = new THREE.CanvasTexture(cv); this.tex.flipY = false; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = 2; this.tex.premultiplyAlpha = false;
    this.icons = new THREE.WebGLRenderTarget(512, 384, { depthBuffer: true, samples: 4 }); (Object.keys(CARGOS) as CargoId[]).forEach((id, i) => this.iconAt.set(id, i));
    const at = (n: string, a: Float32Array, s: number) => { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, b); }; at('position', this.pos, 3); at('uv', this.uv, 2); at('col', this.c, 4); at('kin', this.k, 4); const idx = new Uint16Array(MAXQ * 6); for (let i = 0; i < MAXQ; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    // kin.x: 0 letter, 1 rounded panel (uv in points from its middle; y,z half sizes; w radius), 2 ring (y radius, z half thickness, w portion), 3 icon, 4 plain fan of light
    this.m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: this.tex }, uI: { value: this.icons.texture }, uPx: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) } }, vertexShader: 'attribute vec4 col, kin; uniform vec2 uSize; varying vec2 vU; varying vec4 vC, vK; void main(){ vU = uv; vC = col; vK = kin; gl_Position = vec4(position.x / uSize.x * 2.0 - 1.0, 1.0 - position.y / uSize.y * 2.0, 0.0, 1.0); }', fragmentShader: /* glsl */ `
#include <common>
uniform sampler2D uT, uI; uniform float uPx; varying vec2 vU; varying vec4 vC, vK;
void main() { vec4 c = vC; if (vK.x < 0.5) { float a = texture2D(uT, vU).a; c.a *= vK.y > 0.5 ? smoothstep(0.0, 1.0, a * 1.15) : a; } else if (vK.x < 1.5) { vec2 q = abs(vU) - vK.yz + vK.w; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vK.w; c.a *= clamp(0.5 - d / uPx, 0.0, 1.0); } else if (vK.x < 2.5) { float r = length(vU), d = abs(r - vK.y) - vK.z, a = atan(vU.x, -vU.y) / 6.28318; if (a < 0.0) a += 1.0; c.a *= clamp(0.5 - d / uPx, 0.0, 1.0) * step(a, vK.w); } else if (vK.x < 3.5) { vec4 t = texture2D(uI, vU); c = vec4(t.rgb * c.rgb, t.a * c.a); } else { c.a *= smoothstep(1.0, 0.0, vU.y) * smoothstep(0.0, 0.25, 0.5 - abs(vU.x - 0.5)); }
  if (c.a < 0.004) discard; gl_FragColor = c;
  #include <colorspace_fragment>
}` }); this.mesh = new THREE.Mesh(this.geo, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 999; this.mesh.onBeforeRender = r => this.shootIcons(r);
  }
  /** Photographs the loads, once: their little pictures are the things themselves. */
  shootIcons(r: THREE.WebGLRenderer) {
    if (this.drawn) return; this.drawn = true; const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 40), old = r.getRenderTarget(), keep = { sun: LIGHT.uSunC.value.clone(), sky: LIGHT.uSky.value.clone(), b: LIGHT.uBounce.value.clone(), f: LIGHT.uFog.value.clone(), d: LIGHT.uDust.value, dir: LIGHT.uSun.value.clone(), eye: LIGHT.uEye.value.clone(), tm: r.toneMapping, cl: r.getClearAlpha(), ac: r.autoClear, cc: r.getClearColor(new THREE.Color()) };
    LIGHT.uSunC.value.set('#fff2d8').multiplyScalar(1.5); LIGHT.uSky.value.set('#e6eef5').multiplyScalar(0.75); LIGHT.uBounce.value.set('#caa27a').multiplyScalar(0.6); LIGHT.uFog.value.set(500, 900); LIGHT.uDust.value = 0; LIGHT.uSun.value.set(0.5, 0.7, 0.6).normalize(); r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.icons); r.setClearColor(0x000000, 0); r.autoClear = false; r.clear(); r.setScissorTest(true);
    const mat = stuff({ map: sheet(), mode: 'inst' }); mat.vertexShader = mat.vertexShader.replace('mat4 M = modelMatrix * instanceMatrix;', 'if (c.r > 0.98 && c.g < 0.02 && c.b > 0.98) c = vec3(0.78, 0.09, 0.05); mat4 M = modelMatrix * instanceMatrix;');
    for (const [id, i] of this.iconAt) { const L = load(id), n = id === 'ballons' ? 5 : L.how === 'pile' ? Math.min(3, CARGOS[id].n) : 1, o = new THREE.InstancedMesh(L.geo, mat, n), M = new THREE.Matrix4(); for (let k = 0; k < n; k++) { M.identity(); if (id === 'ballons') M.makeTranslation(Math.cos(k * 1.3) * 0.32, 0.5 + (k % 3) * 0.28, Math.sin(k * 1.3) * 0.3); else if (id === 'pasteques') M.makeTranslation([-0.22, 0.22, 0][k], [0, 0, 0.3][k], [0, 0, 0.05][k]); else if (id === 'gateau') { const q = 1 - k * 0.25; M.makeScale(q, 1, q); M.setPosition(0, k * L.h, 0); } else M.makeTranslation(0, k * L.h, 0); o.setMatrixAt(k, M); } o.frustumCulled = false; s.add(o); o.updateMatrixWorld(); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()).length(); cam.position.set(c.x + 0.62 * z * 2.35, c.y + 0.5 * z * 2.35 * 0.8, c.z + 0.72 * z * 2.35); cam.lookAt(c); cam.updateMatrixWorld(); LIGHT.uEye.value.copy(cam.position); const x = (i % 4) * 128, y = Math.floor(i / 4) * 128; this.icons.viewport.set(x, y, 128, 128); this.icons.scissor.set(x, y, 128, 128); this.icons.scissorTest = true; r.setRenderTarget(this.icons); r.render(s, cam); s.remove(o); o.dispose(); L.geo.dispose(); }
    this.icons.viewport.set(0, 0, 512, 384); this.icons.scissorTest = false; r.setScissorTest(false); r.setRenderTarget(old); r.autoClear = keep.ac; r.setClearColor(keep.cc, keep.cl); r.toneMapping = keep.tm; mat.dispose(); LIGHT.uSunC.value.copy(keep.sun); LIGHT.uSky.value.copy(keep.sky); LIGHT.uBounce.value.copy(keep.b); LIGHT.uFog.value.copy(keep.f); LIGHT.uDust.value = keep.d; LIGHT.uSun.value.copy(keep.dir); LIGHT.uEye.value.copy(keep.eye);
  }
  size(w: number, h: number, px: number) { this.w = w; this.h = h; (this.m.uniforms.uSize.value as THREE.Vector2).set(w, h); this.m.uniforms.uPx.value = 1 / Math.max(0.5, px); }
  begin() { this.q = 0; this.hits.length = 0; this.alpha = 1; }
  end() { const n = this.q; this.geo.setDrawRange(0, n * 6); this.mesh.visible = n > 0; for (const a of ['position', 'uv', 'col', 'kin'] as const) { const b = this.geo.attributes[a] as THREE.BufferAttribute; b.clearUpdateRanges(); b.addUpdateRange(0, n * 4 * b.itemSize); b.needsUpdate = true; } }
  private put(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, u0: number, v0: number, u1: number, v1: number, c: readonly number[], a: number, k0: number, k1: number, k2: number, k3: number, c2?: readonly number[]) { if (this.q >= MAXQ) return; const i = this.q++, p = i * 12, u = i * 8, j = i * 16, P = this.pos, U = this.uv, C = this.c, K = this.k; P[p] = x0; P[p + 1] = y0; P[p + 3] = x1; P[p + 4] = y1; P[p + 6] = x2; P[p + 7] = y2; P[p + 9] = x3; P[p + 10] = y3; U[u] = u0; U[u + 1] = v0; U[u + 2] = u1; U[u + 3] = v0; U[u + 4] = u1; U[u + 5] = v1; U[u + 6] = u0; U[u + 7] = v1; const al = a * this.alpha; for (let q = 0; q < 4; q++) { const o = j + q * 4, cc = c2 && q > 1 ? c2 : c; C[o] = cc[0]; C[o + 1] = cc[1]; C[o + 2] = cc[2]; C[o + 3] = al; K[o] = k0; K[o + 1] = k1; K[o + 2] = k2; K[o + 3] = k3; } }
  /** A panel: rounded, one colour or two from top to bottom. */
  rect(x: number, y: number, w: number, h: number, r: number, c: string, a = 1, c2?: string) { const e = 1.5, hw = w / 2, hh = h / 2; this.put(x - e, y - e, x + w + e, y - e, x + w + e, y + h + e, x - e, y + h + e, -hw - e, -hh - e, hw + e, hh + e, rgb(c), a, 1, hw, hh, Math.min(r, hw, hh), c2 ? rgb(c2) : undefined); }
  /** A ring, from the top clockwise, `f` of a turn. */
  arc(x: number, y: number, r: number, t: number, f: number, c: string, a = 1) { const R = r + t + 2; this.put(x - R, y - R, x + R, y - R, x + R, y + R, x - R, y + R, -R, -R, R, R, rgb(c), a, 2, r, t, f >= 1 ? 1.1 : f); }
  /** Part of a ring: from `a` of a turn, `f` of a turn long. */
  seg(x: number, y: number, r: number, t: number, a: number, f: number, c: string, al = 1) { const R = r + t + 2, i = this.q; this.put(x - R, y - R, x + R, y - R, x + R, y + R, x - R, y + R, -R, -R, R, R, rgb(c), al, 2, r, t, f); if (this.q === i) return; const w = -a * 6.283185, cs = Math.cos(w), sn = Math.sin(w), u = i * 8; for (let k = 0; k < 4; k++) { const p = this.uv[u + k * 2], q = this.uv[u + k * 2 + 1]; this.uv[u + k * 2] = p * cs - q * sn; this.uv[u + k * 2 + 1] = p * sn + q * cs; } }
  disc(x: number, y: number, r: number, c: string, a = 1) { this.rect(x - r, y - r, r * 2, r * 2, r, c, a); }
  /** A streak of light from (x, y) outwards. */
  streak(x: number, y: number, dx: number, dy: number, l: number, w: number, a: number) { const nx = -dy * w, ny = dx * w; this.put(x - nx, y - ny, x + nx, y + ny, x + dx * l + nx * 1.8, y + dy * l + ny * 1.8, x + dx * l - nx * 1.8, y + dy * l - ny * 1.8, 0, 1, 1, 0, rgb('#ffffff'), a, 4, 0, 0, 0); }
  icon(id: CargoId, x: number, y: number, s: number, a = 1) { const i = this.iconAt.get(id)!, u = (i % 4) / 4, v = Math.floor(i / 4) / 3, h = s / 2; this.put(x - h, y - h, x + h, y - h, x + h, y + h, x - h, y + h, u + 0.004, v + 1 / 3 - 0.004, u + 0.246, v + 0.004, WHITE, a, 3, 0, 0, 0); }
  width(t: string, size: number, f: Font = 'big') { const G = this.glyphs[f], k = size / SIZE[f]; let w = 0; for (const ch of t) w += (G.get(ch) ?? G.get('?')!).a * k; return w; }
  /** `al`: 0 left, 0.5 middle, 1 right. y is the letters' middle. */
  text(t: string, x: number, y: number, size: number, c: string, o: { f?: Font; al?: number; a?: number; rot?: number; sh?: number; shc?: string; max?: number } = {}) {
    const f = o.f ?? 'big', G = this.glyphs[f]; let w = this.width(t, size, f); if (o.max && w > o.max) { size *= o.max / w; w = o.max; } const k = size / SIZE[f], cs = Math.cos(o.rot ?? 0), sn = Math.sin(o.rot ?? 0), a = o.a ?? 1, bold = f === 'big' ? 1 : 0;
    for (let pass = o.sh ? 0 : 1; pass < 2; pass++) { const cc = pass ? rgb(c) : rgb(o.shc ?? '#1a0f0a'), off = pass ? 0 : o.sh!; let px = -w * (o.al ?? 0); for (const ch of t) { const g = G.get(ch) ?? G.get('?')!; if (ch !== ' ') { const x0 = px - 3 * k + off * 0.6, x1 = x0 + g.w * k, y0 = -SIZE[f] * k * (f === 'big' ? 0.68 : 0.735) + off, y1 = y0 + g.h * k; this.put(x + x0 * cs - y0 * sn, y + x0 * sn + y0 * cs, x + x1 * cs - y0 * sn, y + x1 * sn + y0 * cs, x + x1 * cs - y1 * sn, y + x1 * sn + y1 * cs, x + x0 * cs - y1 * sn, y + x0 * sn + y1 * cs, g.u, g.v, g.u + g.w / N, g.v + g.h / N, cc, pass ? a : a * 0.75, 0, bold, 0, 0); } px += g.a * k; } }
    return w;
  }
  /** Text over several lines; returns the height used. */
  para(t: string, x: number, y: number, size: number, c: string, max: number, o: { f?: Font; al?: number; a?: number; lead?: number } = {}) { const words = t.split(' '); let line = '', n = 0; const lead = o.lead ?? size * 1.32; const out = (l: string) => { this.text(l, x, y + n * lead, size, c, { f: o.f ?? 'txt', al: o.al, a: o.a }); n++; }; for (const w of words) { const q = line ? `${line} ${w}` : w; if (this.width(q, size, o.f ?? 'txt') > max && line) { out(line); line = w; } else line = q; } if (line) out(line); return n * lead; }
  hit(id: string, x: number, y: number, w: number, h: number) { this.hits.push({ id, x, y, w, h }); }
  at(x: number, y: number): string | null { for (let i = this.hits.length - 1; i >= 0; i--) { const b = this.hits[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id; } return null; }
  dispose() { this.geo.dispose(); this.m.dispose(); this.tex.dispose(); this.icons.dispose(); }
}
const WHITE = [1, 1, 1] as const;
