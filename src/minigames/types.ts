import type * as THREE from 'three';
import type { HubId } from '../core/types';
import type { Sfx } from './sfx';

/**
 * The mini games of Dakar Rek (docs/minigames/README.md). The city is where you roam and take missions; a mini game is a game of its own that you walk into
 * from its place in the city and come back from with a result. Two kinds, one way in and one way out (src/minigames/host.ts):
 *
 *  - `stage`: a scene of its own (its set, its light, its camera, its screen), drawn instead of the city, which stands still meanwhile: Soumbédioune's net,
 *    Sandaga's stall, Modou's garage;
 *  - `world`: a game that already owns a ground in the world and its own screens — Camp, the bout, the dance floor, the grill: the host shows its title card,
 *    lets it run, keeps its record.
 */
export type GameId = 'camp' | 'lamb' | 'peche' | 'sandaga' | 'garage' | 'dibi' | 'danse';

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
}

/** What a game says when it is over. `score` 0–1 is what the city pays on; `points` is what the player reads and beats. */
export interface GameResult { score: number; points: number; /** What is read in place of the points (a match's score). */ head?: string; line: string; rows: readonly (readonly [string, string])[] }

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
