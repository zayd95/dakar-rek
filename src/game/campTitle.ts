import type { GameCtx, GameModule } from './modules';
import type { HubWorld } from '../world/types';
import type { HubId } from '../core/types';
import { hubLayout } from '../world/builder';
import { HUB_NAMES } from '../world/content';
import { PITCH_GRASS } from './football';
import { grandCamp, SOLO_TEAMS } from './grandCamp';
import { campSurface } from '../multiplayer/campProtocol';
import { TEAM_COLORS } from '../ui/phone/apps/campText';
import { ARCH_TEXT, ARCHETYPES, ATTR_LABEL, archAttr, rating } from './campArchetypes';
import { isArchetype, type Attr } from '../multiplayer/campEngine';
import { FORMATS, isCampFormat } from '../multiplayer/campFormats';
/** A card's line: the footballer's two best attributes (they all add up to the same: what tells them apart is where). */
const SHORT: Record<keyof Attr, string> = { spd: 'Vitesse', acc: 'Accél.', agi: 'Agilité', str: 'Force', bal: 'Équilibre', ctl: 'Contrôle', pas: 'Passe', fin: 'Finition', def: 'Défense' };
const best2 = (a: Attr) => (Object.keys(SHORT) as (keyof Attr)[]).sort((x, y) => a[y] - a[x]).slice(0, 2).map(k => SHORT[k]).join(' · ');
import './campTitle.css';

/**
 * Grand Camp as a game of its own (the standalone build: VITE_CAMP_STANDALONE=1): its start screen, as a street-football game has one.
 *
 * - A splash first — the name, « Touche pour jouer » — the tap that also lets the sound start on a phone.
 * - Then the main menu over the pitch itself, filmed live as a cinematographer would before a match (`SHOTS`, cut from one to the next):
 *   JOUER, the pitch (the five districts, each its own ground, teams, light and sound — the screen answers at once, the district's name on the
 *   dark while its pitch comes), the format, the level, the settings (the pass guide, the help with a pass), the controls. (« Avec des amis »,
 *   the servers' matches, appears once the standalone game has them.)
 * - A match is the solo match of src/game/grandCamp.ts, unchanged; its result (or « Quitter ») comes back here.
 *
 * Nothing of the city's interface shows while it is open (the phone, the minimap, the stick). Outside the standalone build it is never opened.
 */
export const STANDALONE: boolean = (() => { try { return import.meta.env?.VITE_CAMP_STANDALONE === '1'; } catch { return false; } })();

const PITCHES: readonly HubId[] = ['corniche', 'pikine', 'plateau', 'mermoz', 'almadies'];
const GROUND: Record<string, string> = { sand: 'Sable', concrete: 'Béton', turf: 'Synthétique' };
const LEVEL = ['Facile', 'Normal', 'Difficile'] as const;
const ASSIST = ['Assistée', 'Semi-assistée', 'Manuelle'] as const;
const LAST = 'dakarrek.camp.title';
const place = (hub: HubId) => (HUB_NAMES[hub] ?? hub).split(' · ')[0];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

type Screen = 'splash' | 'menu' | 'player' | 'settings' | 'controls';

/** The street round the menu: a string of flags across the top (as over a navétanes pitch), the golden hour's warmth, a little grain, and the
 *  paint's rough edge (an SVG filter the logo's letters are drawn through). */
const FLAGS = ['#1f9d55', '#f6c915', '#d9322b', '#2a6fdb', '#f08a24', '#fff7e0', '#1f9d55', '#f6c915', '#d9322b', '#8a3ffc', '#f08a24', '#2a6fdb', '#1f9d55', '#f6c915', '#d9322b', '#fff7e0'];
const BUNTING = (() => {
  const n = FLAGS.length, W = 1000, sag = (x: number) => 26 + 34 * Math.sin((x / W) * Math.PI);
  let flags = '';
  for (let i = 0; i < n; i++) {
    const x0 = (i + 0.08) * (W / n), x1 = (i + 0.92) * (W / n), xm = (x0 + x1) / 2;
    flags += `<path d="M${x0.toFixed(1)} ${sag(x0).toFixed(1)}L${x1.toFixed(1)} ${sag(x1).toFixed(1)}L${xm.toFixed(1)} ${(sag(xm) + 46).toFixed(1)}Z" fill="${FLAGS[i]}"/>`;
  }
  let line = 'M0 26'; for (let x = 0; x <= W; x += 50) line += `L${x} ${sag(x).toFixed(1)}`;
  return `<svg class="ct-bunting" viewBox="0 0 ${W} 90" preserveAspectRatio="none" aria-hidden="true"><path d="${line}" fill="none" stroke="#222" stroke-width="2.5"/>${flags}</svg>`;
})();
const DECOR = `<div class="ct-shade"></div><div class="ct-warm"></div><div class="ct-grain"></div>${BUNTING}
  <svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="ct-paint"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2"/></filter></svg>`;
/** Paint flicked at the wall round the name. */
const SPLASH = `<svg class="ct-splat" viewBox="0 0 400 220" aria-hidden="true">${[[34, 40, 9, '#d9322b'], [58, 58, 4, '#d9322b'], [22, 64, 3, '#d9322b'], [360, 30, 11, '#1f9d55'], [338, 52, 4, '#1f9d55'], [378, 60, 3, '#1f9d55'], [372, 186, 8, '#f6c915'], [350, 200, 3, '#f6c915'], [30, 182, 6, '#2a6fdb'], [48, 200, 3, '#2a6fdb']]
  .map(([x, y, r, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('')}<path d="M34 49 q2 22 -1 34" stroke="#d9322b" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M360 41 q-2 18 1 26" stroke="#1f9d55" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
/** A shirt in a team's colour, beside its name. */
const shirt = (c: number) => `<svg class="ct-shirt" viewBox="0 0 24 22" aria-hidden="true"><path d="M8 1l-6 3.5 2.5 5 2.5-1.3V21h10V8.2l2.5 1.3 2.5-5L16 1c-.8 1.8-2.2 2.8-4 2.8S8.8 2.8 8 1z" fill="#${c.toString(16).padStart(6, '0')}" stroke="#141414" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
/**
 * The shots of the pitch, as a cinematographer would take them before a match (pitch space: x along it, z across, y up from the grass; the
 * camera's place, then the point it looks at), `u` 0 → 1 through the shot: wide along the touchline; down among the players warming up; on the
 * people gathering on the far touchline; low behind a goal, up the pitch; a crane from the street that rises to show the pitch.
 */
const SHOT_S = 7;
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
    if (!STANDALONE) return;
    try { const h = localStorage.getItem(LAST) as HubId | null; if (h && PITCHES.includes(h)) this.hub = h; } catch { /* the Corniche */ }
    grandCamp.home = () => { this.wanted = true; };                     // (opened once the match has let go: `update`)
  }
  /** The district to open on (the last pitch played). */
  startHub(): HubId { return this.hub; }
  /** Where to stand at a pitch: beside it, on the touchline's side (the match takes it from there). */
  spot(hub: HubId) { const sp = hubLayout(hub).specials.find(s => s.kind === 'pitch'); return sp ? { x: sp.x - 6, z: sp.z, yaw: Math.PI / 2 } : undefined; }

  hubLoaded(_ctx: GameCtx, hub: HubWorld) {
    if (!STANDALONE) return;
    if (this.loading === hub.id) this.loading = null;
    if (this.open) { this.t = 0; this.shot = -1; grandCamp.titleAmbience(hub.id); this.render(); }
  }

  /** Opens the start screen (`splash`: the first time, the name and « Touche pour jouer »). */
  show(screen: Screen = 'menu') {
    if (!STANDALONE || grandCamp.busy) return;
    this.open = true; this.screen = screen;
    document.documentElement.classList.add('ct-on');
    this.ctx.setMode('busy');
    if (!this.el) {
      this.el = document.createElement('div'); this.el.className = 'ct'; this.el.addEventListener('click', e => this.click(e)); document.body.appendChild(this.el); addEventListener('keydown', e => this.key(e));
      this.dip = document.createElement('div'); this.dip.className = 'ct-dip'; this.dip.setAttribute('aria-hidden', 'true'); document.body.appendChild(this.dip);
    }
    this.el.hidden = false; if (this.dip) this.dip.hidden = false;
    this.t = 0; this.shot = -1;
    if (screen !== 'splash') grandCamp.titleAmbience(this.ctx.world()?.id ?? this.hub);
    this.render();
  }
  private close() {
    this.open = false;
    document.documentElement.classList.remove('ct-on');
    if (this.el) this.el.hidden = true;
    if (this.dip) this.dip.hidden = true;
    this.ctx.setMode('play');
  }

  // ------------------------------------------------------------------ the camera: a cinematographer's shots of the pitch, cut from one to the next
  camera(ctx: GameCtx, dt: number): boolean {
    if (!this.open) return false;
    const sp = hubLayout(ctx.world()?.id ?? this.hub).specials.find(s => s.kind === 'pitch');
    if (!sp) return false;
    this.t += Math.min(dt, 0.1);
    const n = Math.floor(this.t / SHOT_S), u = (this.t % SHOT_S) / SHOT_S;
    if (n !== this.shot) { this.shot = n; this.flash(); }
    const s = SHOTS[n % SHOTS.length](u), y = PITCH_GRASS;
    ctx.camera.position.set(sp.x + s[0], y + s[1], sp.z + s[2]);
    ctx.camera.lookAt(sp.x + s[3], y + s[4], sp.z + s[5]);
    ctx.camera.updateMatrixWorld();
    return true;
  }
  /** A cut: the picture comes back from black (a short dip), as between two shots on television. */
  private flash() {
    const d = this.dip; if (!d) return;
    d.classList.remove('go'); void d.offsetWidth; d.classList.add('go');
  }

  // ------------------------------------------------------------------ what the screen says
  private render() {
    const el = this.el; if (!el) return;
    el.dataset.screen = this.screen; el.dataset.hub = this.hub;
    if (this.screen === 'splash') { el.innerHTML = `${DECOR}${this.logo('big')}<button type="button" class="ct-start" data-act="start">Touche pour jouer</button>`; return; }
    const P = grandCamp.soloPrefs(), hub = this.hub, teams = SOLO_TEAMS[hub] ?? ['Rouge', 'Jaune'], ground = GROUND[campSurface(hub)];
    const here = this.ctx.world()?.id === hub && !this.loading;
    const chip = (act: string, label: string, on: boolean, extra = '') => `<button type="button" class="ct-chip${on ? ' on' : ''}" data-act="${act}"${extra} aria-pressed="${on}">${label}</button>`;
    let body = '';
    if (this.screen === 'menu') {
      body = `
        <div class="ct-card ct-pitch">
          <button type="button" class="ct-arrow" data-act="prev" aria-label="Terrain précédent">‹</button>
          <div class="ct-pitch-txt"><small>Terrain · ${esc(ground)}</small><b>${esc(place(hub))}</b><span class="ct-teams">${shirt(TEAM_COLORS[0])}${esc(teams[0])} <i>contre</i> ${esc(teams[1])}${shirt(TEAM_COLORS[1])}</span></div>
          <button type="button" class="ct-arrow" data-act="next" aria-label="Terrain suivant">›</button>
        </div>
        <div class="ct-row"><small>Petit Camp</small>${chip('fmt:petit3', '3 c 3', P.format === 'petit3')}${chip('fmt:petit5', '5 c 5', P.format === 'petit5')}</div>
        <div class="ct-row"><small>Grand Camp</small>${chip('fmt:grand7', '7 c 7', P.format === 'grand7')}${chip('fmt:grand11', '11 c 11', P.format === 'grand11')}</div>
        ${FORMATS[P.format].formations.length ? `<div class="ct-row"><small>Système</small>${FORMATS[P.format].formations.map((f, i) => chip(`form:${f}`, f, (P.formation || FORMATS[P.format].formations[0]) === f || (i === 0 && !FORMATS[P.format].formations.includes(P.formation)))).join('')}</div>` : ''}
        <div class="ct-row"><small>Niveau</small>${LEVEL.map((l, i) => chip(`level:${i}`, l, P.level === i)).join('')}</div>
        <button type="button" class="ct-play" data-act="play"${here ? '' : ' disabled'}>${here ? 'Jouer' : `Direction ${esc(place(hub))}…`}</button>
        <div class="ct-row ct-small">
          <button type="button" class="ct-link" data-act="settings">Réglages</button>
          <button type="button" class="ct-link" data-act="controls">Commandes</button>
        </div>`;
    } else if (this.screen === 'player') {
      // the kind of footballer I am: four cards, the chosen one's nine attributes (the engine's numbers), then the kick-off
      const a = P.arch, A = archAttr(a), T = ARCH_TEXT[a];
      body = `
        <h2 class="ct-h">Ton joueur</h2>
        <div class="ct-arch">${ARCHETYPES.map(k => `<button type="button" class="ct-archc${k === a ? ' on' : ''}" data-act="arch:${k}" aria-pressed="${k === a}"><b>${esc(ARCH_TEXT[k].short)}</b><small>${esc(best2(archAttr(k)))}</small></button>`).join('')}</div>
        <div class="ct-sheet"><b>${esc(T.name)}</b>
          <div class="ct-bars">${ATTR_LABEL.map(([k, l]) => { const r = rating(A[k]); return `<span class="ct-bar${r >= 85 ? ' hi' : r < 60 ? ' lo' : ''}"><i>${esc(l)}</i><em style="--v:${r}%"></em><u>${r}</u></span>`; }).join('')}</div>
          <p><span class="ct-plus">+ ${esc(T.plus)}</span> <span class="ct-minus">− ${esc(T.minus)}</span></p></div>
        <button type="button" class="ct-play" data-act="go"${here ? '' : ' disabled'}>${here ? 'Coup d’envoi' : `Direction ${esc(place(hub))}…`}</button>
        <button type="button" class="ct-link ct-back" data-act="menu">‹ Retour</button>`;
    } else if (this.screen === 'settings') {
      body = `
        <h2 class="ct-h">Réglages</h2>
        <div class="ct-row"><small>Guide de passe</small>${chip('guide:1', 'Oui', P.guide)}${chip('guide:0', 'Non', !P.guide)}</div>
        <div class="ct-row"><small>Aide à la passe</small>${ASSIST.map((a, i) => chip(`assist:${i}`, a, P.assist === i)).join('')}</div>
        <p class="ct-note">${P.assist === 0 ? '✕ trouve le coéquipier visé, à chaque fois.' : P.assist === 1 ? 'Seulement un coéquipier dans la direction du stick · ✕ tenu pour doser.' : 'Le long du stick · ✕ tenu pour doser.'} Le receveur va toujours au-devant du ballon.</p>
        <button type="button" class="ct-link ct-back" data-act="menu">‹ Retour</button>`;
    } else {
      const row = (k: string, cls: string, a: string, b: string) => `<tr><td><span class="ct-key ${cls}">${k}</span></td><td>${a}</td><td>${b}</td></tr>`;
      body = `
        <h2 class="ct-h">Commandes</h2>
        <table class="ct-keys"><tr><th></th><th>Avec le ballon</th><th>Sans le ballon</th></tr>
          ${row('✕', 'x', 'Passe', 'Tenu : cadrer le porteur')}
          ${row('□', 'sq', 'Tir (appui = placé, tenu = plus fort)', 'Tacle')}
          ${row('○', 'ci', 'Passe lobée, centre', 'Tacle glissé')}
          ${row('△', 'tr', 'Passe en profondeur', 'Tenu : sortie du gardien')}
        </table>
        <p class="ct-note">Le joueur change tout seul en défense et accélère tout seul quand le champ est libre : CHANGER et SPRINT restent là si tu veux. GESTE : un geste technique selon le stick. Clavier : ZQSD/WASD, E ✕ · F □ · G ○ · R △.</p>
        <button type="button" class="ct-link ct-back" data-act="menu">‹ Retour</button>`;
    }
    // a district on its way: its name on the dark between the two pitches, the ball bouncing
    const travel = this.loading ? `<div class="ct-travel"><small>Direction</small><b>${esc(place(this.loading))}</b><span class="ct-bounce" aria-hidden="true"></span></div>` : '';
    el.innerHTML = `${DECOR}${this.logo('small')}<div class="ct-panel">${body}</div>${travel}`;
  }
  private logo(size: 'big' | 'small') {
    // spray-painted on a wall: the sun painted behind it, splashes of paint round it, the star of the flag
    return `<div class="ct-logo ct-${size}"><div class="ct-sun" aria-hidden="true"></div>${SPLASH}
      <h1 class="ct-name"><span class="ct-l1">Grand</span><span class="ct-l2">Camp<svg class="ct-star" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L1.3 7.7l6.1-.6z"/></svg></span></h1>
      <span class="ct-tag">foot de quartier · Dakar</span></div>`;
  }

  // ------------------------------------------------------------------ what the player picks
  private click(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (!b || (b as HTMLButtonElement).disabled) return;
    const [act, v] = (b.dataset.act ?? '').split(':');
    switch (act) {
      case 'start': this.screen = 'menu'; grandCamp.titleAmbience(this.ctx.world()?.id ?? this.hub); break;
      case 'prev': case 'next': this.pick(PITCHES[(PITCHES.indexOf(this.hub) + (act === 'next' ? 1 : PITCHES.length - 1)) % PITCHES.length]); break;
      case 'side': grandCamp.setSoloPrefs({ side: +v === 3 ? 3 : 5 }); break;
      case 'fmt': if (isCampFormat(v)) grandCamp.setSoloPrefs({ format: v, ...(v === 'petit3' || v === 'petit5' ? { side: v === 'petit3' ? 3 : 5 } : {}) }); break;
      case 'form': grandCamp.setSoloPrefs({ formation: v }); break;
      case 'level': grandCamp.setSoloPrefs({ level: Math.max(0, Math.min(2, +v)) as 0 | 1 | 2 }); break;
      case 'guide': grandCamp.setSoloPrefs({ guide: v === '1' }); break;
      case 'assist': grandCamp.setSoloPrefs({ assist: Math.max(0, Math.min(2, +v)) as 0 | 1 | 2 }); break;
      case 'settings': case 'controls': case 'menu': this.screen = act; break;
      case 'play': this.screen = 'player'; break;
      case 'arch': if (isArchetype(v)) grandCamp.setSoloPrefs({ arch: v }); break;
      case 'go': return this.play();
    }
    this.render();
  }
  private key(e: KeyboardEvent) {
    if (!this.open) return;
    if (this.screen === 'splash') { this.screen = 'menu'; grandCamp.titleAmbience(this.ctx.world()?.id ?? this.hub); this.render(); return; }
    if (this.screen === 'menu' && e.code === 'Enter') { this.screen = 'player'; this.render(); }
    else if (this.screen === 'player' && e.code === 'Enter') this.play();
    else if (this.screen === 'player' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { const P = grandCamp.soloPrefs(), i = ARCHETYPES.indexOf(P.arch); grandCamp.setSoloPrefs({ arch: ARCHETYPES[(i + (e.code === 'ArrowRight' ? 1 : ARCHETYPES.length - 1)) % ARCHETYPES.length] }); this.render(); }
    else if (this.screen === 'menu' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { this.pick(PITCHES[(PITCHES.indexOf(this.hub) + (e.code === 'ArrowRight' ? 1 : PITCHES.length - 1)) % PITCHES.length]); this.render(); }
    else if (e.code === 'Escape' && this.screen !== 'menu') { this.screen = 'menu'; this.render(); }
  }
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
    const P = grandCamp.soloPrefs();
    this.close();
    const at = this.spot(this.hub); if (at) this.ctx.player.place(at.x, at.z, at.yaw);
    if (!grandCamp.startSolo({ level: P.level, format: P.format })) this.show('menu');
  }
}

export const campTitle = new CampTitle();
