# Asset register

Every asset has a row. **TEMP** = temporary, to be replaced or revised through the visual review process (design doc, Art direction and visual production). **Unreviewed** = cultural content not yet reviewed by Habib and wrestling practitioners. Nothing here has passed a visual review yet.

| Asset | Source | Origin / licence | Triangles | Status | Review |
| --- | --- | --- | --- | --- | --- |
| Hub buildings (facade boxes, arcades, roofs, parapets, tanks, dishes, AC units, shutters, balconies, gates) | `src/world/builder.ts` | Own code | merged, ~40–60k per hub (High), less on Low | TEMP | Not reviewed |
| Procedural seamless textures: paving, breeze block, floor tile, wood, metal, plaster | `src/world/textures.ts` (canvas, seeded) | Own code; colour maps only (no normal/roughness) | — | TEMP | Not reviewed; seams by construction (tile grid divides the canvas, wrapped speckle) |
| Higgsfield-generated textures in game: hollow cement blocks, sand, painted metal, paving, wood, asphalt, clay roof tiles, concrete, palm bark (desaturated detail maps); terracotta floor tiles, terrazzo, rusty corrugated tin (colour kept); trampled sand (neutralised); galvanized corrugated sheet (UV-mapped on the arena roof) | `public/assets/tex/*.jpg` from `assets-src/references/higgsfield/` (#11, #13, #15, #16, #19, #21, #25–29, #31, #49, #50) | Generated with Higgsfield (Nano Banana Pro), owned by Habib per Higgsfield terms (checked 7 Oct 2026); processing in `assets-src/references/PROVENANCE.md` | — | TEMP | Seam-checked; batch 3 textures remastered 8 Oct (`scripts/tex/remaster.py`: fewer visible repeats) and given shader relief (Medium/High); await Habib's review |
| Dibiterie (open front, tin awning, charcoal grill with smoke, butcher's counter, hanging meat, bench, tables, cook, butcher, customers) | `src/world/builder.ts` (`dibiterie`), Pikine and Plateau | Own code, guided by Higgsfield reference #10 | merged | TEMP | Not reviewed |
| Maïga interior and front (peeling walls, gas rings, dented pots, long oilcloth table, bench, wall fan, strip curtain) | `src/world/interiors.ts`, `src/world/builder.ts` | Own code, after Higgsfield reference #18 | ~1.5k | TEMP | Not reviewed |
| Arena exterior: open steel crowd barriers along the gate queue, vendors under parasols | `src/world/builder.ts` (`case 'arena'`) | Own code, after Higgsfield reference #24 | merged | TEMP | **Unreviewed** set-up |
| Higgsfield textures v2 in game: paving (sidewalks, plazas), wood planks (interior furniture) | `public/assets/tex/paving.jpg`, `wood.jpg` from #21, #19 (seam-fixed) | Generated with Higgsfield; processing in PROVENANCE.md | — | TEMP | Seam-checked 3×3 |
| Surface grain and night-window shader | `src/world/grain.ts` | Own code | — | TEMP | Not reviewed |
| Sky dome | `src/world/sky.ts` | Own code | 960 | TEMP | Not reviewed |
| Interiors: starter room, gargote (furniture, pots, fridge, fan, ataya set, prayer mat) | `src/world/interiors.ts` | Own code; generic wax-style prints of own design; menu board text authored in code | ~2k each | TEMP | **Unreviewed** layout and furnishing |
| Monument de la Renaissance africaine (natural hill, straight stair with parapets/railings/lamps, rock base and slab, bronze group) | `src/world/builder.ts` (`case 'monument'`) | Own code, modelled after reference photos supplied by Habib (7 Oct 2026; photos not stored, rights unknown) | merged | TEMP, stylised and scaled down | Pose and proportions follow the photos; not yet reviewed in game by Habib |
| Corniche Ouest: dual carriageway with concrete median and orange double-arm lamps, whitewashed palms, red promenade under yellow tubular railings and arches, grass verge | `src/world/builder.ts` (`sp.sea === 'west'`) | Own code, after Habib's reference photos | merged | TEMP | Not reviewed. (The earlier invented A-frame arch was removed; the Porte du Troisième Millénaire is not built — needs a photo) |
| Plateau towers (11–18 storeys, glazed stair core, antennas) and red clay hipped roofs | `src/world/builder.ts` | Own code, after Habib's aerial photo of the Plateau | merged | TEMP | Not reviewed |
| Monument life: joggers on the stair, training on the summit, festive groups with drummers, canopies, speakers, bunting | `src/actors/life.ts`, `src/world/builder.ts` | Own code; dance and drumming clips are placeholders | humanoids | TEMP | **Unreviewed** (dances, drumming) |
| Trees (neem/flamboyant style), palms, bougainvillea, street stalls | `src/world/builder.ts` | Own code | merged | TEMP | Not reviewed |
| Facade window texture | `src/world/batch.ts` (canvas) | Own code | — | TEMP | Not reviewed |
| Props: palms, lamp posts, stalls, awnings, pier, boats | `src/world/builder.ts` | Own code | merged | TEMP | Not reviewed |
| Landmarks: mosque, monument, arena (with gate), écurie, gym, pitch | `src/world/builder.ts` | Own code | merged | TEMP | Not reviewed |
| Arena ring side: white sandbag ring and traced line, blank sponsor boards, judges' chairs, officials' table and canopy, crowd barriers, bannered parapet, feather flags | `src/world/builder.ts` | Own code, after Habib's arena photos (7 Oct; not stored) | merged, ~10k | TEMP | **Unreviewed** layout |
| Géew stands and roof: three raised tiers (1.1 / 2.0 / 2.9 m, one level only), worn seat edges, roof on columns along the outer wall with cantilever beams and struts, painted fascia; gate left open | `src/world/builder.ts`, dimensions in `src/world/geew.ts` | Own code; placeholder colours (concrete, sheet metal), no credits spent; batch-3 textures since 8 Oct (concrete tiers, galvanized roof sheets, trampled sand); Habib's arena photos used as visual references only | merged, ~3k | TEMP | **Unreviewed** — photos are not a cultural validation of the arena |
| Shop signs (canvas text) | `src/world/batch.ts` | Own code; fictional shop names | 2 per sign | TEMP | Not reviewed |
| City player, cast and crowd (boxes) — fallback only when the GLB fails to load | `src/actors/character.ts` | Own code | ~200 each | TEMP | Not reviewed |
| **Vehicle kit** — shared materials (one vertex-coloured body material with a painted atlas whose emissive map lights the lamps at night, one tinted-glass material, one additive headlight-beam material shown only at night) and the 1024 × 512 paint atlas (lamps, rims, grilles, plates without real characters, liveries) | `src/actors/vehicleKit.ts`, `src/actors/vehicleAtlas.ts`, `src/world/kitGeometry.ts` | Own code (procedural, 9 Oct 2026); every name and decoration invented | — | TEMP | Not reviewed |
| Car rapide (kit): Saviem/SG2-style van of our own design — blue skirt, yellow body, chevron band, white pinstripe, blue waist, geometric frieze, rear quarter art (flowers and birds / fish and waves / painted eye), painted nose with V stripes and round lamps, chrome bumper and bull-bar, open window band with sliding glass and passengers, open rear doorway with the apprentice's step, swung-open door, ladder, roof rack with luggage (3 layouts), fictional nickname boards TERANGA / NDANK NDANK / JÀMM. **No religious inscription, no crescent** (the previous procedural model's ALHAMDOULILAH and crescent are gone) | `src/actors/vehicleKit.ts` (`carRapide`) | Own code; colours and proportions guided by Habib's references and Higgsfield #38/#39/#48 (references only) | near 1.97–2.07k, far 114; 2 draw calls by day, 3 at night | TEMP until a reviewed Blender GLB (the GLB still takes over when `public/assets/car_rapide.glb` exists) | **Unreviewed** motifs and Wolof nicknames |
| Car rapide apprentice (stands at the open rear door calling destinations in a speech bubble; rides the rear step on moving cars) | `src/actors/apprenti.ts` | Own code; destination calls are real Dakar neighbourhoods, list provisional | humanoid | TEMP | **Unreviewed** calls and gestures |
| City bus « SAMA BUS » (fictional line; white, blue skirt, yellow-green swoosh evoking a Dakar city bus by colours only), glazed sides with seated passengers, two right-hand doors, amber destination boards lit at night (8 PIKINE / 15 PLATEAU / 23 PARCELLES), roof AC unit | `src/actors/vehicleKit.ts` (`bus`) | Own code | near 2.25–2.33k, far 80; 2 / 3 draw calls | TEMP | Not reviewed |
| Taxi (yellow and black Dakar taxi: black roof, black bonnet and boot on the older variant, roof sign « TAXI », steel rims) | `src/actors/vehicleKit.ts` (`taxi`) | Own code | near 740–780, far 88; 2 / 3 | TEMP | Not reviewed |
| Jakarta-style motorbike (125 cc) and scooter, rider with or without helmet, sometimes a pillion; parked variant on its side stand | `src/actors/vehicleKit.ts` (`moto`) | Own code; no make or badge | near 686–1,076 (with riders), far 64; 1 / 2 | TEMP | Not reviewed |
| Private cars: sedan, 4×4 (roof rails, spare wheel, optional bull-bar), luxury saloon (chrome grille and trims, alloy rims), pickup (bed with load: sacks, jerrycans or empty; passengers on the bed rails) | `src/actors/vehicleKit.ts` (`sedan`, `suv`, `luxury`, `pickup`) | Own code; invented shapes, no manufacturer badge | near 726–962, far 78–142; 2 / 3 | TEMP | Not reviewed |
| Truck (cab-over lorry, slatted body painted in stripes, red rims, sacks or tarp load, painted board « DAKAR · THIÈS ») | `src/actors/vehicleKit.ts` (`truck`) | Own code | near 774–894, far 80; 2 / 3 | TEMP | Not reviewed |
| **Furniture kit** — 19 types × basic / better / premium, one shared material + one glass material, 512 × 512 atlas (wax-style prints, woven and plastic mats, rugs, prayer mats with a plain arch and geometric borders and no text, abstract TV pictures, mirror, tiles, marble, display cabinet with tea glasses and plates) | `src/world/furnitureKit.ts`, `src/world/furnitureAtlas.ts` | Own code (procedural, 9 Oct 2026); no brand or real product | per piece below; 1 draw call (2 for the glass shower and glass table) | TEMP | **Unreviewed** tiers and layout |
| **Shop interior kit** — 10 shop types (grocery, phone, clothing, furniture showroom, pharmacy-like, café / juice bar, bank hall, hardware, craft ×3 variants, beauty) laid out from the footprint and stocked from data: shelf runs of goods, counter and till, displays of the trade, seats, anchors (counter = place, keeper, queue, browse, door); one shared material + glass, 512 × 512 atlas painted in code (cartons, tins, bottles, sacks with GENERIC words only — riz, sucre, lait, huile…; medicine boxes, own wax prints, phone and TV screens without any real interface or programme, pegboards, a café menu with the game's prices, the bank's own poster, counter panels, shelf strips for Low) | `src/world/shopKit.ts`, `src/world/shopAtlas.ts`; applied in `src/world/city.ts` (13 open-front shops, bank halls, juice bar) and `src/game/shops.ts` (walk-in Café Touba rooms); inventory in `docs/SHOPS.md` | Own code (procedural, 10 Oct 2026); no brand, logo or real product | 2–14k per shop (Low ~2–9k); 1–3 draw calls | TEMP | Not reviewed; `tests/shopKit.test.ts`, `scripts/check-shops.mjs`, captures `docs/screenshots/shops/` |
| **Character v4 (shared humanoid)** | `assets-src/character_rig_v4.blend` → `public/assets/character_v4.glb` | Own work, Blender 5.2 via MCP for Blender, 6 Oct 2026 | body 1.9k, head 2k, garments 0.2–2.3k each | TEMP | Not reviewed |
| Character v4 garments: tee, trousers, shorts, shoes, dress top + skirt, grand boubou, kufi, headwrap; hair short/puff; beard | character GLB | Own work | see above | TEMP | Not reviewed |
| Character v4 body shapes: Female, Muscular, Heavy (morph targets shared by body and fitted garments) | character GLB | Own work | — | TEMP | Not reviewed |
| **Wrestler rig v1** (superseded by v4) | `assets-src/wrestler_rig_v1.blend` → `public/assets/wrestler_v1.glb` | Own work, made in Blender 5.2 via MCP for Blender, 6 Oct 2026 | body 370; ngemb A 52, B 64 | TEMP | Not reviewed; deformation in grabs/falls to check in paired animations |
| Ngemb cuts A and B, colours, patterns | wrestler GLB + `src/lamb/look.ts` | Own work | in rig | TEMP | **Unreviewed** |
| Accessory sockets (armL, armR, waist, neck) and placeholder items | wrestler GLB + `src/lamb/look.ts` | Own work | <100 | TEMP | **Unreviewed** (placeholders, no real gris-gris) |
| Clips: Idle, Walk, Stance, Grab, Fall_Back | wrestler GLB | Own work | — | TEMP | Not reviewed |
| Clips: Dance_A, Dance_B, Celebrate, Prep, Entrance_Walk | wrestler GLB | Own work, placeholder motion | — | TEMP | **Unreviewed** |
| Procedural poses for box characters (dance, drill, drums, crowd) | `src/lamb/poses.ts` | Own code, placeholder motion | — | TEMP | **Unreviewed** |
| Humanoid poses `Lie` (on the back, head on the pillow, one knee raised, hands on the belly), `SitFloor` (cross-legged, hands on the knees) and `Ride` (astride a two-wheeler, hands on the kit moto's grips, feet on its pegs; set on the moto's driver and pillion seats), one-frame clips solved at load from the rig's rest pose by aiming bones (`buildPoseClips`, beside `fixSitKnees` and the venues' `Kneel`); held through `Humanoid.hold` from `Seat.clip` (beds → Lie, mats, rugs, attaya cushions → SitFloor), origin on the surface (`floorSeatTop`) | `src/actors/humanoid.ts`, `src/interact/seats.ts`, `src/world/furnitureKit.ts` | Own code (no new GLB) | — | TEMP | Not reviewed; `tests/poses.test.ts` checks nothing goes below the surface and the head reaches the pillow; captures `docs/screenshots/poses/` |
| Humanoid gait (walk, run, starts, stops, turns) computed on the rig: feet planted by IK, cadence and step from the speed; the exported Run clip's backward knees and trunk mirrored at load (`fixRunClip`) | `src/actors/gait.ts`, `src/actors/gaitRig.ts`, `src/actors/humanoid.ts` | Own code | — | TEMP | Not reviewed |
| Vehicle animation `animateVehicle(group, speed, steer, dt)`: wheels spin with the distance driven, front wheels (or a moto's fork, handlebar and lamp) turn with the steering, motos lean into turns; done in the vertex shader of the shared body material from a per-vertex `wheel` tag (a per-vehicle copy of the material carries the angles: same program, textures and draw calls); decorative traffic animates its near models | `src/actors/vehicleKit.ts`, `src/world/kitGeometry.ts` | Own code | +16 bytes per vertex (`wheel` attribute) | TEMP | Not reviewed; captures `docs/screenshots/poses/drive-*.jpg` |
| Percussion and crowd sound | `src/lamb/audio.ts` (WebAudio synthesis) | Own code, generic pattern | — | TEMP | **Unreviewed** |

Wrestler rig v1: 20 bones (root, hips, spine, chest, neck, head, shoulders, upper arms, forearms, hands, thighs, shins, feet), rigid-segment skinning with 50/50 blending at joints, socket empties parented to bones. Next: a continuous body mesh, hands and face, paired grab/throw animations, clipping checks from the combat camera on in-game footage.

Higgsfield references and textures (batches 1–3, the Maïga, a texture redo and làmb arena views, 7–8 Oct; 100 credits) are stored in `assets-src/references/higgsfield/`, logged in `assets-src/references/PROVENANCE.md`; batches 1 and 2 are validated by Habib, the later ones are not reviewed yet. The textures listed in the rows above are used in the game; the rest are modelling and colour references (#39: use `39_car_rapide_front_rear_clean.jpg`, badge removed). Every generated image is logged in `assets-src/references/PROVENANCE.md` (prompt, model, cost, date, job id) and labelled an artistic interpretation.

## Kit budgets (9 Oct 2026, `src/actors/vehicleKit.ts`, `src/world/furnitureKit.ts`)

Triangles measured by the unit tests over seeds 1–6 (`tests/vehicleKit.test.ts`, `tests/furnitureKit.test.ts`).
Draw calls: day / night (the headlight beam only renders at night). The far model replaces the near one beyond the
LOD distance (× 0.6 on Low, × 0.85 on Medium quality).

| Vehicle | Near tris | Far tris | Draw calls | LOD (m) | Seats | Doors |
| --- | --- | --- | --- | --- | --- | --- |
| Car rapide | 1,974–2,074 | 114 | 2 / 3 | 60 | 14 (driver, 2 cab, 11 bench) | rear (open), driver, cab |
| Bus | 2,252–2,332 | 80 | 2 / 3 | 70 | 39 | front, middle |
| Taxi | 740–780 | 88 | 2 / 3 | 40 | 5 | 4 doors |
| Moto | 686–1,076 | 64 | 1 / 2 | 32 | 2 + handlebar grips | left |
| Sedan | 726–766 | 78 | 2 / 3 | 40 | 5 | 4 doors |
| 4×4 | 874–962 | 142 | 2 / 3 | 40 | 5 | 4 doors |
| Luxury | 764–804 | 78 | 2 / 3 | 40 | 5 | 4 doors |
| Pickup | 806–866 | 112 | 2 / 3 | 40 | 2 + 4 on the bed | 2 doors, tailgate |
| Truck | 774–894 | 80 | 2 / 3 | 60 | 3 | 2 doors |

Before the kit: old taxi 7 meshes / 3 materials / 84 tris; old car rapide 5 meshes / 4 materials / 1,916 tris.

Measured in the game (`node scripts/perf-vehicles.mjs`, headless Chromium + SwiftShader, so ratios only, not phone
frame rates; raw data `docs/perf/vehicles-before.json` and `vehicles-after.json`, captures in
`docs/screenshots/assets/before/` and `after/`). Same « rush hour » in both builds: 12 vehicles (4 car rapides + 8
cars) on the avenue at x = 0, 10–66 m ahead of the player, game camera; random traffic hidden. « Vehicle » columns =
frame with the 12 vehicles minus the frame without them.

| Viewport (quality) | Hub | Hour | Vehicle draw calls | Vehicle triangles | Frame draw calls | Frame triangles |
| --- | --- | --- | --- | --- | --- | --- |
| desktop (high) | plateau | 10h | 76 → 20 | 8,336 → 6,506 | 350 → 284 | 187,384 → 183,274 |
| desktop (high) | plateau | 21h | 76 → 24 | 8,336 → 6,514 | 341 → 279 | 182,144 → 178,042 |
| desktop (high) | pikine | 10h | 76 → 20 | 8,336 → 6,506 | 403 → 339 | 244,812 → 241,010 |
| desktop (high) | pikine | 21h | 76 → 24 | 8,336 → 6,514 | 404 → 344 | 245,248 → 241,454 |
| phone (medium) | plateau | 10h | 73 → 18 | 8,330 → 5,850 | 287 → 227 | 162,544 → 158,528 |
| phone (medium) | plateau | 21h | 73 → 21 | 8,330 → 5,856 | 278 → 221 | 157,304 → 153,294 |
| phone (medium) | pikine | 10h | 73 → 18 | 8,330 → 5,850 | 344 → 288 | 221,134 → 220,406 |
| phone (medium) | pikine | 21h | 73 → 21 | 8,330 → 5,856 | 345 → 292 | 221,570 → 220,848 |
| phone-low (low) | plateau | 10h | 73 → 14 | 8,330 → 3,182 | 227 → 162 | 122,504 → 112,004 |
| phone-low (low) | plateau | 21h | 73 → 15 | 8,330 → 3,184 | 218 → 154 | 117,264 → 106,766 |
| phone-low (low) | pikine | 10h | 73 → 14 | 8,330 → 3,182 | 294 → 233 | 184,050 → 176,602 |
| phone-low (low) | pikine | 21h | 73 → 15 | 8,330 → 3,184 | 295 → 235 | 184,486 → 177,040 |

| Furniture (tris) | Basic | Better | Premium |
| --- | --- | --- | --- |
| Bed | Natte et matelas mousse 48 | Lit en bois 110 | Grand lit sculpté 400 |
| Sofa | Banquette en bois 148 | Canapé en tissu 162 | Canapé de salon en velours 368 |
| Armchair | Fauteuil en bois 104 | Fauteuil rembourré 118 | Fauteuil de salon doré 324 |
| Plastic chair | Chaise en plastique 70 | Fauteuil en plastique 118 | Chaise en résine tressée 130 |
| Wooden chair | Chaise en bois brut 92 | Chaise vernie 178 | Chaise sculptée 150 |
| Table | Petite table et toile cirée 136 | Table en bois verni 250 | Table en verre 252 + glass |
| Low table | Petite table basse 52 | Table basse 76 | Table basse sculptée 116 |
| Desk (with its chair) | Planche sur tréteaux 136 | Bureau en bois 240 | Grand bureau 290 |
| TV | Petite télé cathodique 64 | Télé écran plat 102 | Grand écran et meuble 270 |
| Wardrobe | Armoire en toile 72 | Armoire deux portes 70 | Grande armoire à miroir 90 |
| Shower | Coin douche au seau 242 | Douche carrelée 182 | Cabine de douche vitrée 400 + glass |
| Kitchen corner | Coin cuisine au réchaud 412 | Plan de cuisine 260 | Cuisine équipée 770 |
| Fan | Petit ventilateur 144 | Ventilateur sur pied 136 | Ventilateur colonne 198 |
| Rug | Natte en plastique 12 | Tapis tissé 12 | Grand tapis épais 292 |
| Lamp | Lampe rechargeable 46 | Lampe de chevet 172 | Lampadaire doré 242 |
| Shelf | Étagère en planches 216 | Bibliothèque 130 | Vitrine de salon 448 |
| Mirror | Petit miroir 44 | Miroir encadré 56 | Grand miroir sur pied 54 |
| Attaya set (with stool) | Attaya au fourneau 344 | Attaya au gaz 450 | Grand service à attaya 548 |
| Prayer mat | Tapis de prière simple 12 | Tapis de prière tissé 12 | Tapis de prière en velours 172 |

Every piece has a `use` anchor (where the person stands, sits or lies, facing, verb, label, clip) and its seats.
Captures: `docs/screenshots/assets/` (`node scripts/shots-assets.mjs`).
| **Teranga, Rafet, Lamane Sport, Gaïndé** (the city car, the sporty hatch, the flagship SUV, the SUV coupé) — authored entirely in code in this repository: a lofted body shell with the driver's door cut out on its hinge, a cabin seen when it opens, projected glass / lamps / grilles from a painted atlas, spoked wheels with tyres, discs and calipers; real dimensions; no photograph used as a texture, no badge, no plate lettering, no trademark, original names | `scripts/vehicles/author/` (`lib.ts`, `models.ts`, `build.ts`; review renders `view.html` + `shoot.mjs`), `public/assets/vehicles/{teranga,rafet,lamane,gainde}.glb` + `.json` | Own code (no third-party mesh, texture or paid generation; no Meshy credit); shapes inspired by the owner's reference photos of a Toyota Yaris, Peugeot 208, Range Rover Sport and BMW X6, not copied from any model file | 12.9k–15.5k each, 9 draw calls, 275–300 kB; far LOD 38 m | TEMP | Multi-angle renders and in-game shots for the owner's review (`docs/vehicles/ECONOMY.md`) |
| **Berline moderne (the modern sedan, `compacte`)** — Meshy text-to-3D (35 credits), the four wheels cut out of the fused shell and animated, badges / plates / lettering painted out, hidden triangles culled, fitted to the kit; « Au volant » through the car interior (`src/transport/carInterior.ts`); the vehicle GLB pipeline | `scripts/vehicles/` (`split-fused-body`, `prepare-vehicle-glb`), `src/actors/glbVehicle.ts`, `src/actors/cockpit.ts`, `public/assets/vehicles/compacte.glb`, `assets-src/vehicles/` | Generated for the owner with their Meshy account (plan terms apply, not re-verified); original unbranded design inspired by a class of car | 7 606 tris, 5 draw calls, 1.1 MB | TEMP | **Unreviewed** look; raw Meshy files are private (`assets-src/meshy_output/`); report `docs/assets/VEHICLE_LINEUP.md` |


## The Monument de la Renaissance africaine's statue group (11 November 2026)

| File | What it is | How it was made | Cost |
|---|---|---|---|
| `public/assets/landmarks/renaissance_group.glb` (0.9 MB, 14 431 triangles, one 1024 colour texture) | the bronze group on the Corniche's hill: the man, the child he holds up, the woman, the rock they rise from | **Meshy** image-to-3D (standard model, textured) from **one photograph** of the monument's long side, then Meshy remesh to 14 000 triangles. In this repository: the normal and metal/roughness maps dropped (the game lights it as a matt surface), the colour map reduced from 2048 to 1024 and re-toned from the generator's dark olive to bronze, the file rewritten (`src/world/landmarks.ts` loads it) | 30 + 5 = **35 Meshy credits** of the owner's account (balance 985 before) |

- **Reference photograph**: « The African Renaissance Monument.jpg », Wikimedia Commons, licence CC BY 4.0 (https://commons.wikimedia.org/wiki/File:The_African_Renaissance_Monument.jpg). The photograph is not in the repository; the model was generated from a crop of it.
- **What it is not**: a survey of the sculpture. The side away from the photograph is the generator's guess. The monument itself is a work by Pierre Goudiaby Atepa's studio built by Mansudae Overseas Projects (2010); it appears here as a landmark of the city, as it did before in hand-built form.
- The Meshy task ids (image-to-3D `01a1ccb2-7e8a-73d4-9232-6cf89636a9a5`, remesh `01a1ccb4-4373-74ac-9564-d45a269703d0`) are kept so the full-detail model (28 MB) can be fetched again from the owner's account.

## Landmarks that are models, second set (11 November 2026, evening)

The owner: « use my Meshy credits for all Dakar landmarks… buildings, roads, busy streets, accessories ». Files under `public/assets/landmarks/`, loaded by `src/world/landmarks.ts`, made game-ready by `scripts/landmark-glb.py` (colour map only, 1024, JPEG).

| File | What | How | Credits |
|---|---|---|---|
| `phare_mamelles.glb` (0.68 MB, 5 403 triangles) | the lighthouse of the Mamelles, on its hill in the sea north of the Corniche's esplanade | Meshy text-to-3D (preview, texture) from a description of the lighthouse, remesh to 9 000 triangles. A lighthouse on a keeper's house, as the Mamelles' is; not a survey of it | 20 + 10 + 5 |
| `baobab.glb` (0.59 MB, 4 873 triangles) | a baobab: two stand at the back corners of the monument's hill | Meshy text-to-3D (preview, texture), remesh to 6 000 triangles | 20 + 10 + 5 |

Generated and **not used** (their previews are kept on the owner's Meshy account): a mosque (20 credits: an Ottoman mosque with one minaret, not the Mosquée de la Divinité; a mosque built in code stood on the Corniche's beach for a few hours and was removed at the owner's request) and a colonial railway station (20 credits: no place for it yet in the Plateau).

Meshy balance: 985 before the first model, **840** after these (145 credits in all: the statue group 35, this set 110).

## Roi des Arènes wrestlers (behind `?rdabody`, 14 November 2026)

From the owner's « Roi des Arènes » (RDA) prototype, `origin/lab/roi-des-arenes-threejs` @ 809a9817, `experiments/roi-des-arenes/` (its
`ASSET_PROVENANCE.md`, `evidence/asset-license-headers.txt`, `evidence/WEB-004-texture-provenance.json`). Licence status of the RDA elements:
**research-supported** (RDA's own reviewed records: CC0 headers matched, hashes checked; not legal advice). Cultural status of every
representation (anatomy, face, hair, ngemb, accessories, chest X): **unverified** — no claim of authenticity, original generic forms, a
named Senegalese adviser to review before any prominent use. Nothing here is `practitioner-approved`. Built into the game's files by
`scripts/wrestlers/build-rda-wrestlers.mjs`, which checks every source hash below before reading it; the pieces are explained in
`docs/wrestling/RDA-INTEGRATION.md`. Drawn only behind `?rdabody` (the v4 `Wrestler` stays the default and the fallback).

| Asset | Source (sha-256) | Origin / licence | Triangles | Status | Review |
| --- | --- | --- | --- | --- | --- |
| **RDA wrestler body** (two physiques as morphs: athletic, heavy) on the v4 rig — `public/assets/wrestlers/rda_wrestlers.glb` (high, 2.2 MB) and `rda_wrestlers_m.glb` (medium, 2.1 MB) | `anatomy-study.glb` `990f1806…74d9257` (RDA derivative of `character_v6.glb` `43fd6955…cfcbcb2`: Body, Eyes, Brows, Lashes, 31-joint MPFB `cmu_mb` rig) | MakeHuman system assets **CC0** (Sept. 2020; Data Collection AB, Joel Palmius, Jonas Hauquier): Body male1591 `d7e4934e-daed-4ad5-a055-18c9cba487dc`, Eyes low-poly `1cc97a30-85a1-42e6-a9f7-b3e753732baa`, Brows eyebrow001 `9c81ec3a-faa5-4c94-9cdb-992300ba3084`, Lashes eyelashes01 `d533836f-13ad-4836-8b65-051108253cd2`; MPFB export (tool licence ≠ asset licence, RDA's FAQ links). Physique morphs, Loop smoothing: RDA's own scripts. Transplant onto v4's skeleton and clips: own code | body 12 560, eyes 172, brows 192, lashes 192 | TEMP | Licence **research-supported**; anatomy and faces culturally **unverified**; RDA's creative director: « looks good for now » (D-006) |
| Face maps: skin atlas (head crop), eye, brows, lashes | `skin_m.png` `e3f0dbb6…4d50` (MakeHuman `skins/young_african_male/young_darkskinned_male_diffuse.png`), `eye_brown.png` `4659691c…a424b`, `brows.png` `9940f7d0…7b`, `lashes.png` `4b69c0ff…a35`; seams `face-atlas.json` `866c1cb5…4515` | **CC0** (same MakeHuman pack, headers in RDA `evidence/WEB-004-texture-licenses.txt`), byte-identical to the pack per RDA; here cropped to the head (670×1609 px of 2048²), resized (high 512×1230 / medium 256×615; eye 512 / 256 with RDA's red-iris muting baked in; brows and lashes 256 / 128) | — | TEMP | **research-supported**; the skin tone in game is the wrestler's own (`setSkin`), the atlas adds detail only |
| Short hair, ngemb cuts A and B on the RDA body | generated from the body's surface (`scripts/wrestlers/rda-finish.mjs`: RDA `character-finish.ts` `shortHair`, WEB-003; `scripts/wrestlers/rda-ngemb.mjs`: RDA's study-shorts method + Dakar's ngemb UVs) | Own code / RDA original code (owner's project) | hair 736, ngemb A 924, B 1 136 | TEMP | **Unverified** (generic haircut, generic ngemb shape; colours and patterns are Dakar's `src/lamb/look.ts`) |
| **Accessory pieces**: arm sets (band, two cords, pouch each arm), waist set (band, cord, three pouches), **chest X without a neck loop** (front and back cords over the shoulders, lower cord, central pouch) — per physique | generated on the body by `scripts/wrestlers/rda-accessories.mjs` (RDA `accessories.ts`, WEB-007 / WEB-008, ported, logic unchanged) | Original geometry of the owner's RDA project (no download, no scan, no photo texture; arrangement guided by photographs the owner supplied, not copied); no inscription, no contents, no claimed effect | arm 1 960 each, waist 1 784, chest 5 600 (per physique; six pouches) | TEMP, **off by default** (`?rdaparts=arms,chest`) | **Unverified** — RDA CULT-ASSET-005 (arm/waist) and CULT-ASSET-006 (chest X); WEB-008's independent review still pending at RDA; unrewarded, never on posters or as a default look until a Senegalese adviser has reviewed them |

## Mini games (docs/minigames/README.md)

| Asset | Origin / licence | Status |
| --- | --- | --- |
| Posters `public/assets/minigames/{camp,lamb,peche,sandaga,garage,dibi,danse}.jpg` | own renders of the game | in use |
| Sea, pirogue, net, fish, market goods, car rapide, tools, signs of the three stages | own code (geometry and canvas painting in `src/minigames/`) | in use |
| Sounds of the stages (`src/minigames/sfx.ts`) | own code (synthesised) | in use |
| Footballers' colour textures and garment masks | same files as before, seams repainted by `scripts/camp/pad-kits.mjs` | in use |
| Làmb: blows, voices, falls, crowd, drum loops (recorded, cut and layered): `public/assets/audio/minigames/lamb*.mp3`, `public/assets/audio/arena/drums-*.mp3`, `bed-*.mp3` | 39 recordings, all CC0. Each was read as CC0 on its own page, or comes from a collection that is CC0 as a whole: the column `confirmed` of `docs/audio/credits/lamb.csv` says which. By ale-batec, aphexx_, bart, elynch0901, eveninx, eXpl0it3r, EZduzziteh, felix.blume, GentlemanWalrus, Halgrimm, itmightgetloud, jmdh, Kenney, Kinoton, Lashim, leonelmail, MrFossy, Nox_Sound, ondondvo, OwlishMedia, qubodup, rubberduck, Sandermotions, scholzn, sfzinstruments, SpaceJoe, StarNinjas, tonsil5, Versilian Studios, Vrymaa, Wigglesworth | Recorded library, credits in `docs/audio/credits/` (Dec 26, 2026) |
| Fishing, market, garage, grill (recorded, cut and layered): `minigames/{peche,sandaga,garage,dibi}.mp3` | 84 recordings, all CC0. Each was read as CC0 on its own page, or comes from a collection that is CC0 as a whole: the column `confirmed` of `docs/audio/credits/small-games.csv` says which. By 2create, Abstraction (Ben Burnes), aphexx_, bart, bassimat, Ben Jaszczak & Brian Nelson (Still North Media), beskhu, Breviceps, ecfike, eveninx, eXpl0it3r, EZduzziteh, felix.blume, florianreichelt, hnhnh, itmightgetloud, Jan Schupke (Vehicle), jcpmcdonald, Jeffreys2, jjjeahh, JoeDinesSound, Kenney, keweldog, kingsrow, Kinoton, kyles, ldezem, lentikula, Luckius, Nocturnal_Vanguard, Nox_Sound, qubodup, rabban625, radwoc, rubberduck, Sadiquecat, Samulis, Sandermotions, scholzn, sfzinstruments, sidequesting, SketchMan3, SKrafft, SpaceJoe, StarNinjas, Technopeasant, TinyWorlds, tonsil5, topklang, TRP, vero.marengere, Versilian Studios, VMan533, Vrymaa, wubitog, Yaroslav_Novikov | Recorded library, credits in `docs/audio/credits/` (Dec 26, 2026) |
| Camp: ball, feet, whistle, crowd, neighbourhoods (recorded, cut and layered): `public/assets/audio/camp/` | 46 recordings, all CC0. Each was read as CC0 on its own page, or comes from a collection that is CC0 as a whole: the column `confirmed` of `docs/audio/credits/camp.csv` says which. Most horns are built by computer. By aphexx_, bart, Canardo55, cliftonmcarlson, elynch0901, eXpl0it3r, EZduzziteh, felix.blume, GGBotNet, itmightgetloud, Jeffreys2, Kenney, keweldog, lonemonk, Nocturnal_Vanguard, Nox_Sound, ondondvo, pauliuw, qubodup, richwise, rubberduck, Sacha.Julien, Sandermotions, ScouseMouseJB, sfzinstruments, StarNinjas, tonsil5, Versilian Studios, VMan533, Vrymaa, Yaroslav_Novikov, Yuval | Recorded library, credits in `docs/audio/credits/` (Dec 26, 2026) |

| `public/assets/minigames/foule.webp` | The crowd of the mini games: 14 people in 5 moments, photographed from the city's own avatars (`people_v7.glb`) by `scripts/minigames/crowd-capture.ts` | Ours | Dec 26, 2026 |
| **Làmb pairs** `public/assets/wrestlers/pair_*.json` | made by us: two bodies on our own skeleton in the MuJoCo simulator (`scripts/wrestlers/pairs/`) | our own work; MuJoCo is Apache 2.0 and does not ship |
