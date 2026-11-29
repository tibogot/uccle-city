// SPAWN BOOT GATE (claude/policespawn, rule docs/rules/spawn-boot-lazy.md).
//   node tools/audit/spawnBootCheck.mjs [--quiet]          exit 1 on a failure
// WHY: the police shift booted the third-person character before its teleport and waited for the colliders of every
// loaded tile (5.2 s) and the character code's import (2.7 s): 8-14 s in front of the spawn.
// RULE: a spawn under the play loader awaits only what the spawn place needs, once it is there; the loader still holds
// until the spawn is built (an explicit wait in the teleport's hold, after the area hold).
// Checks (text, the code paths): ordering and what is awaited, not milliseconds.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const M = read("viewer/main.js"), K = read("viewer/game/kit.js"), H = read("viewer/character/cityHook.js"), F = read("viewer/features.js");

ok(/const SPAWNBOOT = params\.get\("spawnboot"\) !== "old";/.test(M), "main.js: ?spawnboot=old switch");
ok(/if \(mode === "third" && !this\.host\.getThird\(\)\) \{ await this\.host\.thirdPerson\(null, \{ lazy: true \}\);/.test(K), "kit.js spawnPlayer: the third-person boot is lazy (no wait for the loaded tiles' colliders)");
ok(/const lz = SPAWNBOOT && lazy;/.test(M) && /\.\.\.\(lz \? \{ lazy: true, manifest \} : \{\}\)/.test(M), "main.js thirdPerson: lazy only from the kit's spawn (and not with ?spawnboot=old); the viewer's manifest passed (no second fetch)");
ok(/if \(SPAWNBOOT && GAME_ID === "police"\) loadThirdMod\(\)/.test(M) && /lz \? loadThirdMod\(\) : import\("\.\/character\/cityHook\.js"\)/.test(M), "the character code is fetched during a ?game=police boot cover and reused by the spawn");
// the lazy world: returned before any tile build
const b0 = H.indexOf("async function buildCityCollision"), b1 = H.indexOf("export async function startThirdPerson");
const B = b0 >= 0 && b1 > b0 ? H.slice(b0, b1) : "";
ok(B.length > 1000, "buildCityCollision found");
ok(/if \(lazy\) \{ syncNear\(\); setInterval\(syncNear, 1000\);[^}]*\}\s*else \{\s*await sync\(\);/.test(B), "lazy: the first sync is NOT awaited (the old path still awaits it)");
ok(/if \(lazy\) hook\(\); else \{ await hook\(\);/.test(B), "lazy: the landmark hook (up to 10 s wait for __heroCols) is not awaited");
ok(/const syncNear = \(\) => \(syncing \?\?= /.test(B), "lazy: one sync at a time (no overlapping gathers)");
ok(/const f = focus\?\.\(\) \?\? null;[\s\S]{0,300}dTile\(t, f\.x, f\.z\)/.test(B) && /focus: \(\) => controls\.target/.test(H), "lazy: nearest-first round the camera target (re-read after every tile: a teleport's destination first)");
ok(/if \(f && bd > LAZY_HELD_R && window\.__playLoader\?\.active\) break;/.test(B) && /const LAZY_HELD_R = 150;/.test(B), "lazy: under the play loader only the spawn's tiles (within the wait radius), the rest after it lifts");
const cn = B.slice(B.indexOf("const collidersNear = async"), B.indexOf("return { cw, sync, heroes, heightAt, ready, collidersNear };"));
ok(cn.length > 100 && /built\.get\(t\.name\); if \(!b \|\| b === "pending"\) return false;/.test(cn), "collidersNear waits for every loaded tile's colliders within r");
ok(!/heroes\.get/.test(cn), "collidersNear does not wait for the landmarks' BVHs (they held starts to the 30 s limit; the old path never waited for them)");
// the teleport: the wait is inside the hold, after the area hold, before the loader closes, then re-stand
const t0 = M.indexOf("const teleport = async (o) => {"), t1 = M.indexOf("const teleportNow = async", t0);
const TP = t0 >= 0 && t1 > t0 ? M.slice(t0, t1) : "";
const iArea = TP.indexOf("r.ready = await areaReady("), iCol = TP.indexOf("await third.collidersNear(P.x, P.z, 150);"), iSettle = TP.indexOf("await settleThird(P.x, P.z, third.tp.ctl.yaw);"), iClose = TP.indexOf("finally { await playLoader.close(); }");
ok(iArea > 0 && iCol > iArea && iSettle > iCol && iClose > iSettle, "teleport: area hold -> collidersNear -> stand the character again -> the loader closes (no pop after the cover lifts)");
ok(/const P = SPAWNBOOT && r\.mode === "third" && third \? \{ \.\.\.getPlayer\(\), x: third\.tp\.ctl\.pos\[0\], z: third\.tp\.ctl\.pos\[2\]/.test(TP) && iArea > TP.indexOf("x: third.tp.ctl.pos[0]"), "teleport: the hold's point for a third-person arrival is the controller's position (a character booted lazily this moment has drawn no frame: tp.x / z read 0, 0 and the hold waited round the map's origin)");
ok(/if \(SPAWNBOOT && r\.mode === "third" && third\?\.collidersNear\)/.test(TP), "teleport: the colliders wait applies to every third-person arrival under the loader (?spawnboot=old: as before)");
ok(!/DynamicDrawUsage/.test(H), "no DynamicDrawUsage in cityHook.js");
ok(!/new THREE\.\w*Light\(/.test(H), "cityHook.js creates no light");
ok(/old\("spawnboot"/.test(F), "viewer/features.js has the ?spawnboot=old row");
ok(fs.existsSync(path.join(ROOT, "docs/rules/spawn-boot-lazy.md")), "docs/rules/spawn-boot-lazy.md exists");

console.log(fails ? `spawnboot: ${fails} FAIL` : "spawnboot: all ok");
process.exit(fails ? 1 : 0);
