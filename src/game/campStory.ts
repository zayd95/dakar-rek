/**
 * Grand Camp — what a match tells (pure: no DOM, no sound).
 *
 * - How a goal was scored (the engine's tags on the goal event: src/multiplayer/campEngine.ts) → the words on the goal card, the commentator's
 *   cue, whether the moment is slowed.
 * - The match's film: its goals with their minute and their way, and the headline its result deserves — a comeback, a thrashing, a match
 *   lost by a goal that asks for another one.
 * - A penalty shootout's stakes: the kick that wins it, the kick that must go in.
 * - A footballer's own way, in words (the engine's Trait).
 */
import type { Trait } from '../multiplayer/campEngine';

export const TRAIT_LABEL: Record<Trait, string> = { buteur: 'buteur', renard: 'renard des surfaces', dribbleur: 'dribbleur', fusee: 'fusée', meneur: 'meneur de jeu', roc: 'roc', moteur: 'moteur' };

export interface GoalStory { tag: string; cue: string; big: boolean; tags: string[]; m: number }
/** The goal event's `d` (« volley,long:27,late ») read: the one thing to say about it first. */
export function goalStory(d: string | undefined): GoalStory {
  const tags = (d ?? '').split(',').filter(Boolean), has = (k: string) => tags.some(t => t === k || t.startsWith(k + ':')), num = (k: string) => +(tags.find(t => t.startsWith(k + ':'))?.split(':')[1] ?? 0) || 0;
  const late = has('late');
  if (has('volley')) return { tag: 'Reprise de volée', cue: 'goal_volley', big: true, tags, m: 0 };
  if (has('long')) return { tag: `Frappe de ${num('long')} m`, cue: 'goal_long', big: true, tags, m: num('long') };
  if (has('team')) return { tag: `But collectif · ${num('team')} passes`, cue: 'goal_team', big: false, tags, m: num('team') };
  if (has('solo')) return { tag: 'Exploit individuel', cue: 'goal_solo', big: true, tags, m: 0 };
  if (has('counter')) return { tag: 'Contre-attaque', cue: 'goal_counter', big: false, tags, m: 0 };
  if (late) return { tag: 'En fin de match', cue: 'goal_late', big: true, tags, m: 0 };
  if (has('tap')) return { tag: 'But de renard', cue: 'goal_tap', big: false, tags, m: 0 };
  return { tag: '', cue: '', big: false, tags, m: 0 };
}

export interface StoryGoal { team: 0 | 1; who: string | null; clock: number; own: boolean; tag: string; sc: [number, number] }
/** The match's film, kept as it is played. */
export class MatchStory {
  readonly goals: StoryGoal[] = [];
  goal(g: StoryGoal) { if (g.sc[0] + g.sc[1] <= 1) this.goals.length = 0; this.goals.push(g); }
  reset() { this.goals.length = 0; }
  /** Was `team` ever behind by `n` or more? */
  private behind(team: 0 | 1, n: number) { return this.goals.some(g => g.sc[1 - team] - g.sc[team] >= n); }
  /** « 12' Modou · reprise de volée » — the minute counted on a 90-minute match of `seconds`. */
  lines(seconds: number, teams: readonly [string, string]): string[] {
    return this.goals.map(g => `${Math.max(1, Math.ceil(g.clock / Math.max(1, seconds) * 90))}' ${g.who ?? teams[g.team]}${g.own ? ' (c.s.c.)' : ''}${g.tag ? ` · ${g.tag.toLowerCase()}` : ''} (${g.sc[0]}–${g.sc[1]})`);
  }
  /** What this result was, for `mine`: the word that makes a player want the next one. */
  headline(mine: 0 | 1, sc: readonly [number, number], seconds: number, tab: boolean | null = null): string {
    const d = sc[mine] - sc[1 - mine], last = this.goals[this.goals.length - 1], late = !!last && last.clock > seconds * 0.85;
    if (tab !== null) return tab ? 'Des nerfs d’acier aux tirs au but' : 'Battu aux tirs au but : ça s’est joué à un rien';
    if (d > 0) {
      if (this.behind(mine, 2)) return 'Remontée de légende';
      if (this.behind(mine, 1)) return late && last.team === mine ? 'Renversé dans les dernières secondes' : 'Victoire renversante';
      if (d >= 4) return 'Démonstration';
      if (d === 1 && late && last.team === mine) return 'Arraché au bout du suspense';
      return sc[1 - mine] === 0 ? 'Victoire sans trembler' : 'Victoire méritée';
    }
    if (d < 0) {
      if (this.behind((1 - mine) as 0 | 1, 1)) return 'Tu menais… ils sont revenus. Revanche ?';
      if (d === -1) return late && last.team !== mine ? 'Crucifié en fin de match. Revanche ?' : 'À un but près. Revanche ?';
      return d <= -3 ? 'Dure soirée. Change de style et reviens' : 'Battu, pas abattu. Revanche ?';
    }
    return sc[0] === 0 ? 'Personne n’a cédé' : late ? 'Égalisation au bout du temps' : 'Rien ne les sépare';
  }
}

/**
 * A shootout's next kick, for the side taking it (`kicks`: each side's kicks so far, true: scored; five each, then one each until one side
 * leads): 'win' — scored, it is over; 'must' — missed, it is over; null — neither yet.
 */
export function penStakes(kicks: readonly [readonly boolean[], readonly boolean[]], team: 0 | 1): 'win' | 'must' | null {
  const o = (1 - team) as 0 | 1, mine = kicks[team].filter(Boolean).length, theirs = kicks[o].filter(Boolean).length, nm = kicks[team].length, no = kicks[o].length;
  if (nm >= 5) return no === nm + 1 ? (theirs > mine ? 'must' : 'win') : null;      // one each until one side leads: only the round's second kick decides
  if (mine + 1 > theirs + Math.max(0, 5 - no)) return 'win';
  if (mine + (5 - nm - 1) < theirs) return 'must';
  return null;
}
