---
status: provisional
added: 2026-11-28
check: `bikespot` (tools/bike/spotGrind.mjs: the grind HUD's hint = debug/bikeControls.js grindHelpText() with an AZERTY layout map reads "Q / D ... hold W feeble · X smith", a remap shows in it, a key-caps listener fires, and debug/bikeSpot.js holds no hard-coded key letters for the hint)
---
**Rule.** Every on-screen key hint (HUD lines, banners, tips) is built from the controls menu's own lookup (debug/bikeControls.js: the live KEYS with the player's remaps + navigator.keyboard's layout map) and re-built when either changes (`onKeyCaps`). No hint carries a key letter as a string.

**Why.** Owner 2026-11-28 (AZERTY): the grind HUD read "Z feeble · X smith" while the controls menu read W. The hint's first text was a QWERTY string written into the HUD at load in debug/bikeSpot.js; the live text replaced it only once, at the first grind, from its own copy of the lookup, so any path that showed the HUD before or without that replacement showed QWERTY letters, and a layout map arriving or a remap later never reached it.
