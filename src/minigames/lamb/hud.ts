import type { Fight, Man, V2 } from './rules';
import { throwScore } from './rules';

/** The thumbs and the signs over the fight (lamb.css). Left: a stick that comes under the thumb. Right: four buttons whose meaning follows the fight, always in the same place. */
export const ICON = {
  fist: '<path d="M9 15v-4a3 3 0 0 1 3-3h1V7a2.4 2.4 0 0 1 4.8 0v.6a2.4 2.4 0 0 1 4.6.9v.4a2.3 2.3 0 0 1 4.4 1 2.2 2.2 0 0 1 3.2 2v6.3c0 3.7-2.3 6-4.4 7.3V29H13v-3.4l-3.6-4.7C8 19 8 17 9 15Zm4-4.500v5M17.800 9v5.500M22.400 9.700v4.800M26.800 11v3.500"/>',
  guard: '<path d="m8 27 5.500-12.500V7.500a2.500 2.500 0 0 1 5 0v7L16 20M28 27l-5.500-12.500V7.500a2.500 2.500 0 0 0-5 0"/><path d="M11.500 20 24 25.500M24.500 20 12 25.500"/>',
  grab: '<path d="M11 19V9.500a2 2 0 0 1 4 0V16M15 15V7a2 2 0 0 1 4 0v8M19 15V8a2 2 0 0 1 4 0v8M23 16v-5a2 2 0 0 1 4 0v9c0 6-3.500 9.500-9 9.500-4 0-6-1.500-8-5l-3.500-6a2 2 0 0 1 3.400-2l2.100 2.500"/>',
  slip: '<path d="M20 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM18 13c-4 2-6 5-5.500 9l-4 6M13 21l6 2 1.500 6M17 14l6 3 4-2"/><path d="M27 7c3 3 3 7 1 10M31 5c4 5 4 10 1.500 14" stroke-dasharray="3 3"/>',
  throw: '<path d="M12 28c-1-6 1-11 6-13l6 1.500M9 17c2-7 9-11 16-8"/><path d="m21.500 5 4 4-4.500 3.500"/><circle cx="26" cy="19" r="2.600"/><path d="M23 21.500 17.500 25 20 30M6 30h24"/>',
  anchor: '<path d="M18 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM18 12v6M10 15l8 3 8-3M18 18l-7 5v6M18 18l7 5v6M6 30h24"/>',
  belt: '<path d="M5 13c8 3 18 3 26 0v8c-8 3-18 3-26 0Z"/><path d="M14 14.500 12 29l6-3 6 3-2-14.500M9 10l3 5M27 10l-3 5"/>',
} as const;
const svg = (k: keyof typeof ICON) => `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
export type Btn = 'strike' | 'guard' | 'grab' | 'slip';
const STAND: Record<Btn, [keyof typeof ICON, string]> = { strike: ['fist', 'Frapper'], guard: ['guard', 'Garde'], grab: ['grab', 'Saisir'], slip: ['slip', 'Esquive'] }, CLINCH: Record<Btn, [keyof typeof ICON, string]> = { strike: ['fist', 'Frapper'], guard: ['anchor', 'Ancrer'], grab: ['throw', 'Projeter'], slip: ['belt', 'Prise'] };
export const CHARM_ICON = { souffle: '<path d="M5 13h15a4 4 0 1 0-4-4M5 19h22a4 4 0 1 1-4 4M5 25h11"/>', racine: '<path d="M18 5v13M18 18c-6 0-9 4-10 11M18 18c6 0 9 4 10 11M18 18v12M12 24l-6-1M24 24l6-1"/>', oeil: '<path d="M4 18c4-6 9-9 14-9s10 3 14 9c-4 6-9 9-14 9S8 24 4 18Z"/><circle cx="18" cy="18" r="4.500"/>' } as const;

export class Hud {
  readonly el: HTMLElement; readonly stick = { x: 0, y: 0 }; readonly down: Record<Btn, boolean> = { strike: false, guard: false, grab: false, slip: false }; private readonly tapped: Record<Btn, boolean> = { strike: false, guard: false, grab: false, slip: false }; onCharm: (() => void) | null = null;
  private readonly $: Record<string, HTMLElement> = {}; private sid = -1; private ox = 0; private oy = 0; private mode = ''; private readonly keys = new Set<string>(); private readonly off: (() => void)[] = []; private readonly cache = new Map<string, string>(); private sayT = 0;
  constructor(ui: HTMLElement, me: { name: string; line: string }, him: { name: string; nick: string }, readonly hints: () => number) {
    const el = this.el = document.createElement('div'); el.className = 'lp'; const bar = (w: string, n: string, k: string) => `<div class="lp-man lp-${w}"><b>${n}</b><small>${k}</small><i class="lp-vit"><s data-k="${w}g"></s><u data-k="${w}v"></u></i><i class="lp-br"><u data-k="${w}b"></u></i><em data-k="${w}w"></em></div>`;
    el.innerHTML = `<div class="lp-top">${bar('me', me.name, me.line)}<div class="lp-clock"><b data-k="clock"></b><i data-k="heat"></i></div>${bar('him', him.name, him.nick)}</div>
      <div class="lp-blind" data-k="blind"></div><div class="lp-edge" data-k="edge"></div>
      <p class="lp-say" data-k="say" data-announce hidden></p><div class="lp-big" data-k="big" hidden><b></b><small></small></div><div class="lp-title" data-k="title" hidden><b></b><small></small></div><svg class="lp-arrow" data-k="arrow" viewBox="-50 -50 100 100" hidden><path d="M-34 -9H6V-26L40 0L6 26V9H-34Z"/></svg><div class="lp-beats" data-k="beats" hidden></div><p class="lp-tip" data-k="tip" hidden></p>
      <div class="lp-pad" data-k="pad"><i><svg class="lp-dial" data-k="dial" viewBox="-60 -60 120 120" hidden><path data-k="wedge" d="M-29 -50 A58 58 0 0 1 29 -50 L20 -34.500 A40 40 0 0 0 -20 -34.500 Z"/><circle data-k="dot" r="9"/></svg><u data-k="nub"></u></i></div>
      <div class="lp-btns">${(['slip', 'grab', 'guard', 'strike'] as Btn[]).map(b => `<button data-b="${b}" class="lp-b-${b}"><span></span><small></small></button>`).join('')}<button class="lp-charm" data-k="charm" hidden></button></div>`;
    ui.appendChild(el); el.querySelectorAll<HTMLElement>('[data-k]').forEach(e => { this.$[e.dataset.k!] = e; });
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, k: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    // ---- the left thumb: anywhere on the left half
    on(this.$.pad, 'pointerdown', (e: PointerEvent) => { e.preventDefault(); if (this.sid >= 0) return; this.sid = e.pointerId; try { this.$.pad.setPointerCapture(e.pointerId); } catch { /* a test's pointer */ } this.ox = e.clientX; this.oy = e.clientY; const r = this.$.pad.getBoundingClientRect(), k = this.$.pad.firstElementChild as HTMLElement; k.style.left = `${e.clientX - r.left}px`; k.style.top = `${e.clientY - r.top}px`; this.$.pad.classList.add('on'); });
    on(this.$.pad, 'pointermove', (e: PointerEvent) => { if (e.pointerId !== this.sid) return; let x = (e.clientX - this.ox) / 46, y = (e.clientY - this.oy) / 46; const l = Math.hypot(x, y); if (l > 1) { this.ox += (x - x / l) * 46 * 0.6; this.oy += (y - y / l) * 46 * 0.6; x /= l; y /= l; } this.stick.x = l < 0.16 ? 0 : x; this.stick.y = l < 0.16 ? 0 : -y; this.$.nub.style.transform = `translate(${x * 34}px,${y * 34}px)`; });
    const up = (e: PointerEvent) => { if (e.pointerId !== this.sid) return; this.sid = -1; this.stick.x = this.stick.y = 0; this.$.nub.style.transform = ''; this.$.pad.classList.remove('on'); }; on(this.$.pad, 'pointerup', up); on(this.$.pad, 'pointercancel', up);
    el.querySelectorAll<HTMLButtonElement>('[data-b]').forEach(b => { const k = b.dataset.b as Btn; on(b, 'pointerdown', (e: PointerEvent) => { e.preventDefault(); this.press(k); b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch { /* ditto */ } }); const u = () => { this.down[k] = false; b.classList.remove('on'); }; on(b, 'pointerup', u); on(b, 'pointercancel', u); }); on(this.$.charm, 'pointerdown', (e: PointerEvent) => { e.preventDefault(); this.onCharm?.(); });
    const K: Record<string, Btn> = { KeyJ: 'strike', KeyK: 'guard', KeyL: 'grab', KeyI: 'slip' }; on(window, 'keydown', (e: KeyboardEvent) => { if (e.repeat) return; this.keys.add(e.code); if (K[e.code]) this.press(K[e.code]); if (e.code === 'Space') { e.preventDefault(); this.onCharm?.(); } this.arrows(); }); on(window, 'keyup', (e: KeyboardEvent) => { this.keys.delete(e.code); if (K[e.code]) this.down[K[e.code]] = false; this.arrows(); }); on(window, 'blur', () => { this.keys.clear(); for (const k in this.down) this.down[k as Btn] = false; this.arrows(); }); on(el, 'contextmenu', (e: Event) => e.preventDefault());
  }
  private press(k: Btn) { this.down[k] = true; this.tapped[k] = true; }
  private arrows() { if (this.sid >= 0) return; const h = (a: string, b: string) => this.keys.has(a) || this.keys.has(b), x = +h('ArrowRight', 'KeyD') - +h('ArrowLeft', 'KeyA'), y = +h('ArrowUp', 'KeyW') - +h('ArrowDown', 'KeyS'), l = Math.hypot(x, y) || 1; this.stick.x = x / l; this.stick.y = y / l; }
  /** A tap shorter than a frame still counts: true for the button this step. */
  take(b: Btn) { const t = this.tapped[b]; this.tapped[b] = false; return t || this.down[b]; }
  private set(k: string, v: string, f: (e: HTMLElement, v: string) => void) { if (this.cache.get(k) === v) return; this.cache.set(k, v); f(this.$[k], v); }
  private w(k: string, v: number) { this.set(k, (Math.max(0, v) / 100).toFixed(3), (e, x) => { e.style.transform = `scaleX(${x})`; }); }
  /** Which of the four directions would throw him now, and how surely. */
  static best(m: Man, o: Man, late: number): { d: V2; s: number } { let s = -9, d: V2 = { x: 1, y: 0 }; for (const q of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) { const v = throwScore(m, o, q, late); if (v > s) { s = v; d = q; } } return { d, s }; }
  draw(f: Fight, dt: number) {
    const [a, b] = f.m; this.w('mev', a.vit); this.w('himv', b.vit * 100 / b.vit0); this.w('meg', a.guard); this.w('himg', b.guard); this.w('meb', a.breath); this.w('himb', b.breath); this.set('clock', String(Math.max(0, Math.ceil(f.clock))), (e, v) => { e.textContent = v; e.classList.toggle('late', +v <= 15); }); this.w('heat', a.fire > 0 ? a.fire / 7 * 100 : a.heat);
    this.el.classList.toggle('fire', a.fire > 0); this.el.classList.toggle('spent', a.breath < 22); const wounds = (m: Man) => `${m.eye.L > 0.55 ? 'Œil gauche ' : ''}${m.eye.R > 0.55 ? 'Œil droit ' : ''}${m.ribs > 0.4 ? 'Côtes ' : ''}${m.leg > 0.35 ? 'Jambe' : ''}`.trim().replace(/ (?=[ŒCJ])/g, ' · '); for (const [k, m] of [['mew', a], ['himw', b]] as const) this.set(k, wounds(m), (e, v) => { e.textContent = v; });
    this.set('blind', `${(a.eye.L > 0.55 ? 1 : 0)}${(a.eye.R > 0.55 ? 1 : 0)}`, (e, v) => { e.className = `lp-blind b${v}`; }); this.set('edge', (Math.max(0, 1 - a.vit / 38) * 0.85).toFixed(1), (e, v) => { e.style.opacity = v; });
    const mode = f.phase === 'clinch' || f.phase === 'teeter' ? 'clinch' : 'stand'; if (mode !== this.mode) { this.mode = mode; const M = mode === 'clinch' ? CLINCH : STAND; this.el.querySelectorAll<HTMLElement>('[data-b]').forEach(e => { const [i, t] = M[e.dataset.b as Btn]; e.firstElementChild!.innerHTML = svg(i); e.lastElementChild!.textContent = t; e.classList.remove('flip'); void e.offsetWidth; e.classList.add('flip'); }); this.el.classList.toggle('clinch', mode === 'clinch'); }
    const dial = f.phase === 'clinch'; this.set('dial', dial ? '1' : '0', (e, v) => { e.toggleAttribute('hidden', v !== '1'); });
    if (dial) {
      // on the dial, right is his back: push the stick there, the throw goes there
      this.$.dot.setAttribute('transform', `translate(${(-b.bal.x * 49).toFixed(1)} ${(-b.bal.y * 49).toFixed(1)})`);
      const q = Hud.best(a, b, f.late), show = this.hints() > 0 && q.s >= 0.55, ang = Math.atan2(q.d.x, q.d.y) * 57.3; this.set('wedge', show ? `${ang.toFixed(0)}` : '-', (e, v) => { e.style.display = v === '-' ? 'none' : ''; e.setAttribute('transform', `rotate(${v === '-' ? 0 : v})`); }); this.el.classList.toggle('now', q.s >= 0.55 && !a.grip); this.set('dot', Math.hypot(b.bal.x, b.bal.y) > 0.62 ? 'hot' : '', (e, v) => { e.setAttribute('class', v); });
    } else this.el.classList.toggle('now', f.phase === 'stand' && (b.act === 'gasp' || b.act === 'groggy') && f.dist < 1.6);
    if (this.sayT > 0) { this.sayT -= dt; if (this.sayT <= 0) this.$.say.hidden = true; }
  }
  call(t: string, s = 1.4) { const e = this.$.say; e.textContent = t; e.hidden = false; e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); this.sayT = s; const b = e.getBoundingClientRect().bottom; if (t) for (const w of document.querySelectorAll<HTMLElement>('.mg-word')) if (w.offsetTop < b + 10) w.style.top = `${Math.round(b + w.offsetHeight * 0.6)}px`; }
  /** What the throw's name is, across the picture. */
  big(t: string, sub: string) { const e = this.$.big; e.firstElementChild!.textContent = t; e.lastElementChild!.textContent = sub; e.hidden = false; this.el.classList.add('fell'); }
  title(t: string, sub: string) { const e = this.$.title; e.firstElementChild!.textContent = t; e.lastElementChild!.textContent = sub; e.hidden = false; e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); setTimeout(() => { e.hidden = true; }, 2600); }
  /** A great arrow: the way to throw your weight. x to the right, y up; (0, 0) takes it away. */
  arrow(x: number, y: number, who = '') { const e = this.$.arrow; const on = Math.hypot(x, y) > 0.2; e.toggleAttribute('hidden', !on); if (on) { e.style.setProperty('--a', `${(-Math.atan2(y, x) * 57.3).toFixed(0)}deg`); e.setAttribute('class', `lp-arrow ${who}`); } }
  /** The bàkk's drum: `n` marks that come to the middle on the beat; the whole screen is the drum. */
  beats(n: number, tap?: (t: number) => void) { const e = this.$.beats; e.hidden = !n; if (!n) return; e.innerHTML = `<div class="lp-drum"><i></i><i></i><i></i><b></b></div><p>${Array.from({ length: n }, () => '<s></s>').join('')}</p>`; e.onpointerdown = ev => { ev.preventDefault(); const d = e.querySelector('b')!; d.classList.remove('hit'); void (d as HTMLElement).offsetWidth; d.classList.add('hit'); tap?.(0); }; }
  beatAt(b: number) { const e = this.$.beats, r = e.querySelectorAll<HTMLElement>('.lp-drum i'); r.forEach((o, i) => { const u = (i + 1 - (b % 1)) / 3; o.style.transform = `scale(${(1 + u * 2.6).toFixed(3)})`; o.style.opacity = (1 - u * 0.8).toFixed(2); }); }
  beatHit(i: number, q: 0 | 1 | 2) { this.$.beats.querySelectorAll('p s')[i]?.setAttribute('class', `q${q}`); }
  tip(t: string | null) { this.$.tip.hidden = !t; if (t && this.$.tip.textContent !== t) this.$.tip.textContent = t; }
  charm(id: keyof typeof CHARM_ICON | null) { const e = this.$.charm; e.hidden = !id; if (id) e.innerHTML = `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round">${CHARM_ICON[id]}</svg><small>Gris-gris</small>`; }
  show(on: boolean) { this.el.classList.toggle('off', !on); if (!on) { this.stick.x = this.stick.y = 0; for (const k in this.down) this.down[k as Btn] = this.tapped[k as Btn] = false; } }
  dispose() { for (const f of this.off) f(); this.el.remove(); }
}
