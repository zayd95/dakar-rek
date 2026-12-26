import * as THREE from 'three';
import { preloadHumanoid } from '../actors/humanoid';
import type { GameCtx } from '../game/modules';
import { miniGames } from './host';
import type { GameId } from './types';

/** The bench (minigames.html, dev server only): the host and its stages without the city, for the eye and for the checks. */
const q = new URLSearchParams(location.search), canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const r = new THREE.WebGLRenderer({ canvas, antialias: true }); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
const size = () => { r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(innerWidth, innerHeight, false); }; size(); addEventListener('resize', size);
const counters: Record<string, number> = {}; let mode = 'play';
const ctx = { state: { data: { counters }, addMoney() {} }, mode: () => mode, setMode: (m: string) => { mode = m; }, quality: () => (q.get('q') ?? 'medium'), save() {}, toast() {} } as unknown as GameCtx;
let held = q.has('hold'), last = performance.now();
void preloadHumanoid().then(() => {
  miniGames.init(ctx); const id = q.get('g') as GameId | null; if (id) miniGames.open(id, { job: q.has('job'), done: s => console.log('score', s) }); else miniGames.wall(true);
  Object.assign(window, { bench: { ...miniGames.debug().mg, r, hold: (on: boolean) => { held = on; }, step: (dt: number, n: number, auto = false) => { for (let i = 0; i < n; i++) { if (auto) miniGames.debug().mg.auto(); miniGames.frame(dt, r, false); } }, draw: () => miniGames.frame(0, r, true), counters, calls: () => ({ ...r.info.render }) } });
  const loop = (t: number) => { requestAnimationFrame(loop); if (held) return; const dt = (t - last) / 1000; last = t; if (!miniGames.frame(dt, r, true)) r.clear(); }; requestAnimationFrame(loop);
});
