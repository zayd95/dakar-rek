import { isMuted, setMuted } from '../../core/audioSettings';
import type { StageEnv, StageGame } from '../types';
import { hands, insets } from './face';
import { Play } from './play';

/** « Tiak Tiak Turbo » as a stage of the city's mini games: its own pages live inside it, the host gets one result on the way out. */
export function tiaktiak(env: StageEnv): StageGame {
  const p = new Play({ base: import.meta.env.BASE_URL, quality: env.quality, memory: env.memory, buzz: k => env.juice.buzz(k), muted: isMuted, mute: setMuted, leave: () => env.end({ ...p.summary, line: 'La moto refroidit. Pas toi.', rows: p.rows }) });
  const pad = document.createElement('div'); pad.className = 'tt-pad'; pad.innerHTML = '<style>.mg-ui:has(> .tt-pad) > .mg-stop{display:none}</style>'; pad.style.cssText = 'position:absolute;inset:0;z-index:6;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none'; env.ui.appendChild(pad); const off = hands(pad, p);   // over the host's own pause: this game has one
  const hide = () => p.rest(document.hidden); document.addEventListener('visibilitychange', hide); let last = performance.now();
  return {
    scene: p.st.scene, camera: p.st.camera, get exposure() { return p.exposure; },
    start() { /* the first page is the way in */ },
    update(dt) { const n = performance.now(); p.tick(n - last); last = n; p.frame(dt); },
    layout(w, h) { p.layout(w, h, Math.min(devicePixelRatio, 2), insets()); },
    info: () => ({ page: p.page, state: p.sim.state, s: Math.round(p.sim.bike.s), v: p.sim.bike.v, score: p.sim.score, calls: p.calls }),
    auto() { p.auto = true; },
    dispose() { off(); document.removeEventListener('visibilitychange', hide); pad.remove(); p.dispose(); },
  };
}
