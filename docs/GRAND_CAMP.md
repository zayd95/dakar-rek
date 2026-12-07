# Grand Camp 2: street football

Grand Camp is the football of Dakar Rek: five against five on a neighbourhood pitch, alone with the AI, with friends, or against them. This file says how it is built and how it plays. The money rules of a players' match are in `docs/release/GRAND-CAMP-RULES-1.0.1.md` (with the section « Grand Camp 2 » for matches that include the AI).

## How it plays

- **You play your team.** In a solo match the stick steers one teammate at a time and control follows the play: after your pass you are its receiver; when a teammate you do not steer gets the ball it becomes yours; on a loose ball or a turnover the match offers you the teammate best placed (never more often than every 0.9 s, and only when clearly better placed). CHANGER takes the next best defender; pressed again it cycles. A white ring and a marker in your team's colour show who you steer, a thin ring the teammate a pass would go to. With friends, a body another person steers is never taken from them.
- **Camera.** A broadcast's: high on one touchline, looking across the pitch. It follows the ball a little ahead of where it is going, slides across with the play and never turns or zooms, so the stick always means the same thing (your team attacks to the right in a solo match). Made for a phone held on its side; held upright it draws back and says to turn it.
- **Controls.** The stick and four buttons that never move:

  | Place | With the ball | Without it |
  |---|---|---|
  | Bottom left (E, pad A) | **PASSE**: toward the stick, to the best-placed teammate that way — nobody there, the best placed anywhere. A far teammate with a man on the line gets it lofted. | **CHANGER**: the teammate best placed to defend |
  | Top left (R, pad Y) | **PROFONDEUR**: a through ball into the space ahead of the furthest runner that way | **GARDIEN** (held): your keeper comes out at the ball |
  | Top right (F, pad B/X) | **TIR** (hold to dose): toward the stick, helped inside the posts. Longer: harder, higher, less exact. | **TACLE**: the tackle picked for you — standing when the ball is in reach, a slide when the man is getting away; asked a step early it waits half a second for the ball. It can still lose the contest. |
  | Bottom right (Shift, pad RT) | **SPRINT** held: full pace, the ball played further ahead. A short tap: a **technical move** picked from the stick (side: leg-over; back: drag-back; a defender in front: petit pont; else a knock-on). | **SPRINT** held: **pressing** — your player is helped onto the carrier, goal side, as long as you do not steer away |

  Also: Q (pad LB) changes player, C (pad LT) is the technical move. Without SPRINT a person runs at 84 % of full pace, the ball kept close.

- **The ball is never attached to a player.** It rolls and flies by itself and is played in touches. A dribbled ball is yours while it stays close to your foot; running it straight onto a defender's foot loses it. A defender wins it with a tackle (the foot must reach the ball; a tight ball is a contest: won, spilled loose, or ridden), by blocking it with the body, or by reaching a heavy touch first.
- **A match**: two halves, 4 minutes of play, first to 5 goals. Kick-ins, corners, the keeper's ball; no offside, no cards. Both keepers are always the AI.
- **The AI** plays every body no person holds, with the same stick and buttons a person has. One player presses the ball, one covers, the others mark or find space; nobody swarms. Three levels (Facile, Normal, Difficile) set how fast the opponents decide, how many passes they read, when they step in to tackle, how close they come before shooting and how good their keeper is — and only a little their pace (86 %, 90 %, 95 % of a full run). Your AI teammates always play at a steady good level.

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
| `src/online/campClient.ts`, `server/camp.ts`, `src/multiplayer/campRules.ts`, `campProtocol.ts` | The players' match on the server: lobby, money, snapshots at 20 Hz (protocol version 3: who steers which body, the buttons held), the client's interpolation and prediction. |
| `src/game/grandCamp.ts` | The world's side: every body drawn doing what the match says, the camera, the pad, the band, the marks. |
| `src/game/campPose.ts`, `src/game/campSound.ts` | The poses (kick, tackle, slide, leg-over, dive…) and the sounds (all synthesized). |

The engine reuses the ball's physics of `src/game/footballSim.ts` (rolling, flight, bounces, posts, net); the NPCs' evening match of the Corniche still runs on `footballSim.ts` unchanged and steps aside while a Grand Camp is played.

## Measured (7 December 2026, in this repository's test harnesses)

- A scripted « ordinary player » (a quarter-second late, the stick and the four buttons, playing the whole team), 12 solo matches a level, 5 v 5: Facile 9 wins 0 draws 3 losses (1.8–0.8 goals); Normal 3-3-6 (1.4–2.3), the ball 41 % ours 52 % theirs; Difficile 0-0-12 (1.3–4.7). Before the refinement the same player had 34 % of the ball on Normal and won none of 8.
- The same matches: about 27 tackles won of 54 tried, 22 passes cut out, two-thirds of passes completed; 14 shots and 3 to 4 goals a match between the two teams.
- Real touch input (two thumbs on a 844 × 390 phone screen in landscape, in a browser): the scripted player switches defender, wins the ball back, cuts out a pass, controls a pass, strings 3 to 4 passes, plays a through ball, goes past a defender and scores.
- Drawing a match costs about what walking the street does; the engine takes under 0.1 ms a step on a desktop.

These are numbers from scripts and software rendering, not from phones and not from people playing: the feel still has to be judged by hand.
