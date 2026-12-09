/**
 * CAMP on a phone held upright: a quiet screen asks for the phone on its side (the game is made for landscape) — a phone outline that turns,
 * two lines, nothing to press. It goes away by itself the moment the phone is turned; it never shows on a desktop or a phone already on its
 * side. Turned back upright during a solo match, the match waits under it (`hold`) and goes on exactly where it was once the phone is turned
 * again. The page is never zoomed or scrolled by it: a fixed layer over everything, and the scroll put back on the way out.
 */
import './campRotate.css';

/** A phone or tablet held by hand: a coarse pointer and no hover (a desktop, a laptop with a touch screen and a mouse: not). */
export function handheld(): boolean {
  if (typeof matchMedia !== 'function') return false;
  return matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches;
}
/** Held upright. */
export function upright(): boolean {
  if (typeof matchMedia === 'function') return matchMedia('(orientation: portrait)').matches;
  return typeof innerHeight === 'number' && innerHeight > innerWidth;
}

const PHONE = `<svg class="crt-phone" viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="8" width="24" height="48" rx="5" /><line x1="29" y1="13" x2="35" y2="13" /><circle cx="32" cy="50" r="1.6" /></svg>`;

/** Shows itself when needed; `hold(true)` when it appears over a game in play, `hold(false)` when it goes. */
export function installRotateHint(hold: (on: boolean) => void): () => void {
  if (typeof document === 'undefined' || !handheld()) return () => {};
  const el = document.createElement('div');
  el.className = 'crt'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.hidden = true;
  el.innerHTML = `<div class="crt-in">${PHONE}<b>Tournez votre téléphone</b><span>Pour une meilleure expérience de jeu.</span></div>`;
  document.body.appendChild(el);
  let shown = false;
  const check = () => {
    const want = handheld() && upright();
    if (want === shown) return;
    shown = want;
    el.hidden = !want;
    document.documentElement.classList.toggle('crt-on', want);
    hold(want);
    // (back on its side: the page where it belongs — no zoom kept, no scroll left over from the turn)
    if (!want) requestAnimationFrame(() => { try { scrollTo(0, 0); } catch { /* none */ } });
  };
  const mq = typeof matchMedia === 'function' ? matchMedia('(orientation: portrait)') : null;
  mq?.addEventListener?.('change', check);
  addEventListener('resize', check);
  addEventListener('orientationchange', check);
  check();
  return () => { mq?.removeEventListener?.('change', check); removeEventListener('resize', check); removeEventListener('orientationchange', check); el.remove(); document.documentElement.classList.remove('crt-on'); };
}
