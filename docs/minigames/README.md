# The mini games: the playground inside the city

The city is where the player walks, works and meets people. Camp and the mini games are played inside it, each as a game of its own: it opens, it is played, it ends on the same
result card, and the player is back in the street where they stood, with the pay or the prize.

| Game | Where | Kind | Opened by | Result goes to |
| --- | --- | --- | --- | --- |
| Camp (Petit Camp 3v3, 5v5 · Grand Camp 7v7, 11v11) | the district's pitch or its stadium | world | pitch, wall | prize 1 000 / 2 000 / 4 000 F by level (×1.5 Grand Camp), three a day |
| Làmb | Le géew, Pikine | stage | wall, arena (« Combat amical ») | `lamb/` (docs/minigames/LAMB.md): 1 to 3 cowries, the purse, a ladder of eight |
| La ligne | Soumbédioune | moment (`quick`) | the fishing trip | the trip's step |
| À la volée | Sandaga, Plateau | moment (`quick`) | « Tenir l'étal » | the job's pay |
| Garage Modou | Pikine | moment (`quick`) | the garage's jobs | the job's pay |
| Dibiterie | Chez Pathé | moment (`quick`) | the grill | the job's pay |
| La Vague | Ngor | in the city's scene | the dance floor | the dance's own effects |

Not reworked here: Tiak Tiak and VTC (driving, they belong to the city), the kickabout and the NPC's « Partie de foot », the écurie's drills.

## How it is built

- `src/minigames/host.ts`: `miniGames`, a `GameModule`. Poster, countdown, pause, result, record, and the wall « Terrain de jeu » (phone app « Mini jeux »). `frame()` is called first in
  `frameStep` (src/main.ts): when it returns true a stage is on screen and the city is neither updated nor drawn.
- A **stage** (`StageGame`, types.ts) brings its own scene and camera and calls `env.end({ score, points, line, rows })` once. A gesture that names one (`stage: 'peche'`…) is played on it, and its
  score is what the job pays on, exactly as the cards did.
- A **world** game is played in the city's own scene; it registers its opener in `miniGames.world[id]` and may end on the shared card, `miniGames.card(id, result, acts)`.
- `showLight.ts`: each game's own light and sky, whatever the city's clock says. `showLight.set(id, look)` on opening, `clear(id)` on leaving.
- Records are counters of the save (`mg_<id>_best`, `_cauris`, `_n`): no save migration. One to three cowries at 35, 65 and 88 % of the score.

## Working on one

- `npm run dev`, then `/minigames.html?g=peche|sandaga|garage` (`&hold`: no auto play): a stage alone, without the city.
- `node scripts/check-minigames.mjs <url>`: the three jobs in the city, from the place to the pay.
- `node scripts/build-games-preview.mjs [out]`: the whole game opened on the wall, for a private preview. It uploads nothing.
- `node scripts/camp/pad-kits.mjs`: cleans the seams of the footballers' kits (already run on the files in the repo; it expects the original textures, so do not run it twice).

## The games of the wall (Dec 26, 2026)

| Game | Folder | What it is | Rules (pure, seeded) | Tests |
| --- | --- | --- | --- | --- |
| Le géew (làmb) | `lamb/` | strikes, holds, five throws, a career | `lamb/rules.ts`, `lamb/brain.ts` | `tests/lambPit.test.ts` |
| Dibiterie | `dibi/` | six places on the fire, turn when golden, chop, serve; flare-ups, a cat, a rush | `dibi/rules.ts` | `tests/dibiFire.test.ts` |
| La ligne (pêche) | `peche/` | a hand line from a pirogue: shadows, bite, a fight on both sides; a sailfish at the end | `peche/rules.ts` | `tests/pecheLine.test.ts` |

The wall shows only what is played for itself (Camp, làmb). A card with `quick: true` is a moment of its place: it opens at once, without a poster, ends on a strip (« Repartir »), and has no
entry on the wall. `pace.ts` keeps the pictures coming: sharpness goes down in steps, comes back when it did not help, shadows are drawn less often.
