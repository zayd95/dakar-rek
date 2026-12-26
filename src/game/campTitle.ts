import { goFullscreen } from './campFullscreen';
import type { GameCtx, GameModule } from './modules';
import type { HubWorld } from '../world/types';
import type { HubId } from '../core/types';
import { hubLayout } from '../world/builder';
import { HUB_NAMES } from '../world/content';
import { PITCH_GRASS } from './football';
import type { CampView } from '../online/campClient';
import { CAMP_KEEPER_SID } from '../multiplayer/campMatch';
import { miniGames } from '../minigames/host';
import { grandCamp, SOLO_TEAMS } from './grandCamp';
import { campSurface } from '../multiplayer/campProtocol';
import { TEAM_COLORS } from '../ui/phone/apps/campText';
import { STADIUMS } from './campStadium';
import { ARCH_TEXT, ARCHETYPES, ATTR_LABEL, archAttr, rating } from './campArchetypes';
import { isArchetype, type Attr } from '../multiplayer/campEngine';
import { CAMP_FORMATS, FORMATS, isCampFormat, type CampFormat } from '../multiplayer/campFormats';
import { CAM_LABEL, CAM_PRESETS, loadCam, saveCam, type CampExperience } from './campCamera';
import { bindCamPanel, camPanelHtml } from './campCamPanel';
import { TACTICS, TACTIC_LABEL, TACTIC_LINE } from '../multiplayer/campTactics';
import { MARK_RULE, wordmark } from './campBrand';
/** A card's line: the footballer's two best attributes (they all add up to the same: what tells them apart is where). */
const SHORT: Record<keyof Attr, string> = { spd: 'Vitesse', acc: 'Accél.', agi: 'Agilité', str: 'Force', bal: 'Équilibre', ctl: 'Contrôle', pas: 'Passe', fin: 'Finition', def: 'Défense' };
/** The footballer's overall (the mean of the nine, as a card shows it). */
const overall = (a: Attr) => Math.round((Object.keys(SHORT) as (keyof Attr)[]).reduce((t, k) => t + rating(a[k]), 0) / 9);
const best2 = (a: Attr) => (Object.keys(SHORT) as (keyof Attr)[]).sort((x, y) => a[y] - a[x]).slice(0, 2).map(k => SHORT[k]).join(' · ');
import { loadFootballers } from './campFootballer';
import { campSession } from '../online/campSession';
import { phoneHooks } from '../ui/phoneHooks';
import { MOMENTS, MOMENT_LABEL } from '../minigames/showLight';
import { fcfaText as fcfa } from '../economy/format';
import './campTitle.css';
import './campPaper.css';

/**
 * The football game on its own (the standalone build: VITE_CAMP_STANDALONE=1): its start screen, as a modern football game has one — clean,
 * the game's own pitches filmed live behind it.
 *
 * - A splash — the name, « Appuie pour commencer » (the tap that also lets the sound start on a phone).
 * - Home: the two experiences, side by side — PETIT CAMP (street football in the districts: 3 c 3, 5 c 5) and GRAND CAMP (the Navétanes in the
 *   districts' stadiums: 7 c 7, 11 c 11). A format picked, the camera goes to its ground.
 * - The match's setup: the ground (the district's pitch, or its stadium), the system (Grand Camp), the level, the footballer, then JOUER.
 * - A match is the solo match of src/game/grandCamp.ts; its result (or « Quitter ») comes back here.
 *
 * Nothing of the city's interface shows while it is open. In the city it opens from any pitch, from the phone's « Jeux » and from « Mini jeux » (`visit`), and gives the
 * player back exactly where they stood (`leave`): Camp is a game of its own inside Dakar Rek (docs/minigames/README.md).
 */
export const STANDALONE: boolean = (() => { try { return import.meta.env?.VITE_CAMP_STANDALONE === '1'; } catch { return false; } })();

const PITCHES: readonly HubId[] = ['corniche', 'pikine', 'plateau', 'mermoz', 'almadies'];
const GROUND: Record<string, string> = { sand: 'Sable', concrete: 'Béton', turf: 'Synthétique' };
const LEVEL = ['Facile', 'Normal', 'Difficile'] as const;
const ASSIST = ['Assistée', 'Semi-assistée', 'Manuelle'] as const;
const LAST = 'dakarrek.camp.title';
const place = (hub: HubId) => (HUB_NAMES[hub] ?? hub).split(' · ')[0];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** iPhone's browser zooms on a pinch or a double tap whatever the viewport says: neither is a gesture of this game. */
let zoomOff = false;
function noZoom() {
  if (zoomOff || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  zoomOff = true;
  try { document.documentElement.style.touchAction = 'manipulation'; } catch { /* no style */ }
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if ((e as TouchEvent).touches.length > 1 && (e as TouchEvent & { scale?: number }).scale !== undefined && (e as TouchEvent & { scale?: number }).scale !== 1) e.preventDefault(); }, { passive: false });
}
type Screen = 'splash' | 'menu' | 'setup' | 'player' | 'settings' | 'controls' | 'camera' | 'moves';

/** The colours of the flag, as one thin rule (the only decoration). */
/**
 * The shots of the ground, as a cinematographer would take them before a match (pitch space for the 40 m street pitch — x along it, z across,
 * y up — scaled to the ground filmed: the camera's place, then the point it looks at), `u` 0 → 1 through the shot: wide along the touchline;
 * down among the players warming up; on the people on the far side; low behind a goal, up the pitch; a crane that rises to show it all.
 */
const SHOT_S = 6;
/** The order of the shots behind the menus: the players first (close, long lens, low), the ground now and then. */
const HERO = ['track', 'long', 'portrait', 'wide', 'shoulder', 'long', 'track', 'portrait'] as const;
const SHOTS: readonly ((u: number) => readonly number[])[] = [
  u => [-15 + 30 * u, 9.5, 24, -6 + 12 * u, 0.4, -1.5],
  u => [-7 + 9 * u, 1.5, 8.5, 3 + 9 * u, 1.1, -2],
  u => [-11 + 20 * u, 2.4, -6, -6 + 20 * u, 1.4, -19],
  u => [-23.5, 2.6 + 0.8 * u, -7 + 14 * u, 0, 0.9, 0],
  u => [4 - 4 * u, 3 + 14 * u, 31 - 6 * u, 0, 0.5 + 1.5 * (1 - u), -2],
];

class CampTitle implements GameModule {
  readonly name = 'campTitle';
  /** Open: the start screen is up (its camera, nothing of the city's interface). */
  open = false;
  private ctx!: GameCtx;
  private el: HTMLElement | null = null;
  private screen: Screen = 'splash';
  /** The pitch chosen, and whether the district it is in is the one loaded (JOUER waits for it). */
  private hub: HubId = 'corniche';
  private loading: HubId | null = null;
  private t = 0; private shot = -1;
  /** The black of a cut between two shots (its own element: the menu above it is redrawn at will). */
  private dip: HTMLElement | null = null;
  /** Back to the menu asked from a match: it opens as soon as the match has let go of the pitch. */
  private wanted = false;
  update() { if (this.wanted && !this.open && !grandCamp.busy) { this.wanted = false; this.show('menu'); } }

  init(ctx: GameCtx) {
    this.ctx = ctx;
    if (!STANDALONE) {
      if (typeof document === 'undefined') return;
      grandCamp.enter = () => this.visit(); miniGames.world.camp = () => { this.visit(); };
      grandCamp.prize = r => this.prize(r);
      return;
    }
    try { const h = localStorage.getItem(LAST) as HubId | null; if (h && PITCHES.includes(h)) this.hub = h; } catch { /* the Corniche */ }
    grandCamp.home = () => { this.wanted = true; };                     // (opened once the match has let go: `update`)
  }
  /** The district to open on (the last pitch played). */
  startHub(): HubId { return this.hub; }
  /** Where to stand at a pitch: beside it, on the touchline's side (the match takes it from there). */
  spot(hub: HubId) { const sp = hubLayout(hub).specials.find(s => s.kind === 'pitch'); return sp ? { x: sp.x - 6, z: sp.z, yaw: Math.PI / 2 } : undefined; }

  // ------------------------------------------------------------------ in the city
  /** The game saves while Camp is on (or the page is closed in the middle of a match): the save keeps the player in the street, never on the stadium's ground. */
  safePlace(ctx: GameCtx) {
    const w = ctx.world(); if (STANDALONE || !w || !this.from) return null;
    return this.from.hub === w.id ? { x: this.from.x, z: this.from.z, yaw: this.from.yaw } : this.spot(w.id) ?? null;
  }
  /** Where the player stood in the city when Camp opened: they come back there. */
  private from: { hub: HubId; x: number; z: number; yaw: number } | null = null;
  /** From the city into Camp: its start screen, on this district's pitch (or the last one played). */
  visit(): boolean {
    const w = this.ctx?.world(); if (STANDALONE || this.open || !w || grandCamp.busy || this.ctx.space() !== 'street' || campSession.playing?.()) return false;
    if (this.ctx.player.seated()) this.ctx.player.standUp(true);
    const p = this.ctx.player.pos; this.from = { hub: w.id, x: p.x, z: p.z, yaw: this.ctx.player.facing() };
    void loadFootballers(this.ctx.quality() === 'high');
    grandCamp.home = () => { this.wanted = true; };
    if (PITCHES.includes(w.id)) this.hub = w.id;
    this.show('menu'); if (this.hub !== w.id) { this.pick(this.hub); this.render(); }
    return this.open;
  }
  /** Back to the city, where the player was. */
  private leave() {
    const f = this.from; this.from = null; grandCamp.home = null; grandCamp.stopDemo(); this.demoAt = null; grandCamp.titleAmbience(null); grandCamp.leaveGround(); this.close();
    if (!f) return;
    if (this.ctx.world()?.id === f.hub) this.ctx.player.place(f.x, f.z, f.yaw); else this.ctx.travel(f.hub, f);
  }
  /** What a win is worth here: the neighbourhood's envelope, three times a day at most, more against a stronger side; a match is a good afternoon either way. */
  private prize(r: { won: boolean; draw: boolean; level: 0 | 1 | 2; grand: boolean; practice: boolean }): [string, string][] {
    const s = this.ctx.state, c = s.data.counters, day = this.ctx.day(); s.count('camp_matchs'); s.adjust({ social: 8, energie: -8, hygiene: -6 });
    if (r.won) s.count('camp_victoires');
    if (!r.won || r.practice) return [];
    if (c.camp_jour !== day) { c.camp_jour = day; c.camp_primes = 0; }
    if ((c.camp_primes ?? 0) >= 3) return [['Prime du quartier', 'déjà 3 aujourd’hui']];
    const pay = [1000, 2000, 4000][r.level] * (r.grand ? 1.5 : 1); c.camp_primes = (c.camp_primes ?? 0) + 1; s.addMoney(pay, 'Prime · Camp'); return [['Prime du quartier', `+${fcfa(pay)}`]];
  }

  hubLoaded(_ctx: GameCtx, hub: HubWorld) {
    if (!STANDALONE && !this.from) return;
    if (this.loading === hub.id) this.loading = null;
    if (this.open) { this.refilm(); grandCamp.titleAmbience(hub.id); this.render(); }
  }

  /** Opens the start screen (`splash`: the first time, the name and « Touche pour jouer »). */
  show(screen: Screen = 'menu') {
    if ((!STANDALONE && !this.from) || grandCamp.busy) return;
    this.open = true; this.screen = screen;
    document.documentElement.classList.add('ct-on');
    noZoom();
    this.ctx.setMode('busy');
    if (!this.el) {
      this.el = document.createElement('div'); this.el.className = 'ct'; this.el.addEventListener('click', e => this.click(e));
      bindCamPanel(this.el, { changed: (_e, redraw) => { grandCamp.camChanged(); if (redraw) this.render(); }, tab: exp => { this.camExp = exp; this.flash(); this.render(); } }); document.body.appendChild(this.el); addEventListener('keydown', e => this.key(e));
      this.dip = document.createElement('div'); this.dip.className = 'ct-dip'; this.dip.setAttribute('aria-hidden', 'true'); document.body.appendChild(this.dip);
    }
    this.el.hidden = false; if (this.dip) this.dip.hidden = false;
    this.refilm();
    if (screen !== 'splash') grandCamp.titleAmbience(this.ctx.world()?.id ?? this.hub);
    this.render();
  }
  private close() {
    this.open = false;
    document.documentElement.classList.remove('ct-on', 'ct-stadium');
    if (this.el) this.el.hidden = true;
    if (this.dip) this.dip.hidden = true;
    this.ctx.setMode('play');
  }

  // ------------------------------------------------------------------ the camera: a cinematographer's shots of the pitch, cut from one to the next
  camera(ctx: GameCtx, dt: number): boolean {
    if (!this.open) return false;
    // the camera screen: the match camera itself, with the settings being tuned (what will be seen in a match)
    if (this.screen === 'camera' && grandCamp.demoOn && grandCamp.camera(ctx, dt)) return true;
    // the ground of the format chosen: the district's pitch, or its stadium (Grand Camp) — the shots scaled to its size
    const v = this.venue ?? (this.venue = grandCamp.titleVenue(this.demoFormat()));
    if (!v) return false;
    document.documentElement.classList.toggle('ct-stadium', v.stadium);   // (the stadium's shots graded brighter: campTitle.css)
    this.t += Math.min(dt, 0.1);
    const n = Math.floor(this.t / SHOT_S), u = (this.t % SHOT_S) / SHOT_S, cut = n !== this.shot;
    if (cut) { this.shot = n; this.flash(); this.subject = -1; }
    const y = PITCH_GRASS, k = v.hx / 20, kh = Math.sqrt(k);
    // the footballers: a camera operator's shots of the demo match's players (long lens, low, over the shoulder), a crane between them
    const d = grandCamp.demoShot(), kind = HERO[n % HERO.length];
    let fov = 40, P: [number, number, number], L: [number, number, number];
    const sub = d && kind !== 'wide' ? this.follow(d.v, dt, cut) : null;
    if (sub && d) {
      const { x: sx, z: sz, dx, dz } = sub, px = -dz, pz = dx, ox = d.x, oz = d.z, hz = v.hz;
      if (kind === 'track') { fov = 24; P = [sx + dx * 7.5 + px * 2.6, 1.05, sz + dz * 7.5 + pz * 2.6]; L = [sx + dx * 0.6, 1.2, sz + dz * 0.6]; }
      else if (kind === 'long') { const side = sz > 0 ? -1 : 1; fov = 13; P = [sx - dx * 3, 1.7, side * (hz - 0.6)]; L = [sx, 1.1, sz]; }
      else if (kind === 'shoulder') { fov = 34; P = [sx - dx * 3.6 + px * 0.9, 1.75, sz - dz * 3.6 + pz * 0.9]; L = [sx + dx * 14, 1.0, sz + dz * 14]; }
      else { const r = 6.6 - 1.2 * u; fov = 22; P = [sx + dx * r - px * 1.4, 0.7, sz + dz * r - pz * 1.4]; L = [sx, 1.25, sz]; }
      // never inside someone: a body within a metre of the lens, the camera goes up over it (a crane's move, eased like the rest)
      if (d.v.players.some(q => q.sid !== this.subject && Math.hypot(q.x - P[0], q.z - P[2]) < 1.1)) P[1] = Math.max(P[1], 2.7);
      P = [ox + P[0], y + P[1], oz + P[2]]; L = [ox + L[0], y + L[1], oz + L[2]];
    } else {
      if (kind === 'wide' && v.stadium) {
        // a stadium's crane: rising along the near touchline, the whole pitch and its stands opening up
        fov = 36; P = [v.x - v.hx * 0.35 + v.hx * 0.7 * u, y + 7 + 9 * u, v.z + v.hz + 10 - 4 * u]; L = [v.x + v.hx * 0.1 * (u - 0.5), y + 0.5, v.z - v.hz * 0.15];
      } else {
        const sh = SHOTS[kind === 'wide' ? 4 : n % SHOTS.length](u);
        P = [v.x + sh[0] * k, y + sh[1] * kh, v.z + sh[2] * k]; L = [v.x + sh[3] * k, y + sh[4] * kh, v.z + sh[5] * k];
      }
    }
    // eased (a hand-held operator's smoothness), cut at once
    const e = cut || !this.camOk ? 1 : 1 - Math.exp(-dt * 4.5), C = this.cp, T = this.ct;
    for (let i = 0; i < 3; i++) { C[i] += (P[i] - C[i]) * e; T[i] += (L[i] - T[i]) * e; }
    this.camOk = true;
    // a body run into the lens: cut to the next shot (as a director would), never a picture from inside a shirt
    if (d && C[1] < PITCH_GRASS + 2.2 && d.v.players.some(q => Math.hypot(d.x + q.x - C[0], d.z + q.z - C[2]) < 0.9)) this.t = (n + 1) * SHOT_S;
    const cam = ctx.camera;
    if (Math.abs(cam.fov - fov) > 0.01 || cam.near > 0.2) { cam.fov = cut ? fov : cam.fov + (fov - cam.fov) * e; cam.near = Math.min(cam.near, 0.2); cam.updateProjectionMatrix(); }
    cam.position.set(C[0], C[1], C[2]);
    cam.lookAt(T[0], T[1], T[2]);
    // the composition: on the home screen the footballer stands in the left third (the experiences on the right), upright on a phone held up
    if (sub && (this.screen === 'menu' || this.screen === 'setup')) {
      const portrait = innerHeight > innerWidth, vf = cam.fov * Math.PI / 180;
      if (portrait) cam.rotateX(-vf * 0.2); else cam.rotateY(-Math.atan(Math.tan(vf / 2) * cam.aspect) * 0.36);
    }
    cam.updateMatrixWorld();
    if (d) this.liveLine(d.v);
    return true;
  }
  /** The demo match's lower third (broadcast style): the teams and the score, the clock. */
  private liveKey = '';
  private liveLine(v: CampView) {
    const T = SOLO_TEAMS[this.hub] ?? ['Rouge', 'Jaune'], m = Math.floor(v.clock / 60), key = `${v.score[0]}-${v.score[1]}-${m}`;
    if (key === this.liveKey || !this.el) return;
    const s = this.el.querySelector('.ct-live-s'); if (!s) return;
    this.liveKey = key;
    s.innerHTML = `<i style="background:${hex(TEAM_COLORS[0])}"></i>${esc(T[0])} <u>${v.score[0]}–${v.score[1]}</u> ${esc(T[1])}<i style="background:${hex(TEAM_COLORS[1])}"></i><em>${m}'</em>`;
  }
  /** The player filmed: the one on the ball (or nearest it) at the cut, then followed — his place and his way (eased: no shaking). */
  private subject = -1; private camOk = false; private cp = [0, 5, 0]; private ct = [0, 0, 0]; private sw = { x: 0, z: 0, dx: 1, dz: 0 };
  private follow(v: CampView, dt: number, cut: boolean): { x: number; z: number; dx: number; dz: number } | null {
    let p = v.players.find(q => q.sid === this.subject);
    if (!p) {
      const field = v.players.filter(q => q.sid < CAMP_KEEPER_SID && Math.abs(q.x) < (this.venue?.hx ?? 20) - 5);
      p = field.find(q => q.sid === v.own) ?? [...field].sort((a, b) => Math.hypot(a.x - v.ball.x, a.z - v.ball.z) - Math.hypot(b.x - v.ball.x, b.z - v.ball.z))[0];
      if (!p) return null;
      this.subject = p.sid; cut = true;
    }
    const sp = Math.hypot(p.vx, p.vz), dx = sp > 1 ? p.vx / sp : Math.sin(p.f), dz = sp > 1 ? p.vz / sp : Math.cos(p.f), w = this.sw;
    const k = cut ? 1 : 1 - Math.exp(-dt * 3), kd = cut ? 1 : 1 - Math.exp(-dt * 1.2);
    w.x += (p.x - w.x) * k; w.z += (p.z - w.z) * k; w.dx += (dx - w.dx) * kd; w.dz += (dz - w.dz) * kd;
    const n = Math.hypot(w.dx, w.dz) || 1; w.dx /= n; w.dz /= n;
    return w;
  }
  /** The ground filmed (recomputed when the format or the district changes). */
  private venue: { x: number; z: number; hx: number; hz: number; stadium: boolean } | null = null;
  private refilm() { this.venue = null; this.t = 0; this.shot = -1; this.camOk = false; }
  /** A cut: the picture comes back from black (a short dip), as between two shots on television. */
  private flash() {
    const d = this.dip; if (!d) return;
    d.classList.remove('go'); void d.offsetWidth; d.classList.add('go');
  }

  // ------------------------------------------------------------------ what the screen says
  private render() {
    const el = this.el; if (!el) return;
    el.dataset.screen = this.screen; el.dataset.hub = this.hub;
    const P = grandCamp.soloPrefs(), F = FORMATS[P.format], grand = F.experience === 'grand';
    el.dataset.exp = this.screen === 'camera' ? this.camExp : F.experience;
    this.syncDemo();
    if (this.screen === 'splash') {
      el.innerHTML = `<div class="ct-veil"></div><div class="ct-bars-lb" aria-hidden="true"></div>${this.brand(true)}<button type="button" class="ct-start" data-act="start">Appuie pour commencer</button>`;
      return;
    }
    const hub = this.hub, teams = SOLO_TEAMS[hub] ?? ['Rouge', 'Jaune'];
    const here = this.ctx.world()?.id === hub && !this.loading;
    const back = (to: Screen) => `<button type="button" class="ct-back" data-act="${to}" aria-label="Retour">‹</button>`;
    const head = (to: Screen, kick: string, title: string) => `<header class="ct-head">${back(to)}<div><span class="ct-kick">${MARK_RULE}${kick}</span><h2>${title}</h2></div></header>`;
    const step = (act: string, label: string, value: string, sub = '') => `<div class="ct-step"><span class="ct-step-l">${label}</span>
      <button type="button" class="ct-arr" data-act="${act}:-1" aria-label="${label} précédent">‹</button><span class="ct-step-v"><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</span><button type="button" class="ct-arr" data-act="${act}:1" aria-label="${label} suivant">›</button></div>`;
    const venue = grand ? STADIUMS[hub].name : `Terrain de ${place(hub)}`, ground = grand ? (STADIUMS[hub].surface === 'sand' ? 'Sable' : 'Gazon') : GROUND[campSurface(hub)];
    let body = '', aside = '';
    if (this.screen === 'menu') {
      // two games, side by side and equal: nothing is chosen for the player — each card says what it is, each format is a way in
      const card = (exp: 'petit' | 'grand', name: string, kicker: string, line: string, fmts: CampFormat[]) => `
        <div class="ct-exp ct-exp-${exp}">
          <span class="ct-exp-k">${MARK_RULE}${kicker}${F.experience === exp ? '<em class="ct-exp-last">Dernier joué</em>' : ''}</span><span class="ct-exp-n">${name}</span>
          <span class="ct-exp-d">${line}</span>
          <div class="ct-exp-f">${fmts.map(id => `<button type="button" class="ct-fmt" data-act="go-fmt:${id}" aria-label="${name} · ${FORMATS[id].label.replace(' c ', ' contre ')}"><b>${FORMATS[id].label.replace(' c ', '<i>c</i>')}</b><span class="ct-fmt-go" aria-hidden="true">›</span></button>`).join('')}</div>
        </div>`;
      body = `<div class="ct-home">
        <h2 class="ct-home-q">Choisis ton jeu</h2>
        <div class="ct-home-c">
          ${card('petit', 'Petit Camp', 'Foot de rue', 'Petits buts · sans gardien · gestes, Style, DOFF', ['petit3', 'petit5'])}
          <span class="ct-or" aria-hidden="true">ou</span>
          ${card('grand', 'Grand Camp', 'Navétanes', 'Stade · gardiens · tactique et systèmes', ['grand7', 'grand11'])}
        </div>
      </div>`;
    } else if (this.screen === 'setup') {
      const forms = F.formations, form = forms.includes(P.formation) ? P.formation : forms[0];
      const A = ARCH_TEXT[P.arch], cam = loadCam(F.experience);
      body = `${head('menu', grand ? 'Grand Camp' : 'Petit Camp', 'Avant-match')}
        <div class="ct-sheet">
          ${step('fmt', 'Format', esc(F.label))}
          ${step('venue', grand ? 'Stade' : 'Terrain', esc(venue), `${esc(place(hub))} · ${esc(ground)}`)}
          ${forms.length ? step('form', 'Système', esc(form)) : ''}
          ${grand ? step('tac', 'Style', esc(TACTIC_LABEL[P.tactic]), esc(TACTIC_LINE[P.tactic])).replace('class="ct-step"', 'class="ct-step ct-step-tac"') : ''}
          ${grand ? '' : step('mode', 'Match', P.mode === 'timed' ? 'Chronométré · 4 min' : P.mode === 'practice' ? 'Entraînement libre' : 'Premier à 5')}
          ${grand ? '' : step('rules', 'Bords', P.walls ? 'Rebonds' : 'Lignes', P.walls ? 'Le ballon revient' : 'Touches et corners')}
          ${step('level', 'Difficulté', LEVEL[P.level])}
          ${step('moment', 'Moment', MOMENT_LABEL[grandCamp.hourOfPlay()])}
          ${step('cam', 'Caméra', CAM_LABEL[cam.preset])}
          <button type="button" class="ct-step ct-row-btn" data-act="player"><span class="ct-step-l">Joueur</span><span class="ct-step-v"><b>${esc(A.name)}</b><small>${esc(best2(archAttr(P.arch)))}</small></span><span class="ct-chev">›</span></button>
        </div>
        <button type="button" class="ct-play" data-act="go"${here ? '' : ' disabled'}>${here ? 'Jouer' : `Chargement · ${esc(place(hub))}`}</button>`;
      aside = `<div class="ct-venue"><small>${grand ? 'Stade' : 'Terrain'} · ${esc(F.label)}</small><b>${esc(venue)}</b><span>${esc(place(hub))} · ${esc(ground)}</span><em class="ct-venue-t"><i style="background:${hex(TEAM_COLORS[0])}"></i>${esc(teams[0])}<u>contre</u>${esc(teams[1])}<i style="background:${hex(TEAM_COLORS[1])}"></i></em></div>`;
    } else if (this.screen === 'player') {
      const a = P.arch, A = archAttr(a), T = ARCH_TEXT[a];
      body = `${head('setup', 'Avant-match', 'Ton joueur')}
        <div class="ct-arch">${ARCHETYPES.map(k => `<button type="button" class="ct-archc${k === a ? ' on' : ''}" data-act="arch:${k}" aria-pressed="${k === a}"><b>${esc(ARCH_TEXT[k].short)}</b><small>${esc(best2(archAttr(k)))}</small></button>`).join('')}</div>
        <div class="ct-card"><div class="ct-card-h"><b class="ct-card-t">${esc(T.name)}</b><span class="ct-ovr"><u>${overall(A)}</u><small>Note</small></span></div>
          <div class="ct-bars">${ATTR_LABEL.map(([k, l]) => { const r = rating(A[k]); return `<span class="ct-bar${r >= 85 ? ' hi' : r < 60 ? ' lo' : ''}"><i>${esc(l)}</i><u>${r}</u><em style="--v:${r}%"></em></span>`; }).join('')}</div>
          <p><span class="ct-plus">${esc(T.plus)}</span><span class="ct-minus">${esc(T.minus)}</span></p></div>
        <button type="button" class="ct-play" data-act="setup">Valider</button>`;
    } else if (this.screen === 'camera') {
      body = `${head(this.camBack, 'Réglages', 'Caméra')}<div class="ct-camp">${camPanelHtml(this.camExp, true)}</div>`;
    } else if (this.screen === 'settings') {
      const seg = (act: string, opts: readonly string[], on: number) => `<div class="ct-seg">${opts.map((o, i) => `<button type="button" class="${i === on ? 'on' : ''}" data-act="${act}:${i}">${o}</button>`).join('')}</div>`;
      body = `${head('menu', 'Options', 'Réglages')}
        <div class="ct-sheet">
          <div class="ct-step ct-seg-row"><span class="ct-step-l">Guide de passe</span>${seg('guide', ['Non', 'Oui'], P.guide ? 1 : 0)}</div>
          <div class="ct-step ct-seg-row"><span class="ct-step-l">Aide à la passe</span>${seg('assist', ASSIST, P.assist)}</div>
          <button type="button" class="ct-step ct-row-btn" data-act="camera"><span class="ct-step-l">Caméra</span><span class="ct-step-v"><b>${CAM_LABEL[loadCam('petit').preset]} · ${CAM_LABEL[loadCam('grand').preset]}</b><small>Petit Camp · Grand Camp</small></span><span class="ct-chev">›</span></button>
          <button type="button" class="ct-step ct-row-btn" data-act="controls"><span class="ct-step-l">Commandes</span><span class="ct-step-v"><b>Manette · Tactile · Clavier</b></span><span class="ct-chev">›</span></button>
        </div>`;
    } else if (this.screen === 'moves') {
      // Petit Camp's moves: GESTE and the stick (as the body faces), a move chained on another is its bigger sister
      const mv = (k: string, a: string, b: string) => `<tr><td><span class="ct-key ct-key-w">${k}</span></td><td>${a}</td><td>${b}</td></tr>`;
      body = `${head('menu', 'Petit Camp', 'Gestes')}
        <table class="ct-keys ct-moves"><tr><th>Geste +</th><th>Le geste</th><th>Enchaîné</th></tr>
          ${mv('↑', 'Petit pont <small>entre ses jambes</small>', 'Baobab <small>par-dessus lui</small> · Gorée <small>l’arc-en-ciel</small>')}
          ${mv('↗', 'Faux-Lion <small>la feinte de corps</small>', 'Sabar <small>l’élastique</small>')}
          ${mv('→', 'La Vague <small>la semelle</small>', 'Mbalax <small>la roulette : esquive un tacle</small>')}
          ${mv('↓', 'Reflux <small>le râteau</small>', 'Reflux')}
          ${mv('•', 'Jongle <small>à l’arrêt</small>', 'puis □ : volée')}
          ${mv('□', 'Tenu à fond : Frappe <small>renverse celui qui la contre</small>', '')}
        </table>
        <p class="ct-note"><b>Style</b> — chaque geste réussi rapporte ; enchaînés sans perdre le ballon, ils se multiplient (×2 … ×5). Le même geste répété vaut moitié moins.<br><b>DOFF</b> — la jauge pleine et le ballon à ton équipe : le bouton <span class="ct-key ct-key-w">DOFF</span>. Huit secondes de folie : gestes plus forts, frappes plus dures, Style doublé. Perds le ballon et c’est fini.</p>`;
    } else {
      const row = (k: string, cls: string, a: string, b: string) => `<tr><td><span class="ct-key ${cls}">${k}</span></td><td>${a}</td><td>${b}</td></tr>`;
      body = `${head('settings', 'Manette', 'Commandes')}
        <table class="ct-keys"><tr><th></th><th>Avec le ballon</th><th>Sans le ballon</th></tr>
          ${row('✕', 'x', 'Passe', 'Tenu : cadrer')}
          ${row('□', 'sq', 'Tir', 'Tacle')}
          ${row('△', 'tr', 'Profondeur', 'Tenu : gardien')}
          ${row('○', 'ci', 'Lob · centre', 'Tacle glissé')}
          <tr><td><span class="ct-key ct-key-w">R2</span></td><td>Sprint</td><td>Sprint</td></tr>
          <tr><td><span class="ct-key ct-key-w">R1</span></td><td>Geste</td><td>—</td></tr>
          <tr><td><span class="ct-key ct-key-w">L1</span></td><td>—</td><td>Changer</td></tr>
        </table>`;
    }
    const nav = this.screen === 'menu' ? `<nav class="ct-nav">${this.from ? `<button type="button" class="ct-link ct-city" data-act="leave">‹ La ville</button>${campSession.enabled ? '<button type="button" class="ct-link" data-act="friends">Entre amis</button>' : ''}` : ''}<button type="button" class="ct-link" data-act="camera">Caméra</button><button type="button" class="ct-link" data-act="settings">Réglages</button><button type="button" class="ct-link" data-act="controls">Commandes</button><button type="button" class="ct-link" data-act="moves">Gestes</button></nav>` : '';
    const travel = this.loading ? `<div class="ct-travel"><small>Direction</small><b>${esc(place(this.loading))}</b><span class="ct-load" aria-hidden="true"></span></div>` : '';
    const live = this.screen === 'menu' ? `<div class="ct-live"><span class="ct-live-dot"></span><small>En direct</small><b class="ct-live-v">${esc(venue)}</b><span class="ct-live-s"></span></div>` : '';
    el.innerHTML = `<div class="ct-veil"></div><div class="ct-bars-lb" aria-hidden="true"></div>${this.brand(false)}${nav}${aside}${live}<div class="ct-panel">${body}</div>${travel}`;
    this.liveKey = '';
  }
  /** The name: clean bold capitals, the flag's colours as one thin rule. */
  private brand(big: boolean) {
    return `<div class="ct-brand${big ? ' big' : ''}">${wordmark(big)}</div>`;
  }

  // ------------------------------------------------------------------ the match behind: the real engine, the AI on both sides
  /** The camera screen's experience (its tab) and where its back arrow goes. */
  private camExp: CampExperience = 'petit'; private camBack: Screen = 'menu';
  /** The format the demo plays: the one chosen, or (the camera screen on the other experience's tab) that experience's flagship. */
  private demoFormat(): CampFormat {
    const f = grandCamp.soloPrefs().format;
    if (this.screen !== 'camera' || FORMATS[f].experience === this.camExp) return f;
    return this.camExp === 'grand' ? 'grand11' : 'petit5';
  }
  private syncDemo() {
    if (!this.open || this.loading || this.ctx.world()?.id !== this.hub) return;
    const f = this.demoFormat();
    if (f !== this.demoAt) { this.demoAt = f; this.refilm(); }
    grandCamp.startDemo(f);
  }
  private demoAt: CampFormat | null = null;

  // ------------------------------------------------------------------ what the player picks
  private click(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b || (b as HTMLButtonElement).disabled) return;
    const [act, v] = (b.dataset.act ?? '').split(':');
    const P = grandCamp.soloPrefs(), d = +v || 0, cyc = <T>(L: readonly T[], x: T) => L[(L.indexOf(x) + d + L.length) % L.length];
    switch (act) {
      case 'start': goFullscreen(); this.screen = 'menu'; grandCamp.titleAmbience(this.ctx.world()?.id ?? this.hub); break;
      case 'go-fmt': if (isCampFormat(v)) { this.format(v); this.screen = 'setup'; } break;
      case 'exp': if (v === 'petit' || v === 'grand') { if (FORMATS[P.format].experience !== v) this.format(v === 'grand' ? 'grand11' : 'petit5'); } break;
      case 'fmt': { const L = CAMP_FORMATS.filter(f => FORMATS[f].experience === FORMATS[P.format].experience); this.format(cyc(L, P.format)); break; }
      case 'cam': { const exp = FORMATS[P.format].experience; saveCam(exp, { preset: cyc(CAM_PRESETS, loadCam(exp).preset) }); break; }
      case 'moment': grandCamp.setSoloPrefs({ moment: cyc(MOMENTS, grandCamp.hourOfPlay()) }); this.refilm(); break;
      case 'leave': return this.leave();
      case 'friends': this.leave(); phoneHooks.openPhone?.('grandcamp'); return;
      case 'camera': this.camExp = FORMATS[P.format].experience; this.camBack = this.screen === 'settings' ? 'settings' : 'menu'; this.screen = 'camera'; break;
      case 'venue': this.pick(cyc(PITCHES, this.hub)); this.refilm(); break;
      case 'form': { const L = FORMATS[P.format].formations; if (L.length) grandCamp.setSoloPrefs({ formation: cyc(L, L.includes(P.formation) ? P.formation : L[0]) }); break; }
      case 'tac': grandCamp.setSoloPrefs({ tactic: cyc(TACTICS, P.tactic) }); break;
      case 'mode': grandCamp.setSoloPrefs({ mode: cyc(['first5', 'timed', 'practice'] as const, P.mode) }); break;
      case 'rules': grandCamp.setSoloPrefs({ walls: !P.walls }); this.refilm(); break;
      case 'level': grandCamp.setSoloPrefs({ level: Math.max(0, Math.min(2, P.level + d)) as 0 | 1 | 2 }); break;
      case 'guide': grandCamp.setSoloPrefs({ guide: v === '1' }); break;
      case 'assist': grandCamp.setSoloPrefs({ assist: Math.max(0, Math.min(2, +v)) as 0 | 1 | 2 }); break;
      case 'settings': case 'controls': case 'menu': case 'setup': case 'player': case 'moves': this.screen = act; break;
      default: return;
      case 'arch': if (isArchetype(v)) grandCamp.setSoloPrefs({ arch: v }); break;
      case 'go': return this.play();
    }
    this.render();
  }
  private key(e: KeyboardEvent) {
    if (!this.open) return;
    if (this.screen === 'splash') { goFullscreen(); this.screen = 'menu'; grandCamp.titleAmbience(this.ctx.world()?.id ?? this.hub); this.render(); return; }
    if (this.screen === 'menu' && e.code === 'Enter') { this.screen = 'setup'; this.render(); }
    else if (this.screen === 'setup' && e.code === 'Enter') this.play();
    else if (this.screen === 'player' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { const P = grandCamp.soloPrefs(), i = ARCHETYPES.indexOf(P.arch); grandCamp.setSoloPrefs({ arch: ARCHETYPES[(i + (e.code === 'ArrowRight' ? 1 : ARCHETYPES.length - 1)) % ARCHETYPES.length] }); this.render(); }
    else if (this.screen === 'setup' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { this.pick(PITCHES[(PITCHES.indexOf(this.hub) + (e.code === 'ArrowRight' ? 1 : PITCHES.length - 1)) % PITCHES.length]); this.refilm(); this.render(); }
    else if (e.code === 'Escape' && this.screen === 'menu' && this.from) this.leave();
    else if (e.code === 'Escape' && this.screen !== 'menu') { this.screen = this.screen === 'player' ? 'setup' : this.screen === 'camera' ? this.camBack : this.screen === 'controls' ? 'settings' : 'menu'; this.render(); }
  }
  /** A format chosen: its ground behind the menu (a cut), its match. */
  private format(f: CampFormat) { grandCamp.setSoloPrefs({ format: f, ...(f === 'petit3' || f === 'petit5' ? { side: f === 'petit3' ? 3 : 5 } : {}) }); this.flash(); }
  /** Another pitch: its district is loaded behind the menu (JOUER waits for it). */
  private pick(hub: HubId) {
    this.hub = hub;
    try { localStorage.setItem(LAST, hub); } catch { /* not kept */ }
    if (this.ctx.world()?.id === hub) return;
    this.loading = hub;
    this.ctx.travel(hub, this.spot(hub), `Terrain · ${place(hub)}`);
  }
  private play() {
    if (this.ctx.world()?.id !== this.hub || this.loading) return;
    goFullscreen();
    const P = grandCamp.soloPrefs();
    grandCamp.stopDemo(); this.demoAt = null;
    this.close();
    const at = this.spot(this.hub); if (at) this.ctx.player.place(at.x, at.z, at.yaw);
    if (!grandCamp.startSolo({ level: P.level, format: P.format })) this.show('menu');
  }
}

export const campTitle = new CampTitle();
