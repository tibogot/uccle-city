// THE GROUND'S FAR LEAF SPLAT's uniforms (claude/leaves, docs/LEAVES.md): read by the ground families' weather layer
// (viewer/weather/cityWeatherize.js `litter`: one block behind a uniform branch, no texture), written by cityLeaves.js
// (the season's litter x the snow cover). Past the leaf cards' 20 m the ground keeps the leaves' colour in patches,
// denser off the carriageway; near the camera only a faint tint under the cards (no double count, no line where they end).
import { uniform } from "three/tsl";
import { LEAVES } from "./leafSeason.js";

export const LEAVES_ON = LEAVES.on && !/[?&]weather=old(&|$)/.test(typeof location !== "undefined" ? location.search : "");
export const leafLook = {
  uLitter: uniform(LEAVES_ON ? LEAVES.litter : 0),      // 0 = the block is skipped (a uniform branch)
  uAge: uniform(LEAVES.age),
  uAutumn: uniform(LEAVES.autumn),
};
