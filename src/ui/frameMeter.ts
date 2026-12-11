import { frameStats } from '../core/frameStats';

/**
 * The little meter of « Mesure de fluidité » (src/core/frameStats.ts): the current place's frame rate and 95th-percentile frame time, at the bottom centre,
 * between the stick and the action button. It never takes a touch. Built on first use and only shown while the measure is on.
 */
let el: HTMLElement | null = null;
let shownAt = 0;

export function updateFrameMeter(now: number) {
  if (!frameStats.enabled) { if (el) el.hidden = true; return; }
  if (now - shownAt < 500) return;
  shownAt = now;
  if (!el) {
    el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 24px);z-index:9;pointer-events:none;max-width:calc(100vw - 12px);overflow:hidden;text-overflow:ellipsis;'
      + 'font:600 11px/1.3 ui-monospace,Menlo,monospace;color:#d9ffd9;background:rgba(0,0,0,.55);padding:2px 6px;border-radius:6px;white-space:pre;text-align:center';
    document.body.appendChild(el);
  }
  const c = frameStats.current();
  el.hidden = !c;
  // a Grand Camp match keeps the bottom centre for its mini-map and SPRINT: the meter goes up to the top left, under the phone's corner
  const match = !!document.querySelector('#campPad.on');
  if (match !== (el.dataset.at === 'match')) {
    el.dataset.at = match ? 'match' : '';
    Object.assign(el.style, match
      ? { left: 'max(8px, env(safe-area-inset-left, 0px))', top: 'calc(env(safe-area-inset-top, 0px) + 8px)', bottom: 'auto', transform: 'none', textAlign: 'left', fontSize: '10px' }
      : { left: '50%', top: 'auto', bottom: 'calc(env(safe-area-inset-bottom,0px) + 24px)', transform: 'translateX(-50%)', textAlign: 'center', fontSize: '11px' });
  }
  if (c) {
    const m = frameStats.memoryNow(), t = frameStats.recentTransition(now);
    const mem = m ? (m.heapMB !== undefined ? `${m.heapMB} Mo` : m.geometries !== undefined ? `${m.geometries} géom. · ${m.textures ?? '?'} tex.` : '') : '';
    const tr = t ? `quartier ${t.totalMs} ms (pire image ${t.worstAfterMs})` : '';
    const second = [mem, tr].filter(Boolean).join(' · ');                  // a second line, so the first stays readable on a phone's width
    // (in a match, short: two lines in the corner, clear of the scoreboard — the 30 fallback said on the second)
    el.textContent = match ? `${c.fps} img/s · 95 % < ${c.p95} ms\n${c.key.includes('repli') ? 'repli 30 img/s' : 'Grand Camp'}${m?.heapMB !== undefined ? ` · ${m.heapMB} Mo` : ''}`
      : `${c.fps} img/s · 95 % < ${c.p95} ms · ${c.key}${second ? `\n${second}` : ''}`;
  }
}
