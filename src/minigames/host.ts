import { soundsFor } from './sounds';
import './host.css';
import type * as THREE from 'three';
import type { GameCtx, GameModule } from '../game/modules';
import type { Gesture } from '../activity/types';
import { registerInWorld, type InWorldPlayer } from '../activity/inWorld';
import { ENTRIES, GAMES, GAME_IDS, cowries, recordOf, shells, writeRecord } from './catalog';
import { Sfx } from './sfx';
import { Pace } from './pace';
import { Juice } from './juice';
import type { GameId, GameResult, StageGame, StageMaker } from './types';
import { clamp01 } from './stage';
import { phoneHooks } from '../ui/phoneHooks';
import { loadFolk } from './folk';

/**
 * The host of the mini games (docs/minigames/README.md): the one way in and out. It shows a game's poster, runs its stage in place of the city (the frame is
 * the stage's: `frame`, called first by src/main.ts), shows the result, keeps the record in the save, and gives the score back to whoever opened it — an activity
 * of the city (a stall, a garage, a fishing trip: through the shared gestures of src/activity, so what a job pays, costs and counts is unchanged) or the
 * playground's wall (`openWall`), where a game is played for its own sake.
 */
const STAGES: Partial<Record<GameId, (low: boolean) => Promise<StageMaker>>> = {
  peche: low => import('./peche/peche').then(async m => { soundsFor('peche', m.SOUNDS); await m.loadPeche(low); return m.peche; }),
  sandaga: low => import('./sandaga/sandaga').then(m => m.loadSandaga(low).then(() => m.sandaga)),
  garage: low => Promise.all([import('./garage/garage'), loadFolk(low)]).then(([m]) => { soundsFor('garage', m.SOUNDS); return m.garage; }),
};
for (const [id, e] of Object.entries(ENTRIES)) STAGES[id] = e.load;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const nb = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const posterUrl = (id: GameId) => `${import.meta.env.BASE_URL}assets/minigames/${id}.jpg`;

interface Session {
  id: GameId; stage: StageGame | null; phase: 'card' | 'load' | 'play' | 'result';
  /** The score given back once (0–1); null when it was left. */
  done: (score: number | null) => void; job: boolean; loading: boolean; wantStart: boolean;
}

class MiniGames implements GameModule {
  readonly name = 'minigames';
  private ctx: GameCtx | null = null;
  private el: HTMLElement | null = null; private ui: HTMLElement | null = null;
  private s: Session | null = null; private sfx: Sfx | null = null;
  readonly juice = new Juice(() => this.ui, () => this.sfx);
  private w = 0; private h = 0; private prev: ReturnType<GameCtx['mode']> = 'play';
  /** The private preview's ways to the moments of the city (src/main.ts): at the grill, on the beach, on the floor. Empty in the game. */
  ways: { label: string; go: () => void }[] = [];
  /** Games that own their ground (Camp, the bout…): what opens them from the wall. */
  readonly world: Partial<Record<GameId, () => void>> = {};

  init(ctx: GameCtx) {
    this.ctx = ctx;
    // the city's trades: their hands-on moment is a game of its own (a job's steps, pay and effects stay the runner's)
    const player = (kind: InWorldPlayer['kind']): InWorldPlayer => ({
      kind, accepts: g => !!stageOf(g) && !this.s, play: (g, _label, done) => { const id = stageOf(g)!; let live = true; this.open(id, { job: true, done: sc => { if (live) { live = false; done(sc ?? 0.12); } } }); return () => { if (live) { live = false; this.close(null); } }; },
      info: () => this.info(), finishNow: score => this.finishNow(score),
    });
    registerInWorld(player('stage'));
    phoneHooks.openGames = () => this.wall(true);
  }
  get open_() { return this.s !== null; }

  // ------------------------------------------------------------------ the way in
  /** Opens a game: its poster first. `job`: played for a job of the city (its score is what the job pays on). */
  open(id: GameId, o: { job?: boolean; done?: (score: number | null) => void } = {}): boolean {
    if (this.s || !this.ctx) return false;
    const make = STAGES[id]; if (!make) { this.wallAfter = false; this.world[id]?.(); return !!this.world[id]; }
    this.prev = this.ctx.mode(); this.ctx.setMode('busy');
    this.root(); this.s = { id, stage: null, phase: 'card', done: o.done ?? (() => {}), job: !!o.job, loading: true, wantStart: false };
    if (GAMES[id].quick) { this.veil(id); this.s.wantStart = true; } else this.poster(id);
    const s = this.s;
    void make(this.ctx.quality() !== 'high').then(m => {
      if (this.s !== s) return;
      s.loading = false; this.ui!.innerHTML = ''; this.sfx ??= new Sfx();
      s.stage = m({ ui: this.ui!, quality: this.ctx!.quality(), sfx: this.sfx, rnd: Math.random, end: r => this.result(r), played: recordOf(this.ctx!.state.data.counters, id).played, best: recordOf(this.ctx!.state.data.counters, id).best, juice: this.juice,
        memory: { get: k => this.ctx!.state.data.counters[`mg_${id}_${k}`] ?? 0, set: (k, v) => { this.ctx!.state.data.counters[`mg_${id}_${k}`] = v; this.ctx!.save(); } } });
      this.w = this.h = 0;
      if (s.wantStart) this.begin();
    });
    return true;
  }
  private root() {
    if (!this.el) {
      const el = this.el = document.createElement('div'); el.className = 'mg'; this.ui = document.createElement('div'); this.ui.className = 'mg-ui'; el.appendChild(this.ui); document.body.appendChild(el);
      el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mg]'); if (!b) return; if (b.dataset.mg === 'pick') this.picked(Number(b.dataset.n)); else this.act(b.dataset.mg!, b.dataset.id as GameId | undefined); });
      addEventListener('keydown', e => { if (!this.el || this.el.hidden) return; if (e.code === 'Escape') { e.stopPropagation(); if (this.picks) return this.picked(0); this.act(this.s?.phase === 'play' ? 'pause' : 'leave'); } else if ((e.code === 'Enter' || e.code === 'Space') && this.s?.phase === 'card') { e.preventDefault(); e.stopPropagation(); this.act('go'); } }, true);
    }
    this.el.hidden = false; document.documentElement.classList.add('mg-on');
  }
  private over(html: string, cls = '') { this.el!.querySelector('.mg-wall')?.remove(); const d = document.createElement('div'); d.className = `mg-wall ${cls}`; d.innerHTML = html; this.el!.appendChild(d); }
  private ink(id: GameId) { const g = GAMES[id]; this.el!.style.setProperty('--ink', g.ink); this.el!.style.setProperty('--paper', g.paper); }
  private poster(id: GameId) {
    const g = GAMES[id], r = recordOf(this.ctx!.state.data.counters, id); this.ink(id);
    this.over(`<section class="mg-paper" role="dialog" aria-label="${esc(g.title)}"><div class="mg-band"></div><div class="mg-pic" style="background-image:url('${posterUrl(id)}')"></div>
      <div class="mg-tx"><span class="mg-k">${esc(g.place)}</span><h2>${esc(g.title)}</h2><p class="mg-line">${esc(g.line)}</p>
      <ol class="mg-how">${g.how.map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ol>
      <div class="mg-best">${shells(r.shells)}<span>${r.played ? `Ton record : <b>${nb(r.best)}</b> ${g.unit}` : 'Trois cauris à gagner'}</span></div>
      <div class="mg-acts"><button type="button" class="mg-no" data-mg="leave">Retour</button><button type="button" class="mg-go" data-mg="go">Jouer</button></div></div></section>`);
  }
  /** A moment of the city opens at once: its place and one line, for as long as it loads. */
  private veil(id: GameId) { const g = GAMES[id]; this.ink(id); this.over(`<div class="mg-veil" role="status"><b>${esc(g.title)}</b><span>${esc(g.line)}</span></div>`, 'mg-on-veil'); }
  private act(a: string, id?: GameId) {
    const s = this.s; this.sfx ??= new Sfx(); this.sfx.wake();
    if (a === 'open' && id) { this.wall(false); this.open(id); if (this.s) this.wallAfter = true; return; }
    if (a === 'way') { this.wall(false); this.ways[Number(id)]?.go(); return; }
    if (a === 'leave') { if (s) this.close(null); else this.wall(false); return; }
    if (!s) return;
    if (a === 'go') { if (s.stage) this.begin(); else { s.wantStart = true; } }
    else if (a === 'pause') { if (s.phase !== 'play') return; this.paused = true; this.over(`<section class="mg-paper" style="grid-template-columns:1fr;width:min(360px,100%)"><div class="mg-band"></div><div class="mg-tx"><h2>Pause</h2><p class="mg-line">${s.job ? 'Si tu pars maintenant, tu ne touches presque rien.' : 'La partie en cours ne sera pas gardée.'}</p><div class="mg-acts"><button type="button" class="mg-no" data-mg="leave">Quitter</button><button type="button" class="mg-go" data-mg="resume">Reprendre</button></div></div></section>`); }
    else if (a === 'resume') { this.paused = false; this.el!.querySelector('.mg-wall')?.remove(); }
    else if (a === 'again') { const id2 = s.id; const wall = this.wallAfter; this.close(null, true); this.open(id2); this.wallAfter = wall; this.act('go'); }
    else if (a === 'done') this.close(this.last);
  }
  private paused = false; private last: number | null = null;
  private begin() {
    const s = this.s; if (!s?.stage || s.phase !== 'card') return;
    s.phase = 'play'; this.paused = false; this.el!.querySelector('.mg-wall')?.remove();
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mg-stop'; b.dataset.mg = 'pause'; b.setAttribute('aria-label', 'Pause'); b.textContent = '❚❚'; this.ui!.appendChild(b);
    this.sfx?.roll(); s.stage.start();
  }

  // ------------------------------------------------------------------ the way out
  private result(r: GameResult) {
    const s = this.s; if (!s || s.phase !== 'play') return;
    s.phase = 'result'; this.last = clamp01(r.score);
    const g = GAMES[s.id], n = cowries(r.score), beat = writeRecord(this.ctx!.state.data.counters, s.id, r.points, r.score); if (r.prize && !s.job) this.ctx!.state.addMoney(r.prize, r.prizeLabel ?? g.title); this.ctx!.save();
    this.ui!.querySelector('.mg-stop')?.remove(); this.sfx?.quiet(); this.sfx?.fanfare(n);
    if (g.quick) {                                                                          // the picture stays; a strip says how it went, and one walks on
      this.over(`<div class="mg-strip" role="dialog" aria-label="Résultat">${shells(n)}<div class="mg-strip-t"><b>${nb(r.points)} ${g.unit}${beat ? ' · record' : ''}</b><span>${esc(r.line)}</span></div>${s.job ? '' : '<button type="button" class="mg-no" data-mg="again">Encore</button>'}<button type="button" class="mg-go" data-mg="done">${s.job ? 'Prendre ma part' : 'Repartir'}</button></div>`, 'mg-on-strip'); return;
    }
    this.over(`<section class="mg-paper mg-res" role="dialog" aria-label="Résultat"><div class="mg-band"></div><div class="mg-pic" style="background-image:url('${posterUrl(s.id)}')"></div>
      <div class="mg-tx"><span class="mg-k">${esc(g.title)}</span>${shells(n)}<div class="mg-pts">${esc(r.head ?? nb(r.points))}${r.head ? '' : `<small>${g.unit}</small>`}</div>${beat ? '<span class="mg-new">Nouveau record</span>' : ''}<p class="mg-line">${esc(r.line)}</p>
      <ul class="mg-rows">${r.rows.map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('')}</ul>
      <div class="mg-acts" style="margin-top:auto">${s.job ? '' : r.again ? '<button type="button" class="mg-no" data-mg="done">Sortir</button>' : '<button type="button" class="mg-no" data-mg="again">Rejouer</button>'}${r.again && !s.job ? `<button type="button" class="mg-go" data-mg="again">${esc(r.again)}</button>` : `<button type="button" class="mg-go" data-mg="done">${s.job ? 'Toucher ma paie' : 'Continuer'}</button>`}</div></div></section>`);
  }
  /** Back to the city, exactly where the player stood (the city never moved). */
  private close(score: number | null, replay = false) {
    const s = this.s; if (!s) return;
    this.s = null; this.paused = false; this.last = null;
    this.sfx?.quiet(); this.juice.reset(); this.unpace(); s.stage?.dispose(); if (this.ui) this.ui.innerHTML = ''; this.el?.querySelector('.mg-wall')?.remove();
    if (this.el) this.el.hidden = true; document.documentElement.classList.remove('mg-on');
    this.ctx?.setMode(this.prev === 'menu' ? 'play' : this.prev);
    s.done(score);
    if (!s.job && !replay && this.wallAfter) this.wall(true);
  }

  /**
   * The same result for the games that own their ground (Camp, the bout…): their shells, their points against their record, what was won, and what to do next.
   * The record is kept here; `acts` are the buttons, the last one being the main one.
   */
  card(id: GameId, r: GameResult, acts: readonly { label: string; run: () => void }[]) {
    if (!this.ctx || this.s) return;
    const g = GAMES[id], n = cowries(r.score), beat = writeRecord(this.ctx.state.data.counters, id, r.points, r.score); this.ctx.save();
    this.ctx.setMode('busy'); this.root(); this.ink(id); this.sfx ??= new Sfx(); this.sfx.wake(); this.sfx.fanfare(n); this.picks = acts;
    this.over(`<section class="mg-paper mg-res" role="dialog" aria-label="Résultat"><div class="mg-band"></div><div class="mg-pic" style="background-image:url('${posterUrl(id)}')"></div>
      <div class="mg-tx"><span class="mg-k">${esc(g.title)}</span>${shells(n)}<div class="mg-pts">${esc(r.head ?? nb(r.points))}${r.head ? '' : `<small>${g.unit}</small>`}</div>${beat ? '<span class="mg-new">Nouveau record</span>' : ''}<p class="mg-line">${esc(r.line)}</p>
      <ul class="mg-rows">${r.rows.map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('')}</ul>
      <div class="mg-acts" style="margin-top:auto">${acts.map((a, i) => `<button type="button" class="${i === acts.length - 1 ? 'mg-go' : 'mg-no'}" data-mg="pick" data-n="${i}">${esc(a.label)}</button>`).join('')}</div></div></section>`);
  }
  private picks: readonly { label: string; run: () => void }[] | null = null;
  private picked(i: number) {
    const a = this.picks?.[i]; if (!a) return; this.picks = null;
    this.el?.querySelector('.mg-wall')?.remove(); if (this.el) this.el.hidden = true; document.documentElement.classList.remove('mg-on'); this.ctx?.setMode('play'); a.run();
  }

  // ------------------------------------------------------------------ the playground's wall
  private wallAfter = false;
  /** Every game of the city on one wall (the phone's « Jeux » app, and what a preview opens on). */
  wall(on: boolean) {
    if (!this.ctx) return;
    this.wallAfter = on;
    if (!on) { if (!this.s && this.el) { this.el.querySelector('.mg-wall')?.remove(); this.el.hidden = true; document.documentElement.classList.remove('mg-on'); this.ctx.setMode('play'); } return; }
    this.prev = 'play'; this.ctx.setMode('busy'); this.root(); this.el!.style.setProperty('--ink', '#b3321f'); this.el!.style.setProperty('--paper', '#f7e3b4');
    const c = this.ctx.state.data.counters, tile = (id: GameId) => { const g = GAMES[id], r = recordOf(c, id); return `<button type="button" class="mg-tile${g.big ? ' big' : ''}" data-mg="open" data-id="${id}" style="--c:${g.ink};background-image:url('${posterUrl(id)}')">${r.shells ? shells(r.shells) : ''}<b>${esc(g.title)}</b><small>${esc(g.place)}</small></button>`; };
    this.over(`<section class="mg-list" role="dialog" aria-label="Terrain de jeu"><div class="mg-band"></div><header><div><h2>Terrain de jeu</h2><p>Les jeux de Dakar, un lieu pour chacun.</p></div><button type="button" class="mg-no" data-mg="leave">La ville</button></header><div class="mg-grid">${GAME_IDS.filter(id => STAGES[id] || this.world[id]).map(tile).join('')}</div>${this.ways.length ? `<footer class="mg-ways"><span>Dans la ville</span>${this.ways.map((w, i) => `<button type="button" class="mg-no" data-mg="way" data-id="${i}">${esc(w.label)}</button>`).join('')}</footer>` : ''}</section>`);
  }

  // ------------------------------------------------------------------ the frame
  /** The stage's frame, instead of the city's (src/main.ts frameStep, first thing). False: nothing here, the city goes on. */
  frame(dt: number, r: THREE.WebGLRenderer, draw: boolean): boolean {
    const g = this.s?.stage; if (!g) return false;
    if (innerWidth !== this.w || innerHeight !== this.h) { this.w = innerWidth; this.h = innerHeight; g.layout(this.w, this.h); }
    if (!this.paused) g.update(this.juice.tick(Math.min(dt, 0.05)));
    if (draw) { this.pace(dt, r); r.toneMappingExposure = g.exposure; r.render(g.scene, g.camera); }
    return true;
  }
  // ------------------------------------------------------------------ smooth first (pace.ts): fewer points in a picture, never fewer pictures
  private keep = new Pace(); private pr0 = 0; private r: THREE.WebGLRenderer | null = null; private nth = 0;
  private pace(dt: number, r: THREE.WebGLRenderer) {
    if (!this.pr0) { this.r = r; this.pr0 = r.getPixelRatio(); this.keep = new Pace(); }
    if (this.keep.frame(dt)) r.setPixelRatio(Math.max(0.75, this.pr0 * this.keep.sharp));
    const e = this.keep.shadowEvery; r.shadowMap.autoUpdate = e === 1; if (e > 1 && this.nth++ % e === 0) r.shadowMap.needsUpdate = true;
  }
  private unpace() { if (this.r && this.pr0) { this.r.setPixelRatio(this.pr0); this.r.shadowMap.autoUpdate = true; } this.pr0 = 0; this.r = null; }
  private info() { return this.s ? { id: this.s.id, phase: this.s.phase, ...(this.s.stage?.info() ?? {}) } : null; }
  private finishNow(score: number) { const s = this.s; if (!s) return false; this.close(score); return true; }
  debug() {
    return { mg: {
      pick: (i: number) => this.picked(i), open: (id: GameId, job = false) => this.open(id, { job }), go: () => this.act('go'), info: () => this.info(), auto: () => this.s?.stage?.auto?.(), wall: () => this.wall(true), pixels: () => this.keep.sharp, end: (score: number) => this.finishNow(score),
      act: (a: string) => this.act(a), render: (r?: THREE.WebGLRenderer) => { void r; },
    } };
  }
}
/** The stage a trade's gesture is played on, if it has one. */
const stageOf = (g: Gesture): GameId | null => ('stage' in g && g.stage && STAGES[g.stage as GameId] ? g.stage as GameId : null);
export const miniGames = new MiniGames();
