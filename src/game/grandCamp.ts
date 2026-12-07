import * as THREE from 'three';
import type { GameCtx, GameModule } from './modules';
import type { HubWorld } from '../world/types';
import type { HubId } from '../core/types';
import type { Target } from '../interact/types';
import type { MenuItem } from '../ui/sheet';
import { hubLayout } from '../world/builder';
import { Humanoid, humanoidReady, type PersonLook } from '../actors/humanoid';
import { avatarLook, peerLook } from '../multiplayer/avatars';
import { BALL_R, PITCH } from './footballSim';
import { ballMesh, football, PITCH_FEET, PITCH_GRASS } from './football';
import { campHooks, campSession } from '../online/campSession';
import { onlineHooks } from '../online/api';
import { PITCH_ID } from '../online/meetups';
import type { CampClient, CampView, CampViewPlayer } from '../online/campClient';
import { LocalCamp, campAiPlayer, type CampFeed, type FeedPlayer } from '../online/campLocal';
import { CAMP_KEEPER_SID } from '../multiplayer/campMatch';
import { KICK_KINDS, ST } from '../multiplayer/campEngine';
import type { CampAction, CampEvent, CampLobbyView } from '../multiplayer/campProtocol';
import { TEAM_COLORS, clockText, momentOf, resultView, scoreText } from '../ui/phone/apps/campText';
import { phoneHooks } from '../ui/phoneHooks';
import { HUB_NAMES } from '../world/content';
import { newPoseMem, poseClip, poseLean, poseState, posed, type PoseMem } from './campPose';
import { CampSound } from './campSound';
import './grandCamp.css';

/**
 * Grand Camp 2 in the street: the match drawn and played on the district's football pitch — every district has one (src/world/builder.ts), the
 * football is the same everywhere (src/multiplayer/campEngine.ts).
 *
 * - Two ways a match gets here, drawn and played by the same code through a `CampFeed` (src/online/campLocal.ts): a « Match solo » against the AI
 *   run on this device (`LocalCamp`: no server, no money), or the players' match run by the server (src/online/campClient.ts), where the AI fills
 *   the places nobody holds. At the pitch, « Grand Camp » offers both.
 * - While a match of mine is played on this pitch the NPCs' match and the kickabout step aside (football.ts `book`).
 * - My body is the match's: the stick goes to it every frame (`pilot`) and the body is where the match has it (a solo match: at once; the server's:
 *   predicted from my unanswered sticks, src/online/campClient.ts).
 * - Every body — mine, my teammates', the opponents', the keepers' — is drawn doing what the match says (src/game/campPose.ts): the leg swung onto
 *   the ball, a tackle's lunge, a slide, a leg-over, a dive. People wear their own look in their team's shirt; the AI's bodies are the
 *   neighbourhood's players (a name and a look from the match's seed).
 * - The camera is the match's own (`camera`): behind my team, high, looking up the pitch, on a point between my body and the ball, drawn back as
 *   the two part; it never turns, so the stick always means the same thing.
 * - The controls: the stick, and PASSE · TIR (held to dose it) · DRIBBLE. Without the ball the same three are APPEL · GLISSÉ · TACLE. Keys E · F · C
 *   (or J · K · L), a controller's A · X/B · Y. A ring marks my body, a thin one the teammate a pass would go to.
 */
const NEAR_M = 12, AWAY_M = 40;
const MAKE_PER_FRAME = 2, GLIDE = 0.05;
/** TIR held this long is a full-power shot (s). */
const SHOT_FULL = 0.75;
const LEVELS = ['Facile', 'Normal', 'Difficile'] as const;
/** The ball is drawn larger than life (read from the match's camera, on a phone). */
const BALL_SCALE = 1.7;
const KEEPER_COLORS: readonly [number, number] = [0x1a9d54, 0x2a2c33];
const PREF = 'dakarrek.camp.solo';
/** A solo match's two sides: the district's own team (the navétanes' ASC) and its neighbours. */
const SOLO_TEAMS: Partial<Record<HubId, [string, string]>> = { pikine: ['ASC Pikine', 'Thiaroye'], plateau: ['ASC Plateau', 'Médina'], corniche: ['ASC Corniche', 'Fann'], mermoz: ['ASC Mermoz', 'Ouakam'], almadies: ['ASC Ngor', 'Yoff'] };
interface Body { sid: number; h: Humanoid; key: string; mem: PoseMem; seen: number; p: CampViewPlayer | null; fn: (h: Humanoid) => void }

const BW = new THREE.Vector3(), AXIS = new THREE.Vector3(), QB = new THREE.Quaternion(), CF = new THREE.Vector3(), CL = new THREE.Vector3();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

class GrandCamp implements GameModule {
  readonly name = 'grandCamp';
  private ctx!: GameCtx;
  private pitch: { x: number; z: number } | null = null; private hub: HubId | null = null;
  private group: THREE.Group | null = null;
  private ball: THREE.Mesh | null = null; private blob: THREE.Mesh | null = null; private ring: THREE.Mesh | null = null; private mark: THREE.Mesh | null = null; private target: THREE.Mesh | null = null;
  private bodies = new Map<number, Body>();
  private view: CampView | null = null;
  /** The match being played here now, wherever it runs; the solo one. */
  private feed: CampFeed | null = null; private local: LocalCamp | null = null; private cast = new Map<number, FeedPlayer>();
  private live = false;
  private face = 0; private act: { a: CampAction; p: number } | null = null;
  private hold = -1; private holdBy = new Set<string>();
  private glide = { fx: 0, fz: 0, ff: 0, tx: NaN, tz: NaN, tf: 0, t0: 0, x: 0, z: 0, f: 0 };
  private own: { mem: PoseMem; fn: ((h: Humanoid) => void) | null; dressed: Humanoid | null; team: 0 | 1 | null; p: CampViewPlayer | null; leaned: Humanoid | null } = { mem: newPoseMem(), fn: null, dressed: null, team: null, p: null, leaned: null };
  private pad: HTMLElement | null = null; private band: HTMLElement | null = null; private padShown = false; private bandKey = ''; private padKey = '';
  private offEvent: (() => void) | null = null; private boundFeed: CampFeed | null = null;
  private wasPlay = false; private resultShown: string | null = null; private awayT = 0; private unreadyAsked = false; private overAt = 0; private localOverT = 0;
  private cam = { x: 0, z: 0, spread: 0, ok: false, shake: 0 };
  private sound = new CampSound();
  private lastBall = { vx: 0, vz: 0, vh: 0 };
  /** The goal nets (football.ts draws them): their rest shape, and the bulge of a ball in one (where, how deep, since when). */
  private net: { mesh: THREE.Mesh; rest: Float32Array; x: number; y: number; z: number; t: number } | null = null;
  private pads = { pass: false, shot: false, skill: false };
  private pitchT: Target | null = null;
  private prefs = { level: 1 as 0 | 1 | 2, side: 5 as 3 | 5 };
  /** Checks: what this device sent and saw. */
  private log = { sent: { pass: 0, dribble: 0, shot: 0 }, taps: { pass: 0, dribble: 0, shot: 0 }, moments: [] as string[], made: 0, kicks: 0, gaps: [] as number[], lastGoal: null as string | null, results: 0, solo: 0 };

  init(ctx: GameCtx) {
    this.ctx = ctx;
    try { const p = JSON.parse(localStorage.getItem(PREF) ?? 'null') as { level?: number; side?: number } | null; if (p) { if (p.level === 0 || p.level === 1 || p.level === 2) this.prefs.level = p.level; if (p.side === 3 || p.side === 5) this.prefs.side = p.side; } } catch { /* defaults */ }
    campHooks.atPitch = () => this.atPitch(NEAR_M);
    campHooks.goToPitch = () => { const hub = campSession.client?.state.lobby?.terms.hub ?? this.hub ?? 'corniche'; onlineHooks.goToPlace?.({ id: PITCH_ID, hub, name: `Terrain de foot · ${placeName(hub)}`, icon: '⚽' }); };
    campHooks.playNow = () => {};
    campHooks.hub = () => this.hub;
    // while the match is played, the action button is the pad's: no other target takes it; at the pitch, « Grand Camp » offers a match
    ctx.interactions.add({ name: 'grandCamp', collect: (space, x, z, out) => this.focus(space, x, z, out), exclusive: () => this.live });
    this.makePad(); this.makeBand();
    if (typeof addEventListener === 'function') {
      addEventListener('keydown', e => {
        if (!this.live || e.repeat || (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable="true"]'))) return;
        if (e.code === 'KeyE' || e.code === 'KeyJ') this.press('pass'); else if (e.code === 'KeyC' || e.code === 'KeyL') this.press('dribble'); else if (e.code === 'KeyF' || e.code === 'KeyK') this.holdOn('key');
      });
      addEventListener('keyup', e => { if (e.code === 'KeyF' || e.code === 'KeyK') this.holdOff('key'); });
      addEventListener('blur', () => { this.holdBy.clear(); this.hold = -1; });
    }
  }

  hubLoaded(ctx: GameCtx, hub: HubWorld) {
    this.ctx = ctx;
    this.dropBodies(); this.freeBall();
    if (this.local && this.local.hub !== hub.id) this.endSolo();
    const sp = hubLayout(hub.id).specials.find(s => s.kind === 'pitch');
    this.pitch = sp ? { x: sp.x, z: sp.z } : null; this.hub = hub.id;
    this.group = null; this.view = null; this.net = null;
    if (!sp) return;
    const g = new THREE.Group(); g.name = 'grand_camp';
    g.userData.lodPrio = 0.45;
    this.ball = ballMesh(ctx.quality() !== 'low'); this.ball.name = 'grand_camp_ball'; this.ball.visible = false; this.ball.userData.noLod = true;
    this.ball.scale.setScalar(BALL_SCALE);                                           // read from the match's camera: a little larger than life
    const flat = (r0: number, r1: number, color: number, opacity: number) => {
      const m = new THREE.Mesh(r0 > 0 ? new THREE.RingGeometry(r0, r1, 28) : new THREE.CircleGeometry(r1, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.noLod = true; m.renderOrder = 2;
      return m;
    };
    this.blob = flat(0, 0.2, 0x000000, 0.32); this.ring = flat(0.5, 0.64, 0xffffff, 0.95); this.target = flat(0.44, 0.52, 0xffffff, 0.7);
    this.mark = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.mark.rotation.x = Math.PI; this.mark.visible = false; this.mark.userData.noLod = true;
    g.add(this.ball, this.blob, this.ring, this.target, this.mark);
    ctx.extra.add(g);
    this.group = g;
  }

  // ------------------------------------------------------------------ where the player is
  private edgeDist(x: number, z: number) { const p = this.pitch!; return Math.hypot(Math.max(0, Math.abs(x - p.x) - PITCH.ex), Math.max(0, Math.abs(z - p.z) - PITCH.ez)); }
  /** In the street of this district, within `m` metres of its pitch's grass (a server's match: the district it was organized in). */
  atPitch(m: number): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.pitch || ctx.space() !== 'street') return false;
    const hub = campSession.client?.state.lobby?.terms.hub;
    if (hub && campSession.mine && ctx.world()?.id !== hub) return false;
    return this.edgeDist(ctx.player.pos.x, ctx.player.pos.z) <= m;
  }
  get playing() { return this.live; }
  drawsTag(tag: string | undefined): boolean {
    const c = campSession.client;
    return this.live && this.feed?.kind === 'online' && !!tag && !!c && tag !== c.state.me && c.onPitch(tag);
  }

  /** At the pitch: « Grand Camp » — a solo match against the AI, or the phone's lobby for a match with friends. */
  private focus(space: string, x: number, z: number, out: Target[]) {
    // only on the pitch itself (its grass and run-off), and after anything else in reach: a bus stop or a stall beside the pitch keeps its own prompt
    if (this.live || !this.pitch || space !== 'street' || this.ctx.player.seated() || this.edgeDist(x, z) > 0.3) return;
    const t = this.pitchT ?? (this.pitchT = { id: 'grandcamp:pitch', name: 'Grand Camp', kind: 'spot', space: 'street', x: 0, y: 1.1, z: 0, radius: 3, bias: 2.5,
      affordances: () => [{ id: 'play', verb: 'use' as const, label: 'Jouer un match', icon: '⚽', detail: 'Grand Camp · foot de quartier', run: () => this.offer() }] });
    t.x = x; t.z = z; out.push(t);
  }
  /** The preview build: the match offered as soon as the player stands at the pitch. */
  previewOffer() { if (!this.live && this.pitch && this.ctx.mode() === 'play') this.offer(); }
  private offer() {
    const ctx = this.ctx, P = this.prefs, save = () => { try { localStorage.setItem(PREF, JSON.stringify(P)); } catch { /* this session only */ } };
    const done = () => { ctx.hud.closeModal(); ctx.setMode('play'); };
    const items: MenuItem[] = [
      { icon: '⚽', label: 'Match solo', detail: `${P.side} contre ${P.side} avec l’IA · niveau ${LEVELS[P.level]} · premier à 5 buts, 4 minutes`, onPick: () => { done(); this.startSolo(); } },
      { icon: '🎚️', label: `Niveau : ${LEVELS[P.level]}`, detail: 'Changer la force des adversaires', onPick: () => { P.level = ((P.level + 1) % 3) as 0 | 1 | 2; save(); this.offer(); } },
      { icon: '👥', label: `Format : ${P.side} contre ${P.side}`, detail: P.side === 5 ? 'Passer à 3 contre 3, plus de ballons' : 'Passer à 5 contre 5', onPick: () => { P.side = P.side === 5 ? 3 : 5; save(); this.offer(); } },
    ];
    if (campSession.enabled) items.push({ icon: '📱', label: 'Jouer avec des amis', detail: 'Créer un match, rejoindre une équipe, inviter (téléphone)', onPick: () => { done(); phoneHooks.openPhone?.('grandcamp'); } });
    items.push({ icon: '👀', label: 'Pas maintenant', onPick: done });
    ctx.menu(`Grand Camp · ${placeName(this.hub)}`, 'Le foot du quartier : toi, tes coéquipiers, un ballon.', items);
  }
  /** A solo match on this pitch, now: me and the AI. */
  startSolo(o: Partial<{ level: 0 | 1 | 2; side: 3 | 5 | 7; seed: number; seconds: number; goals: number }> = {}): boolean {
    const ctx = this.ctx;
    if (!this.pitch || !this.hub || this.live || this.local || (campSession.mine && campSession.playing())) return false;
    const prof = campSession.profile();
    this.local = new LocalCamp({ hub: this.hub, teams: SOLO_TEAMS[this.hub] ?? ['Rouge', 'Jaune'], perSide: o.side ?? this.prefs.side, level: o.level ?? this.prefs.level, team: 0, name: prof?.name ?? 'Toi', look: prof?.look ?? 0, app: prof?.app ?? null,
      ...(o.seed !== undefined ? { seed: o.seed } : {}), ...(o.seconds !== undefined ? { seconds: o.seconds } : {}), ...(o.goals !== undefined ? { goals: o.goals } : {}) });
    this.localOverT = 0; this.log.solo++;
    if (ctx.player.seated()) ctx.player.standUp(true);
    return true;
  }
  private endSolo() { this.local = null; this.localOverT = 0; }

  // ------------------------------------------------------------------ the frame
  update(ctx: GameCtx, dt: number) {
    const c = campSession.enabled ? campSession.client : null;
    const l = c?.state.lobby ?? null, mine = !!c && !!campSession.mine && c.state.match === campSession.mine;
    const here = !!this.pitch && ctx.space() === 'street' && ctx.mode() !== 'scene';
    const online = mine && campSession.playing() && here && ctx.world()?.id === (l?.terms.hub ?? this.hub);
    const solo = !!this.local && here && ctx.world()?.id === this.local.hub;
    if (this.local && !solo && ctx.world() && ctx.world()!.id !== this.local.hub) this.endSolo();
    const playing = online || solo;
    // the feed: the server's match first (a solo match gives way to it)
    if (online && this.feed?.kind !== 'online') { if (this.local) this.endSolo(); this.feed = new OnlineFeed(c!); }
    else if (!online && solo && this.feed !== this.local) this.feed = this.local;
    else if (!playing) this.feed = null;
    if (this.feed !== this.boundFeed) { this.boundFeed = this.feed; this.offEvent?.(); this.offEvent = this.feed ? this.feed.onEvent(e => this.onEvent(e)) : null; this.cast.clear(); }
    if (playing && !this.live) this.kickoff(ctx);
    if (!playing && this.live) this.stop(ctx);
    this.live = playing;
    football.book(playing ? this.ballFn : null);
    if (mine && l) this.lobbyCare(ctx, l, dt);
    this.result(ctx);
    this.showPad(playing);
    this.drawBand(playing, l);
    this.sound.murmur(playing);
    if (!playing || !this.feed) { if (this.bodies.size) this.dropBodies(); this.hideMarks(); return; }
    if (this.local && this.feed === this.local) {
      if (ctx.mode() === 'play' || this.local.over) this.local.step(dt);          // (a menu, the phone: the solo match waits)
      if (this.local.over) { this.localOverT += dt; if (this.localOverT > 3.2 && ctx.mode() === 'play') this.soloResult(); }
    }
    this.gamepad();
    const v = this.feed.view();
    this.view = v;
    if (!v) return;
    if (!this.cast.size || this.cast.size !== this.feed.cast().length) { this.cast.clear(); for (const p of this.feed.cast()) this.cast.set(p.sid, p); }
    if (this.hold >= 0) this.hold += dt;
    this.drawBodies(v, dt);
    this.drawBall(v, dt);
    this.ownBody(ctx, v, dt);
    this.drawMarks(v, dt);
    this.taps(v);
    this.netSwing(dt);
  }

  /** Steers my body: the stick to the match, the body where the match has it. */
  pilot(_ctx: GameCtx, _dt: number, move: { x: number; z: number }) {
    const feed = this.feed;
    if (!this.live || !this.pitch || !feed) return null;
    if (Math.hypot(move.x, move.z) > 0.12) this.face = Math.atan2(move.x, move.z);
    const a = this.act; this.act = null;
    feed.input(move.x, move.z, this.face, a?.a, a?.p);
    if (a) this.log.sent[a.a]++;
    const p = feed.kind === 'local' ? this.view?.me ?? feed.body() : feed.body();
    if (!p) return null;
    if (feed.kind === 'local') { this.glide.x = p.x; this.glide.z = p.z; this.glide.f = p.f; this.glide.tx = p.x; return { x: this.pitch.x + p.x, z: this.pitch.z + p.z, facing: p.f, speed: Math.hypot(p.vx, p.vz) }; }
    const g = this.glide, now = performance.now();
    if (p.x !== g.tx || p.z !== g.tz || p.f !== g.tf) {
      const far = !Number.isFinite(g.tx) || Math.hypot(p.x - g.x, p.z - g.z) > 3;
      g.fx = far ? p.x : g.x; g.fz = far ? p.z : g.z; g.ff = far ? p.f : g.f; g.tx = p.x; g.tz = p.z; g.tf = p.f; g.t0 = now;
      if (far) this.face = p.f;
    }
    const u = clamp((now - g.t0) / 1000 / GLIDE, 0, 1), df = wrapPi(g.tf - g.ff);
    g.x = g.fx + (g.tx - g.fx) * u; g.z = g.fz + (g.tz - g.fz) * u; g.f = g.ff + df * u;
    return { x: this.pitch.x + g.x, z: this.pitch.z + g.z, facing: g.f, speed: Math.hypot(p.vx, p.vz) };
  }

  /**
   * The match's camera: behind my team's half, high, looking up the pitch at a point between my body and the ball; it draws back as they part and
   * never turns (the stick's « up » is always the goal I attack). A cut at a kick-off; a goal shakes it a little.
   */
  camera(ctx: GameCtx, dt: number): boolean {
    const v = this.view, pt = this.pitch;
    if (!this.live || !v || !pt || !v.me) { this.cam.ok = false; return false; }
    const team = this.myTeam() ?? 0, d = team === 0 ? 1 : -1, cam = this.cam;
    const mx = this.glide.x, mz = this.glide.z, b = v.ball;
    // the point looked at: nearer my body than the ball, so my player never leaves the screen
    const sep = Math.hypot(b.x - mx, b.z - mz), w = clamp(0.5 - sep * 0.012, 0.25, 0.5);
    const fx = mx + (b.x - mx) * w, fz = mz + (b.z - mz) * w;
    const cut = !cam.ok || Math.hypot(fx - cam.x, fz - cam.z) > 14;
    const k = cut ? 1 : 1 - Math.exp(-dt * 5.5), ks = cut ? 1 : 1 - Math.exp(-dt * 2.2);
    cam.x += (fx - cam.x) * k; cam.z += (fz - cam.z) * k; cam.spread += (sep - cam.spread) * ks; cam.ok = true;
    cam.shake = Math.max(0, cam.shake - dt);
    const portrait = innerHeight > innerWidth;
    const back = (portrait ? 12.5 : 9.2) + cam.spread * (portrait ? 0.55 : 0.4), up = (portrait ? 11.5 : 6.6) + cam.spread * (portrait ? 0.5 : 0.34);
    const sh = cam.shake > 0 ? Math.sin(cam.shake * 60) * 0.12 * cam.shake : 0;
    // the pitch's width stays in view: the camera follows across less than the play does
    CF.set(pt.x + cam.x - d * back, PITCH_GRASS + up + sh, pt.z + cam.z * 0.82);
    CL.set(pt.x + cam.x + d * (portrait ? 3.2 : 2.2), PITCH_GRASS + 0.9, pt.z + cam.z * 0.94);
    ctx.camera.position.copy(CF); ctx.camera.lookAt(CL);
    ctx.follow.yaw = d > 0 ? Math.PI / 2 : -Math.PI / 2;
    return true;
  }
  private myTeam(): 0 | 1 | null { const me = this.feed?.me(); return me === null || me === undefined ? null : this.cast.get(me)?.team ?? this.own.team; }

  /** Kick-off (or back on the pitch after a reload): standing up, the walk handed to the match, the pad, my team's shirt. */
  private kickoff(ctx: GameCtx) {
    if (ctx.player.seated()) ctx.player.standUp(true);
    const feed = this.feed!, me = feed.me(), mine = me !== null ? feed.cast().find(p => p.sid === me) : null;
    this.glide.tx = NaN; this.hold = -1; this.holdBy.clear(); this.act = null; this.cam.ok = false;
    this.own.team = mine?.team ?? null; this.own.mem = newPoseMem();
    document.body.classList.add('camp-play');
    if (!this.wasPlay) {
      this.wasPlay = true;
      const team = mine ? feed.teams()[mine.team] : 'tiens', back = (feed.view()?.clock ?? 0) > 3;
      ctx.toast(back ? `⚽ De retour sur le terrain avec les ${team}` : `⚽ Coup d’envoi ! Tu joues avec les ${team}`);
      this.tips(ctx);
    }
  }
  private stop(ctx: GameCtx) {
    document.body.classList.remove('camp-play');
    this.undressOwn(ctx);
    const b = ctx.player.body();
    if (b) { if (this.own.fn && b.overlay === this.own.fn) b.overlay = null; if (this.own.leaned === b) { b.group.rotation.x = 0; b.group.rotation.z = 0; b.hold = null; } }
    this.own.fn = null; this.own.p = null; this.own.leaned = null; this.hold = -1; this.holdBy.clear(); this.act = null; this.cam.ok = false;
    this.hideMarks();
    ctx.follow.snapBehind(ctx.player.facing());
  }
  /** The first matches: how it is played, in three lines (then never again on this device). */
  private tips(ctx: GameCtx) {
    let n = 0;
    try { n = Number(localStorage.getItem('dakarrek.camp.tips') ?? '0') || 0; if (n >= 2) return; localStorage.setItem('dakarrek.camp.tips', String(n + 1)); } catch { return; }
    const lines = ['PASSE vers un coéquipier · TIR : maintiens pour doser, vise avec le stick', 'DRIBBLE : stick sur le côté = passement de jambes, face au défenseur = petit pont', 'Sans le ballon : TACLE au bon moment, GLISSÉ en dernier recours, APPEL pour le demander'];
    lines.forEach((l, i) => setTimeout(() => { if (this.live) ctx.toast(l); }, 4000 + i * 6500));
  }
  private hideMarks() { for (const m of [this.ball, this.blob, this.ring, this.mark, this.target]) if (m) m.visible = false; }

  /** A solo match's end: the score, another one or not. */
  private soloResult() {
    const ctx = this.ctx, L = this.local; if (!L) return;
    const sc = L.match.score, won = L.match.winner === 0, draw = L.match.winner === null;
    const done = () => { ctx.hud.closeModal(); ctx.setMode('play'); };
    this.localOverT = -1e9; this.log.results++;
    ctx.menu(draw ? 'Match nul' : won ? 'Victoire !' : 'Défaite', `${scoreText(L.teams(), sc)} · niveau ${LEVELS[L.level]}`, [
      { icon: '🔁', label: 'Rejouer', detail: 'Même terrain, mêmes règles', onPick: () => { done(); this.endSolo(); this.stop(ctx); this.live = false; this.startSolo(); } },
      ...(won && L.level < 2 ? [{ icon: '🔥', label: `Rejouer en ${LEVELS[L.level + 1]}`, onPick: () => { done(); this.prefs.level = (L.level + 1) as 1 | 2; this.endSolo(); this.stop(ctx); this.live = false; this.startSolo(); } }] : []),
      { icon: '🚪', label: 'Quitter le terrain', onPick: () => { done(); this.endSolo(); } },
    ]);
  }
  /** Leaves the solo match being played (the band's ✕). */
  private quitSolo() {
    const ctx = this.ctx; if (!this.local) return;
    const done = () => { ctx.hud.closeModal(); ctx.setMode('play'); };
    ctx.menu('Quitter le match ?', 'Le match solo s’arrête ici.', [
      { icon: '⚽', label: 'Continuer à jouer', onPick: done },
      { icon: '🚪', label: 'Quitter', onPick: () => { done(); this.endSolo(); } },
    ]);
  }

  /** Before kick-off: a ready player who walks away from the pitch is made « Pas prêt » (the fee given back) — nobody is carried to it. */
  private lobbyCare(ctx: GameCtx, l: CampLobbyView, dt: number) {
    const c = campSession.client!;
    if (l.state === 'over') this.wasPlay = false;
    if (l.state !== 'lobby') { this.awayT = 0; return; }
    this.wasPlay = false;
    const seat = l.players.find(p => p.tag === c.state.me);
    const ready = !!seat && (seat.ready || seat.hold === 'held');
    if (!ready || !ctx.world() || this.atPitch(AWAY_M)) { this.awayT = 0; this.unreadyAsked = false; return; }
    this.awayT += dt;
    if (this.awayT < 2.5 || this.unreadyAsked || c.state.status !== 'open') return;
    this.unreadyAsked = true;
    void c.unready().then(r => { if (r.ok) ctx.toast(`Tu t’es éloigné du terrain : tu n’es plus prêt.${l.terms.fee ? ' Ta mise t’est rendue.' : ''}`); else this.unreadyAsked = false; });
  }
  /** The end of the server's match, once its result has arrived (never before). */
  private result(ctx: GameCtx) {
    const c = campSession.client;
    const r = c?.state.result, l = c?.state.lobby;
    if (!c || !r || !l || l.match !== campSession.mine || this.resultShown === l.match) return;
    this.resultShown = l.match; this.log.results++; this.overAt = performance.now();
    const me = l.players.find(p => p.tag === c.state.me);
    const v = resultView(r, { me: c.state.me, team: me?.team ?? null, teams: l.teams, names: t => l.players.find(p => p.tag === t)?.name ?? null });
    const match = l.match;
    ctx.hud.offer({ icon: v.icon, title: v.title, line: [v.score, ...v.lines].filter(Boolean).join(' · '), keep: true,
      actions: [{ label: 'Voir le résultat', primary: true, run: () => { phoneHooks.openPhone?.(`grandcamp:${match}`); } }] }, 20000);
    campSession.shown(match);
  }

  // ------------------------------------------------------------------ the bodies
  private ballAt() { const b = this.view?.ball; return b ? { x: b.x, z: b.z } : { x: 0, z: 0 }; }
  private ballFn = () => this.ballAt();
  private ballWorld(v: CampView, out: THREE.Vector3) { const pt = this.pitch!; return out.set(pt.x + v.ball.x, PITCH_GRASS + Math.max(BALL_R, v.ball.h), pt.z + v.ball.z); }
  private drawBodies(v: CampView, dt: number) {
    const pt = this.pitch!, mySid = this.feed!.me();
    let made = 0;
    const frame = performance.now();
    for (const p of v.players) {
      if (p.sid === mySid) continue;
      let b = this.bodies.get(p.sid);
      const who = this.cast.get(p.sid), team = (who?.team ?? p.team ?? 0) as 0 | 1, key = `${team}:${who?.look ?? 0}:${who?.app ?? ''}:${who?.keeper ? 1 : 0}`;
      if (b && b.key !== key) { this.dropBody(b); this.bodies.delete(p.sid); b = undefined; }
      if (!b) {
        if (made >= MAKE_PER_FRAME || !humanoidReady() || !this.group) continue;
        made++; this.log.made++;
        const h = new Humanoid(this.kit(who ? { look: who.look, ...(who.app ? { app: who.app } : {}) } : { look: 0 }, team, !!who?.keeper));
        h.group.name = 'humanoid_v2'; h.group.userData.campSid = p.sid;
        this.group.add(h.group);
        const nb: Body = { sid: p.sid, h, key, mem: newPoseMem(), seen: frame, p: null, fn: () => {} };
        nb.fn = (hh: Humanoid) => { const q = nb.p, vv = this.view; if (q && vv) this.gap(poseState(hh, nb.mem, q, this.ballWorld(vv, BW))); };
        this.bodies.set(p.sid, b = nb);
      }
      b.seen = frame; b.p = p;
      const h = b.h;
      h.group.visible = true;
      h.group.position.set(pt.x + p.x, PITCH_FEET, pt.z + p.z);
      h.group.rotation.y = p.f;
      poseLean(h, b.mem, p, dt, PITCH_FEET);
      h.hold = poseClip(p);
      h.overlay = posed(p) ? b.fn : null;
      h.animate(dt, p.st === ST.slide || p.st === ST.down || p.st === ST.dive ? 0 : Math.hypot(p.vx, p.vz));
    }
    for (const [sid, b] of this.bodies) if (b.seen !== frame) { this.dropBody(b); this.bodies.delete(sid); }
  }
  private gap(g: number | null) { if (g === null) return; this.log.kicks++; this.log.gaps.push(+g.toFixed(3)); if (this.log.gaps.length > 200) this.log.gaps.shift(); }
  /** A player's look in their team's shirt (a keeper: the keeper's colour). */
  private kit(p: { look: number; app?: string }, team: 0 | 1, keeper: boolean): PersonLook {
    return { ...peerLook(p), style: 'tee', top: keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team], pattern: 'uni', accent: 0xffffff, bottom: keeper ? 0x16181d : 0x1c1c1f, shoes: 0xf2f2ec };
  }
  /** My own body: doing what the match says mine does, in my team's shirt. */
  private ownBody(ctx: GameCtx, v: CampView, dt: number) {
    const h = ctx.player.body(), me = this.feed!.me();
    if (!h) return;
    const p = v.players.find(q => q.sid === me) ?? null;
    this.own.p = p;
    if (!this.own.fn) this.own.fn = (body: Humanoid) => { const q = this.own.p, vv = this.view; if (q && vv) this.gap(poseState(body, this.own.mem, q, this.ballWorld(vv, BW))); };
    if (p) {
      h.overlay = posed(p) ? this.own.fn : h.overlay === this.own.fn ? null : h.overlay;
      const clip = poseClip(p);
      if (clip || this.own.leaned === h) h.hold = clip;
      poseLean(h, this.own.mem, p, dt, h.group.position.y);
      this.own.leaned = h;
    }
    const team = this.own.team;
    if (team === null || this.own.dressed === h) return;
    this.own.dressed = h;
    if (h.body === 'v4') h.setLook({ ...avatarLook(campSessionLook()), top: TEAM_COLORS[team], pattern: 'uni' });
    else { const a = ctx.state.data.appearance; if (a) h.setAppearance({ ...a, outfit: 0, color: team === 0 ? 2 : 3 }); }
  }
  private undressOwn(ctx: GameCtx) {
    const h = this.own.dressed; this.own.dressed = null;
    if (!h || h !== ctx.player.body()) return;
    if (h.body === 'v4') h.setLook(avatarLook(campSessionLook())); else h.setAppearance(ctx.state.data.appearance);
  }

  // ------------------------------------------------------------------ the ball, the marks
  private drawBall(v: CampView, dt: number) {
    const ball = this.ball, blob = this.blob, pt = this.pitch!;
    if (!ball) return;
    ball.visible = true;
    const h = Math.max(BALL_R, v.ball.h);
    ball.position.set(pt.x + v.ball.x, PITCH_GRASS + h + BALL_R * (BALL_SCALE - 1), pt.z + v.ball.z);
    const sp = Math.hypot(v.ball.vx, v.ball.vz);
    if (sp > 0.01) { AXIS.set(v.ball.vz, 0, -v.ball.vx).divideScalar(sp); QB.setFromAxisAngle(AXIS, (sp * dt) / BALL_R); ball.quaternion.premultiply(QB); }
    if (blob) { blob.visible = true; blob.position.set(pt.x + v.ball.x, PITCH_GRASS + 0.012, pt.z + v.ball.z); const s = 1 + Math.min(2.2, (h - BALL_R) * 0.5); blob.scale.setScalar(s); (blob.material as THREE.MeshBasicMaterial).opacity = 0.34 / s; }
  }
  /** My ring and marker, the ring of the teammate a pass would go to. */
  private drawMarks(v: CampView, dt: number) {
    const pt = this.pitch!, ring = this.ring, mark = this.mark, tg = this.target, team = this.myTeam();
    void dt;
    if (!ring || !mark || !tg || !v.me || team === null) return;
    const col = TEAM_COLORS[team];
    ring.visible = true; mark.visible = false;
    ring.position.set(pt.x + this.glide.x, PITCH_GRASS + 0.02, pt.z + this.glide.z);
    (ring.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
    const charge = this.hold >= 0 ? clamp(this.hold / SHOT_FULL, 0, 1) : 0;
    ring.scale.setScalar(1 + charge * 0.55);
    (ring.material as THREE.MeshBasicMaterial).color.setHex(charge > 0 ? 0xf2c12e : 0xffffff);
    mark.position.set(pt.x + this.glide.x, PITCH_FEET + 2.25 + Math.sin(performance.now() / 260) * 0.06, pt.z + this.glide.z);
    (mark.material as THREE.MeshBasicMaterial).color.setHex(col);
    // the pass's teammate, while I have the ball
    const me = this.feed!.me(), has = v.own === me;
    let best: CampViewPlayer | null = null, bs = Infinity;
    if (has) for (const q of v.players) {
      if (q.sid === me || q.team !== team) continue;
      const dx = q.x - v.ball.x, dz = q.z - v.ball.z, D = Math.hypot(dx, dz);
      if (D < 2 || D > 34) continue;
      const ang = Math.abs(wrapPi(Math.atan2(dx, dz) - this.face));
      if (ang > 0.85) continue;
      const sc = ang * 9 + D * 0.12 + (q.sid >= CAMP_KEEPER_SID ? 4 : 0);
      if (sc < bs) { bs = sc; best = q; }
    }
    tg.visible = !!best;
    if (best) tg.position.set(pt.x + best.x, PITCH_GRASS + 0.02, pt.z + best.z);
  }
  /** A ball in the net: the mesh round it is pushed out and swings back (a few vertices of the nets' one mesh). */
  private netHit(v: CampView) {
    const pt = this.pitch!;
    if (!this.net) {
      const mesh = this.ctx.scene.getObjectByName('football_nets') as THREE.Mesh | undefined;
      if (!mesh?.geometry) return;
      this.net = { mesh, rest: new Float32Array(mesh.geometry.getAttribute('position').array as Float32Array), x: 0, y: 0, z: 0, t: -1 };
    }
    const n = this.net;
    n.x = pt.x + v.ball.x; n.y = PITCH_GRASS + Math.max(0.3, v.ball.h); n.z = pt.z + v.ball.z; n.t = 0;
  }
  private netSwing(dt: number) {
    const n = this.net; if (!n || n.t < 0) return;
    n.t += dt;
    const pos = n.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array, R = n.rest;
    const amp = n.t > 1.6 ? 0 : 0.55 * Math.exp(-n.t * 2.6) * Math.cos(n.t * 13), out = Math.sign(n.x - this.pitch!.x);
    for (let i = 0; i < a.length; i += 3) {
      const d = Math.hypot(R[i] - n.x, R[i + 1] - n.y, R[i + 2] - n.z), deep = Math.min(1, Math.max(0, (Math.abs(R[i] - this.pitch!.x) - PITCH.hx) / 0.5));
      const w = d < 2.4 ? (1 - d / 2.4) ** 2 * deep : 0;
      a[i] = R[i] + out * amp * w; a[i + 1] = R[i + 1] - Math.abs(amp) * 0.25 * w; a[i + 2] = R[i + 2];
    }
    pos.needsUpdate = true;
    if (n.t > 1.6) n.t = -1;
  }
  /** The foot's taps on a dribbled ball (no event says them): heard when the ball's speed jumps on the ground. */
  private taps(v: CampView) {
    const b = v.ball, L = this.lastBall;
    const dv = Math.hypot(b.vx - L.vx, b.vz - L.vz);
    if (dv > 1.6 && b.h < 0.4 && v.phase === 'play' && v.own >= 0) this.sound.kick(0.1);
    if (L.vh < -2 && b.vh > 0.5 && b.h < 0.4) this.sound.kick(0.12);                    // a bounce
    L.vx = b.vx; L.vz = b.vz; L.vh = b.vh;
  }

  /** A match event: the sounds, the moments (a goal, half time, full time), a line for the rest. */
  private onEvent(e: CampEvent) {
    const feed = this.feed, ctx = this.ctx;
    if (!feed || !ctx) return;
    const S = this.sound, me = feed.me();
    switch (e.k) {
      case 'pass': S.kick(e.d === 'lob' || e.d === 'clear' ? 0.6 : 0.35); break;
      case 'shot': S.kick(0.95); break;
      case 'tackle': case 'slide': case 'block': S.tackle(); break;
      case 'post': S.post(); S.crowd('ooh'); break;
      case 'save': S.tackle(); S.crowd(e.d === 'parry' ? 'ooh' : 'clap'); break;
      case 'goal': S.net(); S.crowd('goal'); this.cam.shake = 0.5; if (this.view && this.live) this.netHit(this.view); break;
      case 'out': S.whistle(1); break;
      case 'half': S.whistle(2); break;
      case 'full': S.whistle(3); break;
      case 'kickoff': if (this.live) S.whistle(1); break;
      case 'skill': if (e.who === me && e.d === 'nutmeg') ctx.toast('🔥 Petit pont !'); break;
    }
    if (!this.live || e.k === 'kickoff') return;
    const name = (sid: number) => this.cast.get(sid)?.name ?? null;
    const m = momentOf(e, feed.teams(), name, me);
    if (!m) return;
    this.log.moments.push(`${e.k}:${m.title}`); if (this.log.moments.length > 60) this.log.moments.shift();
    if (e.k === 'goal') { this.log.lastGoal = m.line; football.cheer(); }
    if (m.big) ctx.hud.moment({ icon: m.icon, title: m.title, lines: m.line ? [m.line] : [] }, e.k === 'full' ? 4000 : 2400);
    else ctx.toast(`${m.icon} ${m.title}${m.line ? ` · ${m.line}` : ''}`);
  }

  // ------------------------------------------------------------------ PASSE · TIR · DRIBBLE, the band
  private press(a: 'pass' | 'dribble') { if (!this.live) return; this.act = { a, p: 0.5 }; }
  private holdOn(by: string) {
    if (!this.live) return;
    // without the ball the shot button is a slide: at once, nothing to dose
    const v = this.view, me = this.feed?.me();
    if (v && me !== null && me !== undefined && v.ownTeam !== -1 && v.ownTeam !== this.myTeam() && v.own !== me) { this.act = { a: 'shot', p: 0.5 }; return; }
    this.holdBy.add(by); if (this.hold < 0) this.hold = 0;
  }
  private holdOff(by: string) {
    if (!this.holdBy.delete(by) || this.holdBy.size || this.hold < 0) return;
    const p = clamp(this.hold / SHOT_FULL, 0.12, 1); this.hold = -1;
    if (this.live) this.act = { a: 'shot', p };
  }
  /** A controller: A passes, X or B shoots (held), Y or a shoulder button dribbles. */
  private gamepad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null, g = pads ? [...pads].find(p => !!p && p.connected) : null;
    if (!g) return;
    const B = (i: number) => !!g.buttons[i]?.pressed, P = this.pads;
    const pass = B(0), shot = B(1) || B(2), skill = B(3) || B(4) || B(5);
    if (pass && !P.pass) this.press('pass');
    if (skill && !P.skill) this.press('dribble');
    if (shot && !P.shot) this.holdOn('pad'); else if (!shot && P.shot) this.holdOff('pad');
    P.pass = pass; P.shot = shot; P.skill = skill;
  }
  private makePad() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    const pad = document.createElement('div');
    pad.id = 'campPad'; pad.className = 'cp'; pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', 'Passe, dribble, tir');
    pad.innerHTML = `<button type="button" class="cp-b cp-pass" data-a="pass" aria-label="Passe"><span class="cp-ic" aria-hidden="true">↗</span><b>PASSE</b><kbd aria-hidden="true">E</kbd></button>
      <button type="button" class="cp-b cp-dribble" data-a="dribble" aria-label="Dribble"><span class="cp-ic" aria-hidden="true">»</span><b>DRIBBLE</b><kbd aria-hidden="true">C</kbd></button>
      <button type="button" class="cp-b cp-shot" data-a="shot" aria-label="Tir : maintenir pour doser"><i class="cp-fill" aria-hidden="true"></i><span class="cp-ic" aria-hidden="true">🥅</span><b>TIR</b><kbd aria-hidden="true">F</kbd></button>`;
    if (typeof pad.addEventListener !== 'function') return;
    for (const b of pad.querySelectorAll<HTMLButtonElement>('.cp-b')) {
      const a = b.dataset.a as CampAction;
      b.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
        b.classList.add('down');
        this.log.taps[a]++;
        if (a === 'shot') this.holdOn(`p${e.pointerId}`); else this.press(a);
      });
      const up = (e: PointerEvent) => { b.classList.remove('down'); if (a === 'shot') this.holdOff(`p${e.pointerId}`); b.blur(); };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(ev, up);
      b.addEventListener('contextmenu', e => e.preventDefault());
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
    }
    this.pad = pad;
  }
  private showPad(on: boolean) {
    const pad = this.pad; if (!pad) return;
    if (on && !pad.isConnected) { const bar = document.getElementById('actbar'); if (!bar) return; bar.appendChild(pad); }
    if (on !== this.padShown) { this.padShown = on; pad.classList.toggle('on', on); if (!on) { this.holdBy.clear(); this.hold = -1; } }
    if (!on) return;
    const shot = pad.querySelector<HTMLElement>('.cp-shot');
    if (shot) { const pct = this.hold >= 0 ? Math.round(clamp(this.hold / SHOT_FULL, 0, 1) * 20) * 5 : 0; shot.style.setProperty('--p', `${pct}%`); shot.classList.toggle('charge', this.hold >= 0); }
    // what the three buttons do now: with the ball, without it (their ball: tackle and slide; ours: call for it)
    const v = this.view, me = this.feed?.me() ?? null, team = this.myTeam();
    const mode = !v || me === null ? 'ball' : v.own === me || v.ownTeam === -1 ? 'ball' : v.ownTeam === team ? 'mate' : 'def';
    if (mode === this.padKey) return;
    this.padKey = mode; pad.dataset.mode = mode;
    const set = (sel: string, ic: string, label: string) => { const el = pad.querySelector(sel); if (el) { el.querySelector('.cp-ic')!.textContent = ic; el.querySelector('b')!.textContent = label; el.setAttribute('aria-label', label); } };
    set('.cp-pass', mode === 'mate' ? '✋' : '↗', mode === 'mate' ? 'APPEL' : 'PASSE');
    set('.cp-dribble', mode === 'def' ? '🦶' : '»', mode === 'def' ? 'TACLE' : 'DRIBBLE');
    set('.cp-shot', mode === 'def' ? '⤵' : '🥅', mode === 'def' ? 'GLISSÉ' : 'TIR');
  }
  private makeBand() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    const b = document.createElement('div');
    b.id = 'campBand'; b.className = 'cb'; b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
    b.innerHTML = '<span class="cb-row"><i class="cb-d t0" aria-hidden="true"></i><b class="cb-n0"></b><span class="cb-sc"></span><b class="cb-n1"></b><i class="cb-d t1" aria-hidden="true"></i><button type="button" class="cb-x" aria-label="Quitter le match">✕</button></span><small class="cb-st"></small>';
    if (typeof b.addEventListener === 'function') b.querySelector('.cb-x')?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); this.quitSolo(); });
    this.band = b;
  }
  private drawBand(playing: boolean, l: CampLobbyView | null) {
    const b = this.band; if (!b) return;
    const c = campSession.client, v = this.view, feed = this.feed;
    let teams: [string, string], sc: [number, number], st: string, net = '';
    if (playing && feed?.kind === 'local') {
      teams = feed.teams(); sc = v?.score ?? [0, 0];
      st = v ? (v.phase === 'over' ? 'Terminé' : `${clockText(v.clock)} · ${v.phase === 'half' ? 'mi-temps' : v.half === 1 ? '1re mi-temps' : '2e mi-temps'}`) : 'Coup d’envoi…';
    } else {
      const recent = !!c?.state.result && performance.now() - this.overAt < 10_000;
      const ours = !!l && (l.match === campSession.mine || l.match === this.resultShown);
      const show = !!c && ours && (playing || (l!.state === 'over' && (recent || !c.state.result)) && this.wasOrIs());
      if (!show) { if (b.classList.contains('on')) { b.classList.remove('on'); this.bandKey = ''; } return; }
      net = c!.state.status === 'open' ? '' : 'Reconnexion…';
      teams = l!.teams; sc = c!.state.result?.score ?? v?.score ?? [0, 0];
      st = net || (l!.state === 'over' ? (c!.state.result ? 'Terminé' : 'Fin du match · résultat en attente du serveur…')
        : v ? `${clockText(v.clock)} · ${v.phase === 'half' ? 'mi-temps' : v.half === 1 ? '1re mi-temps' : '2e mi-temps'}` : 'Coup d’envoi…');
    }
    if (!b.isConnected) document.getElementById('ui')?.appendChild(b);
    const key = `${teams.join('|')}|${sc.join('-')}|${st}|${!!net}|${feed?.kind}`;
    if (key === this.bandKey) { b.classList.add('on'); return; }
    this.bandKey = key;
    b.querySelector('.cb-n0')!.textContent = teams[0]; b.querySelector('.cb-n1')!.textContent = teams[1];
    b.querySelector('.cb-sc')!.textContent = `${sc[0]} – ${sc[1]}`;
    const s = b.querySelector<HTMLElement>('.cb-st')!; s.textContent = st; s.classList.toggle('net', !!net);
    b.classList.toggle('solo', feed?.kind === 'local');
    b.setAttribute('aria-label', `${scoreText(teams, sc)} · ${st}`);
    b.classList.add('on');
  }
  private wasOrIs() { return this.live || this.wasPlay || (!!this.resultShown && this.resultShown === campSession.client?.state.match) || !!campSession.client?.state.roster; }

  // ------------------------------------------------------------------ cleaning up
  private dropBody(b: Body) {
    const h = b.h, materials = new Set<THREE.Material>(), skeletons = new Set<THREE.Skeleton>();
    h.group.traverse(o => { const m = o as THREE.SkinnedMesh;
      if (m.isMesh) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat instanceof THREE.MeshLambertMaterial) materials.add(mat);
      if (m.isSkinnedMesh) skeletons.add(m.skeleton);
    });
    h.group.removeFromParent();
    for (const mat of materials) mat.dispose(); for (const s of skeletons) s.dispose();
    h.dispose();
  }
  private dropBodies() { for (const b of this.bodies.values()) this.dropBody(b); this.bodies.clear(); }
  private freeBall() {
    const b = this.ball;
    for (const m of [this.blob, this.ring, this.target, this.mark]) if (m) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.blob = this.ring = this.target = this.mark = null;
    if (!b) return;
    this.ball = null; b.removeFromParent();
    const m = b.material as THREE.MeshLambertMaterial;
    b.geometry.dispose(); m.map?.dispose(); m.dispose();
  }

  // ------------------------------------------------------------------ checks (window.__dakar, ?debug)
  debug(): Record<string, unknown> {
    return {
      grandCamp: {
        info: () => {
          const c = campSession.client, v = this.view, s = c?.state, pt = this.pitch;
          const foreign = [...this.bodies.values()].map(b => ({ sid: b.sid, full: b.h.group.visible && (b.h.group.children.find(o => o.name === 'Scene') ?? b.h.group.children[0])?.visible !== false }));
          return {
            enabled: campSession.enabled, mine: campSession.mine, live: this.live, feed: this.feed?.kind ?? null, status: s?.status ?? null, match: s?.match ?? null, state: s?.lobby?.state ?? null, sid: this.feed?.me() ?? s?.sid ?? null,
            phase: v?.phase ?? null, clock: v ? +v.clock.toFixed(1) : null, score: s?.result?.score ?? v?.score ?? null, result: s?.result ?? null, money: s?.money.map(m => ({ ...m })) ?? [],
            me: v?.me && pt ? { x: +(pt.x + v.me.x).toFixed(2), z: +(pt.z + v.me.z).toFixed(2) } : null, pos: this.ctx ? { x: +this.ctx.player.pos.x.toFixed(2), z: +this.ctx.player.pos.z.toFixed(2) } : null,
            ball: v && pt ? { x: +(pt.x + v.ball.x).toFixed(2), z: +(pt.z + v.ball.z).toFixed(2), own: v.own } : null, pitch: pt, hub: this.hub,
            players: v?.players.length ?? 0, bodies: this.bodies.size, full: foreign.filter(f => f.full).length, figures: foreign.filter(f => !f.full).length,
            pad: this.padShown, padMode: this.padKey, band: this.band?.classList.contains('on') ? this.band.textContent : null, atPitch: this.atPitch(NEAR_M), hold: +this.hold.toFixed(2),
            log: { ...this.log, sent: { ...this.log.sent }, taps: { ...this.log.taps }, moments: [...this.log.moments], gaps: this.log.gaps.slice(-20) }, sounds: { ...this.sound.played },
            wire: c ? Object.fromEntries(Object.entries(c.wire).map(([k, w]) => [k, { ...w }])) : {}, events: s?.events.length ?? 0,
          };
        },
        inviteTags: (tags: string[]) => campSession.invite(tags),
        leaveAndForget: async () => { const r = await campSession.leave(); (campSession as unknown as { forget(): void }).forget(); campSession.client?.close(); return r; },
        organize: (terms: Parameters<typeof campSession.create>[0]) => campSession.create(terms),
        /** Scene setting for the checks: the lobbies listed here, a place taken in one, « Prêt », the organizer's « Lancer le match ». */
        list: () => campSession.list(),
        join: async (match: string, team?: 0 | 1) => { campSession.view(match); for (let i = 0; i < 100 && campSession.client?.state.lobby?.match !== match; i++) await new Promise(r => setTimeout(r, 50)); return campSession.join(team); },
        ready: () => campSession.ready(),
        go: () => campSession.client?.go() ?? null,
        lobby: () => campSession.client?.state.lobby ?? null,
        dropSocket: (holdMs = 0) => {
          const c = campSession.client as unknown as { ws: WebSocket | null; attempt: number; drop(code: number, reason: string): void } | null, had = !!c?.ws;
          if (c && holdMs > 0) c.attempt = Math.max(c.attempt, holdMs >= 5000 ? 4 : holdMs >= 2500 ? 3 : 2);
          c?.drop(4003, 'Dropped (check)');
          return had;
        },
        view: () => {
          const v = this.view, pt = this.pitch, f = this.feed; if (!v || !pt || !f) return null;
          return { sid: f.me(), own: v.own, ownTeam: v.ownTeam, taker: v.taker, phase: v.phase, clock: v.clock, score: v.score, ball: { x: pt.x + v.ball.x, z: pt.z + v.ball.z, h: v.ball.h, vx: v.ball.vx, vz: v.ball.vz }, me: v.me ? { x: pt.x + v.me.x, z: pt.z + v.me.z, f: v.me.f } : null,
            players: v.players.map(p => ({ sid: p.sid, team: p.team, x: pt.x + p.x, z: pt.z + p.z, st: p.st, k: KICK_KINDS[p.k] })), team: this.myTeam() };
        },
        /** A solo match now (the checks, the preview): the player is put at the pitch first. */
        solo: (o?: Parameters<GrandCamp['startSolo']>[0]) => this.startSolo(o),
        endSolo: () => this.endSolo(),
        /** The solo match's engine itself (the checks stage a shot, a duel). */
        engine: () => this.local?.match.sim ?? null,
        /** The solo match's own numbers (the engine's statistics, its events so far). */
        soloStats: () => this.local ? { stats: { ...this.local.match.sim.stats }, score: this.local.match.score, clock: this.local.match.clock, phase: this.local.match.phase, events: this.local.match.events.length } : null,
        /** An action as the pad would ask it (the checks' scripted player). */
        tap: (a: CampAction, p = 0.5) => { this.act = { a, p }; },
      },
    };
  }
}

/** The server's match as a feed: the roster's people from the lobby (their look, their name), the AI's bodies from the match's seed. */
class OnlineFeed implements CampFeed {
  readonly kind = 'online' as const;
  private list: FeedPlayer[] = []; private n = -1;
  constructor(private c: CampClient) {}
  get hub(): HubId { return this.c.state.lobby?.terms.hub ?? 'corniche'; }
  teams(): [string, string] { return this.c.state.lobby?.teams ?? ['Rouge', 'Jaune']; }
  me() { return this.c.state.sid; }
  cast(): FeedPlayer[] {
    const s = this.c.state, r = s.roster ?? [], l = s.lobby;
    if (r.length === this.n) return this.list;
    this.n = r.length;
    const seed = parseInt((s.match ?? '0').slice(0, 8), 16) | 0, used = new Set<string>();
    this.list = r.map(e => {
      const who = e.tag ? l?.players.find(p => p.tag === e.tag) : undefined;
      if (who && !e.ai) return { sid: e.sid, team: e.team, keeper: false, ai: false, name: who.name, look: who.look, app: who.app ?? null, tag: who.tag };
      let a = campAiPlayer(seed, e.sid);
      for (let i = 1; used.has(a.name) && i < 30; i++) a = campAiPlayer(seed + i, e.sid);
      used.add(a.name);
      return { sid: e.sid, team: e.team, keeper: !!e.keeper, ai: true, name: a.name, look: a.look };
    });
    return this.list;
  }
  view() { return this.c.view(); }
  body() { return this.c.predict(); }
  input(mx: number, mz: number, f: number, a?: CampAction, p?: number) { this.c.input(mx, mz, f, a, p); }
  onEvent(fn: (e: CampEvent) => void) { return this.c.onEvent(fn); }
}

const placeName = (hub: HubId | null | undefined) => (hub ? (HUB_NAMES[hub] ?? hub).split(' · ')[0] : 'Dakar');
const campSessionLook = () => campSession.profile()?.look ?? 0;

export const grandCamp = new GrandCamp();
