import { ARCHETYPES, PROFILES, type Archetype, type Attr } from '../multiplayer/campEngine';

/** What the screens say about the four kinds of footballer (the numbers are the engine's: src/multiplayer/campEngine.ts PROFILES). */
export const ARCH_TEXT: Record<Archetype, { name: string; short: string; plus: string; minus: string }> = {
  winger: { name: 'Ailier technique', short: 'Ailier', plus: 'Vitesse, crochets, dribble lancé', minus: 'Se fait bousculer, défend peu' },
  playmaker: { name: 'Meneur créatif', short: 'Meneur', plus: 'Passes justes, contrôle propre', minus: 'Léger dans les duels, pas rapide' },
  defender: { name: 'Défenseur physique', short: 'Défenseur', plus: 'Duels, tacles, épaule contre épaule', minus: 'Lent à se retourner, touche lourde' },
  allrounder: { name: 'Joueur complet', short: 'Complet', plus: 'Fiable partout, aucun point faible', minus: 'Le meilleur nulle part' },
  striker: { name: 'Buteur clinique', short: 'Buteur', plus: 'Frappe, démarrage, sang-froid', minus: 'Passe moyenne, ne défend pas' },
};
/** The nine attributes, in the order the cards show them. */
export const ATTR_LABEL: readonly [keyof Attr, string][] = [
  ['spd', 'Vitesse'], ['acc', 'Accélération'], ['agi', 'Agilité'], ['str', 'Force'], ['bal', 'Équilibre'],
  ['ctl', 'Contrôle'], ['pas', 'Passe'], ['fin', 'Finition'], ['def', 'Défense'],
];
export { ARCHETYPES, type Archetype };
/** A rating 40–99 from an attribute (0…1), as football games print them. */
export const rating = (v: number) => Math.round(40 + 59 * Math.max(0, Math.min(1, (v - 0.3) / 0.65)));
export const archAttr = (a: Archetype) => PROFILES[a];
