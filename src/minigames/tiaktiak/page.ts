import * as THREE from 'three';
import { isMuted, setMuted } from '../../core/audioSettings';
import { face, hands, insets } from './face';
import { Play } from './play';

/** « Tiak Tiak Turbo » on its own page (tiaktiak.html). What the city's host does for a stage, in small: the renderer, the loop, the save, and pixels that give way before frames do. */
const canvas = document.querySelector<HTMLCanvasElement>('#c')!, boot = document.querySelector<HTMLElement>('#boot')!, say = (t: string, again = false) => { boot.style.opacity = '1'; boot.style.pointerEvents = ''; boot.hidden = false; document.querySelector('#say')!.textContent = t; if (again && !boot.querySelector('button')) { const b = document.createElement('button'); b.textContent = 'Recharger'; b.onclick = () => location.reload(); boot.appendChild(b); } };
const KEY = 'dakarrek.tiaktiak', kept: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>; } catch { return {}; } })();
const memory = { get: (k: string) => kept[k] ?? 0, set: (k: string, v: number) => { kept[k] = v; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* kept for this visit only */ } } };
const BUZZ = { tick: 8, hit: 22, big: [30, 30, 50] } as const, buzz = (k: keyof typeof BUZZ) => { try { (navigator as { vibrate?: (p: number | readonly number[]) => boolean }).vibrate?.(BUZZ[k]); } catch { /* no motor */ } };

/** The game it was opened from (tiaktiak.html); none when the page travels alone. */
const city = document.documentElement.dataset.city;

async function main() {
  await face();
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false }); r.toneMapping = THREE.ACESFilmicToneMapping; r.info.autoReset = true;
  const small = Math.min(innerWidth, innerHeight) < 600, p = new Play({ base: import.meta.env.BASE_URL, quality: small ? 'medium' : 'high', memory, buzz, muted: isMuted, mute: setMuted, ...(city ? { leave: () => location.assign(city) } : {}) });
  // ---- pixels: they start at what the screen has (2 at most) and step down only if that buys frames
  const full = Math.min(devicePixelRatio || 1, 2); let pr = full, sum = 0, n = 0, before = 0, steps = 0, settled = 0;
  const size = () => { const w = innerWidth, h = innerHeight; r.setPixelRatio(pr); r.setSize(w, h, false); p.layout(w, h, pr, insets()); };
  const pace = (ms: number) => { if (ms > 120 || p.page !== 'ride') { sum = n = 0; return; } sum += ms; if (++n < 50) return; const a = sum / n; sum = n = 0; if (settled > 0) { settled--; return; }
    if (before && a > before * 0.93) { steps = 9; before = 0; pr = Math.min(full, pr / 0.8); size(); return; }   // fewer pixels changed nothing (a phone saving its battery runs at 30): give them back
    if (a > 18.8 && steps < 3 && pr > 1) { before = a; steps++; pr = Math.max(1, pr * 0.8); settled = 1; size(); } else before = 0; };
  size(); addEventListener('resize', size); addEventListener('orientationchange', () => setTimeout(size, 250));
  hands(canvas, p); document.addEventListener('visibilitychange', () => p.rest(document.hidden));
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); say('L’image s’est arrêtée.', true); });
  // ---- everything compiled and sent to the graphics chip behind the title, so nothing hitches at its first use
  p.frame(1 / 60); await r.compileAsync(p.st.scene, p.st.camera); r.toneMappingExposure = p.exposure; for (let i = 0; i < 3; i++) { p.frame(1 / 60); r.render(p.st.scene, p.st.camera); }
  let last = performance.now(), born = 0; const loop = (t: number) => { requestAnimationFrame(loop); if (document.hidden) { last = t; return; } const ms = Math.max(0, t - last); last = t; p.tick(ms); p.frame(ms / 1000); r.toneMappingExposure = p.exposure; r.render(p.st.scene, p.st.camera); p.calls = r.info.render.calls; p.tris = r.info.render.triangles; pace(ms); if (++born === 4) { boot.style.opacity = '0'; boot.style.pointerEvents = 'none'; setTimeout(() => { if (boot.style.opacity === '0') boot.hidden = true; }, 400); } };
  requestAnimationFrame(loop); if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { tt: p });
}
main().catch(e => { console.error(e); say('Ce navigateur n’arrive pas à lancer la 3D.', true); });
