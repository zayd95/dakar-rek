import { useCues } from './cues';
import { SoundLibrary, keepAwake, type Pack } from './sound/index';

/** The one sound library (src/minigames/sound/, made by the sound task: recordings, layers and mix), plugged into the games' named moments (cues.ts). A game adds its packs before it opens. */
const get = (file: string) => fetch(`${import.meta.env.BASE_URL}assets/audio/minigames/${file}`).then(r => { if (!r.ok) throw new Error(`${file} ${r.status}`); return r.arrayBuffer(); });
export const library = new SoundLibrary(get); useCues(library);
const here = new Set<string>(); let ctx: AudioContext | null = null, stop: (() => void) | null = null;
export function addPacks(...packs: readonly Pack[]) { let more = false; for (const p of packs) if (!here.has(p.file)) { here.add(p.file); library.add(p); more = true; } if (more && ctx) void library.prepare(ctx); }
/** Told once the phone lets sound out (sfx.ts). */
export function soundWoke(ac: AudioContext) { if (ctx === ac) return; stop?.(); ctx = ac; stop = keepAwake(ac); void library.prepare(ac); }
export function soundGone(ac: AudioContext) { if (ctx === ac) { stop?.(); stop = null; ctx = null; } }
