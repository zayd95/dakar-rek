# Meshy provenance

Every AI-generated asset: prompt, tool, settings, cost, date, task id (the repository's rule, as for `assets-src/references/PROVENANCE.md`). Generated with the Meshy CLI 0.4.0 on one account (17 October 2026). **Licence tier not confirmed**: the API exposes credits only (balance 940 on 17 Oct: 925 monthly + 15 permanent, monthly reset 2026-11-17 18:05 UTC). Free-plan outputs are published as CC BY 4.0 (attribution), paid plans as commercial use without attribution, conditional on not publishing to the Meshy Community; confirm the plan and terms in the Meshy account before release. Raw outputs are not in git; see `private-archive/` and `MESHY_ASSETS_MANIFEST.json` (checksums).

Costs are the `consumed_credits` Meshy reported. Total for the two bodies: 80 credits.

## homme

**Prompt** (read back from the Meshy task (created before this session)): Stylized game-ready sim character, young Senegalese man from Dakar, warm dark brown skin, short black hair, friendly face, wearing a bright blue short-sleeve shirt, dark charcoal trousers and simple sneakers, relaxed standing A-pose with arms slightly away from body, full body, clean readable silhouette, mobile-game low-poly stylized proportions

| Stage | Resource | Task id | Credits | When |
|---|---|---|---|---|
| preview | text-to-3d | `01a14b42-884b-75e4-be5e-3b36162636b2` | 20 | 2026-10-17 (earlier session) |
| refine | text-to-3d | `01a14b59-707b-70d4-bb1c-cd2fb19fd087` | 10 | 2026-10-17 19:31 UTC |
| remesh 12k tris | remesh | `01a14b5a-c535-70a4-833a-7435d1b48307` | 5 | 2026-10-17 19:33 UTC |
| rigging 1.75 m | rigging | `01a14b5c-20ca-7755-97cb-e45fe001ee25` | 5 | 2026-10-17 19:35 UTC |

## femme

**Prompt** (this session (--pose-mode a-pose was passed and ignored by Meshy)): Full body realistic young Senegalese woman from Dakar, about 25, standing straight in a neutral A-pose, arms slightly away from the body, hands relaxed with fingers together and straight. Hair in neat braids tied back. Casual city outfit: fitted warm yellow t-shirt, dark blue high-waisted jeans, clean white sneakers. Natural proportions, game character, matte fabric, no accessories.

**Texture prompt** (refine): olive green bomber jacket, warm yellow top underneath, dark blue jeans, white sneakers, brown skin, black hair, small gold hoop earrings

| Stage | Resource | Task id | Credits | When |
|---|---|---|---|---|
| preview | text-to-3d | `01a14b63-cdfb-7226-b681-99182fb1107e` | 20 | 2026-10-17 19:43 UTC |
| refine | text-to-3d | `01a14b64-d3ef-7731-bad3-250961005d4d` | 10 | 2026-10-17 19:45 UTC |
| remesh 12k tris | remesh | `01a14b65-dac4-730e-95f9-728b5a2ec829` | 5 | 2026-10-17 19:46 UTC |
| rigging 1.7 m | rigging | `01a14b67-c804-76f2-a5c3-699f245dfd3d` | 5 | 2026-10-17 19:47 UTC |

## Notes on the results

- homme: the prompt asked for a stylised low-poly look; Meshy returned realistic proportions and texture. The preview was made before this phase; its settings were read back from the task.
- femme: `--pose-mode a-pose` was passed and Meshy returned the generated open-palm pose; the braids were not honoured (loose curls) and a bomber jacket appeared where a tee was asked.
- Refine used 2k textures with PBR maps; the game uses the base colour only (1024 px JPEG; 512 px low-detail variants).
- Remesh to 12,000 triangles (triangle topology) before rigging, because the refined models have about 388k faces and Meshy rigging refuses more than 320k (a first rigging attempt on the homme was refused before it ran, no charge).
- Rigging heights: 1.75 m (homme), 1.70 m (femme); Meshy's walking and running clips are in the sources and are not used by the game (the game's own clips drive the transplanted body).
- Transformations applied by this repository: posed into the shared rig's rest pose, limbs fitted to its joints, shoes shortened to the gait's foot model, smooth normals (femme), optional 50% simplification (homme). Scripts: `scripts/meshy/`.

## Footballer prototypes (Camp character overhaul, 9 December 2026)

Meshy API (text-to-3D v2, realistic, a-pose, remesh to the triangle target; refine with PBR; rigging v1), on the account whose key is a network secret of the session's environment. 105 credits in all (830 → 725). Picture: `docs/footballer-prototypes.jpg` (with the current in-game footballer for comparison). Raw outputs are not in git (about 8 MB each: 2K PNG/JPEG textures).

**Not shippable as generated:** despite « no logos, no text » in both prompts, the textures carry a swoosh-like maker's mark and club-style crests on the shirts and shorts (A, B; C's sleeve bands are ours). They must be painted out or the kit areas replaced by the game's own kit colours before any use.

### A — stylised realism (14k tris)

**Prompt:** Stylized-realistic young Senegalese professional footballer, about 24, tall lean athletic sprinter build, natural human proportions, defined calves and shoulders, warm deep brown skin, short black twists hair, calm focused face. Full-body 3D game character, A-pose, arms slightly away from the body, standing straight, feet flat. Plain football kit with no logos, no text, no numbers, no badges. Red short-sleeve fitted jersey with thin white collar trim, white shorts, red socks pulled up over shin guards, black and yellow football boots with studs.

| Stage | Task id | Credits |
|---|---|---|
| preview (target 14000 tris) | `01a258ec-fe54-72be-bb10-129767c835d8` | 20 |
| refine (PBR) | `01a258ee-b3c2-7362-9f59-af19e2d88565` | 10 |
| rigging (1.82 m) | `01a258ef-a250-73c4-92ad-3df08ae77376` | 5 |

### B — premium sports-game (10k tris)

**Prompt:** Premium sports-game footballer, Senegalese centre-back, about 28, strong muscular broad-shouldered build, very dark skin, shaved head, short beard, determined face, clean sculpted forms, smooth stylized shading like a modern console football game. Full-body 3D game character, A-pose, arms slightly away from the body, standing straight, feet flat. Plain football kit with no logos, no text, no numbers, no badges. Yellow short-sleeve jersey with green cuffs, green shorts, yellow socks, white football boots.

| Stage | Task id | Credits |
|---|---|---|
| preview (target 10000 tris) | `01a258ed-0b07-77de-b7ee-a746e27f4100` | 20 |
| refine (PBR) | `01a258ee-bd96-71c3-bec7-8ef2599f8298` | 10 |
| rigging (1.86 m) | `01a258ef-b3a3-710f-9b64-8d6810e283a6` | 5 |

### C — mobile (6k tris)

**Prompt:** Mobile-friendly stylized footballer, slim Senegalese playmaker, about 21, medium brown skin, neat short locs tied back, friendly face, slightly simplified shapes and clean readable silhouette, athletic but not exaggerated proportions. Full-body 3D game character, A-pose, arms slightly away from the body, standing straight, feet flat. Plain football kit with no logos, no text, no numbers, no badges. White short-sleeve jersey with a thin green, yellow and red stripe on the sleeve ends, dark charcoal shorts, white socks, orange football boots.

| Stage | Task id | Credits |
|---|---|---|
| preview (target 6000 tris) | `01a258ed-1546-7442-848d-05e527ee6c51` | 20 |
| refine (PBR) | `01a258ee-c6e2-7166-963a-1989431e7aad` | 10 |
| rigging (1.74 m) | `01a258ef-c49b-7793-91f0-cbe1578baa6e` | 5 |
