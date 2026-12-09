# Grand Camp 2: street football

Grand Camp is the football of Dakar Rek: five against five on a neighbourhood pitch, alone with the AI, with friends, or against them. This file says how it is built and how it plays. The money rules of a players' match are in `docs/release/GRAND-CAMP-RULES-1.0.1.md` (with the section « Grand Camp 2 » for matches that include the AI).

## How it plays

- **You play your team.** In a solo match the stick steers one teammate at a time and control follows the play: after your pass you are its receiver; when a teammate you do not steer gets the ball it becomes yours; on a loose ball or a turnover the match offers you the teammate best placed; in defence it changes by itself too — as their pass is struck, to the teammate best placed to get to its receiver, and when their dribbler is past your man or your man is clearly further than another, to the one best placed to stop him (never more often than every 0.9 s, never while you are within 3 m of the man on the ball, and only when clearly better placed). CHANGER is still there: it takes the next best defender; pressed again it cycles. A white ring and a marker in your team's colour show who you steer; with the ball, a thin, faint dashed line and ring show the teammate a pass would go to — only while it helps (a moment when he changes, while you steer, while you weigh a pass), fading out otherwise. With friends, a body another person steers is never taken from them.
- **Camera.** On one touchline, close and fairly low (players about an eighth of the screen's height on a phone held on its side), always looking across the pitch, so the stick's « right » is always the same goal (your team attacks to the right). It follows the ball a little ahead of where it goes, keeps the player you steer in the picture, slides toward the goal a team is attacking, draws back a little when the play spreads out, and goes down close to the scorer after a goal. Anything on its own touchline beyond the curb (a tree, a roof) is not drawn.
- **Controls.** The stick, four PlayStation-style symbols that never change their look or their place, and three small pills:

  | Button (keys · controller) | With the ball (my team's) | Without it |
  |---|---|---|
  | **✕** (E or J · A) | Pass, as the « Aide à la passe » setting says (below), led into his run | Held: **contain** — your player is taken goal-side of the man on the ball, a step and a half off; with SPRINT too, right up to him |
  | **□** (F or K · X) | Shot, held to dose: toward the stick, helped inside the posts | **Standing tackle**: the foot goes in when the ball is in reach (asked a step early, it waits half a second); it can lose the contest |
  | **○** (G or L · B) | Lob or cross to the teammate that way | **Sliding tackle** (up to about 5 m) |
  | **△** (R or I · Y) | Through ball into the space ahead of the furthest runner that way | Held: **the keeper comes out** at the ball |
  | **SPRINT** (Shift · RT) | Full pace, the ball played further ahead — **needed rarely**: the run picks its own pace (below) | Full pace |
  | **GESTE** (C · RB) | A technical move picked from the stick: to the side a leg-over, back a drag-back, a defender in front a petit pont, else a knock-on | — |
  | **CHANGER** (Q · LB) | — | The teammate best placed to defend; pressed again, the next |

  **Passing settings** (the Grand Camp menu at the pitch; kept on the device): *Guide de passe* Oui/Non (default Oui); *Aide à la passe* — **Assistée** (default: ✕ goes to the teammate the guide shows, nobody that way: the best placed anywhere), **Semi-assistée** (only a teammate the stick points at, else along the stick; ✕ held to weigh it), **Manuelle** (along the stick, as hard as ✕ was held). Whatever is chosen — the guide off too — the teammate a pass runs to is helped to it and makes the first touch.

  **The run's own pace**: with the ball, the stick pushed right out and open grass ahead (nobody within 4.5 m in front), the player lets it out to full pace after a stride — the SPRINT pill lights up by itself; a man in front, a turn, the stick eased, he is back at close control at once. Without the ball, more than 7 m from it, he runs it down at full pace. It is the phone's own decision, sent as the sprint bit (the server's word on the run, the prediction the same).

  **A pass reaches the next man whatever the thumb does after it**: the receiver (yours from the moment the ball is struck) goes to meet the ball even with the stick still pushed — it was the pass's own direction a moment ago; the stick sets where the first touch takes it. (Before: with the stick held after the pass, measured on 80 passes, none was received — the receiver ran off ahead of his own ball.)

  Help that needs no button: turning with the stick takes the ball round with you (the dribbler goes round to the ball, the next touch goes the new way); a pass coming to you with the stick let go, your player goes to meet it; after your pass the passer runs on for the one-two; a keeper comes out by himself at a man through on goal.

- **Four kinds of footballer** (src/multiplayer/campEngine.ts `ARCHETYPES`, `PROFILES`, `LINEUP`): **Ailier technique** (speed, acceleration,
  agility, a quick touch — knocked off the ball, defends little), **Meneur créatif** (passing, control — light in duels, not quick), **Défenseur
  physique** (strength, balance, tackling — slow to turn, a heavy touch), **Buteur clinique** (finishing, acceleration — passes and defends
  poorly). The nine attributes (speed, acceleration, agility, strength, balance, control, passing, finishing, defending) add up to the same total
  for each and each is the best at something and the worst at something. They move the body (top speed, getting going, turning and cutting —
  the client's prediction steps with the same, `ATTR_K`), the touch (first touch, the dribble at a sprint), duels (a tackle's reach, who wins it;
  a carrier shouldered keeps his stride by his balance against the other's strength), and accuracy (passes, shots, the shot's pace). The AI
  plays to its kind (the striker shoots from further, the playmaker looks for the pass, the winger keeps it and tries his moves, the defender
  goes in). Every side fields one of each it has room for (3 a side: defender, playmaker, striker; 5: two defenders, winger, playmaker, striker);
  a person picks theirs on « Ton joueur » after JOUER (four cards, the chosen one's nine bars) and plays in that kind's place — online, the
  choice is the `join`/`arch` message and the roster says every body's kind (protocol version 6).
- **Set pieces** (throw-ins, corners, free kicks, goal clearances): the taker **runs to the ball** (never put there), a throw-in's taker lifts it
  above his head in both hands (feet planted a stride apart, the back toe dragged through the throw) and turns to the play; a button pressed on
  the way is kept. The two teammates nearest offer themselves — at a throw-in one down the line and one short infield, at a corner one short,
  at a goal clearance one wide on each side — moving in their spot. When the set piece is yours the best receiver is offered at once
  (`setPick`: free, the line clear, a sensible distance), a pulsing ring under him and a dotted flight to him; the stick picks another, ✕ plays
  it; the receiver meets the ball, an opponent can still cut it out.
- **The touchline** (src/game/campCrowd.ts): 16, 28 or 40 people by graphics quality — supporters along both touchlines (a third in their side's
  colours), children at the corners and behind the goals, old men at the ends — who react to the match (a goal, the post, a save, a tackle, a
  petit pont, half and full time) and lean in when the ball nears a goal; behind them the neighbourhood's street goes by. Instanced figures
  (a few draw calls), no full bodies on a phone.
- **The ball is never attached to a player.** It rolls and flies by itself and is played in touches. A dribbled ball is yours while it stays close to your foot; running it straight onto a defender's foot loses it. A defender wins it with a tackle (the foot must reach the ball; a tight ball is a contest: won, spilled loose, or ridden), by blocking it with the body, or by reaching a heavy touch first.
- **The weight of the game.** The ground matters: sand (Pikine, the Corniche, Almadies) is heavy and the ball bounces dead; the Plateau's concrete is quick and lively; Mermoz's turf is true. Passes are struck for the ground they are on. A placed shot from range is curled (opened out past the post, it bends back in); a full one dips; a cross from wide bends in toward the goal. Players have light attributes by role — a defender strong and good in the tackle, a winger quick and agile, a playmaker a clean touch and pass, a striker a finisher — a few per cent of pace, a cleaner or heavier touch, a little more or less accuracy: felt, never deciding. Bodies have weight: quick to get going, the last of the pace slower; at a sprint a stick pulled back is a stop first, the turn wider, the touch only so far round from the run and longer (the longer for a lesser touch). Slow, the turn is sharp. A first touch is heavier with an opponent on top of you, the ball coming from behind, at a sprint.
- **A match**: two halves, 4 minutes of play, first to 5 goals. Throw-ins (« la touche se joue à la main »: the taker on the line, the ball above his head, ✕ throws it to the man shown, ○ a long one), corners, the keeper's ball; the taker of a restart is put on the ball at once, facing the play. **No offside** (street football: the owner's call) and no cards. Both keepers are always the AI. (The engine keeps an offside rule, off: `EOptions.offside`.)
- **□ the shot**: a tap is already a placed strike, held it grows to the full one in 0.4 s and goes by itself at full; pressed with the ball a touch ahead of the foot, it waits for the ball (half a second) instead of being lost. A struck shot is stopped only by a foot or a body truly in its way, or the keeper — never trapped by a teammate it runs past; a harder strike, and one placed into a corner away from the keeper, is harder to keep out.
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
| `src/online/campClient.ts`, `server/camp.ts`, `src/multiplayer/campRules.ts`, `campProtocol.ts` | The players' match on the server: lobby, money, snapshots at 20 Hz (protocol version 5: who steers which body, the buttons held, the lob and slide actions, the pass's teammate or MANUAL, the throw-in), the client's interpolation and prediction (with the body's own attributes; a sharp turn of the stick sent at once). |
| `src/game/grandCamp.ts` | The world's side: every body drawn doing what the match says, the camera, the pad, the band, the marks. |
| `src/game/campKit.ts`, `src/game/campPose.ts` | The kit (shirt, shorts, socks, boots, back number, keepers' colours) and the poses layered on the walk: sprint, braking, dribbling reach, first touch, kicks, tackles, dives, six celebrations. |
| `src/game/campHud.ts`, `src/game/campFx.ts` | The match's screen: scoreboard, event banners (« PETIT PONT ! », « QUEL ARRÊT ! »…), the BUT ! card, the result plate, the mini-map; dust, shot flashes, confetti. |
| `src/game/campSound.ts`, `public/assets/audio/camp/` | The sound: each pitch's neighbourhood, footsteps by ground (sand, concrete, turf), ball, whistle, crowd reactions, sabar, players' calls. All synthesized by `scripts/audio/render-camp.mjs` (the voices with espeak-ng, placeholders); any clip can be replaced by a recording through `manifest.json`. |

The engine reuses the ball's physics of `src/game/footballSim.ts` (rolling, flight, bounces, posts, net; the ground and the spin are optional fields of the ball, unset elsewhere); the NPCs' evening match of the Corniche still runs on `footballSim.ts` unchanged and steps aside while a Grand Camp is played.

## Measured (7 December 2026, in this repository's test harnesses)

- A scripted « ordinary player » (a quarter-second late, the stick and the four buttons, playing the whole team), 12 solo matches a level, 5 v 5: Facile 9 wins 0 draws 3 losses (1.8–0.8 goals); Normal 3-3-6 (1.4–2.3), the ball 41 % ours 52 % theirs; Difficile 0-0-12 (1.3–4.7). Before the refinement the same player had 34 % of the ball on Normal and won none of 8.
- The same matches: about 27 tackles won of 54 tried, 22 passes cut out, two-thirds of passes completed; 14 shots and 3 to 4 goals a match between the two teams.
- Real touch input (two thumbs on a 844 × 390 phone screen in landscape, in a browser): the scripted player switches defender, wins the ball back, cuts out a pass, controls a pass, strings 3 to 4 passes, plays a through ball, goes past a defender and scores.
- Drawing a match costs about what walking the street does; the engine takes under 0.1 ms a step on a desktop.

## Measured (8 December 2026, round 5: the weight of the game)

- **Ball per ground** (tests/campPhysics.test.ts): a ball struck at 10 m/s rolls furthest on concrete, least on sand (each > 2 m apart); a pass struck for its ground arrives at the pace it was meant to on all three; concrete bounces over 1.8× higher than sand.
- **Shots** (no keeper, 63 shots a power from 3 to 12 m): on target 62–63 of 63 from a medium touch to a full one; placed shots from range curl, full ones dip.
- **Ten passes in a row**, four teammates, nobody in the way, each to the man the guide shows: 10 of 10 received.
- **Offside** (since switched off at the owner's request): while it was on, the engine's calls were checked against an independent geometry check in four full matches played with real touches: 2 calls, 2 correct.
- **Shots after the owner's second test** (a person's shot 9–16 m out against Normal, defenders and keeper placed by the AI, 120 shots): before, 35 goals, 38 saves and 44 shots killed by a nearby body's control touch (a teammate's too); after, 55 goals aimed at the corners (44 at ±1.8 m), 33 saves, 14 real blocks. AI-only matches unchanged (4.0 goals, 9 shots a match).
- **No buttons for the pace or the change of player** (a scripted player who never presses SPRINT nor CHANGER, two 4-minute matches with real touches on Normal): won 3–2 and 2–1, 33 and 39 tackles won, 11 interceptions each; the automatic sprint, checked alone with a thumb on the stick, lets the dribbler out to 6.6 m/s with open grass ahead and keeps him at close control (5.5 m/s) with a man in front, the ball his in both.
- **AI against AI** (6 matches a ground, 5 v 5, Normal): about 90 % of passes completed, 10–12 shots and 2–4 goals a match on every ground — the same as before this round (10 shots, 2.8 goals).
- **Real touches** (a scripted player, two thumbs on an 844 × 390 screen in Chromium, four 4-minute matches and two 2-minute recordings): receive and turn (64–177°), one-twos, a defender beaten with a skill move, recoveries after CHANGER, counter-attacks, placed goals; at a sprint the ball runs 0.83–1.04 m ahead of the foot against 0.55–0.72 m at a jog. Staged with the same touches: my restart put me on the ball and ✕ found the teammate the guide showed; my corner ○ crossed to the man shown (a defender headed it away).
- **Online under mobile networks** (the server's match code and two real clients joined by a simulated network: latency, jitter, and loss as TCP shows it — a lost packet resent after a timeout, everything behind it held), 2-minute matches:

  | Network (one way) | Own body corrected per snapshot (median / 95 %) | Possession shown after the server (median / 95 %) | Stick → own body moves (median / 95 %) | Events on both phones = server |
  |---|---|---|---|---|
  | Wi-Fi 20 ms ± 5, no loss | 0.01 / 0.22 m | 67 / 83 ms | 0 / 0 frames | yes |
  | 4G 50 ms ± 20, 1 % loss | 0.02 / 0.32 m | 83 / 100 ms | 0 / 10 frames | yes |
  | Poor 3G 120 ms ± 50, 3 % loss | 0.29 / 0.60 m | 150 / 483 ms | 0 / 7 frames | yes |
  | Very bad 250 ms ± 100, 5 % loss | 0.29 / 0.88 m | 350 / 1083 ms | 0 / 13 frames | yes |

  The server alone decides possession, interceptions, offsides and goals; a phone only predicts its own body. The corrections on a poor network come mostly from jitter bunching a phone's sticks on the server; the drawn body is smoothed over them.
- **Cost**: the match engine takes 0.15–0.19 ms per 20 Hz tick (three 1/60 s steps) in Node on a desktop. Frame rates in this repository's browser runs are software-rendered (no GPU) and say nothing about a phone: the preview build shows the phone's own measure (« Mesure de fluidité », on by default there) at the top left of a match, and says « repli 30 img/s » when the match has gone to the steady 30.

These are numbers from scripts and software rendering, not from phones and not from people playing: the feel still has to be judged by hand.

## Football 2.0 (9 December 2026): Petit Camp and Grand Camp on one engine

**Formats** (src/multiplayer/campFormats.ts — data, read by the engine, the AI, the server, the client's prediction and the drawing):

| | players | pitch | goals | rules | length |
|---|---|---|---|---|---|
| Petit Camp 3 c 3 | 3 + keeper a side | the district's street pitch, 40 × 30 m | 6 × 2.48 m | no offside, throw-ins | 4 min, first to 5 |
| Petit Camp 5 c 5 | 5 + keeper | 40 × 30 m | 6 × 2.48 m | no offside | 4 min, first to 5 |
| Grand Camp 7 c 7 | 6 + keeper | 60 × 40 m, the stadium | 5 × 2 m | offside | 6 min |
| Grand Camp 11 c 11 | 10 + keeper | 100 × 64 m, the stadium | 7.32 × 2.44 m | offside | 8 min |

Grand Camp is played in a Navétanes stadium (src/game/campStadium.ts) built for the format, outside the city (nothing of the street's
life runs into it): the grass with every line of the format, the goals and nets, terraces of supporters waving their side's flags, a wall of
invented neighbourhood sponsors, dugouts, floodlights. The camera stands further back on a bigger pitch.

**Formations** (each side its own; the AI's opponents vary theirs): 7 c 7 2-3-1, 3-2-1, 2-2-2; 11 c 11 4-3-3, 4-4-2, 4-2-3-1. Every place
wants a kind of footballer (five kinds now: winger, playmaker, defender, striker, the balanced all-rounder); a person plays in the place of
the kind they chose.

**Tactics on a big pitch**: the block moves with the ball and keeps its distances; one back line steps up and drops as one (never more than
~22 m behind the ball) and marks from the line; zonal marking in midfield; one presser at a time, the next covering; width in possession,
the wide backs overlapping; front men time runs in behind the line, the carrier slips them through; space ahead is carried into.

**Tempo** (after the first-time player's test): the man on the ball gets time and space — pressers jog in and show him the way (2.3–3 m)
instead of sitting on him, tightening only the longer he stands still; markers stay further goal-side; one defender meets a pass's receiver;
the easy run is 80 % of full pace; the run's own sprint only on real open grass; a gentler first touch under pressure. Difficulty is the AI's
reading and timing, never its pace.

**Measured** (AI matches in this repository's harnesses, scratchpad scripts tempo2.ts and fmt.ts; desktop emulation for the frame costs):

- receiver's space at the touch (5 c 5, AI): nearest opponent median 3.2 → 3.7 m, open teammates 2.0 → 2.25; 3 c 3 2.9 → 3.7 m;
- goals a match: 3 c 3 2.7 · 5 c 5 4.0 · 7 c 7 2.8 (9.5 shots) · 11 c 11 1.5 (4.8 shots, 8 minutes); back line's spread 1.1 m (7 c 7);
- engine: 0.15 ms (7 c 7) and 0.22 ms (11 c 11) a tick; snapshot 0.7 KB (7 c 7), 1.0 KB (11 c 11);
- a frame (desktop Chromium, software WebGL — relative only): 5 c 5 4.0 ms work + 17 ms draw; 7 c 7 2.1 + 5.7; 11 c 11 3.0 + 4.8 (the
  stadium hides the city); 11 c 11 draws 16 full bodies and 6 figures;
- online 7 c 7 under 120 ms latency, 3 % loss: events identical on both clients and the server, median correction 0.26 m.

Not yet measured on a real phone; not yet tested by people.
