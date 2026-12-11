/**
 * Grand Camp — the commentator's words on the screen.
 *
 * The match's commentary is written (scripts/audio/voices/lines.grandcamp.json: the script real voices will read — French and Wolof as they
 * are mixed in Dakar); until those voices are recorded no line is spoken (a synthetic voice is never shipped), so the line is SHOWN: one at a
 * time, under the scoreboard, as a radio's ticker. Pure: picks a line for a cue, never the one just shown, and fills in the names.
 */
import script from '../../scripts/audio/voices/lines.grandcamp.json';

interface Line { id: string; cue: string; role: string; text: string }
const BY_CUE = new Map<string, Line[]>();
for (const l of (script as { lines: Line[] }).lines) { if (l.role !== 'reporter') continue; const a = BY_CUE.get(l.cue) ?? []; a.push(l); BY_CUE.set(l.cue, a); }

export type CaptionVars = Partial<Record<'nom' | 'equipe' | 'trait' | 'm', string | number>>;
export const hasCaption = (cue: string) => BY_CUE.has(cue);

export class Captions {
  private recent: string[] = [];
  constructor(private rand: () => number = Math.random) {}
  /** A line for `cue` with its blanks filled (a line whose blank has no value is not picked); null: none. */
  pick(cue: string, vars: CaptionVars = {}): string | null {
    const ok = (BY_CUE.get(cue) ?? []).filter(l => [...l.text.matchAll(/\{(\w+)\}/g)].every(m => vars[m[1] as keyof CaptionVars] !== undefined && vars[m[1] as keyof CaptionVars] !== ''));
    if (!ok.length) return null;
    const fresh = ok.filter(l => !this.recent.includes(l.id)), from = fresh.length ? fresh : ok, l = from[Math.floor(this.rand() * from.length) % from.length];
    this.recent.push(l.id); if (this.recent.length > 14) this.recent.shift();
    return l.text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k as keyof CaptionVars] ?? ''));
  }
}
