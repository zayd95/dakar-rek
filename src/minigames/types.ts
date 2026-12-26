import type * as THREE from 'three';
import type { HubId } from '../core/types';
import type { Sfx } from './sfx';
import type { Juice } from './juice';

/**
 * The mini games of Dakar Rek (docs/minigames/README.md). The city is where you roam and take missions; a mini game is a game of its own that you walk into
 * from its place in the city and come back from with a result. Two kinds, one way in and one way out (src/minigames/host.ts):
 *
 *  - `stage`: a scene of its own (its set, its light, its camera, its screen), drawn instead of the city, which stands still meanwhile: Soumbédioune's net,
 *    Sandaga's stall, Modou's garage;
 *  - `world`: a game that already owns a ground in the world and its own screens — Camp, the bout, the dance floor, the grill: the host shows its title card,
 *    lets it run, keeps its record.
 */
/** A game's name: its folder under src/minigames/, its poster `public/assets/minigames/<id>.jpg`, its records `mg_<id>_*`. */
export type GameId = string;

export interface GameCard {
  id: GameId; kind: 'stage' | 'world';
  title: string;
  /** Where in the city: the line over the title. */
  place: string; hub: HubId;
  /** One line: what it is. */
  line: string;
  /** How it is played: three short lines at most. */
  how: readonly string[];
  /** The poster's ink. */
  ink: string; paper: string;
  /** What a score is counted in. */
  unit: string;
  /** Its place on the wall: lower first (default 50); `big` takes a wide tile. */
  order?: number; big?: boolean;
  /** A moment of its place in the city: one walks up, takes part, walks on. No poster, no entry on the wall. */
  quick?: boolean;
}

/** What a game says when it is over. `score` 0–1 is what the city pays on; `points` is what the player reads and beats. */
export interface GameResult { score: number; points: number; /** What is read in place of the points (a match's score). */ head?: string; line: string; rows: readonly (readonly [string, string])[];
  /** Money won in the game itself (F CFA), paid by the host when it is not a job (a job pays by its own rules). */
  prize?: number; prizeLabel?: string;
  /** Words for playing on (« Combat suivant »): then that is the big button, and « Sortir » the small one. */
  again?: string }

export interface StageEnv {
  /** The game's own screen, over its picture (cleared when it ends). */
  ui: HTMLElement;
  quality: 'low' | 'medium' | 'high';
  sfx: Sfx;
  rnd: () => number;
  /** Called once, when the game ends by itself. */
  end(r: GameResult): void;
  /** How many times it was played: the first time teaches. */
  played: number;
  /** Hit stop, slow motion, shake, words, buzz (juice.ts). The `dt` your update gets is already slowed by it. */
  juice: Juice;
  /** Numbers this game keeps in the save, by its own keys (a career's rung, what is unlocked): `get` gives 0 for one never set. */
  memory: { get(key: string): number; set(key: string, v: number): void };
  /** The best points so far. */
  best: number;
  /** Làmb against a person (src/party/lamb.ts); absent: against the ladder. */
  live?: LiveBout;
}
/** A live bout, as whoever holds the rooms lends it: who stands there, the room's clock, the fight kept in step with the other phone's. */
export interface LiveBout {
  name: string; foe: string; /** Which of the men of the ladder he looks like. */ body: number;
  /** ms since « go »; negative before it. */ clock(): number;
  /** The fight the picture reads: kept by the netcode from here on. */ take(view: object): void;
  /** One picture; true when a tap was taken. */ tick(wish: object): boolean;
  /** The other one left for good. */ alone(): boolean;
  /** The end has been seen on this phone. */ over(): void;
}
export interface StageGame {
  readonly scene: THREE.Scene; readonly camera: THREE.PerspectiveCamera;
  readonly exposure: number;
  /** The title card is gone: the clock starts. Until then the set lives behind it. */
  start(): void;
  update(dt: number): void;
  /** The screen's size (px): the camera's framing for a phone on its side or upright. */
  layout(w: number, h: number): void;
  /** State for the checks (?debug). */
  info(): Record<string, unknown>;
  /** Checks: plays the next right move by itself. */
  auto?(): void;
  dispose(): void;
}
export type StageMaker = (env: StageEnv) => StageGame;

/**
 * A game that plugs itself in: `src/minigames/<id>/game.ts` exports `game`, and the host finds it (no shared file to edit). `load` brings the code and whatever must be
 * there before the first frame; `low` is true on anything but the high setting.
 */
export interface GameEntry { card: GameCard; load(low: boolean): Promise<StageMaker> }
