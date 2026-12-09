import { PITCH, type PitchDims } from '../game/footballSim';

/**
 * The four ways to play on the one football engine (src/multiplayer/campEngine.ts):
 *
 *  - Petit Camp — Senegal's street football: small goals (1.8 × 0.9 m at three a side, 2 × 1 m at five; a metal frame), nobody in goal, a compact pitch marked inside the
 *    neighbourhood's own ground (26 × 16 m at 3 a side, 34 × 22 m at 5 a side), no offside. Scoring is a matter of precision and combinations.
 *  - Grand Camp — the Navétanes: 7 a side on a 60 × 40 m ground, 11 a side on a full 100 × 64 m pitch, a keeper each, offside, formations.
 *
 * A format is data: the pitch and its goals, how many a side, the shapes a side may play, the rules, the match's length. The engine, the AI, the
 * server, the client's prediction and the drawing all read the pitch they are given — nothing assumes the street pitch.
 */
export type CampFormat = 'petit3' | 'petit5' | 'grand7' | 'grand11';
export const CAMP_FORMATS: readonly CampFormat[] = ['petit3', 'petit5', 'grand7', 'grand11'];
export const isCampFormat = (v: unknown): v is CampFormat => typeof v === 'string' && (CAMP_FORMATS as readonly string[]).includes(v);

/** A shape: the outfield places (team frame, a share of the half length toward the goal attacked, a share of the half width), back to front, and
 *  the kind of footballer each place wants (src/multiplayer/campEngine.ts ARCHETYPES). */
export interface Formation { name: string; pos: readonly (readonly [number, number])[]; roles: readonly ('defender' | 'winger' | 'playmaker' | 'striker' | 'allrounder')[] }

const F = (name: string, pos: [number, number][], roles: Formation['roles']): Formation => ({ name, pos, roles });
/** Grand Camp's shapes. 7 a side: six outfield; 11 a side: ten. */
export const FORMATIONS: Record<string, Formation> = {
  '2-3-1': F('2-3-1', [[-0.62, -0.32], [-0.62, 0.32], [-0.2, -0.62], [-0.24, 0], [-0.2, 0.62], [0.3, 0]], ['defender', 'defender', 'winger', 'playmaker', 'winger', 'striker']),
  '3-2-1': F('3-2-1', [[-0.64, -0.5], [-0.68, 0], [-0.64, 0.5], [-0.24, -0.3], [-0.24, 0.3], [0.3, 0]], ['defender', 'defender', 'defender', 'playmaker', 'allrounder', 'striker']),
  '2-2-2': F('2-2-2', [[-0.62, -0.34], [-0.62, 0.34], [-0.26, -0.38], [-0.26, 0.38], [0.24, -0.3], [0.26, 0.3]], ['defender', 'defender', 'playmaker', 'allrounder', 'winger', 'striker']),
  '4-3-3': F('4-3-3', [[-0.6, -0.68], [-0.66, -0.24], [-0.66, 0.24], [-0.6, 0.68], [-0.3, -0.36], [-0.36, 0], [-0.3, 0.36], [0.2, -0.66], [0.3, 0], [0.2, 0.66]],
    ['allrounder', 'defender', 'defender', 'allrounder', 'playmaker', 'defender', 'playmaker', 'winger', 'striker', 'winger']),
  '4-4-2': F('4-4-2', [[-0.6, -0.68], [-0.66, -0.24], [-0.66, 0.24], [-0.6, 0.68], [-0.26, -0.66], [-0.3, -0.2], [-0.3, 0.2], [-0.26, 0.66], [0.26, -0.18], [0.28, 0.18]],
    ['allrounder', 'defender', 'defender', 'allrounder', 'winger', 'playmaker', 'defender', 'winger', 'striker', 'striker']),
  '4-2-3-1': F('4-2-3-1', [[-0.6, -0.68], [-0.66, -0.24], [-0.66, 0.24], [-0.6, 0.68], [-0.4, -0.2], [-0.4, 0.2], [-0.06, -0.6], [-0.04, 0], [-0.06, 0.6], [0.32, 0]],
    ['allrounder', 'defender', 'defender', 'allrounder', 'defender', 'playmaker', 'winger', 'playmaker', 'winger', 'striker']),
};

/** The pitches: the street pitch (src/game/footballSim.ts PITCH, the city's own), the 7-a-side ground, the full pitch. Goals: 6 × 2.48 m on the
 *  street, 5 × 2 m at 7 a side, 7.32 × 2.44 m at 11 a side. */
export const PITCHES: Record<'street' | 'mini3' | 'mini5' | 'seven' | 'full', PitchDims> = {
  street: PITCH,
  // Petit Camp: the small goals (posts 1.8 m apart and the bar at 0.9 m at three a side, 2 m and 1 m at five; thin tube), the pitch sized to the players (about 70 m² each)
  mini3: { hx: 13, hz: 8, post: 0.9, postR: 0.03, bar: 0.9, net: 0.7, back: 0.45, ex: 14.6, ez: 9.6, street: true },
  mini5: { hx: 17, hz: 11, post: 1.0, postR: 0.03, bar: 1.0, net: 0.7, back: 0.45, ex: 18.6, ez: 12.6, street: true },
  seven: { hx: 30, hz: 20, post: 2.5, postR: 0.08, bar: 2.0, net: 1.2, back: 1.3, ex: 32.5, ez: 22.5 },
  full: { hx: 50, hz: 32, post: 3.66, postR: 0.08, bar: 2.44, net: 1.6, back: 1.6, ex: 53, ez: 35 },
};

export interface FormatSpec {
  id: CampFormat; experience: 'petit' | 'grand'; label: string;
  /** Outfield players a side (a keeper each besides, where the format has keepers). */
  perSide: number;
  /** A keeper in each goal (Grand Camp); Petit Camp's small goals have none. */
  keepers: boolean;
  pitch: PitchDims; offside: boolean;
  /** The shapes a side may choose (empty: the street's own, src/multiplayer/campEngine.ts FORMATION), the first is the default. */
  formations: readonly string[];
  seconds: number; goals: number;
}
export const FORMATS: Record<CampFormat, FormatSpec> = {
  petit3: { id: 'petit3', experience: 'petit', label: '3 c 3', perSide: 3, keepers: false, pitch: PITCHES.mini3, offside: false, formations: [], seconds: 240, goals: 5 },
  petit5: { id: 'petit5', experience: 'petit', label: '5 c 5', perSide: 5, keepers: false, pitch: PITCHES.mini5, offside: false, formations: [], seconds: 240, goals: 5 },
  grand7: { id: 'grand7', experience: 'grand', label: '7 c 7', perSide: 6, keepers: true, pitch: PITCHES.seven, offside: true, formations: ['2-3-1', '3-2-1', '2-2-2'], seconds: 360, goals: 99 },
  grand11: { id: 'grand11', experience: 'grand', label: '11 c 11', perSide: 10, keepers: true, pitch: PITCHES.full, offside: true, formations: ['4-3-3', '4-4-2', '4-2-3-1'], seconds: 480, goals: 99 },
};
/** The format a side count plays when none is named (the street's, as before this file). */
/**
 * Petit Camp's courts, one per district (src/game/campCourt.ts builds them): each its own ground and way of playing. A cage is enclosed — the
 * ball comes back off its walls (wall passes, no kick-ins); an open court keeps its lines. Grand Camp's stadiums are another matter
 * (src/game/campStadium.ts).
 */
export interface CourtSpec { name: string; place: string; ground: 'sand' | 'concrete' | 'turf'; walls: boolean }
export const COURTS: Record<string, CourtSpec> = {
  pikine: { name: 'Terrain de Pikine', place: 'Pikine', ground: 'sand', walls: false },
  plateau: { name: 'La Cage du Plateau', place: 'Plateau', ground: 'concrete', walls: true },
  corniche: { name: 'Court de la Corniche', place: 'Corniche', ground: 'concrete', walls: false },
  mermoz: { name: 'Le Five de Mermoz', place: 'Mermoz', ground: 'turf', walls: true },
  almadies: { name: 'Plage de Ngor', place: 'Ngor', ground: 'sand', walls: false },
};
/** The pitch a format is played on at a court (`court`: a district's id): Petit Camp's cages add their walls; everything else is the format's. */
export interface CourtOptions {
  /** The ball comes back off the walls (a cage's, or boards put round an open court); unset: the court's own way. */
  walls?: boolean;
  /** A keeper each, and the goal a keeper can stand in (3 × 2 m) in place of the small one. */
  keepers?: boolean;
}
export function pitchFor(format: CampFormat, court?: string | null, o: CourtOptions = {}): PitchDims {
  const F = FORMATS[format];
  let P = F.pitch;
  if (F.experience !== 'petit') return P;
  if (o.keepers) P = { ...P, post: 1.5, postR: 0.04, bar: 2, net: 1, back: 0.8 };
  if (!(o.walls ?? !!(court && COURTS[court]?.walls))) return P;
  // (a built cage is square; boards put round an open court have rounded corners — the ball runs round them)
  return { ...P, walls: 3.2, round: court && COURTS[court]?.walls ? 0 : 2.2, ex: P.hx + 0.3, ez: P.hz + 0.3 };
}
export const formatOf = (perSide: number): CampFormat => (perSide >= 10 ? 'grand11' : perSide >= 6 ? 'grand7' : perSide <= 3 ? 'petit3' : 'petit5');

/** A small goal (Petit Camp's): no keeper could stand in it; shots are placed low, the AI defends it with its feet. */
export const smallGoal = (P: PitchDims) => P.post < 1.5;
