/**
 * The moments of the mini games that are heard, by name. A game says what happened (`cue('lamb.hit.heavy', { k, pan })`); whoever holds the recordings plays it: `useCues(player)`, once, from the
 * sound library. Until one is there, or when it has nothing for a name (it answers false), the game's own made sound plays. The list, with when and how strong: docs/minigames/SOUND-CUES.md.
 */
export interface CueOpts {
  /** How strong, 0–1. */ k?: number;
  /** Where on the screen, −1 left to 1 right. */ pan?: number;
  /** Seconds from now. */ at?: number;
  /** Whose: the player's or the other's. */ me?: boolean;
  /** A deeper body or voice, below 1; a lighter one, above. */ low?: number;
}
export interface CuePlayer {
  /** Plays it on the game's output; false when it has no sound for this name. */
  play(id: string, o: CueOpts, out: { ac: AudioContext; out: AudioNode }): boolean;
}
let player: CuePlayer | null = null; const heard: string[] = [];
export const useCues = (p: CuePlayer | null) => { player = p; };
/** Says it: the library's sound, else `made`. */
export function cue(id: string, o: CueOpts, out: { ac: AudioContext; out: AudioNode } | null, made?: () => void): void {
  if (import.meta.env.DEV) { heard.push(id); if (heard.length > 400) heard.shift(); }
  if (out && player?.play(id, o, out)) return; made?.();
}
/** The last names said (checks). */
export const cuesHeard = (): readonly string[] => heard;
