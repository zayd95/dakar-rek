// Development only (not in the build): a Petit Camp court on its own, from the cameras the match uses.
// ?court=pikine|plateau|corniche|mermoz|almadies &format=petit3|petit5 &cam=long|side|goal|top|wide &quality=low|medium|high
import * as THREE from 'three';
import { buildCourt, COURT_IDS, type Court } from '../game/campCourt';
import { pitchFor, isCampFormat } from '../multiplayer/campFormats';
const q = new URLSearchParams(location.search), W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(r.domElement);
const s = new THREE.Scene(), hemi = new THREE.HemisphereLight(0xeaf4ff, 0x8f7c5c, 1.1), sun = new THREE.DirectionalLight(0xfff1dc, 1.9);
sun.position.set(30, 45, 22); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 }); sun.shadow.bias = -0.0006; sun.shadow.camera.updateProjectionMatrix(); s.add(hemi, sun, sun.target);
const cam = new THREE.PerspectiveCamera(40, W / H, 0.3, 1400);
let court: Court | null = null, hx = 17, hz = 11;
const lab = {
  show(id: string, format = 'petit5', quality: 'low' | 'medium' | 'high' = 'medium') {
    court?.dispose(); const f = isCampFormat(format) ? format : 'petit5', P = pitchFor(f, id); hx = P.hx; hz = P.hz;
    court = buildCourt(id, P, 0, 0, quality); s.add(court.group);
    const m = court.mood; s.background = new THREE.Color(m.sky ?? 0x9fc4e8); s.fog = new THREE.Fog(m.fog ?? 0xd8dde0, m.night ? 50 : 90, m.night ? 260 : 420);
    hemi.intensity = m.night ? 0.12 : 1.1; sun.intensity = m.night ? 0.25 : id === 'corniche' ? 1.7 : 1.9; sun.color.set(m.night ? 0x9fb4d8 : id === 'corniche' ? 0xffd9a8 : 0xfff1dc);
    if (id === 'corniche') sun.position.set(-40, 26, -30); else sun.position.set(30, 45, 22);
  },
  cam(kind: string) {
    cam.fov = 40;
    if (kind === 'long') { cam.position.set(-hx - 14, 14.5, 0); cam.lookAt(hx * 0.2, 0, 0); cam.fov = 44; }
    else if (kind === 'side') { cam.position.set(0, 19, hz + 28); cam.lookAt(0, 0, -1); cam.fov = 38; }
    else if (kind === 'goal') { cam.position.set(hx - 7, 1.7, 3.2); cam.lookAt(hx + 0.3, 0.6, 0); cam.fov = 50; }
    else if (kind === 'top') { cam.position.set(0, 60, 0.01); cam.lookAt(0, 0, 0); }
    else if (kind === 'low') { cam.position.set(-hx * 0.5, 1.7, hz * 0.6); cam.lookAt(hx, 2.2, -hz); cam.fov = 55; }
    else if (kind === 'back') { cam.position.set(0, 9, -hz - 16); cam.lookAt(0, 0, 4); cam.fov = 50; }
    else { cam.position.set(-hx - 16, 42, hz + 44); cam.lookAt(0, 0, -4); cam.fov = 50; }
    cam.updateProjectionMatrix();
  },
  at(p: number[], l: number[], fov = 40) { cam.position.set(p[0], p[1], p[2]); cam.lookAt(l[0], l[1], l[2]); cam.fov = fov; cam.updateProjectionMatrix(); },
  render() { r.info.reset(); r.render(s, cam); return { calls: r.info.render.calls, tris: r.info.render.triangles }; },
  /** The court's own cost: its meshes and triangles (no shadow pass). */
  cost() { let calls = 0, tris = 0; court?.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { calls++; const g = m.geometry; tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; } }); return { calls, tris: Math.round(tris) }; },
  ids: COURT_IDS,
};
(window as unknown as { lab: typeof lab }).lab = lab;
lab.show(q.get('court') ?? 'pikine', q.get('format') ?? 'petit5', (q.get('quality') as 'medium') ?? 'medium'); lab.cam(q.get('cam') ?? 'long'); lab.render();
(window as unknown as { labReady: boolean }).labReady = true;
