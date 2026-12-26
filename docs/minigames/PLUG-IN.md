# Plugging a game into Dakar Rek

A mini game is one folder. Nothing shared has to be edited.

**Base:** branch `claude/camp-minigames-rework` of the repo (pull it again before you deliver: the host moves).

```
src/minigames/<id>/game.ts      exports `game: GameEntry` (found by the host on its own)
src/minigames/<id>/…            your code, your css
public/assets/minigames/<id>.jpg   the poster: your own render, 700×560
tests/<id>.test.ts              your rules, without three.js
```

```ts
// src/minigames/tiak/game.ts
import type { GameEntry } from '../types';
export const game: GameEntry = {
  card: { id: 'tiak', kind: 'stage', title: 'Tiak Tiak', place: 'Plateau', hub: 'plateau', line: 'Livre avant que ça refroidisse.',
    how: ['…', '…', '…'],            // three short lines at most, French, tutoiement
    ink: '#0f5c4a', paper: '#ffe2a8', unit: 'F', order: 2, big: true },
  load: () => import('./tiak').then(m => m.tiak),     // everything the first frame needs is loaded here
};
```

```ts
// src/minigames/tiak/tiak.ts
import type { StageEnv, StageGame } from '../types';
import { Set3 } from '../stage';
export function tiak(env: StageEnv): StageGame {
  const set = new Set3(LOOK, env.quality, 20); set.juice = env.juice;       // scene, sky, sun, dust, camera
  return {
    scene: set.scene, camera: set.camera, exposure: set.exposure,
    start() {},                      // the poster is gone, the clock starts (before it, the scene lives behind the poster)
    update(dt) { set.frame(dt); },   // dt is seconds, never above 0.05, already slowed by the juice
    layout(w, h) { set.size(w, h); },// called first and on every rotation: portrait AND landscape
    info: () => ({}), auto() {},     // for checks: state, and one good move by itself
    dispose() { set.dispose(); },    // free everything, remove every listener
  };
}
```

End once with `env.end({ score, points, line, rows })`: `score` 0–1 (cowries at .35, .65, .88), `points` is what is read and beaten, `prize` in F CFA if it pays.
The host does the poster, pause, result, record, « Rejouer » (straight back into play, no poster), sound on/off, and the way back to the street.

| You get | For |
| --- | --- |
| `env.ui` | your screen, a div over the canvas; cleared for you |
| `env.sfx` | sabar (`gin`, `tan`, `roll`), kora, wood, steel, splash, `tone`, `hiss`, beds |
| `env.juice` | hit stop, slow motion, shake, punch, zoom, buzz, words (below) |
| `env.memory` | numbers kept in the save under your id: unlocks, a career |
| `env.played`, `env.best` | teach the first time; show the score to beat during play |
| `env.quality` | `low`, `medium`, `high`: size your crowd and shadows on it |

## Juice

One vocabulary, so every game of Dakar Rek hits the same way.

| Moment | hitStop | shake | buzz | also |
| --- | --- | --- | --- | --- |
| a tap that lands | – | – | `tick` | a `tan`, a word at the finger |
| a good hit | .05–.08 | .25 | `hit` | `punch` the camera the way it goes |
| a near miss | – | .1 | `tick` | `slow(.5, .25)`, a word, combo +1 |
| the hit that decides | .12–.16 | .6 | `big` | `slow(.25, 1)`, the crowd |
| a crash | .1 | .7 | `big` | `flash`, sound cut for a beat |

- **Answer in one frame.** The tap moves something and makes a sound in the frame it lands; the animation follows.
- **Everything accelerates and settles.** No straight lines, no constant speeds: springs, wind-ups, follow-through, a body that leans into its turn.
- **Hit stop before shake**, never both long. Shake adds up and fades by itself.
- **Escalate.** Drums, camera, crowd and speed climb together with a combo and drop together when it breaks.
- **Restart in a second.** The player is back in play one tap after losing.
- **The first ten seconds teach**, by playing. No text over two lines.

## Smooth on a phone

- 60 frames a second on an iPhone is the first rule. Budget a frame: under 120 draw calls, 250 000 triangles, one shadow map of 1024, no post-processing.
- Merge or instance what repeats. No object made during play: pools. No `Vector3` made in `update`.
- Compile every material before `start()` (put one of each in view behind the poster), so nothing hitches at its first use.
- The host lowers the pixel ratio by itself when frames run long (`mg.pixels()` in `?debug`): never set it yourself.
- Judge movement from a recorded clip, never from stills. `/minigames.html?g=<id>` runs a stage alone (`npm run dev`); `bench.step(dt, n)` steps it frame by frame.

## Rules of the house

Own code and own art, or free licences recorded in `docs/ASSET_REGISTER.md`. No brand, no real person. French with Wolof where people would say it. Targets 44 px or more, text 14 px or more.
Look: `docs/minigames/LOOK.md`.
