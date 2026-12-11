# Voices — commentary, players, touchline

The game never generates speech while playing. Voice lines are **produced offline**, packed into compressed files, and played by
`src/audio/voiceBank.ts` when the game says something happened. The same runtime serves any part of Dakar Rek: a bank is a folder with a
`manifest.json` and one file per voice.

## Pipeline

```
scripts/audio/voices/lines.<bank>.json      the script: every line's cue, voice (role), text, meaning, emotion, intensity
scripts/audio/voices/takes/<bank>/<role>/<id>.(wav|flac|mp3|m4a)   the real recordings / licensed TTS renders (one file per line id)
node scripts/audio/voices/build-voices.mjs <bank>    → public/assets/audio/voices/<bank>/{<role>.mp3, manifest.json}
```

- The builder cleans each take (high-pass, silence trim, loudness normalisation, short fades), then packs each voice's lines into **one
  MP3 sprite** (24 kHz mono, 48 kbps — every phone browser decodes it) and writes the manifest (file, start, length, source of each line).
- A line with no take gets an **espeak-ng placeholder** (`source: "placeholder:espeak-ng"`) so timing and mixing can be checked. The
  runtime **leaves placeholders out**: players never hear them. Add `?voices=placeholder` to the address to hear them while developing.
- Grand Camp bank today: 136 lines, 6 voices, ~1.4 MB, **all placeholders** — the game is silent on voices until real takes land.
- The older synthetic player shouts (`calls.mp3`, espeak) are silenced too (`SPEECH_DRAFT` in src/game/campSound.ts) and no longer fetched;
  the crowd's cheers, groans and applause (non-speech) still play.
- Recording kit for the actors (scripts per voice, session specs, release form points): `docs/voice-recording/`.

## Voices of Grand Camp

| role | who | cues |
|---|---|---|
| `reporter` | the navétanes radio commentator, 35–50, French ⇄ Wolof | kick-off, goals (power, placed, own, against, equaliser, lead, hat-trick), misses, saves, post, skills, tackles, half/full time… |
| `capitaine` | a young teammate, 18–25 | calls for the ball, « tire ! », warnings, celebrations, frustration |
| `grand` | the older player of the team | calm down, defend, well done |
| `yaay` | a mother on the touchline | goal, miss, support, laughter |
| `vieux` | an old man on a bench | dry remarks, half time, defeat |
| `gosses` | a group of children | chants, « ballon ! », nutmeg laughter |

60 lines are flagged `review: true`: Wolof or mixed lines that **a native speaker must check** (spelling in the official Latin orthography,
naturalness, street register) before they are recorded.

## Runtime

- `VoiceBank.say(cue, { roles, priority, cooldown, chance, delay, gain, pan })` picks a line for the cue: not one heard lately, not a voice
  already speaking, not the same cue within its cooldown (4 s by default). At most 2 voices at once; a bigger moment (priority 3: a goal)
  cuts in over the smallest line playing; a small one is dropped rather than heard late.
- Files are fetched and decoded only when needed (`warm()` at kick-off), released at the end (`release()`): no work per frame, ~1–2 MB of
  decoded audio per role at 24 kHz.
- Grand Camp: `src/game/campVoices.ts` (`CampCommentary`) turns match events into cues; `CampSound.voice()` plays them on the voices bus,
  under the shared master gain and mute setting.

## Where real voices may come from — licence and consent policy

**Nothing goes into the game without written proof that it may be used commercially and that the speakers agreed.**

1. **Recorded Senegalese voice actors (preferred).** Each actor signs a release covering commercial use in the game and its marketing, all
   platforms, perpetual, with the right to edit. Keep signed copies outside the repo; record the actor's alias and release date in the takes'
   `README` per role. Ideal: a session of ~1 hour per role reading the script with 2–3 takes per line.
2. **A commercial TTS / voice service** whose terms grant commercial rights on the output and whose voices were made with consent (no cloning
   of a real person without their signed agreement).
3. **Open Wolof datasets and models** — only after checking, for each one: the licence of the data *and* of every source it aggregates,
   whether commercial use is allowed, and whether the speakers consented to voice synthesis / cloning. Training or fine-tuning a voice on a
   dataset counts as reuse of the speakers' voices: consent to *recording* (or a CC licence on the recordings) is not consent to *cloning*.

### What was checked (December 2026)

| source | licence | commercial | what it is | consent to cloning |
|---|---|---|---|---|
| `galsenai/wolof-audio-data` | apache-2.0 on the card, over a merge of ALFFA, FLEURS, Urban Bus Wolof, Kallaama | inherits its sources: **not clear** | ~35 k clips, 16 kHz, built for speech recognition | not documented |
| `Moustapha91/wolof_kalama_TTS` | **none** (empty card) | **no** (no licence) | 10.7 k clips, apparently cut from Kallaama | not documented |
| Kallaama (openslr 151, Jokalante / Orange / ESP Thiès) | CC-BY-4.0 | with credit | 55 h spontaneous agricultural radio, focus groups, voice messages; noisy | not documented |
| ALFFA Wolof | **none** | no | 21 h read speech, 18 speakers | not documented |
| Urban Bus Wolof | **none** | no | 6.7 k clips, no source | — |
| Baamtu / `galsenai/wolof_tts`, `anta_women_tts` | CC-BY-4.0 | with credit | 2 voice actors, ~40 h neutral read speech | not documented |
| WAXAL TTS (Google, AIMS Senegal) | CC-BY-SA-4.0 | share-alike | studio read speech | consent for research release, not for commercial cloning |
| Meta MMS-TTS Wolof | there is **no** official Wolof model; community fine-tunes are CC-BY-NC | **no** | 1 neutral voice | — |
| `galsenai/xTTS-v2-wolof` | Coqui XTTS-v2 licence | **no** (non-commercial, Coqui closed) | 1 voice, cloning | — |
| `CONCREE/Adia_TTS` | Apache-2.0, commercial use stated | on paper | 1 neutral voice, 40 h from an **unnamed** source | unknown |
| SpeechT5 / Pocket TTS / Spark fine-tunes | MIT, CC-BY-SA, or none | varies | single neutral voices | unknown |
| ElevenLabs Eleven v4 | paid plan grants commercial rights | **yes (paid)** | lists Wolof; expressive tags | its own voices; no cloning without permission |
| Google Cloud TTS, Azure | — | — | **no Wolof** | — |

**Conclusion.** No open dataset or model gives expressive, street-register Senegalese voices with commercial rights and documented
consent: the TTS-grade data is neutral read speech, the natural speech is noisy and unconsented for cloning. Nothing from these has been
used or trained on. The plan: **record 4–6 Senegalese actors in Dakar** (option 1) — commentator, two players, a mother, an old man, a group
of children for crowd takes — with releases that also state whether AI training / cloning of their voice is excluded or separately paid.
ElevenLabs v4 (paid) is the fallback, only after native speakers judge its Wolof.
