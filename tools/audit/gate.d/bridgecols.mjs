// gate row `bridgecols` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bridgecols",
  script: "tools/audit/bridgeColliderCheck.mjs",
  node: ["--import", "./tools/road_audit/register.mjs", "--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the Rue de Verrewinkel bridge by the Lycee Francais collides as it is drawn (rule falcon-proxy-every-hero, claude/smallfix1): the falcon's background proxy watch (viewer/falconFlight/proxyWatch.js) gives every landmark of cityFlyer.js's list and every bridge main.js loads (window.__bridgeNames) its proxy over the 2026-12-03 boot's load order (the old heroes + 3 count, written for 3 hero bridges, left the Verrewinkel bridge, the Wolvendael and the police without one: self-test), wired in cityFlyer.js / main.js with a ?falconproxy=old row; the car on the deck (heroColliders.js layeredBlockersSync over the LOD0 on tile F7's layers + the hero deck): the roadway free 0.25 m off each parapet, both parapets a closed barrier no deeper than 0.35 m into the drawn parapet every 0.5 m, flared ends included (self-test: the deck layer's blockers out = open); the walk / drive height (roadDeck.js deckHeightFn) = the drawn deck top within 5 cm on >= 95 % of the deck",
  timeout: 300,
  deps: ["viewer/falconFlight/proxyWatch.js", "viewer/falconFlight/cityFlyer.js", "viewer/main.js", "viewer/features.js", "viewer/rail/railData.js", "viewer/rail/roadDeck.js", "viewer/heroColliders.js", "viewer/heroTris.js", "viewer/drive/surfaceLayers.js", "viewer/streets/bridgeDecks.js", "models/rail/verrewinkel.glb", "models/rail/verrewinkel.json", "data/tiles/F7/", "tools/audit/bridgeColliderCheck.mjs"],
};
