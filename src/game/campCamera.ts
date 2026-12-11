/**
 * Petit Camp & Grand Camp — the match camera's settings (client only: nothing here reaches the match or the server).
 *
 * Four ways of filming the match, each fitted to the ground's size (a 40 m street pitch to a 100 m stadium):
 * - `broadcast` (« Télé »): the elevated touchline camera of a televised match — Grand Camp's default;
 * - `tactique`: wider and higher, the shape of both teams in the picture;
 * - `aerienne` (« Aérienne »): high above the pitch, looking almost straight down — the old top-down football games' view: every run, every
 *   gap, both lines in the picture;
 * - `street` (« Rue »): elevated behind the play, looking down the court toward the goal attacked, following the ball (it never turns) — Petit
 *   Camp's default;
 * - `pro`: behind the body I steer, along the pitch toward the goal I attack (it never turns: it only slides — no motion sickness).
 * The player tunes the height and the zoom (−1 … 1 around the preset) and the dynamic effects (shake, breathing in and out with the play); the
 * settings are kept on this device, apart for Petit Camp and for Grand Camp. The stick follows the camera: up on the stick is « away from the
 * camera », so with `pro` up is toward the goal attacked, as it is with the others up the screen (`stickYaw`).
 */
export type CampExperience = 'petit' | 'grand';

export type CamPreset = 'broadcast' | 'tactique' | 'aerienne' | 'street' | 'pro';
export const CAM_PRESETS: readonly CamPreset[] = ['broadcast', 'tactique', 'aerienne', 'street', 'pro'];
export const CAM_LABEL: Record<CamPreset, string> = { broadcast: 'Télé', tactique: 'Tactique', aerienne: 'Aérienne', street: 'Rue', pro: 'Pro' };

export interface CamPrefs { preset: CamPreset; height: number; zoom: number; fx: boolean }
/** A rig: how far (m), how high (degrees above the grass), the lens (vertical fov, degrees), how much of the play's width it follows, the margin it keeps from the goal lines. */
export interface CamRig { dist: number; el: number; fov: number; follow: number; edge: number }

const BASE: Record<CamPreset, CamRig> = {
  // (« Télé » sits closer than it did: the players have presence, their moves read — « Tactique » is the wide one)
  broadcast: { dist: 16.5, el: 32, fov: 38, follow: 0.6, edge: 6 },
  tactique: { dist: 26, el: 52, fov: 38, follow: 0.4, edge: 9 },
  aerienne: { dist: 23, el: 70, fov: 38, follow: 0.9, edge: 10 },
  street: { dist: 16, el: 41, fov: 46, follow: 0.7, edge: 0 },
  pro: { dist: 9.5, el: 19, fov: 50, follow: 1, edge: 0 },
};
/** The street pitch's half length: the presets are drawn for it, and scaled from it. */
const STREET_HX = 20;

export const camDefaults = (exp: CampExperience): CamPrefs => ({ preset: exp === 'grand' ? 'broadcast' : 'street', height: 0, zoom: 0, fx: true });

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const isPreset = (p: unknown): p is CamPreset => typeof p === 'string' && (CAM_PRESETS as readonly string[]).includes(p);

/** A stored value made safe (anything missing or out of range: the default's). */
export function camClean(raw: unknown, exp: CampExperience): CamPrefs {
  const d = camDefaults(exp), r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof CamPrefs, unknown>>;
  const num = (v: unknown, f: number) => typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v * 20) / 20, -1, 1) : f;
  return { preset: isPreset(r.preset) ? r.preset : d.preset, height: num(r.height, d.height), zoom: num(r.zoom, d.zoom), fx: typeof r.fx === 'boolean' ? r.fx : d.fx };
}

/**
 * The rig for a ground of half length `hx`: the preset, scaled (a bigger pitch: further, a little flatter — the collective game in the picture),
 * then the player's height and zoom. `portrait`: a phone held upright sees less width, so the camera goes up and back.
 */
export function camRig(p: CamPrefs, hx: number, portrait = false): CamRig {
  const b = BASE[p.preset], big = Math.sqrt(Math.max(1, hx / STREET_HX));
  if (p.preset === 'street') {
    const dist = b.dist * (1 + (big - 1) * 0.6) * (1 - 0.3 * p.zoom) + (portrait ? 7 : 0);
    return { ...b, dist, el: clamp(b.el + p.height * 10 + (portrait ? 8 : 0), 22, 62), fov: portrait ? 52 : b.fov };
  }
  if (p.preset === 'pro') {
    const dist = b.dist * (1 + (big - 1) * 0.35) * (1 - 0.3 * p.zoom) + (portrait ? 3 : 0);
    return { ...b, dist, el: clamp(b.el + p.height * 7 + (portrait ? 8 : 0), 10, 40) };
  }
  const flat = p.preset === 'aerienne' ? 0 : p.preset === 'tactique' ? 3 : 6;
  // (« Télé » grows less with the ground than « Tactique »: on the full pitch it stays near the play)
  let dist = b.dist * (p.preset === 'broadcast' ? Math.pow(big, 0.8) : p.preset === 'aerienne' ? Math.pow(big, 0.9) : big) * (1 - 0.28 * p.zoom), el = b.el - (big - 1) * flat + p.height * 9;
  if (portrait) { dist += 14 * big; el = Math.max(el, 46); }
  return { dist, el: clamp(el, 14, p.preset === 'aerienne' ? 80 : 72), fov: portrait ? 46 : b.fov, follow: b.follow, edge: portrait ? 6 * big : b.edge * big };
}

/**
 * The yaw the stick is turned by (src/main.ts: up on the stick is (sin yaw, cos yaw)): the direction the camera looks, flattened onto the
 * pitch's axes so that it never drifts with the picture. Touchline cameras look across (side +1: toward −z); `pro` looks down the pitch
 * toward the goal attacked (`attack` +1: toward +x).
 */
export function stickYaw(p: CamPreset, side: 1 | -1, attack: 1 | -1): number {
  if (p === 'pro' || p === 'street') return attack > 0 ? Math.PI / 2 : -Math.PI / 2;
  return side > 0 ? Math.PI : 0;
}

// ------------------------------------------------------------------ kept on this device, apart for each experience
const KEY = 'dakarrek.camp.cam';
type Store = Partial<Record<CampExperience, unknown>>;
function readAll(): Store { try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return s && typeof s === 'object' ? s as Store : {}; } catch { return {}; } }
const memo: Partial<Record<CampExperience, CamPrefs>> = {};
export function loadCam(exp: CampExperience): CamPrefs { return memo[exp] ?? (memo[exp] = camClean(readAll()[exp], exp)); }
export function saveCam(exp: CampExperience, p: Partial<CamPrefs>): CamPrefs {
  const next = camClean({ ...loadCam(exp), ...p }, exp); memo[exp] = next;
  try { localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [exp]: next })); } catch { /* this session only */ }
  return next;
}
export function resetCam(exp: CampExperience): CamPrefs { return saveCam(exp, camDefaults(exp)); }
