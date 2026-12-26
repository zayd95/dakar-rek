# The moments that need sound

Written by the mini games' task, Dec 26, 2026. Code: branch `claude/camp-minigames-rework`, `src/minigames/cues.ts`.

## How the library plugs in

- A game says a moment by its name: `cue('lamb.hit.heavy', { k, pan, me, low, at })`. `k` is strength 0–1, `pan` −1 left to 1 right, `me` whether it is the player's man, `low` below 1 for a deeper body or voice.
- The library exports a player `{ play(id, opts, { ac, out }): boolean }`; one call to `useCues(player)` before the first game switches everything on. `ac` is the game's AudioContext (made on the first tap), `out` its output (sound setting and limiter already on it). Return **false** when there is nothing for a name: the made-up sound plays instead, so it can arrive bit by bit.
- **Slow motion and hit stop:** play at normal speed. The picture freezes 0.03–0.16 s *after* the cue is said, so attacks must be instant: no silence at the head of a file.
- **Phones:** short mono files (mp3), 3 to 6 takes for anything marked ★ (heard many times a minute), whole làmb set under about 1.5 MB if possible. It must read on an iPhone's own speaker: weight at 150–400 Hz, not only below 80.
- Loops (drums, crowd beds) are not cues: `src/minigames/lamb/sound.ts` plays `public/assets/audio/arena/*.mp3`. Same file name, new recording; if a loop's length or tempo changes, change its line in `DRUMS` / `BEDS` at the top of that file. **The drums are the game's clock** (a strike on the beat hits harder), so they must loop without a gap and keep a steady tempo.

## Làmb: the fight

| id | When | Strength |
| --- | --- | --- |
| `lamb.whoosh.jab` ★ | a straight left leaves, 0.1 s before it lands | 0.4 |
| `lamb.whoosh.hook` ★ | a hook leaves | 0.4 |
| `lamb.whoosh.heavy` | the big right leaves, after the wind-up | 1 |
| `lamb.whoosh.feint` | a cocked fist that goes back | 0.1 |
| `lamb.whoosh.grab` ★ | two hands reach to grab | 0.2 |
| `lamb.effort.strike` ★ | his voice with the big one (`low` for a heavy man) | 0.6 |
| `lamb.breath.wind` ★ | he breathes in as he cocks the big one: the player's warning | 1 |
| `lamb.effort.cock` | the rival's growl as he cocks: same warning, must be told from the player's | 0.6 |
| `lamb.hit.jab` ★ | bare fist on a cheek | 0.22–0.4 |
| `lamb.hit.hook` ★ | bare fist on the jaw | 0.35–0.7 |
| `lamb.hit.heavy` | the big one lands whole: the loudest thing but a fall; picture freezes 0.11 s | 0.7–1 |
| `lamb.hit.body` ★ | short fist in the ribs, chest to chest, muffled | 0.22–0.4 |
| `lamb.hit.cut` | an eyebrow opens (over the blow) | 1 |
| `lamb.hurt.voice` ★ | he takes it (`low` for a heavy man) | 0.35–1 |
| `lamb.block.light` ★ | on the forearms | 0.4 |
| `lamb.block.heavy` | the big one on the forearms | 1 |
| `lamb.block.broken` | the guard bursts open | 1 |
| `lamb.parry` | the last-instant parry: sharp, a reward; time slows 0.45 s after | 1 |
| `lamb.slip` ★ | he ducks a blow: cloth, air | 1 |
| `lamb.slip.perfect` | ducked at the last instant: a reward; the crowd goes « ooh » | 1 |
| `lamb.stuffed.voice` | a grab met by a fist | 1 |
| `lamb.groggy` | he is stunned on his feet: something in his head, not a cartoon | 1 |
| `lamb.breath.gone` | breath at zero, he gasps | 1 |
| `lamb.step.sand` ★★ | every foot set down, several a second: dry sand, soft | 0.1–1 (most 0.2–0.5) |

## Làmb: the holds and the throws

| id | When | Strength |
| --- | --- | --- |
| `lamb.clinch.lock` | the two bodies meet and lock: skin slap, arms closing | 1 |
| `lamb.grip.better` ★ | a hand finds a better hold; near 1 it takes the cloth belt (cloth pulled tight) | 0–1 |
| `lamb.heave.voice` ★ | he heaves another way, chest to chest | 0.6 |
| `lamb.heave.feet` ★ | both feet dig and slide in the sand | 1 |
| `lamb.throw.try` ★ | he loads a throw, 0.26 s before it goes | 0.6 |
| `lamb.teeter.heart` | he is on the edge, everything slows: a heartbeat, about 0.7 s | 1 |
| `lamb.wall.back` | a back against the sandbags | 1 |
| `lamb.throw.voice.croc` `.balai` `.hanche` `.souleve` `.ramene` | the throw goes: trip, sweep, hip throw, lift, pulled face down | 1 |
| `lamb.fall.croc` `.balai` `.hanche` `.souleve` `.ramene` | **a man's whole weight hits the sand.** The biggest sound of the game; `hanche` and `souleve` from the highest. Picture freezes 0.16 s, then slow | 1 |

## Làmb: the evening

| id | When | Strength |
| --- | --- | --- |
| `lamb.step.walkin` | his steps as he comes in | 1 |
| `lamb.bakk.hit` / `.near` / `.off` | the player's own tap on the drum, 8 taps at 132: on the beat / nearly / off | 1 / 0.6 / 0.4 |
| `lamb.charm` | the marabout's gris-gris is used, once a bout: strange, not magic-wand | 1 |
| `lamb.crowd.whistle.start` / `.break` / `.end` | the referee's whistle: begin, separate, end | 0.7–0.9 |
| `lamb.crowd.start` | the ring erupts as they begin | 0.7 |
| `lamb.crowd.clinch` ★ | they lock: a short lift | 0.4 |
| `lamb.crowd.cut` | first blood | 0.7 |
| `lamb.crowd.slip` | a perfect slip | 0.6 |
| `lamb.crowd.near` ★ | nearly thrown | 0.8 |
| `lamb.crowd.teeter` | he hangs on the edge: a rising « oooh » that stays up | 0.9 |
| `lamb.crowd.saved` | he saves himself: explosion | 0.8 |
| `lamb.crowd.groggy` | one is stunned | 0.8 |
| `lamb.crowd.fire` + `lamb.crowd.fire.ululation` | a man catches fire: cheers, ululations | 0.7 |
| `lamb.crowd.fall` + `lamb.crowd.fall.ululation` | he is down: everything at once | 1 |
| `lamb.crowd.verdict` | decided on time | 0.8 |

Loops there today: `drums-entrance` (120), `drums-bakk` (132), `drums-bout` (116, played at each rival's own tempo, 104 to 140), `drums-fete` (138, after a fall); `bed-stands`, `bed-hype`, `bed-roar`, mixed by how loud the ring is.

## Camp (already on recordings, `src/game/campSound.ts`)

Weakest first: the ball on sand, turf and concrete (dribble touch, pass, hard shot, bounce, post, net), two bodies in a tackle, a goalkeeper's gloves and dive, feet by ground, the referee; then the crowd's answers (chance, miss, goal, whistle at a foul) and the drums after a goal. It keeps its own code: replace the files in `public/assets/audio/camp/` under the same names (`manifest.json` holds the cut points).

## Fishing (`peche.*`)

`net.splash` (1), `net.snap` a rope gives in the red (1), `rope.haul` ★ wet rope through hands (0.6), `wave.coming` a swell rising 2.6 s, the warning to let go (1), `catch.big` (1). Bed: sea against a wooden pirogue.

## Market stall (`sandaga.*`)

`item.pick` ★ (0.7), `basket.drop` ★ (0.5), `client.stops` (0.5), `pay` ★ coins and notes (1), `wrong` ★ (1), `client.leaves` a « tchip » (1). Bed: Sandaga street, voices, a car rapide's apprentice.

## Garage (`garage.*`)

`key.seat` ★ (0.7), `key.turn` ★ ratchet under load, tighter as it closes (0.35–0.75), `key.slip` (0.6), `nut.wrong` (1), `nut.drop` ★ in a tin (1), `jack.pump` ★ (1), `wheel.off` (0.7), `wheel.on` (1). Bed: roadside.

## Coming next, being built

Grill and dance are being rebuilt; their ids will be added here (`dibi.*`, `simb.*`). Safe to record now: meat laid on hot iron, sizzle bed at three heats, fat flare, a cleaver on a wooden block (6 takes), paper wrapped, embers fanned; sabar hand and stick strokes as single hits (gin, tan, pax, 4 takes each), a man's lion roar at a simb (3 takes), children screaming with laughter as they run.
