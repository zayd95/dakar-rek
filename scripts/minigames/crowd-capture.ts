import * as THREE from 'three';
import { Humanoid, preloadHumanoid, preloadPeople, type PersonLook } from './src/actors/humanoid';
import { bodyPoint, bend, nod, reach } from './src/actors/gesture';
const CW = 148, CH = 256, N = 14, K = 5, c = document.querySelector<HTMLCanvasElement>('#c')!; const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(CW * N, CH * K); r.setClearColor(0, 0); r.toneMapping = THREE.NoToneMapping; r.autoClear = false;
const L = (o: Partial<PersonLook> & { top: number }): PersonLook => ({ skin: 0x5b3420, style: 'tee', ...o });
const P: PersonLook[] = [
  L({ top: 0xf2f2ec, bottom: 0x2b3a55, skin: 0x4e2e1c, seed: 3 }), L({ top: 0xe58a2f, style: 'dress', female: true, pattern: 'wax', accent: 0x1f3f8a, hat: 'headwrap', skin: 0x5b3420, seed: 5 }), L({ top: 0x9cc8e8, style: 'boubou', pattern: 'bazin', hat: 'kufi', hatColor: 0xf2f2ec, skin: 0x3b2216, seed: 2, beard: 0xd8d4cc }), L({ top: 0xb8322a, bottom: 0x20242e, skin: 0x6b3f25, seed: 9, hat: 'cap', hatColor: 0x1c1c1f }),
  L({ top: 0x1f7a44, bottom: 0x6b5a45, skin: 0x45291a, pattern: 'rayure', accent: 0xf2f2ec, seed: 12 }), L({ top: 0xc2417f, style: 'dress', female: true, pattern: 'wax', accent: 0xf4c20d, cut: 'taille', hair: 'braids', skin: 0x7a4a2c, seed: 4 }), L({ top: 0x27407a, pattern: 'wax', accent: 0xf4c20d, cut: 'shirt', bottom: 0xc9b48e, skin: 0x4e2e1c, seed: 7, beard: 0x1a1414 }), L({ top: 0xf4c20d, bottom: 0x2b2f3a, skin: 0x3b2216, seed: 14, hair: 'afro' }),
  L({ top: 0xe8e2d4, style: 'boubou', cut: 'kaftan', skin: 0x5b3420, seed: 8, hat: 'kufi', hatColor: 0x7a1f3d }), L({ top: 0x0f6e6e, style: 'dress', female: true, pattern: 'wax', accent: 0xe8742c, cut: 'boubou', hat: 'headwrap', hatColor: 0xe8742c, skin: 0x45291a, seed: 11 }), L({ top: 0x222428, bottom: 0x3d4a5c, skin: 0x6b3f25, seed: 16, hair: 'locks' }), L({ top: 0xf2f2ec, female: true, bottom: 0x34486b, skin: 0x7a4a2c, seed: 6, hair: 'puff' }),
  L({ top: 0x6b3fa0, style: 'boubou', pattern: 'bazin', skin: 0x3b2216, seed: 13 }), L({ top: 0xe8742c, bottom: 0x1c1c1f, skin: 0x4e2e1c, seed: 17, heavy: 0.7 }) ];
const V = () => new THREE.Vector3(), pl = V(), pr = V();
void Promise.all([preloadHumanoid(), preloadPeople()]).then(async () => {
  const s = new THREE.Scene(); const k = new THREE.DirectionalLight(0xfff0dc, 2.3); k.position.set(-1.2, 1.8, 2); const f = new THREE.HemisphereLight(0xd8dcff, 0x8a5a3a, 1.55), b = new THREE.DirectionalLight(0xffc890, 1.6); b.position.set(1.4, 1.6, -1.5); s.add(k, f, b);
  const cam = new THREE.OrthographicCamera(-0.56, 0.56, 0.97, -0.97, 0.1, 20); cam.position.set(0, 1.30, 6); cam.lookAt(0, 1.30, 0);
  for (let i = 0; i < P.length; i++) { const h = new Humanoid(P[i]); s.add(h.group); h.group.rotation.y = (i % 3 - 1) * 0.16;
    for (let q = 0; q < K; q++) {
      h.overlay = () => { const g = (fw: number, up: number, ri: number, o: THREE.Vector3) => bodyPoint(h, fw, up, ri, o); const fem = P[i].female ? 0.94 : 1;
        const go = (l: [number, number, number], ri: [number, number, number], el = -0.8) => { g(l[0], l[1] * fem, -l[2], pl); g(ri[0], ri[1] * fem, ri[2], pr); const y = h.group.rotation.y; reach(h, 'L', pl, V().set(Math.cos(y) * 0.8, el, -Math.sin(y) * 0.8)); reach(h, 'R', pr, V().set(-Math.cos(y) * 0.8, el, Math.sin(y) * 0.8)); };
        if (q === 0) { if (i % 3 === 0) go([0.24, 1.18, -0.1], [0.27, 1.14, -0.12]); else if (i % 3 === 1) go([0.16, 1.02, 0.12], [0.2, 1.45, 0.06]); else go([0.05, 0.86, 0.3], [0.05, 0.86, 0.3]); nod(h, 0.08); }
        if (q === 1) go([0.34, 1.34, 0.02], [0.34, 1.34, 0.02]); if (q === 2) { go([0.32, 1.36, 0.2], [0.32, 1.36, 0.2]); bend(h, 0.05); }
        if (q === 3) { go([0.1, 2.02, 0.26], [0.1, 2.06, 0.24], 0.5); nod(h, -0.14); bend(h, -0.05); } if (q === 4) { if (i % 2) { go([0.3, 1.16, 0.2], [0.2, 1.98, 0.16], 0.3); } else { go([0.26, 1.92, 0.12], [0.28, 1.2, 0.22], 0.3); } nod(h, -0.08); bend(h, 0.12); }
      }; (h as unknown as { fullRate: boolean }).fullRate = true; for (let n = 0; n < 4; n++) { h.group.updateMatrixWorld(true); h.animate(0.03, 0); } h.group.updateMatrixWorld(true);
      r.setViewport(i * CW, (K - 1 - q) * CH, CW, CH); r.setScissor(i * CW, (K - 1 - q) * CH, CW, CH); r.setScissorTest(true); for (let t = 0; t < 2; t++) { r.clear(); r.render(s, cam); }
    } s.remove(h.group); }
  (window as unknown as { done: boolean }).done = true;
});
