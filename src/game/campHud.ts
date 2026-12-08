import './campHud.css';

/**
 * Grand Camp's match graphics on the screen (src/game/grandCamp.ts drives them): the street scoreboard at the top (two slanted team blocks, the
 * score on black, the clock and the half between), the short event banner under it (« PETIT PONT ! »), the big « BUT ! » plate on a goal (the
 * scoring team above, the scorer's tag below, the new score, « PASSER ▸▸ »), the end-of-match plate, and the small pitch at the bottom (a canvas).
 *
 * - Nothing here takes a touch except the goal card (a tap skips it), its pill and the scoreboard's ✕ (a solo match, when `onQuit` is given): the
 *   stick (bottom left) and the buttons (bottom right) are never covered; the minimap sits between them, above the build tag.
 * - `score()` and `minimap()` may be called every frame: the scoreboard touches the DOM only for what changed (`diffScore`), the minimap redraws
 *   at most ten times a second (`MINI_EVERY`).
 * - `prefers-reduced-motion`: no slams, no bursts, plain fades (campHud.css).
 * - The timing logic (`BannerQueue`, `diffScore`, `miniPoint`) is pure and tested (tests/campHud.test.ts).
 */

export type Tone = 'good' | 'bad' | 'neutral';
export interface ScoreView { teams: [string, string]; colors: [number, number]; score: [number, number]; clock: string; period: string; solo: boolean; net?: string }
export interface GoalView { team: string; color: number; scorer: string | null; line: string; own?: boolean; mine?: boolean }
export interface ResultView { title: string; line: string; win: boolean | null }
export interface MiniPlayer { x: number; z: number; team: 0 | 1; me: boolean; keeper: boolean }
export interface MiniView { players: readonly MiniPlayer[]; ball: { x: number; z: number }; hx: number; hz: number; flip: boolean }
export interface CampHudOpts {
  /** The scoreboard's ✕ (shown in a solo match only when given). */
  onQuit?: () => void;
  /** Which of the two teams is mine (the minimap's colours: mine drawn with a ring). Can be changed later with `setMyTeam`. */
  myTeam?: 0 | 1 | null;
  /** A clock in ms (tests); defaults to performance.now. */
  now?: () => number;
}

/** A banner stays this long (ms); a newer one replaces the one shown once it has been seen this long (ms). */
export const BANNER_MS = 1500, BANNER_MIN_MS = 400;
/** The goal card: in, held, out (ms), then removed by itself. */
export const GOAL_MS = 3400, GOAL_OUT_MS = 380;
/** The result plate (ms). */
export const RESULT_MS = 3200;
/** The minimap redraws at most this often (ms). */
export const MINI_EVERY = 100;

// ------------------------------------------------------------------ pure logic

export interface BannerItem { text: string; tone: Tone }
/**
 * The banner's queue: one shown, at most one waiting. A new banner shows at once when none is up or the one up has been seen BANNER_MIN_MS;
 * otherwise it waits (a newer one replaces the waiting one: newest wins). `step(now)` advances the clock and says whether what shows changed.
 */
export class BannerQueue {
  cur: BannerItem | null = null;
  at = 0;
  wait: BannerItem | null = null;
  constructor(readonly hold = BANNER_MS, readonly min = BANNER_MIN_MS) {}
  /** Returns true when the banner shown changed now. */
  push(item: BannerItem, now: number): boolean {
    if (!this.cur || now - this.at >= this.min) { this.cur = item; this.at = now; this.wait = null; return true; }
    this.wait = item;
    return false;
  }
  /** Returns true when the banner shown changed (a waiting one came up, or the one up went away). */
  step(now: number): boolean {
    if (!this.cur) return false;
    if (this.wait && now - this.at >= this.min) { this.cur = this.wait; this.wait = null; this.at = now; return true; }
    if (now - this.at >= this.hold) { this.cur = null; return true; }
    return false;
  }
  /** When `step` next has something to do (ms, Infinity: nothing). */
  nextAt(): number {
    if (!this.cur) return Infinity;
    return this.wait ? this.at + this.min : this.at + this.hold;
  }
  clear() { this.cur = null; this.wait = null; }
}

export interface ScoreDiff {
  /** The team blocks (names, colours), each score digit, the clock, the period, the net line, the solo ✕. */
  teams: boolean; s0: boolean; s1: boolean; clock: boolean; period: boolean; net: boolean; solo: boolean;
  /** Which team's score went UP (−1: none; a reset to 0–0 is not a goal). */
  scored: -1 | 0 | 1;
  any: boolean;
}
/** What changed between two scoreboards (prev null: everything). */
export function diffScore(prev: ScoreView | null, v: ScoreView): ScoreDiff {
  if (!prev) return { teams: true, s0: true, s1: true, clock: true, period: true, net: true, solo: true, scored: -1, any: true };
  const teams = prev.teams[0] !== v.teams[0] || prev.teams[1] !== v.teams[1] || prev.colors[0] !== v.colors[0] || prev.colors[1] !== v.colors[1];
  const s0 = prev.score[0] !== v.score[0], s1 = prev.score[1] !== v.score[1];
  const clock = prev.clock !== v.clock, period = prev.period !== v.period, net = (prev.net ?? '') !== (v.net ?? ''), solo = prev.solo !== v.solo;
  const scored: -1 | 0 | 1 = teams ? -1 : v.score[0] > prev.score[0] ? 0 : v.score[1] > prev.score[1] ? 1 : -1;
  return { teams, s0, s1, clock, period, net, solo, scored, any: teams || s0 || s1 || clock || period || net || solo };
}
/** A copy kept to diff against (the caller may reuse its object). */
const keep = (v: ScoreView): ScoreView => ({ teams: [v.teams[0], v.teams[1]], colors: [v.colors[0], v.colors[1]], score: [v.score[0], v.score[1]], clock: v.clock, period: v.period, solo: v.solo, net: v.net });

/**
 * The pitch (x along its length, ±hx; z across, ±hz) on the minimap (w × h px, `pad` px of margin): seen as the broadcast camera sees it from
 * the +z touchline — +x to the right, the far touchline (−z) at the top. `flip`: the camera on the −z touchline (everything turned half round).
 * A point off the pitch is held to the map's edge. Returns [px, py] in the same pixels.
 */
export function miniPoint(x: number, z: number, hx: number, hz: number, w: number, h: number, pad: number, flip: boolean): [number, number] {
  const s = flip ? -1 : 1;
  const u = clamp((s * x) / hx, -1.08, 1.08), v = clamp((s * z) / hz, -1.08, 1.08);
  return [w / 2 + u * (w / 2 - pad), h / 2 + v * (h / 2 - pad)];
}
/** Black or white letters on a team colour (its luminance). */
export function inkOn(color: number): '#111' | '#fff' {
  const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? '#111' : '#fff';
}
const hex = (c: number) => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ the HUD

/** The burst's shapes and colours (Senegal's green, yellow, red, and the street's white). */
const BURST = ['tri', 'sq', 'star', 'strip', 'dot', 'tri', 'strip', 'sq', 'star', 'strip', 'tri', 'dot', 'sq', 'strip', 'star', 'tri', 'strip', 'sq'] as const;
const BURST_COL = ['#1f9d55', '#f2c12e', '#d9322b', '#fff7e0'];

export class CampHud {
  readonly el: HTMLElement | null;
  private readonly now: () => number;
  private readonly onQuit?: () => void;
  private myTeam: 0 | 1 | null;
  private on = false;
  // the scoreboard
  private sb: HTMLElement | null = null;
  private last: ScoreView | null = null;
  // the banner
  private bq = new BannerQueue();
  private bannerEl: HTMLElement | null = null;
  /** The HUD's own timers, on the clock it is given (`now`): `tick()` runs those due (the match's time, not the wall's: a paused match pauses them). */
  private timers: { id: number; at: number; fn: () => void }[] = []; private timerId = 0;
  private after(fn: () => void, ms: number): number { const id = ++this.timerId; this.timers.push({ id, at: this.now() + ms, fn }); return id; }
  private cancel(id: number | null) { if (id !== null) this.timers = this.timers.filter(t => t.id !== id); }
  /** Every frame: the timers that are due. */
  tick() {
    if (!this.timers.length) return;
    const now = this.now(), due = this.timers.filter(t => t.at <= now);
    if (!due.length) return;
    this.timers = this.timers.filter(t => t.at > now);
    for (const t of due) t.fn();
  }
  private bannerTimer: number | null = null;
  // the goal card, the result plate
  private goalEl: HTMLElement | null = null;
  private goalTimers: number[] = [];
  private resultEl: HTMLElement | null = null;
  private resultTimer: number | null = null;
  // the minimap
  private miniWrap: HTMLElement | null = null;
  private mini: HTMLCanvasElement | null = null;
  private miniAt = -Infinity;
  private colors: [number, number] = [0xc8302a, 0xf2c12e];

  constructor(root: HTMLElement | null, opts: CampHudOpts = {}) {
    this.now = opts.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.onQuit = opts.onQuit;
    this.myTeam = opts.myTeam ?? null;
    if (!root || typeof document === 'undefined' || typeof document.createElement !== 'function') { this.el = null; return; }
    const el = document.createElement('div');
    el.className = 'chud';
    el.innerHTML =
      '<div class="chud-sb" role="status" aria-live="off">' +
        '<span class="chud-tm t0"><b></b></span><span class="chud-sc s0"><b>0</b></span>' +
        '<span class="chud-ck"><b class="chud-clock">0:00</b><small class="chud-per"></small></span>' +
        '<span class="chud-sc s1"><b>0</b></span><span class="chud-tm t1"><b></b></span>' +
        '<button type="button" class="chud-x" aria-label="Quitter le match">✕</button>' +
        '<small class="chud-net"></small>' +
      '</div>' +
      '<div class="chud-bn" aria-live="polite"></div>' +
      '<div class="chud-mini"><canvas width="132" height="92" aria-hidden="true"></canvas></div>';
    this.sb = el.querySelector('.chud-sb');
    this.bannerEl = el.querySelector('.chud-bn');
    this.miniWrap = el.querySelector('.chud-mini');
    this.mini = el.querySelector('canvas');
    const x = el.querySelector('.chud-x');
    if (x && typeof x.addEventListener === 'function') x.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); this.onQuit?.(); });
    root.appendChild(el);
    this.el = el;
  }

  /** Mine: the minimap's ring and colours. */
  setMyTeam(t: 0 | 1 | null) { this.myTeam = t; this.miniAt = -Infinity; }

  show(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.el?.classList.toggle('on', on);
    if (!on) { this.endGoal(); this.bq.clear(); this.drawBanner(); }
  }

  // ------------------------------------------------------------ the scoreboard
  score(v: ScoreView) {
    const d = diffScore(this.last, v);
    if (!d.any) return;
    this.last = keep(v);
    this.colors = [v.colors[0], v.colors[1]];
    const sb = this.sb; if (!sb) return;
    if (d.teams) {
      for (const i of [0, 1] as const) {
        const tm = sb.querySelector<HTMLElement>(`.chud-tm.t${i}`)!;
        tm.style.setProperty('--tc', hex(v.colors[i])); tm.style.setProperty('--ti', inkOn(v.colors[i]));
        tm.querySelector('b')!.textContent = v.teams[i];
      }
    }
    for (const i of [0, 1] as const) {
      if (!(i === 0 ? d.s0 : d.s1)) continue;
      const sc = sb.querySelector<HTMLElement>(`.chud-sc.s${i}`)!;
      sc.querySelector('b')!.textContent = String(v.score[i]);
      if (d.scored === i) { replay(sc, 'pop'); replay(sb.querySelector<HTMLElement>(`.chud-tm.t${i}`)!, 'pulse'); }
    }
    if (d.clock) sb.querySelector('.chud-clock')!.textContent = v.clock;
    if (d.period) sb.querySelector('.chud-per')!.textContent = v.period;
    if (d.net) { const n = sb.querySelector<HTMLElement>('.chud-net')!; n.textContent = v.net ?? ''; sb.classList.toggle('net', !!v.net); }
    if (d.solo) sb.classList.toggle('solo', v.solo && !!this.onQuit);
    sb.setAttribute('aria-label', `${v.teams[0]} ${v.score[0]} – ${v.score[1]} ${v.teams[1]} · ${v.clock} · ${v.period}`);
  }

  // ------------------------------------------------------------ the banner
  banner(text: string, tone: Tone = 'neutral') {
    if (this.bq.push({ text, tone }, this.now())) this.drawBanner();
    this.armBanner();
  }
  private armBanner() {
    if (this.bannerTimer) { this.cancel(this.bannerTimer); this.bannerTimer = null; }
    const at = this.bq.nextAt();
    if (at === Infinity) return;
    this.bannerTimer = this.after(() => {
      this.bannerTimer = null;
      if (this.bq.step(this.now())) this.drawBanner();
      this.armBanner();
    }, Math.max(0, at - this.now()) + 4);
  }
  private drawBanner() {
    const b = this.bannerEl; if (!b) return;
    const cur = this.bq.cur;
    if (!cur) { b.classList.remove('on'); return; }
    b.innerHTML = '';
    const box = document.createElement('div');
    box.className = `chud-bx ${cur.tone}`;
    const t = document.createElement('b'); t.textContent = cur.text.toUpperCase();
    box.appendChild(t);
    b.appendChild(box);
    b.classList.add('on');
  }

  // ------------------------------------------------------------ the goal card
  goal(v: GoalView, onSkip: () => void) {
    this.endGoal();
    if (!this.el) return;
    const g = document.createElement('div');
    g.className = 'chud-goal' + (v.own ? ' own' : '') + (v.mine ? ' mine' : '');
    g.setAttribute('role', 'alert');
    g.style.setProperty('--tc', hex(v.color)); g.style.setProperty('--ti', inkOn(v.color));
    const burst = BURST.map((s, i) => {
      const a = (i / BURST.length) * Math.PI * 2 + (i % 3) * 0.35, r = 120 + (i % 4) * 38;
      const dx = Math.round(Math.cos(a) * r * 1.5), dy = Math.round(Math.sin(a) * r * 0.75);
      return `<i class="chud-p ${s}" style="--dx:${dx}px;--dy:${dy}px;--r:${(i * 97) % 360}deg;--c:${BURST_COL[i % BURST_COL.length]};--d:${(i % 3) * 0.25}s"></i>`;
    }).join('');
    g.innerHTML =
      '<div class="chud-rays" aria-hidden="true"></div>' +
      `<div class="chud-burst" aria-hidden="true">${burst}</div>` +
      '<div class="chud-gin">' +
        '<span class="chud-gteam"></span>' +
        '<div class="chud-plate"><span class="chud-slab" aria-hidden="true"></span><b class="chud-but">BUT&nbsp;!</b><em class="chud-flav" aria-hidden="true">GOAAAL</em></div>' +
        '<span class="chud-tag"></span>' +
        '<span class="chud-row"><span class="chud-line"></span><button type="button" class="chud-skip">PASSER <span aria-hidden="true">▸▸</span></button></span>' +
      '</div>';
    g.querySelector('.chud-gteam')!.textContent = v.team.toUpperCase();
    const tag = g.querySelector<HTMLElement>('.chud-tag')!;
    const who = v.scorer ? v.scorer.toUpperCase() : '';
    tag.textContent = v.own ? (who ? `${who} · CONTRE SON CAMP` : 'CONTRE SON CAMP') : v.mine ? (who ? `${who} · C’EST TOI !` : 'C’EST TOI !') : who;
    if (!tag.textContent) tag.remove();
    g.querySelector('.chud-line')!.textContent = v.line;
    g.setAttribute('aria-label', `But ! ${v.team}${v.scorer ? `, ${v.scorer}` : ''}. ${v.line}`);
    let done = false;
    const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); if (done) return; done = true; this.leaveGoal(g); onSkip(); };
    if (typeof g.addEventListener === 'function') { g.addEventListener('pointerdown', skip); g.querySelector('.chud-skip')!.addEventListener('pointerdown', skip); }
    this.el.appendChild(g);
    this.goalEl = g;
    this.el.classList.add('goal');
    this.goalTimers.push(this.after(() => { done = true; this.leaveGoal(g); }, GOAL_MS - GOAL_OUT_MS));
  }
  private leaveGoal(g: HTMLElement) {
    if (g.classList.contains('out')) return;
    g.classList.add('out');
    this.el?.classList.remove('goal');
    this.goalTimers.push(this.after(() => { g.remove(); if (this.goalEl === g) this.goalEl = null; }, GOAL_OUT_MS));
  }
  /** Takes the goal card away now (a restart, the match left). */
  endGoal() {
    for (const t of this.goalTimers) this.cancel(t);
    this.goalTimers = [];
    this.goalEl?.remove(); this.goalEl = null;
    this.el?.classList.remove('goal');
  }
  get goalShown() { return !!this.goalEl && !this.goalEl.classList.contains('out'); }

  // ------------------------------------------------------------ the result
  result(v: ResultView) {
    if (this.resultTimer) this.cancel(this.resultTimer);
    this.resultEl?.remove();
    if (!this.el) return;
    this.endGoal();
    const r = document.createElement('div');
    r.className = 'chud-res ' + (v.win === true ? 'win' : v.win === false ? 'loss' : 'draw');
    r.setAttribute('role', 'alert');
    r.innerHTML = '<div class="chud-rays" aria-hidden="true"></div><div class="chud-rin"><span class="chud-rsub">FIN DU MATCH</span><div class="chud-plate"><span class="chud-slab" aria-hidden="true"></span><b class="chud-but"></b></div><span class="chud-line"></span></div>';
    r.querySelector('.chud-but')!.textContent = v.title.toUpperCase();
    r.querySelector('.chud-line')!.textContent = v.line;
    this.el.appendChild(r);
    this.resultEl = r;
    this.resultTimer = this.after(() => {
      r.classList.add('out');
      this.resultTimer = this.after(() => { r.remove(); if (this.resultEl === r) this.resultEl = null; this.resultTimer = null; }, GOAL_OUT_MS);
    }, RESULT_MS - GOAL_OUT_MS);
  }

  // ------------------------------------------------------------ the minimap
  /** The small pitch: redrawn at most every MINI_EVERY ms (call it every frame). Returns true when it drew. */
  minimap(v: MiniView, force = false): boolean {
    const c = this.mini; if (!c || !this.on) return false;
    const now = this.now();
    if (!force && now - this.miniAt < MINI_EVERY) return false;
    this.miniAt = now;
    const ctx = c.getContext('2d'); if (!ctx) return false;
    const dpr = typeof devicePixelRatio === 'number' ? Math.min(devicePixelRatio, 3) : 1;
    const W = c.clientWidth || 132, H = c.clientHeight || 92;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const PAD = 7, P = (x: number, z: number) => miniPoint(x, z, v.hx, v.hz, W, H, PAD, v.flip);
    // the pitch: lines in chalk
    const [x0, y0] = P(-v.hx * (v.flip ? -1 : 1), -v.hz * (v.flip ? -1 : 1)), [x1, y1] = P(v.hx * (v.flip ? -1 : 1), v.hz * (v.flip ? -1 : 1));
    ctx.fillStyle = 'rgba(20,24,18,.5)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, y0); ctx.lineTo((x0 + x1) / 2, y1); ctx.stroke();
    ctx.beginPath(); ctx.arc((x0 + x1) / 2, (y0 + y1) / 2, (y1 - y0) * 0.17, 0, Math.PI * 2); ctx.stroke();
    const boxW = (x1 - x0) * 0.14, boxH = (y1 - y0) * 0.5;
    ctx.strokeRect(x0 + 0.5, (y0 + y1) / 2 - boxH / 2, boxW, boxH);
    ctx.strokeRect(x1 - 0.5 - boxW, (y0 + y1) / 2 - boxH / 2, boxW, boxH);
    // the bodies: theirs first, mine over them, me last
    const mine = this.myTeam;
    const order = (p: MiniPlayer) => (p.me ? 2 : p.team === mine ? 1 : 0);
    for (let pass = 0; pass < 3; pass++) {
      for (const p of v.players) {
        if (order(p) !== pass) continue;
        const [px, py] = P(p.x, p.z), r = p.me ? 4.2 : 3;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = hex(this.colors[p.team]); ctx.fill();
        ctx.lineWidth = p.me ? 2 : 1; ctx.strokeStyle = p.me ? '#fff' : p.keeper ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.65)'; ctx.stroke();
      }
    }
    const [bx, by] = P(v.ball.x, v.ball.z);
    ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.stroke();
    return true;
  }
  /** Hides or shows the minimap alone (e.g. on a narrow portrait screen, or during a goal). */
  miniShown(on: boolean) { this.miniWrap?.classList.toggle('off', !on); }

  dispose() {
    this.endGoal();
    if (this.bannerTimer) this.cancel(this.bannerTimer);
    if (this.resultTimer) this.cancel(this.resultTimer);
    this.bannerTimer = this.resultTimer = null;
    this.el?.remove();
    this.sb = this.bannerEl = this.resultEl = this.miniWrap = null; this.mini = null;
  }
}

/** Restarts a CSS animation class on an element. */
function replay(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
