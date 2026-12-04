// THE FALCON'S WAYS IN (claude/collide3, rule falcon-passages-open; docs/rules/falcon-passages-open.md). The landmarks the
// city draws with a way INTO them get a LAYERED proxy (cityStream.js addProxy { layers }, falconWorker.js layerCells: the
// solid intervals of every 25 cm cell, not the cell's highest point), so the bird flies in where the model is drawn open:
//   stalle     the chapel's west door (its leaves open as the player comes: never a solid, userData.door) and the nave;
//              the interior cell's colliders (walls, piers, floor, steps, chair rows) join as solid-only triangles once the
//              cell is streamed in (viewer/stalleCity.js, within 120 m): the proxy is built again then (key)
//   underpass  the Calevoet pedestrian underpass U1: the kiosks (LOD0, drawn) + its collision mesh (stairs, corridor floor,
//              walls, soffit: solid-only, userData.collider), and the ground's VOIDS (the walker's own, underpassVoids):
//              in a stair well, and in the corridor under its soffit, the street's ground is no solid for the bird
// No three.js here: the gate (tools/audit/falconPassCheck.mjs) imports it in node.
import { underpassVoids } from "../underground/underpass.js";

export const PASSAGES = {
  stalle: { step: 0.25, extra: (L) => L?.inner?.state?.cell?.colliders ?? null, key: (L) => (L?.inner?.state?.cell ? 1 : 0) },
  underpass: { step: 0.25, voids: (L) => underpassVoids(L?.notes) },
};
export const passageOf = (h) => PASSAGES[h] ?? null;
/** (collide3) the proxy options of a bridge / tunnel of main.js's window.__bridges (cityFlyer.js): a road tunnel is LAYERED
 *  (its bore under the vault: a 1 m raster's `low` was the bore's floor slab, so the bore was a solid column), a bridge
 *  keeps its raster with the arch's underside (`under`) */
export const bridgeProxyOpts = (name) => (/^tunnel_/.test(name) ? { mask: false, under: true, layers: true, step: 0.25 } : { mask: false, under: true });
/** a landmark's page object by the falcon's name for it (main.js / the model's city module sets it once placed) */
export const heroGlobal = (h) => (typeof window === "undefined" ? undefined : h === "underpass" ? window.__underpass : window[h]);
