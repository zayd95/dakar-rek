# Grand Camp 2: street football

Grand Camp is the football of Dakar Rek: five against five on a neighbourhood pitch, alone with the AI, with friends, or against them. This file says how it is built and how it plays. The money rules of a players' match are in `docs/release/GRAND-CAMP-RULES-1.0.1.md` (with the section « Grand Camp 2 » for matches that include the AI).

## How it plays

- **You are one player** — your own character, in your team's shirt — for the whole match. There is no switching: teammates are the AI or your friends.
- **Camera.** Behind your team's half, high, looking up the pitch at a point between you and the ball. It draws back when the two part and never turns, so « up » on the stick is always the goal you attack.
- **Controls.** The stick, and three buttons. What they do depends on who has the ball:

  | | With the ball | A teammate has it | The other team has it |
  |---|---|---|---|
  | **PASSE** (E, J, pad A) | Pass toward the stick, to the best-placed teammate that way. A far teammate with a man on the line gets it lofted. | APPEL: call for the ball | First-time pass if the ball is coming |
  | **TIR** (F, K, pad X/B; hold to dose) | Shot toward the stick, helped inside the posts when it would go close. Longer hold: harder, higher, less exact. | First-time shot if the ball is coming | GLISSÉ: a slide tackle |
  | **DRIBBLE** (C, L, pad Y) | A skill move picked from the stick: to the side, a leg-over and cut; back, a drag-back; neutral with a defender in front, a petit pont; otherwise a knock-on to sprint after. | — | TACLE: a standing tackle |

- **The ball is never attached to a player.** It rolls and flies by itself and is played in touches. A dribbled ball is yours while it stays close to your foot; running it straight onto a defender's foot loses it. A defender wins it with a tackle (the foot must reach the ball; a tight ball is a contest: won, spilled loose, or ridden), by blocking it with the body, or by reaching a heavy touch first.
- **A match**: two halves, 4 minutes of play, first to 5 goals. Kick-ins, corners, the keeper's ball; no offside, no cards. Both keepers are always the AI.
- **The AI** plays every body no person holds, with the same stick and buttons a person has. One player presses the ball, one covers, the others mark or find space; nobody swarms. Three levels (Facile, Normal, Difficile) set the opponents' pace, reactions, tackling and accuracy; your AI teammates always play at a steady middle level and look for you when you call or stand free.

## Ways to play

| | Where it runs | Money |
|---|---|---|
| **Match solo** (at any pitch: « Jouer un match ») | On the device: no server, works offline | None |
| **With friends against the AI** (phone › Grand Camp: organize, invite, « Lancer le match ») | Server | A friendly: every fee is returned at the end |
| **Friends against friends**, the AI filling the other places | Server | Fees form the pool; the people of the winning team share it |
| **Public match** in a district's list, or **private** by invitation | Server | As above |

The organizer still sets the fee (1 000 F by default, free allowed), the size (3, 5 or 7 a side), the distribution, public or private — and now the AI's level. The match is played on the pitch of the district it was organized in: every district has one.

## How it is built

| File | What it is |
|---|---|
| `src/multiplayer/campEngine.ts` | The match: bodies, the ball's touches, kicks, tackles, skill moves, keepers, the laws. Pure and deterministic, 60 steps a second. |
| `src/multiplayer/campAi.ts` | The football AI: it only gives each body a stick and actions. |
| `src/multiplayer/campMatch.ts` | One match: people's seats, the AI's bodies, events, snapshots. The server and the device both run this. |
| `src/online/campLocal.ts` | A solo match on the device (`LocalCamp`), and `CampFeed`: what the world draws a match through. |
| `src/online/campClient.ts`, `server/camp.ts`, `src/multiplayer/campRules.ts`, `campProtocol.ts` | The players' match on the server: lobby, money, snapshots at 20 Hz (protocol version 2), the client's interpolation and prediction. |
| `src/game/grandCamp.ts` | The world's side: every body drawn doing what the match says, the camera, the pad, the band, the marks. |
| `src/game/campPose.ts`, `src/game/campSound.ts` | The poses (kick, tackle, slide, leg-over, dive…) and the sounds (all synthesized). |

The engine reuses the ball's physics of `src/game/footballSim.ts` (rolling, flight, bounces, posts, net); the NPCs' evening match of the Corniche still runs on `footballSim.ts` unchanged and steps aside while a Grand Camp is played.

## Measured (7 December 2026, in this repository's test harnesses)

- All-AI 5 v 5, 4 minutes: about 5 goals, 23 shots, two-thirds of passes completed, 30 to 40 tackles won.
- One on one against a defender (60 duels each, scripted): running straight at him gets past 77 % / 42 % / 7 % of the time (Facile / Normal / Difficile); a leg-over 93 / 93 / 60 %; a petit pont 97 / 65 / 52 %.
- Three real browser clients on a local server: the same score and ball on each, the AI taking a dropped player's body.
- Drawing a match costs about what walking the street does (95 to 120 draw calls on Low and Medium); the engine takes under 0.1 ms a step on a desktop.

These are numbers from scripts and software rendering, not from phones and not from people playing: the feel still has to be judged by hand.
