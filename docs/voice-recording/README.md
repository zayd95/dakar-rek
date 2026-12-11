# Recording the Grand Camp voices

No open Wolof speech model gives expressive, street-register Senegalese voices with commercial rights and documented speaker consent
(see `docs/AUDIO_VOICES.md`). The voices are therefore **recorded with Senegalese voice actors**. This folder is the session kit.

## Before the session

1. **Native review.** A Wolof-speaking reviewer (ideally from Dakar, familiar with navétanes commentary) goes through the 60 lines marked
   ⚠ in `grandcamp/*.md`: spelling in the official Latin orthography, register, whether a real commentator or player would say it. They may
   rewrite any line; the *cue* (what happens in the game) stays. Edit `scripts/audio/voices/lines.grandcamp.json`, then regenerate the
   sheets: `node scripts/audio/voices/script-sheets.mjs`.
2. **Casting** — six voices (`grandcamp/<role>.md` says who each is): the commentator (`reporter`, 62 lines), a young player (`capitaine`),
   an older player (`grand`), a mother (`yaay`), an old man (`vieux`), a group of 3–5 children (`gosses`, recorded together). One actor
   may play two adult roles if the voices are clearly different.
3. **Release forms** (see below), signed before recording. Children: their parents or guardians sign.

## The session

- WAV, 48 kHz, 24-bit, mono; a dynamic mic 15–25 cm from the mouth (shouting is part of the job), a quiet room with soft furnishings.
- Each line 2–3 times with different energy; the actor says the file name before each take; keep everything.
- Commentary is performed, not read: stand up, watch a street match video for the big moments, overlap French and Wolof as people do.
- Children's crowd lines: record as a group, several passes, plus a few minutes of free cheering/laughing (walla) for the crowd beds.
- Name the chosen take `scripts/audio/voices/takes/grandcamp/<role>/<file>.wav` (the sheets give each file name).

## After

`node scripts/audio/voices/build-voices.mjs grandcamp` cleans, normalises and packs the takes (one MP3 per voice, ~1.5 MB in all) and
writes the manifest. Lines with a real take play in the game at once; the others stay silent (placeholders are never heard by players).

## Release form — what it must say

A template for the lawyer to adapt (this is not legal advice; have it reviewed for Senegalese law before use):

- The performer grants the studio the right to record, edit, and use their voice performances in the game *Grand Camp* and any later
  game or product of the studio, and in their promotion (trailers, store pages, social media), worldwide, in all media, without time limit.
- Payment: the fee, and that it covers all of the above.
- **AI training and voice cloning: excluded.** The recordings may not be used to train, fine-tune or condition any speech synthesis or voice
  model, nor to create a synthetic copy of the performer's voice, without a separate written agreement and payment.
- Credit: how the performer is credited (name or alias), or that they prefer none.
- For a minor: signed by a parent or legal guardian; the child's age; the session's duration and breaks.
- The studio keeps the signed forms outside the code repository; the repository records only the performer's alias and the form's date
  (in `scripts/audio/voices/takes/grandcamp/<role>/README.md`).
