# Two wrestlers as real weights

What makes the pairs of `src/minigames/lamb/pair.ts`. Runs on a computer, never on the phone.

    python3 -m venv sim && sim/bin/pip install mujoco numpy scipy pillow
    cd scripts/wrestlers/pairs && ../../../sim/bin/python makehip.py hip.json      # bakes public/assets/wrestlers/pair_hip.json
    ../../../sim/bin/python search.py 1 50 better.json hip.json                    # looks for a better throw for 50 s

- `rig.py` reads our own skeleton from `rda_wrestlers.glb`; `pair.py` gives each bone its weight and shape (108 kg and 124 kg here), joints with limits, sand with friction.
- A director (`throw.py`) says where hips, trunk, feet and hands want to be; springs of limited strength pull there. A hold pulls both men with the same force. From the moment he is loaded the thrown man has no will: only muscle tone, gravity, the hold and the other man's hip.
- `search.py` tries variations and keeps the one that lifts him highest, lands him flat on his back and does not jerk.
- MuJoCo: Apache 2.0. The movement is ours.
- See it: `npm run dev`, then `/lamb-lab.html?pair=hip`.
