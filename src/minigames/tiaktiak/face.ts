import anton from '../../assets/fonts/anton-latin.woff2?url';

/** The letters are painted once into a texture, so the face must be there before the game is. */
export async function face(): Promise<void> {
  try { const f = new FontFace('CT Anton', `url("${anton}") format("woff2")`); await f.load(); document.fonts.add(f); } catch { /* the fallback face is used */ }
}
/** The notch and the home bar, in CSS pixels. */
export function insets(): { t: number; r: number; b: number; l: number } {
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(d);
  const c = getComputedStyle(d), n = (v: string) => parseFloat(v) || 0, o = { t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom), l: n(c.paddingLeft) }; d.remove(); return o;
}
/** Thumbs, mouse and keys of an element, for a `Play`. Returns what undoes it. */
export function hands(el: HTMLElement, p: { touch(kind: 'down' | 'move' | 'up', id: number, x: number, y: number, t: number): void; key(code: string, on: boolean): void; blur(): void }): () => void {
  const off: (() => void)[] = [], on = <K extends keyof HTMLElementEventMap>(t: EventTarget, k: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); off.push(() => t.removeEventListener(k, f as EventListener, o)); };
  const xy = (e: { clientX: number; clientY: number }) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  // touch events, not pointer events, on a phone: Safari sends them all, and preventDefault stops the zoom, the scroll and the magnifying glass
  const T = (kind: 'down' | 'move' | 'up') => (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); for (let i = 0; i < e.changedTouches.length; i++) { const q = e.changedTouches[i], [x, y] = xy(q); p.touch(kind, q.identifier + 10, x, y, e.timeStamp); } };
  on(el, 'touchstart', T('down') as never, { passive: false }); on(el, 'touchmove', T('move') as never, { passive: false }); on(el, 'touchend', T('up') as never, { passive: false }); on(el, 'touchcancel', T('up') as never, { passive: false });
  let held = false; const M = (kind: 'down' | 'move' | 'up') => (e: MouseEvent) => { if (kind === 'down') held = true; else if (!held) return; if (kind === 'up') held = false; const [x, y] = xy(e); p.touch(kind, 1, x, y, e.timeStamp); };
  on(el, 'mousedown', M('down') as never); on(window, 'mousemove', M('move') as never); on(window, 'mouseup', M('up') as never);
  const K = (down: boolean) => (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (/^(Arrow|Space|Enter)/.test(e.code)) e.preventDefault(); if (!(down && e.repeat)) p.key(e.code, down); };
  on(window, 'keydown', K(true) as never); on(window, 'keyup', K(false) as never); on(window, 'blur', (() => p.blur()) as never); on(document, 'gesturestart', ((e: Event) => e.preventDefault()) as never); on(el, 'contextmenu', ((e: Event) => e.preventDefault()) as never);
  return () => { for (const f of off) f(); };
}
