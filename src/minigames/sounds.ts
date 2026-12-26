import { useCues } from './cues';
import { SoundLibrary, keepAwake, type Loop, type Pack } from './sound/index';

/** The one sound library (src/minigames/sound/, made by the sound task: recordings, layers and mix), plugged into the games' named moments (cues.ts). Only the game that is open keeps its recordings decoded: a phone's memory is short. */
const get = (file: string) => fetch(`${import.meta.env.BASE_URL}assets/audio/minigames/${file}`).then(r => { if (!r.ok) throw new Error(`${file} ${r.status}`); return r.arrayBuffer(); });
export let library = new SoundLibrary(get); useCues(library);
let ctx: AudioContext | null = null, stop: (() => void) | null = null, open = '';
/** As a game loads, behind its poster. */
export function soundsFor(game: string, ...packs: readonly unknown[]) {
  if (open === game) return; if (open) { library = new SoundLibrary(get); useCues(library); } open = game;
  for (const p of packs) library.add(p as Pack); if (ctx) void library.prepare(ctx);
}
/** Told once the phone lets sound out (sfx.ts). */
export function soundWoke(ac: AudioContext) { if (ctx === ac) return; stop?.(); ctx = ac; stop = keepAwake(ac); void library.prepare(ac); }
export function soundGone(ac: AudioContext) { if (ctx === ac) { stop?.(); stop = null; ctx = null; } }

/** A sound that lasts (a street, meat on the fire): call `to` as often as you like, it starts by itself once its recording is there. */
export class Lasting {
  private l: Loop | null = null; private at = -1;
  constructor(private readonly id: string, private readonly out: () => { ac: AudioContext; out: GainNode } | null) {}
  get on() { return !!this.l; }
  to(v: number, over = 0.25) { if (!this.l) { if (v <= 0) return; const o = this.out(); if (!o) return; this.l = library.loop(this.id, o); if (!this.l) return; } if (Math.abs(v - this.at) < 0.02) return; this.at = v; this.l.to(v, over); }
  stop() { this.l?.stop(0.3); this.l = null; this.at = -1; }
}
