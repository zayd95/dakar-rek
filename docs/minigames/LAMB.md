# Làmb, the pit

`src/minigames/lamb/`. Its own stage: nothing of the city's old bout (`src/lamb/duel.ts`, still used by the career's evenings) is needed to play it, only the captured moves and the wrestlers' body.

| File | What |
| --- | --- |
| `rules.ts` | the fight, pure and seeded: two men, the same rules (`tests/lambPit.test.ts`) |
| `brain.ts` | a rival's head: makes the same wishes as the player's thumbs, learns what you repeat |
| `rivals.ts` | the ladder: eight invented men, each with one key to beat him |
| `body.ts` | a body on springs, planted feet that step, the paired throws from the captured clips |
| `fists.ts`, `gear.ts`, `wounds.ts` | hands that close; the ngemb and the cords cut to his build; cuts, swelling, sweat, sand |
| `fighter.ts` | from what the rules say to what the body does |
| `pit.ts`, `../crowdWall.ts` | the ring, torches, drums, and a wall of the city's own people (two triangles each) |
| `hud.ts`, `lamb.css` | a stick under the left thumb, four buttons under the right one |
| `sound.ts` | the arena's drums and crowd; the drums are the clock |
| `lamb.ts` | the evening: the card, the entrance, the bàkk, the face-off, the bout, the fall |

## The fight in six lines

1. **Standing:** a strike beats a grab, a grab beats a guard, a guard beats a strike. Hold the strike to cock the big one; guard lets go of it (a feint).
2. **The last instant pays:** a guard raised under 0.17 s before the blow parries, a slip in its first 0.15 s is perfect. Both open him.
3. **Breath** pays for everything. At zero he stands there, open.
4. **The clinch:** the stick is your weight, the red mark on its rim is his. Push, then pull: he goes. The gold arc is where he would fall now (the first three rivals; after that, read his body).
5. **The throw** goes with his weight, costs against it. A fresh man does not fall: blows and lost breath are what make him light.
6. **On the edge** the one who falls throws his weight the other way, the other keeps pushing.

Wounds count: a shut eye hides one side of the picture and lets blows through the guard there; ribs shorten the breath; a spoiled leg weakens the footing. Nobody is ever knocked out: **the fall decides**.

## Blood

Asked before the first bout (« Avec le sang », « Sans le sang »), a switch on every card after that, off until someone chooses. Off, the bruises, swelling, sweat and sand stay.

## Respect

The ngemb, the cords, the bàkk, the drums, the marabout's preparation are drawn as part of the evening, with invented names and no claim about a real person, a real écurie or a real formula. No killing, no humiliation: they are two athletes.

## Les paires (Dec 26, 2026)

`pair.ts` plays a recording of both men at once, made by weights in a simulator (`scripts/wrestlers/pairs/`): each hand that holds stays on the cloth it holds, and the thrown man is carried by the other's hip, not by a second animation. `builds.ts` gives four builds from one body (muscle and mass, two shapes of the mesh); the muscles themselves are drawn by the skin (`relief` in `wounds.ts`). First pair: `pair_hip.json`, four seconds of struggle on the ngemb and a hip throw. Bench: `/lamb-lab.html?pair=hip`. Not used by the fight yet.
