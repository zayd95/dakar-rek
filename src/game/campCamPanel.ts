/**
 * The camera's settings panel (src/game/campCamera.ts), the same in two places: the start screen's « Caméra » (a live demo match filmed behind
 * it) and the pause menu of a match (the match itself behind it). Every change is filmed at once: the panel is small, at the side, the pitch
 * stays in view.
 */
import { CAM_LABEL, CAM_PRESETS, loadCam, resetCam, saveCam, type CampExperience, type CamPreset } from './campCamera';
import './campCamPanel.css';

const PRESET_LINE: Record<CamPreset, string> = { broadcast: 'Tribune, en hauteur', tactique: 'Large, vue d’ensemble', aerienne: 'Vue du dessus, tout le jeu', street: 'Basse, au cœur du jeu', pro: 'Derrière ton joueur' };

/** The panel's markup for one experience's settings (`tabs`: Petit Camp / Grand Camp can be switched — the start screen). */
export function camPanelHtml(exp: CampExperience, tabs: boolean): string {
  const p = loadCam(exp), pct = (v: number) => Math.round((v + 1) * 50);
  return `<div class="cc" data-exp="${exp}">
    ${tabs ? `<div class="cc-tabs" role="tablist">${(['petit', 'grand'] as const).map(e => `<button type="button" role="tab" aria-selected="${e === exp}" class="${e === exp ? 'on' : ''}" data-cam="exp:${e}">${e === 'petit' ? 'Petit Camp' : 'Grand Camp'}</button>`).join('')}</div>` : ''}
    <div class="cc-presets">${CAM_PRESETS.map(k => `<button type="button" class="cc-pre${p.preset === k ? ' on' : ''}" data-cam="preset:${k}" aria-pressed="${p.preset === k}"><b>${CAM_LABEL[k]}</b><small>${PRESET_LINE[k]}</small></button>`).join('')}</div>
    <label class="cc-slide"><span>Hauteur</span><input type="range" min="-1" max="1" step="0.05" value="${p.height}" data-cam="height" style="--v:${pct(p.height)}%"></label>
    <label class="cc-slide"><span>Zoom</span><input type="range" min="-1" max="1" step="0.05" value="${p.zoom}" data-cam="zoom" style="--v:${pct(p.zoom)}%"></label>
    <div class="cc-row"><span>Effets dynamiques</span><button type="button" class="cc-sw${p.fx ? ' on' : ''}" role="switch" aria-checked="${p.fx}" data-cam="fx"><i></i></button></div>
    <button type="button" class="cc-reset" data-cam="reset">Par défaut</button>
  </div>`;
}

/**
 * Wires a container holding `camPanelHtml`: a change is saved for that experience and `changed` is told (to film it and, for a switch of tab
 * or a reset, to draw the panel again: `redraw`).
 */
export function bindCamPanel(root: HTMLElement, o: { changed: (exp: CampExperience, redraw: boolean) => void; tab?: (exp: CampExperience) => void }) {
  const expOf = (el: Element) => ((el.closest<HTMLElement>('.cc')?.dataset.exp ?? 'petit') as CampExperience);
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cam]'); if (!b || b.tagName === 'INPUT') return;
    const [k, v] = (b.dataset.cam ?? '').split(':'), exp = expOf(b);
    e.preventDefault(); e.stopPropagation();
    if (k === 'exp') { o.tab?.(v as CampExperience); return; }
    if (k === 'preset') saveCam(exp, { preset: v as CamPreset });
    else if (k === 'fx') saveCam(exp, { fx: !loadCam(exp).fx });
    else if (k === 'reset') resetCam(exp);
    o.changed(exp, true);
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement; if (t.tagName !== 'INPUT' || !t.dataset.cam) return;
    const k = t.dataset.cam as 'height' | 'zoom', v = +t.value, exp = expOf(t);
    t.style.setProperty('--v', `${Math.round((v + 1) * 50)}%`);
    saveCam(exp, { [k]: v });
    o.changed(exp, false);
  });
}
