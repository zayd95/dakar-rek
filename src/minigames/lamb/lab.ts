/** The pairs' bench (dev server only: /lamb-lab.html?pair=hip): two men in the pit playing one recording, stepped from outside with `lab.at(t)`. */
import * as THREE from 'three';
import { preloadHumanoid } from '../../actors/humanoid';
import { loadWall } from '../crowdWall';
import { Set3 } from '../stage';
import { Fighter } from './fighter';
import { loadLamb } from './lamb';
import { posePair, unpackPair, type Pair } from './pair';
import { Pit, PIT_LOOKS } from './pit';
import { Mess } from './wounds';

const q = new URLSearchParams(location.search), canvas = document.querySelector<HTMLCanvasElement>('#c')!, r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setPixelRatio(devicePixelRatio); r.setSize(innerWidth, innerHeight, false);
await preloadHumanoid(); await loadLamb(false); const wall = await loadWall(), place = +(q.get('place') ?? 1) as 0 | 1 | 2, set = new Set3(PIT_LOOKS[place], 'high', 9.5), key = new THREE.DirectionalLight(0xffd2a0, 2.9); set.scene.add(key, key.target); set.size(innerWidth, innerHeight);
const pit = new Pit(set.scene, place, 'high', 0xe8dcc0, wall), mess = new Mess(set.scene), pair: Pair = unpackPair(await (await fetch(`/assets/wrestlers/pair_${q.get('pair') ?? 'hip'}.json?${Date.now()}`)).json());
const F = [new Fighter(set.scene, { skin: 0x4a2c1c, heavy: q.get('a') === 'heavy', cloth: 0xf0e6d2, trim: 0x1f6b45, short: 0x16181f, rank: 1, seed: 5, build: (q.get('ba') ?? 'bull') as 'bull' }), new Fighter(set.scene, { skin: 0x2e1a10, heavy: q.get('b') !== 'slim', cloth: 0x2450b8, trim: 0xe8dcc0, short: 0x14141a, rank: 2, seed: 9, build: (q.get('bb') ?? 'mountain') as 'mountain' })]; for (const f of F) { f.body.g.scale.setScalar(1); f.body.update(1 / 60); }
const cam = { p: [3.2, 1.0, 0] as [number, number, number], t: [0, 0.85, 0] as [number, number, number], f: 34 };
const at = (t: number, dt = 1 / 30) => { F.forEach((f, i) => { f.body.fist.L = 0.3; f.body.fist.R = 1; f.body.update(dt); f.body.g.position.set(0, 0, 0); f.body.g.rotation.set(0, 0, 0); posePair(pair, i as 0 | 1, t, f.body.b); f.body.g.updateMatrixWorld(true); f.skin.update(dt); }); pit.update(dt); mess.update(dt, set.camera); };
const draw = () => { set.view(cam.p, cam.t, cam.f); set.frame(0, 0); key.target.position.set(cam.t[0], 1, cam.t[2]); const d = new THREE.Vector3(...cam.p).sub(key.target.position).setY(0).normalize(); key.position.set(cam.t[0] + d.x * 3 + d.z * 2.6, 4.2, cam.t[2] + d.z * 3 - d.x * 2.6); key.target.updateMatrixWorld(); r.toneMappingExposure = set.exposure; r.render(set.scene, set.camera); };
at(0); draw(); Object.assign(window, { lab: { at, draw, cam, pair, F, pit, mess, set, THREE, r } });
