# Tiak Tiak Turbo

Arcade deliveries and races on a delivery bike through Dakar's streets. A page of its own (`tiaktiak.html`, built beside the city's), opened from the phone (« Tiak Tiak Turbo »). The city is saved first and « Retour en ville » comes back to it; the race's money and records are its own (`dakarrek.tiaktiak` on the device), the city's save is never read or written.

- **La Tournée**: endless. Every arch offers two loads, left or right; each changes the ride. Delivering buys time, and there is a little less of it each time.
- **Missions et courses**: ten jobs, three cowries each. One cowrie opens the next.
- **Le garage**: four upgrades, six paints, paid with what the rides earn.

## The files

| File | What it holds | Knows three.js |
| --- | --- | --- |
| `track.ts` | the districts, the road as curves per metre, the (s, d) frame: `s` along, `d` across, + to the right | no |
| `bike.ts` | **the handling alone**: `Bike`, `MOTO`, `CAR_RAPIDE`, drift tiers, turbo, jumps, what the body shows (lean, pitch, fork, squash) | no |
| `sim.ts` | traffic, people, animals, the fourteen street scenes, load, chain, police, rivals. Fixed steps of 1/120 s, pools only | no |
| `content.ts` | loads, rivals, jobs, prices, words | no |
| `bot.ts` | a rider for the tests and the balance | no |
| `street.ts` `figures.ts` `rider.ts` `paint.ts` `mold.ts` `stuff.ts` `ground.ts` `puffs.ts` `scene.ts` | the picture: everything instanced, one 2048 atlas, bent along the road in the vertex shader | yes |
| `hud.ts` `thumbs.ts` `ears.ts` `play.ts` | the screen (one draw), the thumbs, the sounds, the game round the ride | |
| `page.ts` `face.ts` | the page: renderer, loop, save, thumbs | |

## The handling, for whoever wants it

`bike.step(1/120, { steer: -1…1, drift, turbo, horn })` and a `Ground` (height, sand, water). Nothing else is needed. What makes it answer:
- the thumb commands a **heading**, a critically damped spring brings the bike there (`snap`): 4 m/s sideways in 0.13 s;
- the **lean goes first**, the heading follows, so the eye reads the turn before it happens;
- speed looks after itself: the throttle is always open, corners scrub it a little;
- **drift**: held in a bend (the button alone is enough there), three tiers, a boost when it is let go;
- everything seen is a spring (`leanV`, `pitchV`, `squashV`): blows push those, never the camera alone.

## Budgets, measured

43 to 68 draws, 45 000 to 110 000 triangles, no shadow map, no post-processing, 0.02 ms of simulation a frame on a desktop core. Pixels step down before frames do (`page.ts`).
« Mesure » on the first page shows frames a second, the worst frame and the draws.

`node scripts/build-tiaktiak.mjs [out]` builds the page alone (1.6 MB).
