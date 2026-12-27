# Grand Camp audio

The sound of Grand Camp's neighbourhood matches, played by `src/game/campSound.ts`.

- **Made by** `scripts/audio/render-camp.mjs` (run `node scripts/audio/render-camp.mjs`; needs ffmpeg with libmp3lame, and espeak-ng for the calls). The output is deterministic: running it again gives the same files.
- **Source and licence:** all of it is the project's own audio, synthesized offline. Nothing is recorded, sampled or downloaded. The players' calls are spoken by espeak-ng (GPL-3.0 software; its licence does not cover the audio it produces), then shaped into outdoor shouts. No generative-AI service was used, because the Higgsfield account had no credits.
- **`manifest.json`** describes every file: what it is, where it comes from, its licence, its size. It also lists each clip's position inside the sprites, the loop beds, every spoken line (with its language, and the meaning of the Wolof ones), and which one-shots belong to which pitch.
- **Replacing a sound:** you can swap any clip for a recording without touching the code. Change its file or its `[file, start, length]` entry in `manifest.json`. Names ending in `-N` are variants of the same sound, and the game picks one of them at random.

| File | What |
|---|---|
| `bed-{pikine,plateau,corniche,mermoz,almadies}.mp3` | Each pitch's neighbourhood, about 40 s long. The game plays random stretches of it, cross-fades them, and varies the speed a little. |
| `crowd-calm.mp3`, `crowd-tense.mp3` | The touchline crowd murmuring. The excited layer rises as the ball nears a goal. |
| `react-*.mp3` | The crowd's reactions: goal, ooh, laugh (nutmeg), applause, cheer, groan, tackle, win, lose. |
| `ball.mp3` | Sprite: taps, passes, shots, the scuff of each surface, bounces, tackles, the steel post, the net. |
| `steps.mp3` | Sprite: footsteps on sand, concrete and turf. |
| `whistle.mp3` | Sprite: the referee's pea whistle. |
| `sabar-flourish-*.mp3`, `sabar-groove.mp3` | Sabar drums: a flourish after a goal, and a neighbour drumming down the street now and then. |
| `extras.mp3` | Sprite: the neighbourhood's one-shots, such as horns, a car rapide, motos, children, a vendor, sheep, a rooster, a dog, gulls, a dove and sparrows. |
| `calls.mp3` | Sprite: the players' shouts in French and Wolof, each in 3 voices. The Wolof lines are listed under `lines` with `lang: "wo"`. |
