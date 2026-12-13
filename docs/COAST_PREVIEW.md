# Dakar Rek • Atelier Sillage

Start with `npm ci` and `npm run dev -- --host 127.0.0.1`. Open [the coastal preview](http://127.0.0.1:5173/?coast). The ordinary URL still opens the life sim. Online and owner-showcase builds ignore the switch. No new server operations.

## Play

1. At Almadies, select **Parler à Nafi**. Pick **Le dernier colis** first. Enter at the driver's door. Use the touch pedals and steering, or W/S and A/D. Follow the route across the south edge to Corniche. Stop within the marked zone, then return to Sillage and stop for payment.
2. **Chrono de la VDN** runs for 290 seconds from acceptance, including menus and reloads. Follow the ordered street gates to Mermoz and back. Missing the deadline allows another attempt.
3. **Le coup du Mirage** uses a fictional assigned car. Taking it starts a one-tier alert. Stop at Mirage and tap the case action to start the two-tier pursuit. Complete the marked loop. The alert cools over 24 seconds of driving simulation. Payment needs a cleared alert and a stop at Sillage.

Select the objective for cancellation or recovery. Exit the vehicle first to request a replacement at the workshop. The driver can resume a parked contract car within its district. On reload, the objective and timer persist and the temporary car returns to the workshop. Only a first completion pays, and repeat runs are practice. A legal completion raises Nafi's trust, Mirage reduces it. Vehicle IDs are local scenario slots. No owned vehicle changes hands. The contract uses the berline slot and is unavailable with an existing berline.

## Verification

Run `node scripts/check-coast.mjs http://127.0.0.1:5173/` on an offline build with Playwright Chromium. For the original build pass `before` as the next argument. The harness uses real touch events, manually stepped game time and the game renderer. Captures are not real-time FPS measurements. Check the full route, garage placement, steering, time-to-complete, mobile heat and frame pacing on devices before release.

Still experimental: no shared theft or multiplayer rewards, no moving traffic takeover, pursuit follows a recorded trail without arrest physics, no dedicated phone inbox, no new rig or native UE package. Existing football work in PR #96 remains separate.

### Reproducing the capture

Run `node scripts/check-coast.mjs http://127.0.0.1:5173/ delivery` for a return trip. The touch accelerator drives through both borders. The debug rig places the vehicle at the handover, turns it for the return and aligns it at the workshop. This isolates checkpoint and wallet behaviour from steering. Use `fast` as another argument to skip screenshots. The before branch can take a disposable v6 test save through BASELINE_SAVE.

To record just the WebGL canvas, set COAST_FRAMES to an empty output folder and run the same script without the delivery argument. Encode the numbered JPEGs at five samples per simulated second. The camera transition and acceleration come from the engine. This recording does not measure frame pacing.

### Sillage GT

At Nafi, choose Feu sur la Corniche to race Sira or Virée libre to explore. Both put you in the GT. Stay lined up behind Sira for a second to get a short boost. Brake into turns, use the horn to hold the crossing taxi and avoid contact. The rival follows a fixed course with corner speed limits. The taxi is a local encounter. Neither simulates citywide traffic. The sound button saves an engine-only preference in local storage. Contract handling and the loaner leave purchased cars unchanged.

Run the touch harness with `node scripts/check-coast.mjs http://127.0.0.1:5173/ duel fast` to exercise boarding, engine mute, acceleration, rival progress and the first district transition. Finish and loss conditions are tested separately in tests/gt.test.ts. Run scripts/check-gt-audio.mjs with Node and CHROME set to a Chromium executable for the isolated engine mix comparison.
