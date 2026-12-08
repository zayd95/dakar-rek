import type { Humanoid, PersonLook } from '../actors/humanoid';
import { peerLook } from '../multiplayer/avatars';
import { TEAM_COLORS } from '../ui/phone/apps/campText';

/**
 * Grand Camp: how a player is dressed for a match (src/game/grandCamp.ts draws every body through this). People keep their own face, skin and
 * hair (their look); the match gives the kit: the team's shirt, shorts, socks and boots, a keeper's own colours.
 */
export const KEEPER_COLORS: readonly [number, number] = [0x1a9d54, 0x2a2c33];
/** The look a body is built with: the person's (or an AI player's) look in their team's kit. `sid`: the pitch number (a shirt number, variety). */
export function campKit(p: { look: number; app?: string }, team: 0 | 1, keeper: boolean, sid: number): PersonLook {
  void sid;
  return { ...peerLook(p), style: 'tee', top: keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team], pattern: 'uni', accent: 0xffffff, bottom: keeper ? 0x16181d : 0x1c1c1f, shoes: 0xf2f2ec };
}
/** After the body is built: what the look alone cannot say (nothing yet). */
export function dressKit(h: Humanoid, team: 0 | 1, keeper: boolean, sid: number) { void h; void team; void keeper; void sid; }
