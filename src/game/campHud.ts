import './campHud.css';
import { EMBLEM } from './campBrand';

/**
 * The match graphics on the screen (src/game/grandCamp.ts drives them), in the game's broadcast style (src/game/campCamPanel.css palette): a score
 * bug at the top (the mark, each team's three letters on its colour, the score, the clock and the half), a slim lower-third under it for the
 * moments (« Petit pont »), a goal band (the scoring team, BUT, the scorer, the new score, « Passer »), the full-time band, and the small pitch
 * at the bottom (a canvas).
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
export interface GoalView { team: string; color: number; scorer: string | null; line: string; own?: boolean; mine?: boolean;
  /** How it was scored (« Reprise de volée », « Frappe de 27 m »…): said with the scorer. */
  how?: string }
export interface ResultView { title: string; line: string; win: boolean | null;
  /** The match in a word, and its film (the goals, at most a handful shown). */
  headline?: string; story?: readonly string[] }
export interface MiniPlayer { x: number; z: number; team: 0 | 1; me: boolean; keeper: boolean }
export interface MiniView { players: readonly MiniPlayer[]; ball: { x: number; z: number }; hx: number; hz: number; flip: boolean }
/** Petit Camp's Style: each side's points, its DOFF meter (0…1), the share of its DOFF still burning (0: none), which side is mine. */
export interface StyleView { style: [number, number]; meter: [number, number]; burn: [number, number]; mine: 0 | 1 | null }
/** A Style moment: what was done, its points, the chain's multiplier, whose it is. */
export interface StylePop { text: string; pts: number; mult: number; mine: boolean; big?: boolean; cheer?: string }
export interface CampHudOpts {
  /** DOFF pressed (the meter's button). */
  onDoff?: () => void;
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

/** A team's three letters, as a broadcast's score bug shows them: the name's last word (« ASC Corniche » → COR, « Fann » → FAN). */
export function teamCode(name: string): string {
  const w = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().split(/\s+/).filter(Boolean);
  const last = (w[w.length - 1] ?? '').replace(/[^A-Za-z0-9]/g, '');
  return (last.length >= 3 ? last.slice(0, 3) : (w.join('').replace(/[^A-Za-z0-9]/g, '') || '???').slice(0, 3)).toUpperCase();
}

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
        `<span class="chud-mk" aria-hidden="true">${EMBLEM}</span>` +
        '<span class="chud-tm t0"><b></b></span><span class="chud-sc s0"><b>0</b></span><span class="chud-dash" aria-hidden="true"></span>' +
        '<span class="chud-sc s1"><b>0</b></span><span class="chud-tm t1"><b></b></span>' +
        '<span class="chud-ck"><b class="chud-clock">0:00</b><small class="chud-per"></small></span>' +
        '<button type="button" class="chud-x" aria-label="Pause"><i></i><i></i></button>' +
        '<small class="chud-net"></small>' +
      '</div>' +
      '<div class="chud-sty" aria-hidden="true"><b class="chud-sp p0">0</b><span class="chud-dm d0"><i></i></span><em>STYLE</em><span class="chud-dm d1"><i></i></span><b class="chud-sp p1">0</b></div>' +
      '<div class="chud-pk" role="status" aria-live="polite"></div>' +
      '<div class="chud-pop" aria-live="off"></div>' +
      '<div class="chud-hint" aria-hidden="true"></div>' +
      '<button type="button" class="chud-doff" aria-label="DOFF"><b>DOFF</b><small>prêt</small></button>' +
      '<div class="chud-burn" aria-hidden="true"></div>' +
      '<div class="chud-bn" aria-live="polite"></div>' +
      '<div class="chud-cap" aria-live="off"><i aria-hidden="true"></i><span></span></div>' +
      '<div class="chud-mini"><canvas width="132" height="92" aria-hidden="true"></canvas></div>';
    this.sb = el.querySelector('.chud-sb');
    this.bannerEl = el.querySelector('.chud-bn'); this.capEl = el.querySelector('.chud-cap');
    this.miniWrap = el.querySelector('.chud-mini');
    this.mini = el.querySelector('canvas');
    this.pk = el.querySelector('.chud-pk');
    this.sty = el.querySelector('.chud-sty'); this.popEl = el.querySelector('.chud-pop'); this.doffBtn = el.querySelector('.chud-doff'); this.burnEl = el.querySelector('.chud-burn');
    if (this.doffBtn && typeof this.doffBtn.addEventListener === 'function') this.doffBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); opts.onDoff?.(); });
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
        tm.querySelector('b')!.textContent = teamCode(v.teams[i]); tm.title = v.teams[i];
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
    if (d.solo) sb.classList.toggle('solo', !!this.onQuit);
    sb.setAttribute('aria-label', `${v.teams[0]} ${v.score[0]} – ${v.score[1]} ${v.teams[1]} · ${v.clock} · ${v.period}`);
  }

  // ------------------------------------------------------------ Grand Camp: the shootout's score
  private pk: HTMLElement | null = null; private pkKey = '';
  /** Under the score while penalties are taken: each side's kicks so far (scored, missed; the five to come as empty marks), whose turn (null: hidden). */
  pens(v: { teams: [string, string]; kicks: [boolean[], boolean[]]; turn: 0 | 1 | null } | null) {
    const el = this.el, pk = this.pk; if (!el || !pk) return;
    const key = v ? `${v.kicks[0].map(Number).join('')}|${v.kicks[1].map(Number).join('')}|${v.turn}|${v.teams.join('|')}` : '';
    if (key === this.pkKey) return;
    this.pkKey = key;
    el.classList.toggle('pens', !!v);
    if (!v) { pk.innerHTML = ''; return; }
    const n = Math.max(5, v.kicks[0].length, v.kicks[1].length);
    const row = (i: 0 | 1) => {
      const k = v.kicks[i], marks = Array.from({ length: n }, (_, j) => j < k.length ? `<i class="${k[j] ? 'ok' : 'no'}"></i>` : j === k.length && v.turn === i ? '<i class="nx"></i>' : '<i></i>').join('');
      const goals = k.filter(Boolean).length;
      return `<span class="chud-pr${v.turn === i ? ' up' : ''}" style="--tc:${hex(this.colors[i])}"><b>${teamCode(v.teams[i])}</b><span class="chud-pm">${marks}</span><em>${goals}</em></span>`;
    };
    pk.innerHTML = row(0) + row(1);
    pk.setAttribute('aria-label', `Tirs au but · ${v.teams[0]} ${v.kicks[0].filter(Boolean).length} – ${v.kicks[1].filter(Boolean).length} ${v.teams[1]}`);
  }

  // ------------------------------------------------------------ Petit Camp: Style, the chain, DOFF
  private sty: HTMLElement | null = null; private popEl: HTMLElement | null = null; private doffBtn: HTMLElement | null = null; private burnEl: HTMLElement | null = null;
  private styKey = '';
  /** The Style strip under the score (null: not a street match — hidden), the DOFF button when my meter is full, the glow while a DOFF burns. */
  style(v: StyleView | null) {
    const el = this.el; if (!el || !this.sty) return;
    const key = v ? `${v.style[0]}|${v.style[1]}|${Math.round(v.meter[0] * 50)}|${Math.round(v.meter[1] * 50)}|${Math.round(v.burn[0] * 40)}|${Math.round(v.burn[1] * 40)}|${v.mine}` : '';
    if (key === this.styKey) return;
    this.styKey = key;
    el.classList.toggle('street', !!v);
    if (!v) return;
    for (const i of [0, 1] as const) {
      const p = this.sty.querySelector<HTMLElement>(`.chud-sp.p${i}`)!, txt = v.style[i].toLocaleString('fr-FR');
      if (p.textContent !== txt) { p.textContent = txt; replay(p, 'pop'); }
      const d = this.sty.querySelector<HTMLElement>(`.chud-dm.d${i}`)!, burning = v.burn[i] > 0;
      d.style.setProperty('--m', `${Math.round((burning ? v.burn[i] : v.meter[i]) * 100)}%`); d.style.setProperty('--tc', hex(this.colors[i]));
      d.classList.toggle('full', !burning && v.meter[i] >= 1); d.classList.toggle('burn', burning);
    }
    const mine = v.mine, ready = mine !== null && v.meter[mine] >= 1 && v.burn[mine] <= 0;
    this.doffBtn?.classList.toggle('on', ready);
    const hot = mine !== null && v.burn[mine] > 0, theirs = mine !== null && v.burn[1 - mine] > 0;
    this.burnEl?.classList.toggle('on', hot); this.burnEl?.classList.toggle('theirs', !hot && theirs);
  }
  private hintEl: HTMLElement | null = null; private hintMode = 'off';
  /** How to do the moves, on screen: what GESTE gives with each direction of the stick now (`chain`: the bigger moves; `air`: the ball is up). */
  hint(mode: 'off' | 'base' | 'chain' | 'air', touch = false) {
    const h = this.hintEl ?? (this.hintEl = this.el?.querySelector<HTMLElement>('.chud-hint') ?? null);
    const key = mode + (touch ? ':t' : '');
    if (!h || key === this.hintMode) return;
    this.hintMode = key;
    h.className = `chud-hint${mode === 'off' ? '' : ' on'}${mode === 'chain' ? ' chain' : ''}`;
    if (mode === 'off') return;
    const M: Record<string, [string, string][]> = {
      base: [['↑', 'Petit pont'], ['↗', 'Faux-Lion'], ['→', 'La Vague'], ['↓', 'Reflux'], ['•', 'Jongle']],
      chain: [['↑', 'Baobab · Gorée'], ['↗', 'Sabar'], ['→', 'Mbalax']],
      air: [['↑', 'Baobab'], ['•', 'Jongle'], ['□', 'Volée']],
    };
    // (a finger on GESTE: a tap or a swipe, whatever the stick does)
    if (touch) { M.base = [['tape', 'Petit pont · Faux-Lion'], ['↑', 'Baobab · Gorée'], ['← →', 'La Vague'], ['↓', 'Reflux']]; M.chain = [['tape', 'Sabar'], ['↑', 'Baobab · Gorée'], ['← →', 'Mbalax'], ['↓', 'Reflux']]; M.air = [['tape', 'Jongle'], ['↑', 'Baobab'], ['□', 'Volée']]; }
    h.innerHTML = `<small>${mode === 'chain' ? 'Enchaîne' : touch ? 'Geste : glisse' : 'Geste'}</small>` + M[mode].map(([k, n]) => `<span><i>${k}</i>${n}</span>`).join('');
  }
  /** A Style moment: the move's name, its points and the chain. */
  pop(v: StylePop) {
    const box = this.popEl; if (!box) return;
    while (box.children.length >= 2) box.removeChild(box.firstChild!);                // (two at most: the court stays readable)
    const row = document.createElement('div');
    row.className = `chud-pp${v.mine ? '' : ' theirs'}${v.big ? ' big' : ''}${v.mult >= 3 ? ' hot' : ''}`;
    const t = document.createElement('b'); t.textContent = v.text.toUpperCase();
    row.appendChild(t);
    if (v.pts > 0) { const s = document.createElement('span'); s.textContent = `+${v.pts}`; row.appendChild(s); }
    if (v.mult > 1) { const m = document.createElement('i'); m.textContent = `×${v.mult}`; row.appendChild(m); }
    if (v.cheer) { const c = document.createElement('em'); c.textContent = v.cheer; row.appendChild(c); }
    box.appendChild(row);
    this.after(() => row.remove(), 1700);
  }

  // ------------------------------------------------------------ the commentator's line
  private capEl: HTMLElement | null = null; private capTimer: number | null = null;
  /** The commentator's words, a radio's ticker in the corner: one line at a time, read and gone (longer lines stay longer). */
  caption(text: string) {
    const c = this.capEl; if (!c) return;
    c.querySelector('span')!.textContent = text; c.classList.add('on');
    if (this.capTimer) this.cancel(this.capTimer);
    this.capTimer = this.after(() => { this.capTimer = null; c.classList.remove('on'); }, Math.min(7000, 2600 + text.length * 48));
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
    g.innerHTML =
      '<div class="chud-gin">' +
        '<span class="chud-hz" aria-hidden="true"><i></i></span>' +
        '<span class="chud-gteam"></span>' +
        '<b class="chud-but">But</b>' +
        '<span class="chud-tag"></span>' +
        '<span class="chud-row"><span class="chud-line"></span><button type="button" class="chud-skip">Passer</button></span>' +
      '</div>';
    g.querySelector('.chud-gteam')!.textContent = v.team;
    const tag = g.querySelector<HTMLElement>('.chud-tag')!;
    const who = v.scorer ?? '';
    tag.textContent = (v.own ? (who ? `${who} · contre son camp` : 'Contre son camp') : v.mine ? (who ? `${who} · c’est toi` : 'C’est toi') : who) + (v.how && !v.own ? ` · ${v.how}` : '');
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
    r.innerHTML = '<div class="chud-rin"><span class="chud-hz" aria-hidden="true"><i></i></span><span class="chud-rsub">Fin du match</span><b class="chud-but"></b><span class="chud-line"></span></div>';
    r.querySelector('.chud-but')!.textContent = v.title.replace(/\s*!$/, '');
    r.querySelector('.chud-line')!.textContent = v.line;
    if (v.headline) { const h = document.createElement('span'); h.className = 'chud-head'; h.textContent = v.headline; r.querySelector('.chud-rin')!.appendChild(h); }
    if (v.story?.length) { const f = document.createElement('span'); f.className = 'chud-film'; for (const l of v.story.slice(-5)) { const s = document.createElement('span'); s.textContent = l; f.appendChild(s); } r.querySelector('.chud-rin')!.appendChild(f); }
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
    ctx.fillStyle = 'rgba(29,90,52,.55)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = 'rgba(242,236,225,.5)'; ctx.lineWidth = 1;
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
    ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, Math.PI * 2); ctx.fillStyle = '#f2ece1'; ctx.fill();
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
