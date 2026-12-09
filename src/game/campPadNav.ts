/**
 * The controller in CAMP's menus (the start screen, the setup, the pause, a result): the D-pad or the left stick moves between the buttons on
 * screen (to the nearest one that way), ✕ presses the one shown, ○ goes back (as Échap does), Options on the start screen starts. A sand
 * outline shows which button is chosen. During play the match has the controller (src/game/grandCamp.ts gamepad); when a menu is over it —
 * the pause, the end of a match — the menu has it. A small note says when a controller is connected, so it is plain that it is heard.
 */
import { readPad } from '../core/gamepad';
import './campPadNav.css';

const ROOTS = ['.cpz:not([hidden])', '#modal', '.ct'];
const FOCUSABLE = 'button:not([disabled]), [role="button"], a[href], input:not([disabled]), select';

/** The menu on screen now, the top one (null: none — the match has the controller). */
let memo: { t: number; el: HTMLElement | null } = { t: -1, el: null };
function menuRoot(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const now = performance.now(); if (now - memo.t < 60) return memo.el;
  memo = { t: now, el: findRoot() }; return memo.el;
}
function findRoot(): HTMLElement | null {
  for (const sel of ROOTS) {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el || el.hidden || getComputedStyle(el).display === 'none' || getComputedStyle(el).visibility === 'hidden') continue;
    if (items(el).length) return el;
  }
  return null;
}
/** Whether a menu has the controller now. */
export function padMenuOpen(): boolean { return !!menuRoot(); }

function items(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
    const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
  });
}
const centre = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

let current: HTMLElement | null = null;
function show(el: HTMLElement | null) {
  if (current && current !== el) current.classList.remove('pad-on');
  current = el;
  if (el) { el.classList.add('pad-on'); try { el.focus({ preventScroll: true }); } catch { /* focus refused */ } }
}
/** The first button worth offering on this screen: the main one (Jouer, Reprendre, the start), else the first. */
function first(list: HTMLElement[]): HTMLElement | null {
  for (const sel of ['.ct-start', '.ct-play', '.cpz-main', '.ct-fmt', '.ct-panel button', '.sheet button']) { const el = list.find(x => x.matches(sel)); if (el) return el; }
  return list[0] ?? null;
}
/** The nearest button from `from` in the direction (dx, dy): within a cone that way, the closest along it, a little for being off its line. */
function step(list: HTMLElement[], from: HTMLElement, dx: number, dy: number): HTMLElement | null {
  const a = centre(from);
  let best: HTMLElement | null = null, bs = Infinity;
  for (const el of list) {
    if (el === from) continue;
    const c = centre(el), vx = c.x - a.x, vy = c.y - a.y, along = vx * dx + vy * dy, off = Math.abs(vx * dy - vy * dx);
    if (along < 4 || off > along * 2.2) continue;
    const s = along + off * 2;
    if (s < bs) { bs = s; best = el; }
  }
  return best;
}
function key(code: string) {
  for (const t of [window, document] as EventTarget[]) t.dispatchEvent(new KeyboardEvent('keydown', { code, key: code === 'Escape' ? 'Escape' : code, bubbles: true }));
}

let note: HTMLElement | null = null, noteT = 0;
function hello(text: string) {
  if (typeof document === 'undefined') return;
  if (!note) { note = document.createElement('div'); note.className = 'padnote'; note.setAttribute('role', 'status'); document.body.appendChild(note); }
  note.textContent = text; note.classList.add('on');
  clearTimeout(noteT); noteT = window.setTimeout(() => note?.classList.remove('on'), 2600);
}

export function installPadNav(): () => void {
  if (typeof window === 'undefined') return () => {};
  let prev: boolean[] = [], held = '', heldAt = 0, nextAt = 0, raf = 0, seen = false;
  const onConn = (e: GamepadEvent) => { if (!/motion|sensor|touch ?pad/i.test(e.gamepad.id)) hello('Manette connectée'); };
  const onGone = () => { if (!readPad()) hello('Manette déconnectée'); };
  addEventListener('gamepadconnected', onConn as EventListener); addEventListener('gamepaddisconnected', onGone);
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const g = readPad();
    if (!g) { prev = []; return; }
    if (!seen && (g.b.some(Boolean) || Math.hypot(g.lx, g.ly) > 0.5)) { seen = true; hello('Manette prête'); }
    const pressed = (i: number) => g.b[i] && !prev[i];
    const root = menuRoot();
    if (!root) { prev = g.b.slice(); if (current && !document.body.contains(current)) current = null; return; }
    const list = items(root);
    if (!current || !list.includes(current)) {
      // (the screen was drawn again — a choice made: the same button if it is still there, else the main one)
      const act = current?.dataset.act ?? current?.dataset.p, again = act ? list.find(el => (el.dataset.act ?? el.dataset.p) === act) : null;
      if (current || g.b.some(Boolean) || Math.hypot(g.lx, g.ly) > 0.5) show(again ?? first(list));
    }
    // a direction: the D-pad or the stick; held, it repeats
    const dir = g.b[12] || g.ly < -0.6 ? 'u' : g.b[13] || g.ly > 0.6 ? 'd' : g.b[14] || g.lx < -0.6 ? 'l' : g.b[15] || g.lx > 0.6 ? 'r' : '';
    if (dir && (dir !== held || now >= nextAt) && current) {
      const fresh = dir !== held;
      held = dir; heldAt = fresh ? now : heldAt; nextAt = now + (fresh ? 380 : 140);
      const [dx, dy] = dir === 'u' ? [0, -1] : dir === 'd' ? [0, 1] : dir === 'l' ? [-1, 0] : [1, 0];
      const to = step(list, current, dx, dy); if (to) show(to);
    } else if (!dir) held = '';
    if (pressed(0) && current) current.click();
    else if (pressed(1)) key('Escape');
    else if (pressed(9) && root.matches('.ct') && current) current.click();
    prev = g.b.slice();
  };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); removeEventListener('gamepadconnected', onConn as EventListener); removeEventListener('gamepaddisconnected', onGone); };
}
