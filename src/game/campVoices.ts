import type { CampEvent } from '../multiplayer/campProtocol';
import type { SayOptions } from '../audio/voiceBank';
import { goalStory } from './campStory';

/**
 * What the people of a Grand Camp match say about it: the neighbourhood's commentator (reporter), the teammates (capitaine, grand) and the
 * touchline (yaay, vieux, gosses) — which cue of the voice bank (scripts/audio/voices/lines.grandcamp.json) answers which match event.
 * Pure: it reads events and keeps a little memory (the passes in a row, the goals of each scorer, the score before), the sound plays the cues.
 */
export interface VoiceCue extends SayOptions { cue: string }
const REPORTER = ['reporter'] as const, MATES = ['capitaine', 'grand'] as const;
const P = { crowd: 0, mates: 1, remark: 1, moment: 2, big: 3 } as const;

export class CampCommentary {
  private streak = { team: -1, n: 0, from: -1, prev: -1 };
  private goals = new Map<number, number>();
  private score: [number, number] = [0, 0];
  private shotAt = -1e9;
  private started = false;
  /** `mine`: my team (null: watching). `now`: seconds (any clock that goes forward). */
  hear(e: CampEvent, mine: 0 | 1 | null, now: number): VoiceCue[] {
    const out: VoiceCue[] = [], ours = mine !== null && e.team === mine, theirs = mine !== null && e.team !== undefined && e.team !== mine;
    const r = (cue: string, priority: number, o: SayOptions = {}) => out.push({ cue, roles: REPORTER, priority, ...o });
    const crowd = (cue: string, o: SayOptions = {}) => out.push({ cue, priority: P.crowd, ...o });
    const mates = (cue: string, o: SayOptions = {}) => out.push({ cue, roles: MATES, priority: P.mates, ...o });
    if (e.k !== 'pass') this.streak = { team: -1, n: 0, from: -1, prev: -1 };
    switch (e.k) {
      case 'kickoff':
        if (!this.started) { this.started = true; r('kickoff', P.moment, { delay: 0.4 }); crowd('crowd_support', { chance: 0.5, delay: 2.6 }); }
        break;
      case 'pass': {
        if (e.d === 'throw') break;
        const s = this.streak;
        if (s.team === e.team) {
          s.n++;
          if (e.to !== undefined && e.to === s.prev && e.who === s.from) r('one_two', P.remark, { chance: 0.6 });
          else if (s.n === 5) r('passing_move', P.remark);
        } else { s.team = e.team ?? -1; s.n = 1; }
        s.prev = e.who ?? -1; s.from = e.to ?? -1;
        if (ours && e.to !== undefined && Math.random() < 0.12) mates('open');
        break;
      }
      case 'shot': this.shotAt = now; if (ours) mates('shoot_call', { chance: 0.15 }); break;
      case 'goal': {
        const sc: [number, number] = e.sc ?? [this.score[0] + (e.team === 0 ? 1 : 0), this.score[1] + (e.team === 1 ? 1 : 0)];
        const before = this.score; this.score = [sc[0], sc[1]];
        if (e.own) { r('goal_own', P.big); crowd('crowd_own', { delay: 1.4 }); crowd('crowd_laugh', { chance: 0.4, delay: 3 }); break; }
        const n = e.who === undefined ? 0 : (this.goals.get(e.who) ?? 0) + 1;
        if (e.who !== undefined) this.goals.set(e.who, n);
        const t = e.team ?? 0;
        const gs = goalStory(e.d), down = before[t] - before[1 - t];
        if (n === 3) r('hat_trick', P.big);
        else if (gs.cue && (gs.big || Math.random() < 0.7)) r(gs.cue, P.big);
        else if (down <= -2 && sc[t] - sc[1 - t] >= -1) r('comeback', P.big);
        else if (sc[0] === sc[1]) r('equaliser', P.big);
        else if (before[0] === before[1] && (before[0] > 0 || sc[t] > 1)) r('take_lead', P.big);
        else if (theirs) out.push({ cue: 'goal_against', priority: P.big, roles: REPORTER });
        else { const x = Math.random(); r(x < 0.25 ? 'goal_power' : x < 0.5 ? 'goal_placed' : 'goal', P.big); }
        crowd('crowd_goal', { delay: 1.3 });
        if (ours) mates('celebrate', { chance: 0.7, delay: 2.4 });
        else if (theirs) mates(Math.random() < 0.5 ? 'frustration' : 'calm_down', { chance: 0.6, delay: 2.2 });
        else crowd('crowd_chant', { chance: 0.5, delay: 3.4 });
        break;
      }
      case 'save': r('save', P.moment); crowd('crowd_save', { chance: 0.5, delay: 0.9 }); break;
      case 'post': r('post', P.moment, { delay: 0.2 }); crowd('crowd_ooh', { delay: 0.1 }); break;
      case 'out':
        if (e.d === 'goal-kick' && now - this.shotAt < 2.5) { r(Math.random() < 0.5 ? 'miss_close' : 'miss_wide', P.moment); crowd('crowd_miss', { chance: 0.6, delay: 0.5 }); }
        else if (e.d === 'corner') r('corner', P.remark, { chance: 0.6 });
        else if (e.d === 'kick-in') { if (Math.random() < 0.5) r('throw_in', P.remark, { chance: 0.4 }); else crowd('ball_out', { chance: 0.35 }); }
        break;
      case 'skill':
        if (e.d === 'nutmeg') { r('nutmeg', P.moment); crowd(Math.random() < 0.5 ? 'crowd_nutmeg' : 'crowd_laugh', { delay: 0.5 }); }
        else { r('skill', P.remark, { chance: 0.45 }); crowd('crowd_skill', { chance: 0.35, delay: 0.4 }); }
        if (ours) mates('well_done', { chance: 0.3, delay: 1.2 });
        break;
      case 'tackle': case 'slide':
        if (e.d !== 'won') break;
        r(e.k === 'slide' ? 'slide' : 'tackle', P.remark, { chance: 0.55 }); crowd('crowd_tackle', { chance: 0.35, delay: 0.4 });
        if (ours) mates('well_done', { chance: 0.25, delay: 1 });
        break;
      case 'steal': r('intercept', P.remark, { chance: 0.5 }); if (theirs) mates('defend', { chance: 0.25, delay: 0.8 }); break;
      case 'half': r('half', P.moment, { delay: 0.6 }); crowd('crowd_half', { chance: 0.5, delay: 3 }); break;
      case 'full': {
        const sc = e.sc ?? this.score, win = mine === null || sc[0] === sc[1] ? null : sc[mine] > sc[1 - mine];
        r(win === null ? 'full_draw' : win ? 'full_win' : 'full_lose', P.big, { delay: 0.6 });
        crowd(win === false ? 'crowd_lose' : 'crowd_win', { delay: 3 });
        this.goals.clear(); this.score = [0, 0]; this.started = false;
        break;
      }
    }
    return out;
  }
  /** The ball near their goal and nobody stopping it (called a few times a second at most): now and then the commentator feels it coming. */
  danger(level: number, ours: boolean): VoiceCue | null {
    if (level < 0.8 || Math.random() > 0.02) return null;
    return ours ? { cue: 'chance', roles: REPORTER, priority: P.remark, cooldown: 20 } : { cue: 'man_on', roles: MATES, priority: P.mates, cooldown: 15 };
  }
}
