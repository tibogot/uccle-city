// Bundles viewer/tileWorker.js (+ tileData.js, vendor/roads, three's earcut) into
// viewer/tileWorker.bundle.js, which is committed so the viewer still needs no build step.
// Run after changing tileData.js, surfaces.js, heightmap.js, facadeGeom.js, landcover.js, roadData.js or vendor/roads:
//   cd tools/worker && npm install && cd ../.. && node tools/build_worker.mjs [--out <file>]
// --out writes the bundle elsewhere (a check of another checkout's build without touching it).
//
// rule bundle-same-everywhere (claude/smallfix1 2026-12-03): the ONE builder is tools/tour/freshBundle.mjs buildBundle,
// which the tour server and the gate use too. This file used to call esbuild on its own without preserveSymlinks, so in a
// worktree (tools/worker/node_modules is a junction to the main checkout) it wrote "// ../../uccle-city/tools/worker/
// node_modules/..." path comments: another code hash than the main checkout's for the same sources, and a
// "Rebuild viewer/tileWorker.bundle.js after merging ..." commit after nearly every merge. Gate row bundlerepro.
// perfgame round 4: the bundle's own content hash is written into it (the tile cache's key: viewer/tileCache.js codeHash).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildBundle } from "./tour/freshBundle.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const i = process.argv.indexOf("--out");
const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.join(ROOT, "viewer", "tileWorker.bundle.js");
const { code, hash } = await buildBundle(ROOT);
writeFileSync(out, code);
console.log(`${path.relative(process.cwd(), out) || out}: ${(code.length / 1024).toFixed(0)} KB, code hash ${hash}`);
