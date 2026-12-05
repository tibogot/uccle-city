// Minimal 3D viewer for one tile (default I6): terrain, UrbIS buildings, road-engine roads.
// Serve the repo root (python3 -m http.server 8000) and open /viewer/index.html?tile=I6.
//
// Scene units are CONTRACT local metres: +x east, +z south, +y up (absolute m TAW).
// Everything is built on the main thread at load (about 1 s for G4).

import { QUICK, quickCamera, quickReady } from "./quick.js";   // FIRST of all: ?quick=1 rewrites the URL's switches before any module reads them (docs/QUICKTEST.md)
import { soundGate } from "./audio/soundGate.js";
import { installKeyGuard, setBootGame, clearBoot, bindDev } from "./game/gameKeys.js";   // claude/gamekeys: ONE key registry per game state (rule game-keys-whitelist)
import { traceReq, traceAnswer, traceLoad, traceMark, traceLite } from "./tileTrace.js";   // claude/tilespeed: the per-tile timeline (window.__tileTimeline)   // FIRST: every AudioContext after it is gated (all sound off by default; ?sound=1)
import { laneHits } from "./traffic/borderPark.js";   // trafpark: parked cars under a neighbour tile's lanes
import { createCarProbe, CARPROBE_OFF } from "./carProbe.js";   // claude/cars1: the cars' reflection probe
import * as THREE from "three/webgpu";
import {
  color, float, uniform, positionWorld, normalWorld, fract, min, fwidth, smoothstep, mix, abs, uv, vec3,
} from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { InspectControls, cityField } from "./orbitCam.js";
import { heroBVHs } from "./heroBVH.js";
import { buildLamps, setLampModel, lampLightPool, setLampPool } from "./lamps.js";
import { buildLampExtras, LAMP_EXTRAS } from "./lampExtras.js";
import { lampExtraSites } from "./streets/lampExtrasPlace.js";
import { lampMaterials } from "./lampModel.js";
import { schoolBarriers, bollardKinds, greenNear } from "./streets/kerbFurniture.js";
import { buildKerbBarriers, barrierLegs, KERB_BARRIERS } from "./kerbBarriers.js";
import { loadLampModel } from "./lampModel.js";
import { loadStJob, STJOB_LODS, STJOB_BU_ID, stjobColliders } from "./stjobModel.js";
import { addStalle } from "./stalleCity.js";
import { addTownHall } from "./townhallCity.js";
import { addVanBuuren } from "./vanbuurenCity.js";
import { addVilla } from "./villa/villaCity.js";
import { VILLA_ON, villaClearRings, villaTreesClear, villaGrassSolid, VILLA_GARDEN_V3, VILLA_HEDGE_RUNS, villaShrubRows } from "./villa/villaPlot.js";   // the villa on Av. du Prince d'Orange (claude/villa1; ?villa=0 off)
import { addWolvendael } from "./wolvendaelCity.js";
import { addPolice } from "./policeCity.js";
import { addCalevoet } from "./calevoetCity.js";
import { addPapenkasteel } from "./papenkasteelCity.js";
import { addStPierre } from "./stpierreCity.js";
import { addRussian } from "./russianCity.js";
import { addHeros } from "./heros/herosCity.js";
import { addPublicArt } from "./publicart/artCity.js";
import { addPlaygrounds, playgroundRootNames } from "./playgroundCity.js";   // claude/places2: the playground kit in the city (claude/places3: the timber kit, its colliders)
import { xmasActive } from "./christmas/xmasDate.js";   // (claude/xmasreview: the layer's code itself is imported only when it is on: xmasCity.js below)
import { addRosaire } from "./rosaireCity.js";
import { addObservatory } from "./observatoryCity.js";
import { addAugustin } from "./augustinCity.js";
import { addLandmark5 } from "./landmark5City.js";   // landmark5: the Sacre-Coeur (+ Saint-Marc)
import { addFlags } from "./flagsCity.js";
import { buildFurniture, updateSignals } from "./furniture.js";
import { buildTram } from "./tram.js";
import { buildCars } from "./cars.js";
import { carFleet } from "./carFleet.js";
import { streetFit, buildBollards } from "./streetFit.js";
import { cobbleMaterial, pitMaterial } from "./cobbles.js";
import { landCoverTexture, groundMaterial, proceduralGround, setGroundTextures, groundLook } from "./ground.js";
import { loadGroundTextures } from "./materials/groundTex.js";
import { Heightmap } from "./heightmap.js";
import { createTramLine } from "./tramline.js";
import { loadTrackProfile, LIFT_CACHE } from "./trackProfile.js";   // (LIFT_CACHE, allocrate: the trams' partial rail lift kept until the loaded tiles change, ?liftcache=old)
import { asphaltMaterial, concreteMaterial, vergeMaterial, paintMaterial, roadTextMaterial } from "./roadPaint.js";
import { createMaterial as libMaterial } from "./materials/library.js";
import { buildingMeshes as facadeMeshes } from "./facades.js";
import { Lighting, PRESETS, sunCache, markSunShadowDirty } from "./lighting.js";
import { setDay as setCityDay } from "./seasons/season.js";   // (perfgame round 3: the sun's static shadow cache)
import { createPipeline } from "./post.js";
import { UPSCALE, createUpscaler, cityQuality } from "./upscale.js";   // --- upscale (docs/UPSCALE.md): TAAU + dynamic resolution
import { buildTrees } from "./trees.js";
import { buildTreeField } from "./treesSlop.js";
import { buildStylizedTreeField, setTreeLighting, setTreeRenderer, treeBandSettle } from "./treesStylized.js";
import { setMultiDrawViewCamera } from "./multiDraw.js";
import { setCompileFlush, openBootPipelines, warmBoot, precompile, shareShadowNodes, warmNow, warmNowChunked, warmLater, warmShadows, compileJobsLeft } from "./warmup.js";
import { buildPlazas, loadOverrides } from "./plazas.js";
import { buildGrounds } from "./grounds.js";
import { lyceeFront } from "./lyceeFront.js";
import { embassyFlags, loadEmbassyFlags } from "./embassyFlags.js";
import { parkFence, PARKFENCE } from "./parkFence.js";
import { timberFence, TIMBER } from "./fences/timberFence.js";   // (claude/reality1 round 3, rule timber-fence) wooden post-and-rail fences from OSM, ?timberfence=0 none
import { billboards, BILLBOARDS } from "./billboards.js";
import { Flyer } from "./flight.js";
import { CityFlyer } from "./falconFlight/cityFlyer.js";
import { Driver, tileDrive } from "./drive/driveMode.js";
import { moverGroundY, tileMoverGround } from "./drive/moverGround.js";
import { addLamps } from "./lampLight.js";
import { installWgslIntern } from "./wgslIntern.js";
import { installPinBuilds } from "./pinBuilds.js";   // perf5: the shared materials' builds kept (rule shared-node-graph)
import { installHeapDrop, dropAfterUpload, dropTextureData, heapOn } from "./heapDrop.js";   // heap: CPU copies let go after their upload (docs/HEAP.md)
import { SMOOTH, lodEye, Fader, withObjectFade, fadeProxies, ownProxies, dropFadeVariant, settleRamp, RETIRE_WARM, fadeVariant, fadeShadowProxies, FADE_SHADOW_WARM, splitFadeShadow } from "./lodFade.js";
import { buildFarTreeField } from "./treesStylized.js";
import { CROWNS_POOL } from "./leaves/crownSeason.js";
import { orthoAutumnColor } from "./leaves/crownLook.js";
import { cityKit } from "./facadeKit/cityKit.js";
import { treeKit } from "./treeKitCity.js";
import { cityStreetLife } from "./streetlife/cityStreetLife.js";
import { cityStops } from "./stops/cityStops.js";
import { platformFollow, platformUnflag } from "./streets/tramPlatforms.js";
import { cityFuel } from "./fuel/cityFuel.js";
import { cityFurniture } from "./furniture2/cityFurniture.js";
import { cityTLights } from "./tlights/cityTLights.js";
import { tlightExposure } from "./tlights/tlightKit.js";
import { cityStreetKit } from "./streetkit/cityStreetKit.js";
import { cityTwoWheelers } from "./moto/cityTwoWheelers.js";   // parked / traffic motorbikes + scooters (docs/MOTO.md), ?twowheelers=0 off
import { cityProps } from "./props/cityProps.js";   // physics props: bins, cones, signs, bollards, parked two-wheelers, terraces (docs/PROPS.md), ?props=old off
import { cityGardens } from "./gardens/cityGardens.js";
import { carriageway, docOffLanes, trackIndex, drawnTest } from "./streets/carriageway.js";
import { cityPlants } from "./plants/cityPlants.js";
import { plantsOffCarriageway } from "./plants/plantsClear.js";
import { cityIvy } from "./plants/cityIvy.js";
import { keepPipelinesAsync, boostCompile, fineCompile } from "./asyncPipes.js";
import { stagedCompiler, setStagedFocus, setStagedShadowWarm, STAGED } from "./stagedCompile.js";
import { FAR_MERGE, mergeFarLevel, setFarMergeRenderer } from "./farMerge.js";   // perfgame round 6: a far LOD in one draw (?farlodmerge=1)   // perfgame round 5: far landmarks compile their far LOD first (?stagedlod=old)   // perfgame: new pipelines during play async, never a sync stall (?asyncpipes=old)
import { PL as playLoader, PLAY_LOADER } from "./loader/playLoader.js";
import { sweepRenderObjects } from "./roSweep.js";   // perf8: the stand-ins' render objects released (heap)   // perfgame: the play loader (?playloader=old: none)
import { setFoliageLights } from "./foliage/vertexLight.js";   // perf4: foliage lit per vertex, sun + sky only (?vlight=old ?foliagelamps=old)
import { setCellCullSun } from "./cellCull.js";                 // perf4: tile meshes culled per cell and pass (?cellcull=old)
import { freeze } from "./staticFreeze.js";                       // perf4: ?freeze=1 the tile layers' world matrices computed once (opt-in)
import { cityRoofs } from "./roofs/cityRoofs.js";
import { chimneySmoke } from "./roofs/chimneySmoke.js";   // claude/chimney: winter chimney smoke (?chimneysmoke=0 none)
import { deckHeight } from "./streets/bridgeDecks.js";
import { footTop, footColliders } from "./rail/footbridge.js";            // (claude/footbridge) the station footbridges (tile worker built)
import { footMaterials } from "./rail/footbridgeLook.js";
import { cityGrass } from "./grass/cityGrass.js";
import { cityLeaves } from "./leaves/cityLeaves.js";   // claude/leaves: autumn leaves (falling, on the ground, piles), 1 Oct - 31 Dec, ?leaves=0 / 1 (docs/LEAVES.md)
import { LEAF_HOLD, LEAF_HOLD_MAX, leavesState } from "./leaves/leafHold.js";   // (claude/spawn3, rule spawn-leaves-placed: the hold waits for the spawn's ground leaves)
import { cityBirds } from "./birds/cityBirds.js";
import { liteShown } from "./liteShown.js";
import { setAORenderer } from "./aoTexture.js";
import { NIGHT } from "./nightLights/nightMode.js";   // ?night=1: the clustered night lights (boot flag, docs/NIGHT_HOOKUP.md)
import { hud, hudLog, setupHud } from "./devHud.js";   // the HUD top left: stats + the searchable dev log
import { cityWeather } from "./weather/cityWeather.js";   // WEATHER: rain, snow, fog, seasons (docs/WEATHER.md "City hookup"; ?weather=old none, ?wx=rain)
import { farBuildingMaterial } from "./farLook.js";   // farcity: the far tiles' façades (docs/FARCITY.md)
import { RING_TEST, ringSet, inRing as inRingCC } from "./ringTest.js";   // allocrate: point-in-ring tests without iterator garbage (?ringtest=old)
import { placeLink, bootTile, atBearing, parseAt } from "./placeLink.js";   // villamark: ?place=<id> links, the boot tile under ?at, the third-person start at ?at
import { setBootStart, coverLifted, afterCover, whenNeeded, whenXmasNeeded, neededAtReveal, setRevealCamera, nearModel, gatesPending } from "./bootGate.js";   // boot2: ?bootdefer=1: far landmarks / bridges after the cover (off by default)

const DATA = new URL("../data/tiles/", import.meta.url);
const params = new URLSearchParams(location.search);
// claude/spawn2 (docs/perf/SPAWN2_2026-12-03.md, rules tile-cache-pair + spawn-layers-early): ?spawn2=old = the tile cache's
// meta / blob apart (viewer/tileCache.js capiGetOld / capiPutOld) AND loadTile's layers started only when loadTile starts
const SPAWN2_OLD = params.get("spawn2") === "old";
// claude/gamekeys (rule game-keys-whitelist, ?gamekeys=old = before): the key guard first, before any other key listener;
// a ?game= boot is that game's keys from the first frame (viewer/game/gameKeys.js)
installKeyGuard(); setBootGame(params.get("game"));
// villamark (rule enterable-places-findable): ?place=<id> (data/places/enterable.json, viewer/places.js) writes the place's
// ?at / ?heading / ?cam / ?view first (the URL is rewritten, so every module reads the same; viewer/placeLink.js)
const PLACE = await placeLink(params);
if (PLACE) history.replaceState(history.state, "", `${location.pathname}?${params.toString().replace(/%2C/gi, ",")}${location.hash}`);
setupHud(params);           // dev log: closed by default (it covered the view), ?log=1 opens it; the HUD folds (viewer/devHud.js)
// perfgame (docs/PERF_GAME.md): a game link boots AT the game's spawn (the police station: tile E4) instead of booting
// Saint-Job and then streaming the station's tiles in front of the player; ?gameboot=old: as before
const GAME_BOOT = { police: { tile: "E4", at: "-502,-355", cam: "-470,-392,38" } };
{ const gb = params.get("gameboot") !== "old" && !params.get("tile") && !params.get("at") && !params.get("view") && GAME_BOOT[params.get("game")];
  if (gb) { params.set("tile", gb.tile); params.set("at", gb.at); params.set("cam", gb.cam); } }
// perfgame round 2: does the play loader hold after the cover (a ?game= start, or the free-roam boot hold ?boothold=old
// = off), and where will the player be (the spawn: the early tile prefetch, bootPrefetch)
const GAME_ID = params.get("game");
const GAME_START = !!GAME_ID && GAME_ID !== "0" && GAME_ID !== "1";
const BOOT_HOLD = params.get("playloader") !== "old" && params.get("boothold") !== "old" && !GAME_START;
// (the free-roam hold waits for the far landmarks' loads, not for the whole ring in full: 0 m = the tile under the view;
// the ring's full tiles cross-fade in over their far tiles as before; ?boothold=ring: the ring within 300 m too)
const BOOT_HOLD_NEAR = params.get("boothold") === "ring" ? 300 : 0;
// claude/policespawn (rule spawn-boot-lazy, docs/perf/POLICESPAWN_2026-11-29.md; ?spawnboot=old = as before): the game
// kit's third-person spawn (the police shift) booted the character BEFORE its teleport, awaiting the collision
// world of every tile loaded at that moment (5.2 s, one after another) and the character code's import (2.7 s under the
// boot's load). Now the code is fetched during the boot cover (a ?game=police start), the collision world is lazy
// (nearest-first round the teleport's destination, in the background) and the teleport's hold waits for the colliders
// round the spawn after its area hold, then stands the character on them again: the loader still lifts on a built spawn.
const SPAWNBOOT = params.get("spawnboot") !== "old";
let thirdMod = null;
const loadThirdMod = () => (thirdMod ??= import("./character/cityHook.js").catch((e) => { thirdMod = null; throw e; }));
if (SPAWNBOOT && GAME_ID === "police") loadThirdMod().catch(() => {});   // (the police shift spawns in third person)
const FAST_START = params.get("playloader") !== "old" && params.get("gamefast") !== "old" && (GAME_START || BOOT_HOLD);
const SPAWN = params.get("at")?.split(",").map(Number).filter(Number.isFinite).length === 2 ? params.get("at").split(",").map(Number)
  : GAME_ID === "falcon" || (params.get("tile") || "I6").toUpperCase() === "I6" ? [1153, 540] : null;
// I6 = Saint-Job (it was G4 before the grid grew to all of Uccle). villamark: with no ?tile, the tile UNDER ?at (an ?at
// elsewhere booted Saint-Job and the walk / third-person start was searched on I6's roads; ?attile=old: I6 as before)
const BOOT_TILE = bootTile(params);
let TILE = BOOT_TILE.name;
const EYE = 1.7;            // walk-mode eye height (m)
const CARVE = 0.12;         // terrain is pushed this far under any road surface
// Smooth LOD (docs/SMOOTH_LOD.md): streamed tiles cross-fade (dithered, ~0.9 s) instead of popping: a full
// tile fades in over the far tile it replaces, a full tile leaving the ring hands over to its far tile the
// same way, far tiles fade in and out at the ring's edge. ?tilefade=0: instant swaps (and no fade term in the
// tiles' shaders), ?smooth=0: every smooth-LOD change off.
const TILE_FADE = SMOOTH && params.get("tilefade") !== "0";
const STREAM_ORDER = params.get("streamorder") !== "old";
const HOLD_FAST = params.get("holdfast") !== "old";   // perfgame round 7: tiles under the play loader: no fade-in, no awaited compiles
// perf8 (docs/PERF_GAME.md round 8): a tile landing under the play loader runs its main-thread steps back to back (it waited
// a rendered frame between each of its ~18 steps: ~18 city frames per tile behind the loader, ?holdslices=old)
const HOLD_SLICES = params.get("holdslices") !== "old";
// perf8: the early warm-up hands its chunks to the GPU without waiting for it to drain between them (?earlypace=old)
const EARLY_PACE_OLD = params.get("earlypace") === "old";
// perf8: when the play loader takes over from the boot cover (a ?game= start, the free-roam hold), the cover lifts once the
// node graphs are built: the pipelines' compiles, the first view's compile jobs, the loading flight's landing and the
// GPU check run under the play loader beside the ring's tiles (warmup.js warmBoot lift; ?coverlift=old: as before)
// perf8: the play loader also waits for the lamp shadows' by-day warm-up of the casters the area brought (cityNight.js), run at
// once under the loader (?nighthold=old: 4 s after each was tagged, whenever that is: one ~150 ms frame ~8 s into play)
const NIGHT_HOLD = params.get("nighthold") !== "old";
const COVER_LIFT = params.get("coverlift") !== "old" && PLAY_LOADER && params.get("warmup") !== "0" && (GAME_START || BOOT_HOLD);
// perf8: a ?game= boot no longer loads the start tile's ring as FAR tiles under the cover: the play loader then waits for
// that whole ring in FULL anyway (settlering), so the far versions were built, drawn once and thrown away (the cover's
// "neighbours" stage, ~6 s; the far-tile worker's time beside the full ones). ?gamering=old: as before
const GAME_RING_FULL = COVER_LIFT && GAME_START && params.get("gamering") !== "old" && params.get("settlering") !== "old" && params.get("settlejobs") !== "loads";
const UNLOAD_GAP = params.get("unloadgap") !== "old", UNLOAD_MARGIN = +(params.get("unloadmargin") ?? 60);   // perfgame round 2: full tiles unload by distance
const fader = new Fader();
/** compileFor(roots): build the shaders of streamed objects before they show (warmup.js precompile; set once the
 *  render pipeline exists). Not under the boot cover: the warm-up draws those itself. */
let compileFor = null;
// (claude/perf5 round 2, rule shared-node-graph; ?railwarm=old: as before) a game start compiles a one-triangle stand-in
// of every rail part (viewer/rail/railway.js railWarmData) as soon as the precompile queue exists: the play loader waits
// for the queue, so the rail materials' first node builds (40-61 ms, at the first rail tile landing ~7 s into a police
// drive) are done before the game starts; the stand-in is never in the scene (roSweep releases it, its builds pinned)
// (claude/perf7b: opt-in ?fadesharedfirst=1, re-timed 2026-11-28 docs/perf/QUIET_2026-11-27.md 3c: the hold no shorter
// (the fading copies' warm-ups were never the last condition), the drive's frames no better with the late queue)
const FADE_SHARED_FIRST = params.get("fadesharedfirst") === "1";
/** (claude/perf7 option 2, ?fadesharedfirst=1) the play loader's tiles' OWN fading copies' shadow stand-ins: warmed after
 *  play, one mesh a batch (warmup.js warmShadows perFrame 1: one 1-7 ms build at most per sun pass), in the order queued */
const lateFadeQ = [];
let lateFadeRunning = false;
function lateFadeShadow(groups) {
  lateFadeQ.push(...groups);
  if (lateFadeRunning || !shadowWarmSlow) return;
  lateFadeRunning = true;
  (async () => {
    while (playLoader.active) await new Promise((r) => setTimeout(r, 500));
    while (lateFadeQ.length) await shadowWarmSlow(lateFadeQ.splice(0));
  })().finally(() => { lateFadeRunning = false; });
}
let shadowWarmSlow = null;
let railWarmed = false, kitShadowWarmed = false, fadeShadowLeft = 0;   // (fadeShadowLeft: the play loader's tiles' fading-copy shadow warm-ups still running, claude/perf7)
const KIT_SHADOW_WARM = params.get("kitshadowwarm") !== "old";
const RAIL_WARM = GAME_START && params.get("railwarm") !== "old";
const preCompile = async (roots, fading) => {
  if (!compileFor) return;
  // under the boot cover the warm-up draws the tile with its fading copies (it holds its fade): its OWN materials
  // were then built on the frame its fade ended, after the cover lifted (28 ms, measured). Compiled in the
  // background here, not awaited: the boot does not wait for them.
  if (fader.hold) {
    const list = [].concat(roots), p = compileFor(list, { first: true });
    for (const r of list) r.userData.compiling = p;
    p.finally(() => { for (const r of list) delete r.userData.compiling; });
    return;
  }
  await compileFor(roots, { first: true });           // (a tile: ahead of the landmarks' background compiles)
  const fp = fading ? [].concat(roots).map(fadeProxies).filter(Boolean) : [];
  if (fp.length) await compileFor(fp, { first: true });
  // boot3 (docs/BOOT.md section 5; ?tileshadowwarm=0: off): the tile's shadow pass too (not in compileAsync), two meshes a
  // frame far under the city (warmup.js warmShadows): its first shadow node builds were one 60-100 ms frame at its landing
  // (claude/perf7, rule fade-shadow-warm) the shadow stand-ins of EVERY fading copy not shadow-warmed yet (new or not):
  // fp holds only the copies made now, so a shared copy made under a cover was never warmed in the shadow pass
  const sp = FADE_SHADOW_WARM ? [].concat(roots).map(fadeShadowProxies).filter(Boolean) : fp;
  if (shadowWarm) await shadowWarm([...[].concat(roots), ...sp]);
};
let shadowWarm = null;
const dropMat = (m) => { if (!m.userData?.shared) { dropFadeVariant(m); m.dispose?.(); } };
const SPLIT_SLICES = params.get("slicesplit") !== "old";
const GARDEN_SLICE = params.get("gardenslice") !== "old";   // (falcon2: a tile's gardens placed in <= 3 ms slices, see loadTile)   // (falconstutter: loadTile's "tram" step split, see there)

const $ = (id) => document.getElementById(id);
const log = (s) => { hudLog(s); console.log(s); };    // (one text node appended to, not every line re-joined)
/** the loading scene's readout (viewer/loader/): what the boot is doing now */
const bootStage = (s, detail) => { try { window.__loader?.stage(s, detail); } catch { /* no loader */ } };
const timedGlobal = async (label, fn) => { const t = performance.now(); const r = await fn(); log(`${label}: ${(performance.now() - t).toFixed(0)} ms`); return r; };
const getJSON = async (p) => { const r = await fetch(new URL(p, DATA)); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); };
const getBin = async (p) => { const r = await fetch(new URL(p, DATA)); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.arrayBuffer(); };

// ------------------------------------------------------------------ terrain grid

// (claude/perf5 round 2, rule shared-node-graph) the contour lines' graph ONCE per switch uniform (it has nothing per
// tile): the terrain's shared template (viewer/ground.js GROUND_SHARE) is keyed by this function
const contourFns = new WeakMap();
function contourFn(contourOn) {
  let fn = contourFns.get(contourOn);
  if (fn) return fn;
  const h = positionWorld.y;
  const line = (period, width) => {
    const f = fract(h.div(period));
    const d = min(f, f.oneMinus()).mul(period);
    return float(1).sub(smoothstep(float(0), fwidth(h).mul(width), d));
  };
  const lines = mix(line(1, 1.0).mul(0.35), float(0.8), line(5, 1.4));
  fn = (col) => mix(col, color(0x2b2418), lines.mul(contourOn));
  contourFns.set(contourOn, fn);
  return fn;
}
function terrainMesh(t, contourOn, feats, bounds, coverData, ortho) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(t.pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(t.nrm, 3));
  g.setIndex(new THREE.BufferAttribute(t.idx, 1));

  // TSL ground: OSM land cover mask + procedural grass (viewer/ground.js); optional 1 m / 5 m contour lines
  const cover = landCoverTexture(feats, bounds, coverData);
  cover.ortho = ortho;            // the tile's orthophoto: the textured ground's far colour (the far-LOD tiles' own)
  const contour = contourFn(contourOn);
  const m = groundMaterial(cover, bounds, contour);
  const mesh = new THREE.Mesh(g, m);
  // (A/B, viewer.groundAB(): the procedural ground built lazily on the same mask)
  mesh.userData.groundAB = () => (mesh.userData.groundProc ??= proceduralGround(cover, bounds, contour));
  mesh.receiveShadow = true;
  mesh.name = "terrain";
  mesh.userData.textures = ortho ? [cover.tex, ortho] : [cover.tex];
  return mesh;
}

// ------------------------------------------------------------------ buildings

function buildingMeshes(doc, buf) {
  const dv = new DataView(buf);
  const V = dv.getUint32(0, true), T = dv.getUint32(4, true);
  const P = new Float32Array(buf, 8, V * 3);
  const I = new Uint32Array(buf, 8 + V * 12, T * 3);
  const groups = { roof: [], walls: [] };
  const tint = new Float32Array(V * 3);
  doc.buildings.forEach((b, n) => {
    // small per-building colour jitter, stable across loads
    const j = ((Math.sin(n * 12.9898) * 43758.5453) % 1 + 1) % 1;
    for (const part of ["roof", "walls"]) {
      const { first, count } = b[part];
      for (let t = first; t < first + count; t++) {
        groups[part].push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
        for (let q = 0; q < 3; q++) {
          const v = I[t * 3 + q];
          tint[v * 3] = 0.88 + 0.16 * j; tint[v * 3 + 1] = 0.9 + 0.1 * j; tint[v * 3 + 2] = 0.92 + 0.08 * (1 - j);
        }
      }
    }
  });
  const mats = {
    roof: new THREE.MeshStandardMaterial({ color: 0x9a4f3c, roughness: 0.8, vertexColors: true }),
    walls: new THREE.MeshStandardMaterial({ color: 0xd9cbb4, roughness: 0.9, vertexColors: true }),
  };
  const meshes = [];
  for (const part of ["roof", "walls"]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    g.setIndex(groups[part]);
    const flat = g.toNonIndexed();     // flat per-face normals (CONTRACT 5.2: normals are not stored)
    flat.computeVertexNormals();
    const m = new THREE.Mesh(flat, mats[part]);
    m.castShadow = m.receiveShadow = true;
    m.name = `buildings-${part}`;
    meshes.push(m);
  }
  return { meshes, triangles: T, vertices: V };
}

// ------------------------------------------------------------------ roads

/** GPU meshes for a tile's roads from the worker's data (tileData.js). */
function roadMeshes(road) {
  const mats = { asphalt: asphaltMaterial(road.atlas), grass: sharedMat("verge", vergeMaterial), square: sharedMat("cobbles", cobbleMaterial), pits: sharedMat("tree-pits", pitMaterial),
    paint: sharedMat("road-paint", paintMaterial),         // measured paint, paint v2 (viewer/streets/measuredPaint.js)
    ...(road.parts.roadtext ? { roadtext: sharedMat(`road-text|${road.parts.roadtext.rows.join("|")}`, () => roadTextMaterial(road.parts.roadtext.rows)) } : {}),   // (cortenbosch2) the lane's painted words
    concrete: road.surfaceStats ? sharedMat("concrete-framed", () => concreteMaterial({ framed: true })) : sharedMat("concrete", concreteMaterial) };
  const meshes = [];
  for (const [name, part] of Object.entries(road.parts)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(part.position, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(part.normal, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(part.uv, 2));
    for (const [k, a] of Object.entries(part.attributes)) g.setAttribute(k, new THREE.BufferAttribute(a.array, a.itemSize));
    if (part.aSurf) g.setAttribute("aSurf", new THREE.BufferAttribute(part.aSurf, 1));
    g.setIndex(new THREE.BufferAttribute(part.index, 1));
    const m = new THREE.Mesh(g, mats[name]);
    m.receiveShadow = true;
    m.name = `roads-${name}`;
    meshes.push(m);
  }
  return { meshes, textures: road.atlas?.texture ? [road.atlas.texture] : [] };
}

/** Materials that don't depend on the tile: made once, never disposed with a tile. */
const shared = new Map();
function sharedMat(key, make) {
  if (!shared.has(key)) { const m = make(); m.userData.shared = true; shared.set(key, m); }
  return shared.get(key);
}

// ------------------------------------------------------------------ features (tram lines, trees)

// grooved rail cross-section (m, from the gauge side): check lip, groove, running head, then an asphalt seam
const RAIL_LIP = 0.015, RAIL_GROOVE = 0.035, RAIL_HEAD = 0.065, RAIL_SEAM = 0.02, RAIL_W = RAIL_LIP + RAIL_GROOVE + RAIL_HEAD + RAIL_SEAM;
function railMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  const v = uv().y.mul(RAIL_W), aa = fwidth(v).add(0.0015);
  const edge = (e) => smoothstep(float(e).sub(aa), float(e).add(aa), v);      // 0 before e, 1 after
  const lip = float(1).sub(edge(RAIL_LIP)), groove = edge(RAIL_LIP).sub(edge(RAIL_LIP + RAIL_GROOVE));
  const head = edge(RAIL_LIP + RAIL_GROOVE).sub(edge(RAIL_LIP + RAIL_GROOVE + RAIL_HEAD)), seam = edge(RAIL_LIP + RAIL_GROOVE + RAIL_HEAD);
  // polished running head, duller lip, dirty groove (dark but not black), the bitumen seam beside the rail
  let col = vec3(0.32, 0.31, 0.3).mul(lip).add(vec3(0.035, 0.03, 0.026).mul(groove)).add(vec3(0.55, 0.55, 0.56).mul(head)).add(vec3(0.04, 0.04, 0.042).mul(seam));
  // far away a pixel covers the whole rail: the average, not aliasing stripes
  const far = smoothstep(float(0.02), float(0.07), aa);
  col = mix(col, vec3(0.22, 0.215, 0.21), far);
  m.colorNode = col;
  m.metalnessNode = mix(head.mul(0.85).add(lip.mul(0.5)), float(0.3), far);
  m.roughnessNode = mix(float(0.9).sub(head.mul(0.62)).sub(lip.mul(0.3)), float(0.6), far);
  m.userData.nightLightScale = 0.35;     // ?night=1 round 3: the night pool's lights x 0.35 here (the low beams' rail glint read white)
  return m;
}

/** the road's lift over the bare-earth DTM at (x, z), for trackProfile.railTop: this tile's grid inside it (it is not in
 *  the world yet while it is built), else the loaded tile there, else null; bridge = the track profile stands > 0.3 m over the DTM */
function roadOffFor(hm, inTile) {
  if (LIFT_CACHE) {
    // (allocrate, ?liftcache=old: below) one answer object reused (trackProfile liftOf reads it at once), the tile found
    // by a loop (no closure a call), and gen(): the loaded tiles' generation, so trackProfile may keep a partial lift
    const out = { off: 0, bridge: false };
    let gN = -1, gA = null, gB = null, gen = 0;
    const f = (x, z) => {
      let h = null;
      if (inTile(x, z)) h = hm;
      else { const ts = worldRef?.tiles; if (ts) for (let i = 0; i < ts.length; i++) { const b = ts[i].bounds; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) { h = ts[i].hm; break; } } }
      if (!h) return null;                               // not loaded: unknown (never a clamped edge sample)
      const g = h.ground(x, z), t = trackProf?.y(x, z, 2.5);
      out.off = h.surface(x, z) + CARVE - g; out.bridge = t != null && t - g > 0.3;
      return out;
    };
    // (world.tiles is pushed to / spliced from: its length or its ends change with every add or removal)
    f.gen = () => { const ts = worldRef?.tiles; const n = ts ? ts.length : 0, a = n ? ts[0] : null, b = n ? ts[n - 1] : null; if (n !== gN || a !== gA || b !== gB) { gN = n; gA = a; gB = b; gen++; } return gen; };
    return f;
  }
  return (x, z) => {
    const tl = inTile(x, z) ? null : worldRef?.tiles.find((q) => x >= q.bounds.x0 && x <= q.bounds.x1 && z >= q.bounds.z0 && z <= q.bounds.z1);
    const h = inTile(x, z) ? hm : tl?.hm;
    if (!h) return null;                                 // not loaded: unknown (never a clamped edge sample)
    const g = h.ground(x, z), t = trackProf?.y(x, z, 2.5);
    return { off: h.surface(x, z) + CARVE - g, bridge: t != null && t - g > 0.3 };
  };
}

/** `treeGround(x, z)`: where a trunk stands (?roads=surface: on the measured paving / in its pit's soil) */
function featureObjects(f, hm, bounds, railLift = 0.012, treeGround = (x, z) => hm.surface(x, z)) {
  const group = new THREE.Group();
  group.name = "features";
  const inTile = (x, z) => x >= bounds.x0 && x <= bounds.x1 && z >= bounds.z0 && z <= bounds.z1;
  // Tram rails: two grooved rails (Ri60-type: check lip, groove, running head) at standard gauge (1.435 m) along
  // each OSM tram line (smoothed in the tile worker, viewer/track.js), embedded flush in the road: one ribbon per
  // rail, 13.5 cm wide, whose cross-section is painted by railMaterial() (lip | groove | head | asphalt seam), so it
  // is one mesh and one draw for every rail of the tile and stays clean at a distance (no thin black lines).
  const GAUGE = 1.435, W = RAIL_W;
  const tileRoadOff = LIFT_CACHE && trackProf ? roadOffFor(hm, inTile) : null;   // (allocrate: one for the tile, not one a point; ?liftcache=old)
  const pos = [], uvs = [], nrm = [];
  const ribbon = (pts, side) => {
    // side -1 / +1: the strip runs from the gauge side (lip) outward
    const o0 = side * (GAUGE / 2 - RAIL_LIP - RAIL_GROOVE), o1 = o0 + side * W;
    for (let k = 0; k + 1 < pts.length; k++) {
      const q = [pts[k], pts[k + 1]].map(([x, z, nx, nz, top]) => [[x + nx * o0, z + nz * o0, top], [x + nx * o1, z + nz * o1, top]]);
      // rail top: the track's smooth vertical profile (viewer/trackProfile.js railTop: vertical curves, bridge decks, the
      // road's smoothed lift), never below the road it is set in (its cross fall, local bumps of a few cm)
      const y = (p) => { const g = hm.surface(p[0], p[1]) + CARVE; return (p[2] == null ? g : Math.max(g, p[2])) + railLift; };
      const [a0, a1] = q[0], [b0, b1] = q[1];
      for (const [p, v] of [[a0, 0], [b0, 0], [a1, 1], [a1, 1], [b0, 0], [b1, 1]]) { pos.push(p[0], y(p), p[1]); uvs.push(0, v); nrm.push(0, 1, 0); }
    }
  };
  for (const l of f.lines || []) {
    if (l.kind !== "tram") continue;
    const dense = [];
    for (let k = 1; k < l.line.length; k++) {
      const [ax, az] = l.line[k - 1], [bx, bz] = l.line[k];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));      // every metre at most, so rails follow the ground
      for (let s2 = k === 1 ? 0 : 1; s2 <= n; s2++) dense.push([ax + (bx - ax) * s2 / n, az + (bz - az) * s2 / n]);
    }
    const pts = dense.filter(([x, z]) => inTile(x, z)).map(([x, z], i, arr) => {
      const p = arr[Math.max(0, i - 1)], q = arr[Math.min(arr.length - 1, i + 1)];
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1;
      // (rule mover-ground) on a road deck the rails lie on its drawn top (the Carsoel deck, H6: the profile, interpolated
      // between the bridge's ends, ran 0.1-0.2 m under the deck's asphalt and 0.16 m over it); ?movground=old: the profile
      const dk = MOVGROUND ? oneDeckY(x, z) : null;
      return [x, z, -dz / L, dx / L, dk ?? (trackProf ? trackProf.railTop(x, z, tileRoadOff ?? roadOffFor(hm, inTile)) : null)];
    });
    if (pts.length < 2) continue;
    for (const side of [-1, 1]) ribbon(pts, side);
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    const mesh = new THREE.Mesh(g, sharedMat("rails", railMaterial));
    mesh.name = "tram-rails"; mesh.receiveShadow = true;
    group.add(mesh);
  }
  /** the trees, added later (their own frame slice): group.userData.addTrees() */
  group.userData.addTrees = () => addTrees(group, f, inTile, treeGround);
  return group;
}
function addTrees(group, f, inTile, treeGround) {
  // default: game-engine-v1's fog-lab stylized trees (viewer/treesStylized.js); ?trees=slop:
  // slop-newyork's tree system (viewer/treesSlop.js); ?trees=simple: our first leaf-card crowns
  const treeMode = params.get("trees");
  const T = treeMode === "simple" ? buildTrees(f.trees || [], treeGround, inTile)
    : treeMode === "slop" ? buildTreeField(f.trees || [], treeGround, inTile)
    : buildStylizedTreeField(f.trees || [], treeGround, inTile);
  group.add(T.group);
  group.userData.update = T.update || null;
  // what is drawn (the drive colliders' audit, viewer/drive/colliderAudit.js)
  group.userData.treesDrawn = T.placements ? T.placements.map((p) => ({ x: p[0], z: p[1] })) : (f.trees || []).filter((t) => inTile(t.x, t.z)).map((t) => ({ x: t.x, z: t.z }));
  log(`trees: ${T.count} (LiDAR canopy peaks + OSM)` + (T.sizes ? `, species heights ${T.sizes.map((z) => z.h.toFixed(1)).join("/")} m` : ""));
}

let tramLine = null;       // real STIB line 92 on its timetable (tramline.js)
// the tram tracks' smooth rail-top profile (tools/build_tram_profile.mjs): rails, wire, bridge deck, trams (viewer/trackProfile.js)
let trackProf = null, worldRef = null;
// OSM road-bridge decks (viewer/streets/bridgeDecks.js) for walk / third person / the car: world.decks, one per bridge
// (a bridge is in every tile whose roads.json buffer reaches it: counted, removed with its last tile)
const bridgeDeckRefs = new Map();     // road id -> { fn, n }
const FURN_SNAP = params.get("furnsnap") !== "old";      // data-layer furniture out of the driven lanes
const PLAT_POLE = params.get("platpole") !== "old";      // (claude/defects1, rule nothing-hard-in-carriageway) a STIB pole flagged `platform` stays put only ON a drawn tram platform
const PROP_REACH = params.get("propreach") !== "old";   // (claude/defects1) a prop with no kerb within 6 m looks up to 16 m (carriageway.js FAR_REACH)
const SIGN_SIDE = params.get("signside") !== "old";        // (defects3, rule 30 round 4) a sign moved out of a lane keeps to its traffic's side (carriageway.js docOffLanes signSide)
const STREET_PROPS = params.get("streetprops") !== "old"; // (class D, rule 30) + off the tram tracks, the OSM width without a measured street; plates + posts, boxes, Villo baked
const PARK_CLEAR = params.get("parkclear") !== "old";     // parked cars by the measured width, the traffic lanes clear of them
const TRAFPARK = params.get("trafpark") !== "old";       // traffic vs parked cars (docs/TRAFPARK.md)
const BRIDGE_PLAN = params.get("bridgeplan") !== "old";   // the measured deck outlines (data/overrides.json bridgePlans)
const VIVIER = params.get("vivier") !== "old";            // vivier 2026-11-17: UrbIS bridge plans, furniture / cars on the decks (docs/VIVIER.md)
// (vivier) the moving traffic and the trams on a road deck drive ON it (world.decks: the OSM decks + the hero road
// bridges), not on the terrain under it: on the Vivier d'Oie deck a car dipped 7 m into the cutting, on the band decks
// before it 3-4 m into the DTM's hump under the slab
// (claude/ground, rule mover-ground, docs/MOVERGROUND.md) ONE ground for every mover: the drawn drive surface the player's car
// drives (viewer/drive/moverGround.js: the decks, the drive grid's layer nearest the mover's height `near`). The traffic
// (moving, knocked, wrecks), tram 92 and the parked cars stood on worldRef.surface + CARVE with only the decks over it:
// 20-40 cm into the levelled carriageways / squares and the street drawn on the Carsoel deck (owner shots 111 / 112).
// ?movground=old: as before. worldRef.moverY is the same function for anyone else (the props' bodies).
const MOVGROUND = params.get("movground") !== "old";
const movingGroundOld = (x, z) => { if (VIVIER && worldRef) { const y = worldRef.deckY(x, z); if (y != null) return y; } return worldRef.surface(x, z) + CARVE; };
// the road decks' drawn top at (x, z) (the OSM decks and the hero road bridges), or null
const oneDeckY = (x, z) => { for (const e of bridgeDeckRefs.values()) { const y = e.fn(x, z); if (y != null) return y; } return worldRef ? worldRef.deckY(x, z) : null; };
const movingGround = MOVGROUND ? (x, z, near) => worldRef.moverY(x, z, near) : movingGroundOld;
const carriageRefs = new Map();       // tile -> viewer/streets/carriageway.js test (debug/furnitureAudit.js)
window.__carriage = carriageRefs;
function addBridgeDecks(decks, hm) {
  for (const d of decks || []) {
    let e = bridgeDeckRefs.get(d.id);
    if (!e) { e = { fn: d.fn ? Object.assign(d.fn, { osm: true }) : Object.assign(deckHeight(d, (x, z) => (worldRef?.tiles.length ? worldRef.at(x, z).hm.ground(x, z) : hm.ground(x, z)), { drawn: true }), { osm: true }), n: 0 };   // (the nearest tile's ground: a deck may cross a tile edge, road fix round 2; before the first tile is in world.tiles, e.g. ?tile=H6 whose bridge deck is asked during its own build, this tile's hm)
     bridgeDeckRefs.set(d.id, e); worldRef?.decks.push(e.fn); }
    e.n++;
  }
}
let bridgeDeckMat = null;
const footCols = new Set();           // (claude/footbridge) the footbridges whose car walls are in (driver.addStatic, once)
// the plan decks' look (citydefects 2026-11-16; ?decklook=old: vertex colours): the streets' own asphalt and sidewalk /
// kerb materials (roadPaint.js: the same tone and texture as the street the deck carries), the library's cast concrete
// on the fascia, walls, upstands and soffit, dark steel rails; one draw per slot (streets/bridgeDecks.js PLAN_SLOTS)
const DECK_LOOK = params.get("decklook") !== "old";
let deckLookMats = null;
function deckMaterials() {
  if (deckLookMats) return deckLookMats;
  const conc = libMaterial("concrete_white", { mapping: "world" });
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x1c1f22, roughness: 0.45, metalness: 0.6 });
  // (claude/chenaie) + a band deck's brick parapet and blue-stone coping (bridgeLooks parapet "brick": Avenue de la Chênaie)
  const brick = libMaterial("brick_red_brussels", { mapping: "world" }), stone = libMaterial("stone_blue", { mapping: "world" });
  deckLookMats = [asphaltMaterial(null), concreteMaterial(), concreteMaterial(), conc, steel, brick, stone];
  deckLookMats.forEach((m, i) => { m.userData.shared = true; m.name = `road-bridge-deck ${["asphalt", "paving", "kerb", "concrete", "steel", "brick", "stone"][i]}`; });
  deckLookMats.push(...footMaterials());     // (claude/footbridge) slots 7 / 8: the footbridges' resin deck and galvanised steel
  return deckLookMats;
}
function bridgeDeckMesh(bd) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(bd.mesh.position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(bd.mesh.normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(bd.mesh.color, 3));
  if (DECK_LOOK && bd.mesh.groups) {
    const n = bd.mesh.position.length / 3, slotOfV = new Float32Array(n);
    for (const gr of bd.mesh.groups) { g.addGroup(gr.start, gr.count, gr.slot); slotOfV.fill(gr.slot, gr.start, gr.start + gr.count); }
    g.setAttribute("uv", new THREE.BufferAttribute(bd.mesh.uv, 2));
    // the street shaders' inputs: plain asphalt (no lane lines, no junction marks, surface 0), slabs / kerb stones (aKind)
    g.setAttribute("aLateral", new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute("aPiece", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute("aEdges", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute("aMark", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute("aSurf", new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute("aKind", new THREE.BufferAttribute(Float32Array.from(slotOfV, (v) => (v === 2 ? 1 : 0)), 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, deckMaterials());
    m.name = `road-bridge-deck ${bd.name}`; m.castShadow = m.receiveShadow = true;
    return m;
  }
  g.computeBoundingSphere();
  bridgeDeckMat ??= Object.assign(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide }), { name: "road-bridge-deck" });
  bridgeDeckMat.userData.shared = true;
  const m = new THREE.Mesh(g, bridgeDeckMat);
  m.name = `road-bridge-deck ${bd.name}`; m.castShadow = m.receiveShadow = true;
  return m;
}
function removeBridgeDecks(decks) {
  for (const d of decks || []) {
    const e = bridgeDeckRefs.get(d.id);
    if (!e || --e.n > 0) continue;
    bridgeDeckRefs.delete(d.id);
    const i = worldRef?.decks.indexOf(e.fn) ?? -1;
    if (i >= 0) worldRef.decks.splice(i, 1);
  }
}
const updaters = [];
// The railway (?trains=1, Train Lab first): tracks per tile, hero bridges, SNCB trains on the real timetable (viewer/rail/)
const TRAINS = params.get("trains") !== "0";
const BRIDGES2 = params.get("bridges2") !== "0";
// CLASS T (rule 39, docs/RAIL_T.md; ?rail=old: as before): the track bed in the drive surface under road bridges too, the
// line's fences closed but at level crossings (panels per post bay, walls as drawn), nothing placed on a track bed
const RAIL_T = params.get("rail") !== "old";
const UNDERPASS = params.get("underpass") !== "0";    // ?underpass=0: no Calevoet pedestrian underpass U1 (viewer/underground/, docs/CALEVOET_UNDERPASS_PLAN.md): the UrbIS kiosks, no wells
const TUNNELS = params.get("tunnels") !== "0";          // ?tunnels=0: no road tunnels (docs/trains/TUNNELS.md): no model, no cut through the embankments        // ?bridges2=0: no round-2 hero bridges (docs/trains/BRIDGES_ROUND2.md): the track crosses those gaps on its ballast
const railP = TRAINS ? import("./rail/railway.js").then(async (m) => ({ m, doc: await m.loadRail() })).catch((e) => { log(`railway: ${e.message}`); return null; }) : null;
// (CLASS T, rule 39) the track beds for the data layers' props (viewer/rail/railData.js railBed) + the hero road decks
// (viewer/rail/roadDeck.js: what stands on one stands on it, not on the cutting under it)
const railBedP = TRAINS && RAIL_T ? Promise.all([import("./rail/railData.js"), import("./rail/roadDeck.js")]).then(async ([rd, rk]) => {
  const doc = (await railP)?.doc;
  if (!doc) return null;
  const heroes = (await Promise.all(rd.heroBridgeNames(BRIDGES2).map((n) => fetch(new URL(`../models/rail/${n}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null)))).filter(Boolean);
  return { rd, doc, heroes, decks: heroes.filter((h) => h.kind === "road_over_rail").map(rk.deckHeightFn) };
}).catch((e) => { log(`rail beds: ${e.message}`); return null; }) : null;
// ?traffic=1: the moving traffic (viewer/traffic/cityTraffic.js). Each full tile's lane graph is kept here until the
// traffic exists, then added / removed with its tile.
const TRAFFIC = params.get("traffic") !== "0";   // round 4: on by default (?traffic=0 off)
const trafficTiles = new Map();
window.__trafficTiles = trafficTiles;            // (debug: the lane graphs, for checks in the console)
let cityTraffic = null;
// ?peds=0: no people (claude/peds2, viewer/pedestrians/cityPeds.js); each full tile's walk graph is kept here until they
// start, then added / removed with its tile
const PEDS = params.get("peds") !== "0";
// (claude/tourpeds, rule boot-no-404) the manifest's built tile names, sent with every tile request: the builder asks
// for no neighbour / street-model tile past the grid (viewer/tileData.js setBuiltTiles; before: 4 x 404 at the rim)
let BUILT_TILES = null;
const pedTiles = new Map();
let cityPeds = null;
let cityNight = null;                         // ?night=1 (viewer/nightLights/cityNight.js): lamps + cars as pool lights
let falconsReady = null, falconsOn = true;   // the Saint-Job peregrines (viewer/falcons.js), once loaded       // per-frame updates (tree LOD, lamp lights) of every loaded tile

// ------------------------------------------------------------------ walk mode

class Walker {
  constructor(camera, dom, hm) {
    Object.assign(this, { camera, dom, hm, on: false, yaw: 0, pitch: 0, keys: new Set() });
    addEventListener("keydown", (e) => { if (this.on) { this.keys.add(e.code); if (e.code === "Escape") this.onExit?.(); } });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    let drag = null;
    dom.addEventListener("pointerdown", (e) => { if (this.on) drag = [e.clientX, e.clientY]; });
    addEventListener("pointerup", () => { drag = null; });
    addEventListener("pointermove", (e) => {
      if (!this.on || !drag) return;
      this.yaw -= (e.clientX - drag[0]) * 0.004;
      this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - (e.clientY - drag[1]) * 0.004));
      drag = [e.clientX, e.clientY];
    });
  }
  /** Walk mode collides like the third-person body (docs/collisions/README.md): the same capsule controller in the same
   *  city collision world (viewer/character/cityHook.js cityCollision), the camera at its eyes. Until it is ready (the
   *  first second) it glides on the ground as before. */
  start(x, z, yaw) {
    this.on = true; this.yaw = yaw; this.pitch = -0.05; this.x = x; this.z = z;
    this.ctl = null;
    if (!COLFIX) return;                  // ?colfix=0: the old walk (no collision)
    const token = this.token = {};
    (this.collision ??= import("./character/cityHook.js").then((m) => m.cityCollision({ scene: this.scene, world: this.hm, log })))
      .then(async ({ cw }) => {
        const { CharacterController, FixedStepper } = await import("./character/controller.js");
        if (this.token !== token || !this.on) return;
        const y = this.hm.walkY(this.x, this.z), top = y + 3, t = cw.ray(this.x, top, this.z, 0, -1, 0, 6);
        const c = new CharacterController(cw);
        c.teleport(this.x, (t < Infinity ? top - t : y) + 0.05, this.z, this.yaw);
        this.ctl = c; this.stepper = new FixedStepper(120); this.cw = cw;
      }).catch((e) => log(`walk collisions: ${e.message}`));
  }
  update(dt) {
    if (!this.on) return;
    const k = this.keys, run = k.has("ShiftLeft") || k.has("ShiftRight"), sp = (run ? 12 : 4) * dt;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let mx = 0, mz = 0;
    if (k.has("KeyW") || k.has("ArrowUp")) { mx += fx; mz += fz; }
    if (k.has("KeyS") || k.has("ArrowDown")) { mx -= fx; mz -= fz; }
    if (k.has("KeyA") || k.has("ArrowLeft")) { mx += fz; mz -= fx; }
    if (k.has("KeyD") || k.has("ArrowRight")) { mx -= fz; mz += fx; }
    const l = Math.hypot(mx, mz);
    let eyeY;
    if (this.ctl) {
      const c = this.ctl;
      c.input.x = l ? mx / l : 0; c.input.z = l ? mz / l : 0; c.input.run = run; c.input.jump = k.has("Space");
      this.stepper.advance(Math.min(dt, 0.1), (h) => c.step(h));
      this.x = c.pos[0]; this.z = c.pos[2]; eyeY = c.pos[1] + c.stepOffset + EYE;
    } else {
      if (l) { this.x += mx / l * sp; this.z += mz / l * sp; }
      eyeY = (this.hm.walkY ? this.hm.walkY(this.x, this.z) : this.hm.surface(this.x, this.z) + CARVE) + EYE;
    }
    const { x0, z0, x1, z1 } = this.hm.h;
    this.x = Math.min(Math.max(this.x, x0), x1); this.z = Math.min(Math.max(this.z, z0), z1);
    this.camera.position.set(this.x, eyeY, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }
}

/** Nearest point on any road polyline (roads.json, end nodes + PIs) to (x, z), and the road's yaw there. */
function roadStart(data, x, z, bounds) {
  const nodes = new Map(data.nodes.map((n) => [n.id, n]));
  let best = null;
  for (const r of data.roads) {
    const pts = [nodes.get(r.a), ...r.pts, nodes.get(r.b)];
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
      if (L2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(px - x, pz - z);
      if (px < bounds.x0 || px > bounds.x1 || pz < bounds.z0 || pz > bounds.z1) continue;
      if (!best || d < best.d) best = { d, x: px, z: pz, yaw: Math.atan2(-dx, -dz), road: r };
    }
  }
  return best;
}

// ------------------------------------------------------------------ tile worker

// A POOL of tile workers (perf audit 2026-11-13): a full tile takes ~3-4 s of worker CPU (roads, surfaces, colliders,
// terrain), and one worker built them one after another: the boot and the city filling in around the player waited on
// it. Requests go to the least busy worker; streaming prefetches the next wanted tiles (tilePrefetch below), so their
// worker builds run in parallel while the main thread adds one tile per step. OPT-IN ?workers=3: the city filled 10-12 s
// sooner, but one 30 s fast flight had a 7.5 s freeze (one worker: 0.2 s) on a long-running machine: test on a fresh one.
let tileWorker = null, reqId = 0;
const pendingReq = new Map(), workers = [];
// BOOT NEVER HANGS SILENTLY (polish1 item 0): a worker error is a console.error + the log + the loader's red line; a
// tile request with no answer after TILE_WATCHDOG_S says so the same way (it is kept: a slow machine may still answer)
const TILE_WATCHDOG_S = +(params.get("tilewatchdog") ?? 45);
function bootProblem(msg) { console.error(`[boot] ${msg}`); log(`ERROR: ${msg}`); window.__loader?.error?.(msg); }
function onWorkerMessage(w) {
  return (e) => {
    if (e.data.fatal) { bootProblem(`tile worker: ${e.data.fatal.split("\n")[0]}`); console.error(e.data.fatal); return; }
    w.busy--; const p = pendingReq.get(e.data.id); pendingReq.delete(e.data.id);
    if (!p) return;
    clearTimeout(p.watch);
    traceAnswer(p.trace, e.data.tt);
    if (e.data.error) { bootProblem(`tile ${p.name}: ${e.data.error.split("\n")[0]}`); console.error(e.data.error); p.reject(new Error(e.data.error)); }
    else p.resolve(e.data.r);
  };
}
if (params.get("worker") !== "0") {
  const n = Math.max(1, Math.min(+(params.get("workers") || 1), Math.max(1, (navigator.hardwareConcurrency || 4) - 2)));
  for (let i = 0; i < n; i++) {
    try {
      const w = new Worker(new URL("./tileWorker.bundle.js", import.meta.url), { type: "module" });
      w.busy = 0; w.tag = `full${i}`;
      w.onmessage = onWorkerMessage(w);
      w.onerror = (e) => {
        log(`tile worker failed (${e.message || "error"})`);
        workers.splice(workers.indexOf(w), 1); tileWorker = workers[0] ?? null;
        for (const [id, p] of pendingReq) if (p.w === w) { pendingReq.delete(id); p.retry(); }
      };
      workers.push(w);
    } catch (e) { break; }
  }
  tileWorker = workers[0] ?? null;
}
// ONE MORE WORKER FOR THE FAR TILES ONLY (perf audit step 10): a far tile is a few hundred ms of worker work, a full tile
// 3-4 s; behind one worker the boot's far tiles waited for the full ones (or the other way round). The far-tile worker
// never builds a full tile (the 3-worker pool's 7.5 s freeze was full tiles landing together). ?liteworker=0: off.
let liteWorker = null;
if (workers.length && params.get("liteworker") !== "0") {
  try {
    const w = new Worker(new URL("./tileWorker.bundle.js", import.meta.url), { type: "module" });
    w.busy = 0; w.tag = "far";
    w.onmessage = onWorkerMessage(w);
    w.onerror = (e) => { log(`far-tile worker failed (${e.message || "error"})`); liteWorker = null; for (const [id, p] of pendingReq) if (p.w === w) { pendingReq.delete(id); p.retry(); } };
    liteWorker = w;
  } catch { liteWorker = null; }
}
// ---- boot3 (docs/BOOT.md section 5): A SECOND FULL-TILE WORKER FOR THE BOOT ONLY. The cover waits for the start tile
// AND the first full neighbour (the warm-up must see a second full tile: main.js "neighbours"), and one worker built them
// one after the other (I6 then H5: ~11 s of worker time on the cover's critical path). This worker takes the boot ring's
// full tiles while the main one builds the start tile, and is closed once the cover has lifted and it is idle (streaming
// keeps the single worker: the 3-worker pool's freeze). OPT-IN ?bootworker=1 (measured: the cover did not move, the start tile
// built ~1 s slower beside it: CPU-bound).
let bootWorker = null, bootWorkerOpen = true;
if (workers.length === 1 && params.get("bootworker") === "1" && (navigator.hardwareConcurrency || 4) >= 6) {
  try {
    const w = new Worker(new URL("./tileWorker.bundle.js", import.meta.url), { type: "module" });
    w.busy = 0; w.tag = "boot";
    w.onmessage = onWorkerMessage(w);
    w.onerror = (e) => { log(`boot tile worker failed (${e.message || "error"})`); bootWorker = null; for (const [id, p] of pendingReq) if (p.w === w) { pendingReq.delete(id); p.retry(); } };
    bootWorker = w;
  } catch { bootWorker = null; }
}
/** after the cover: the boot worker closes when its last build is in */
function closeBootWorker() {
  bootWorkerOpen = false;                     // (no new build for it: pumpBoot's chain 2)
  if (!bootWorker) return;
  if (bootWorker.busy > 0) { setTimeout(closeBootWorker, 1000); return; }
  bootWorker.terminate(); bootWorker = null;
}
// ---- /boot3
// ---- perfgame (docs/PERF_GAME.md): EXTRA FULL-TILE WORKERS WHILE THE PLAY LOADER HOLDS. The area round a spawn needs
// its near full tiles (3-5 s of worker each, one after another behind the single streaming worker); under the loader
// no frame is seen, so tiles landing together cost nothing visible (the pool's 7.5 s freeze was while flying): up to
// two more workers build them side by side (stream() prefetches into every worker of the pool), closed when idle once
// the loader has faded. ?holdworkers=0: the single worker, as before.
const holdWorkers = [];
function openHoldWorkers(n = 2) {
  if (params.get("holdworkers") === "0" || !workers.length || params.get("worker") === "0") return;
  n = Math.min(n, Math.max(0, (navigator.hardwareConcurrency || 4) - 4));
  while (holdWorkers.length < n) {
    try {
      const w = new Worker(new URL("./tileWorker.bundle.js", import.meta.url), { type: "module" });
      w.busy = 0; w.tag = `hold${holdWorkers.length + 1}`; w.onmessage = onWorkerMessage(w);
      w.onerror = (e) => { log(`hold tile worker failed (${e.message || "error"})`); const i = workers.indexOf(w); if (i >= 0) workers.splice(i, 1); holdWorkers.splice(holdWorkers.indexOf(w), 1); for (const [id, p] of pendingReq) if (p.w === w) { pendingReq.delete(id); p.retry(); } };
      workers.push(w); holdWorkers.push(w);
    } catch { break; }
  }
}
function closeHoldWorkers() {
  for (const w of [...holdWorkers]) {
    const i = workers.indexOf(w); if (i >= 0) workers.splice(i, 1);          // (no new request for it)
    const end = () => { if (w.busy > 0) { setTimeout(end, 1000); return; } w.terminate(); holdWorkers.splice(holdWorkers.indexOf(w), 1); };
    end();
  }
}
/** worker builds started ahead of loadTile (key "name|lite"): stream() prefetches the next wanted tiles */
const tilePrefetch = new Map();
/** UrbIS solids replaced by a scripted model (the Saint-Job church): not drawn, kept in the roof grid. */
const HIDE_BU_IDS = params.get("stjob") !== "0" ? [STJOB_BU_ID] : [];
/** ?colfix=0: the colliders as before the collisions audit (docs/collisions/README.md): no parked cars / furniture /
 *  poles for the car, the UrbIS footprints of the replaced solids + the hand-made Saint-Job steps and bridge parapets
 *  instead of the landmarks' own geometry, walk mode without collision. For A/B and the "before" runs. */
const COLFIX = params.get("colfix") !== "0";
/** heap (docs/HEAP.md): a full tile lets its build result go once built and its static meshes' CPU copies once uploaded
 *  (?tiledrop=old: kept, as before); a far tile its meshes' (?litedrop=old); ?heapdrop=old: every drop off */
const TILE_DROP = heapOn("tiledrop"), LITE_DROP = heapOn("litedrop");
/** Park ponds whose bed the tiles carve (viewer/water/pondBed.js; the Wolvendael pond with ?wolvendael=1). */
const PONDS = [];
/** Tiles that have surfaces.json draw the measured UrbIS street surfaces (viewer/surfaces.js), the default since
 *  2026-11-05; ?roads=engine: the road engine's own guessed carriageways, sidewalks and kerbs, as before. */
const ROAD_SURFACES = params.get("roads") !== "engine";
// claude/roads (class R, rule 38, docs/ROADS_R.md): ?roads=old = the road graph / street edges as before (lane offsets point by
// point round parked cars, the OSM band on private land, plants on the carriageway, no restricted-access check)
const ROADS_R = params.get("roads") !== "old";
/** Square des Heros as a hero place (viewer/heros/, docs/landmarks/HEROS.md); ?heros=old: the city as before (the
 *  square drawn as one raised setts plaza, no memorial). */
const HEROS = params.get("heros") !== "old";
/** what the tile worker needs from the hero place (filled by addHeros from models/heros/heros.json + site.json before
 *  the first tile): the terrain carves under its steps, the park's path ways the land cover leaves out */
const HEROS_TILE = { carves: [], paths: [] };
const PAINT_PARAM = ["v1", "v2"].includes(params.get("paint")) ? params.get("paint") : undefined;
/** the Cortenbosch / Lycée Français detail pass (docs/CORTENBOSCH.md): the lane's real surfaces, its beech hedges, the
 *  houses' and the school's looks, the school's yards and courts, its front (fence, gate, flags, lettering);
 *  ?cortenbosch=old: the neighbourhood as before */
const CORTENBOSCH = params.get("cortenbosch") !== "old";
/** (TODO 4b, rule embassy-flags) the cloth flags in front of the embassies that really fly one (data/places/embassy_flags.json) */
const EMBASSYFLAGS = params.get("embassyflags") !== "0";
/** a hard ground's own switch (data/overrides.json grounds[].switch "?key=old") is on */
const groundOn = (g) => { const k = /^\?(\w+)=old$/.exec(g?.switch ?? "")?.[1]; return !k || (k === "cortenbosch" ? CORTENBOSCH : params.get(k) !== "old"); };
/** (claude/carrefour2, rule curated-shed-look) no LiDAR "tree" under a curated canopy: a hard ground's chmClear rings drop
 *  the urbis-chm peaks the canopy and its planters made (the Carrefour Market Rue Gatti de Gamond: 3-3.6 m "trees" whose
 *  crowns stood through the canopy); the full tile and its far impostors both call it (no pop at the swap) */
async function groundTreesClear(trees) {
  if (!trees?.length) return trees;
  const rings = ((await loadOverrides(DATA)).grounds || []).filter(groundOn).flatMap((g) => g.chmClear || []);
  return rings.length ? trees.filter((t) => t.source !== "urbis-chm" || !rings.some((r) => inRingCC(r, t.x, t.z))) : trees;
}
/** round 2 (docs/CORTENBOSCH2.md): the 1990s house type on the lane, the curtain wall on the Lycée's block D, the school's
 *  other blocks, the lane's herringbone pavers and painted name, the railing / gate as colliders; ?cortenbosch2=old: round 1 */
const CORTENBOSCH2 = CORTENBOSCH && params.get("cortenbosch2") !== "old";
/** CPU data for a tile: from the worker, or on the main thread (?worker=0, or if the worker fails). */
function tileData(entry, lite = false, viaBoot = false, viaHold = false, why = "load") {
  entry = { ...entry, hide: [...new Set(HIDE_BU_IDS)].sort(), ponds: PONDS,   // (sorted: the landmarks push in any order now, and ?tilecache=1 keys on it)
    surface: ROAD_SURFACES, pits: params.get("pits") !== "0",   // ?pits=0: no tree pits (A/B)
    heros: HEROS ? HEROS_TILE : null,                                                                // Square des Heros: the park cut out of the UrbIS square surface, its steps' carves (viewer/heros/herosSurface.js)
    kit: cityKit.on && !lite, kitExclude: cityKit.exclude,                                           // the façade kit (viewer/facadeKit/), ?kit=0 off
    farLook: params.get("farlook") !== "old",                                                       // farcity: the far tiles' façades (viewer/farLook.js, docs/FARCITY.md), ?farlook=old = the flat-coloured solids
    groundFit: params.get("groundfit") !== "old",                                                  // façades' ground-floor line on the drawn ground (viewer/groundFit.js, docs/GROUND_FIT.md), ?groundfit=old = before
    cellar: params.get("cellar") !== "0",                                                           // cellar lights / a lower-ground floor in tall downhill plinths (viewer/facades.js CELLAR, docs/JOINS2.md), ?cellar=0 = plain blue stone
    sidewalkFill: params.get("sidewalkfill") !== "0",                                               // the sidewalk paving carried on to the façade where UrbIS stops short of it (viewer/surfaces.js, docs/JOINS2.md), ?sidewalkfill=0 = none
    sidewalkLevel: params.get("sidewalk") !== "old",                                                // sidewalks level with the kerb (<= 4 % cross-fall), the bank behind from their back edge (viewer/surfaces.js groundAt, viewer/heightmap.js clampUnder bank, docs/SIDEWALK.md), ?sidewalk=old = on the DTM (up the bank)
    roadCell: params.get("roadcell") === "1",                                                       // (claude/nodefix, OPT-IN, rule road-profile-follows-ground) the street height field on a 3 m grid (viewer/surfaces.js CELL_FINE): Rue du Repos humps 14 -> 9 cm, saw-tooth 329 -> 228 places, but ground tilt groups 610 -> 1070, +1/3 road triangles: not default until those are settled
    sawtooth: params.get("sawtooth") !== "old",                                                     // street height field corners solved together (viewer/surfaces.js jointFit, rule no-sawtooth-surfaces), ?sawtooth=old = each corner its own plane (a 6-8 m saw-tooth along sloping sidewalks)
    surfH: params.get("surfh") !== "old",                                                           // street heights fitted within 0.6 m of their own ground (viewer/surfaces.js fitCorner, docs/JOINS2.md), ?surfh=old = unclamped (path spikes)
    groundWeld: params.get("groundweld") !== "old",                                                 // the terrain beside a street / path banks on its NEAREST edge (viewer/heightmap.js weld, docs/JOINS2.md), ?groundweld=old = the highest edge within reach (saw-tooth over climbing paths)
    clampTop: params.get("clamptop") !== "old",                                                     // fix3: stacked surfaces hold the terrain under the TOP one (viewer/heightmap.js clampUnder, docs/FIX3.md), ?clamptop=old = under the lowest (joins2: the top one floated)
    groundSdf: params.get("groundsdf") !== "old",                                                   // land-cover edges as distance fields (viewer/landcover.js coverSDF, docs/JOINS2.md), ?groundsdf=old = the 1 m coverage mask
    storeys: params.get("storeys") !== "old", styles: params.get("styles") !== "old",              // styles: building types (viewer/buildingTypes.js, docs/STYLES.md), ?styles=old = one generic façade
                                                          // the façade kit's storeys fitted to each face's height (docs/STOREYS.md), ?storeys=old = the fixed 3.4 / 3.0 m storeys
    roofs: cityRoofs.on && !lite,                                                                    // the roof tops (viewer/roofs/, docs/assets/ROOFS.md), ?roofs=old = before
    carrefour: params.get("carrefour") !== "old",                                                  // claude/carrefour: the Carrefour Market's retail-box look (buildingLooks set "carrefour"), ?carrefour=old = the generated block
    places2: params.get("places2") !== "old",                                                      // claude/places2: Le Pigeon Noir's ochre-mustard render + its white neighbour (buildingLooks set "places2"), ?places2=old = the generated look
    montjoie: params.get("montjoie") !== "old",                                                    // claude/reality1: Institut Montjoie's red-brick neo-Gothic look (buildingLooks set "montjoie") + its asphalt yards (grounds, switch ?montjoie=old), ?montjoie=old = the generated block on a lawn
    bldclass: params.get("bldclass") !== "old",                                                    // claude/reality1 (rule bldclass-evidence): building types from open-data evidence (dates, institutions, steep roofs: data/bldclass), ?bldclass=old = the form-only draw (balcony blocks under steep roofs)
    cortenbosch: CORTENBOSCH, cortenbosch2: CORTENBOSCH2, vivier: VIVIER, footbridge: params.get("footbridge") !== "old",                                                                        // the Cortenbosch pass's street surfaces / looks (data/overrides.json), ?cortenbosch=old = none
    roadBend: params.get("roadbend") !== "old",                                                    // curvedroads: the engine strips trimmed at bends tighter than the road is wide (viewer/streets/roadBends.js, docs/roads/BENDS.md), ?roadbend=old = folded as built
    roadLines: params.get("roadlines") !== "old",                                                  // markings (census F, rule 33): the lane strips + their lines on the measured carriageway, clipped off sidewalks (viewer/streets/lineFit.js), ?roadlines=old = as the median width fit put them
    streetInv: params.get("streetinv") !== "old",                                                  // claude/street1 (rule street-invariants): no line rather than a wrong line (edge lines only as offsets of measured kerbs, none at confidence X, unmeasured roads unpainted at any length: viewer/streets/lineFit.js), ?streetinv=old = as before
    streetModel: params.get("streetmodel") !== "old",                                              // claude/street2 (rule street-model): the street model v0 (viewer/street/model.js) and the lines along the roads drawn from it (edge lines as offsets of measured kerbs, lane / centre lines only from M / D lanes, none in junctions or on O / G / X: viewer/street/markings.js), ?streetmodel=old = the step-1 lines on the fitted engine strips
    streetLanes: params.get("streetlanes") !== "old",                                              // claude/street4 (rule street-lanes): the traffic lanes / turns from the street model (viewer/street/lanes.js), ?streetlanes=old = the fitted engine lanes
    bikeMark: params.get("bikemark") !== "old",                                                    // markings: the Brussels bicycle / chevron glyphs as analytic shapes (viewer/streets/bikeGlyph.js), ?bikemark=old = the bar symbol (decagon wheels)
    xmasFix: params.get("xmasfix") !== "old",                                                       // (claude/xmasfix, rule vote-whole-surface) a street surface the tile grid cuts votes as one (data/roads/streetVote.json bySurface), ?xmasfix=old = each piece alone
    surfVote: params.get("surfvote") !== "old",                                                    // the street-surface name vote with repaired / normalised names (viewer/streetNames.js, docs/SURFVOTE.md), ?surfvote=old = the raw names (never matched: asphalt)
    fuelClear: cityFuel.on ? cityFuel.clear : null,                                                 // no LiDAR "tree" on a petrol canopy (viewer/fuel/cityFuel.js)
    streetlife: cityStreetLife.on && !lite,                                                          // the street life's shopfronts (viewer/streetlife/), ?streetlife=0 off
    peds: PEDS && !lite,                                                                             // claude/peds2: the walk graph (viewer/pedestrians/walkGraph.js), ?peds=0 none
    grass: cityGrass.on && !lite,                                                                    // ?grass=1: the grass types raster, built in the worker
    rail: TRAINS, bridges2: BRIDGES2, railFix: params.get("railcar") !== "0", railT: RAIL_T, driveLegacy: params.get("drivecol") === "legacy", driveKeepHidden: !COLFIX, padRoads: params.get("padroads") !== "0",
    // road fix round 2 (docs/collisions/ROAD_FIX2.md): ?roughlanes=0 rough junctions left up, ?abutments=0 OSM deck ends on the bare DTM, ?underpasslevel=0 the street riding the underpass banks
    roughLanes: params.get("roughlanes") !== "0", edgeLift: params.get("edgelift") !== "old", deckAbutments: params.get("abutments") !== "0", bridgePlan: params.get("bridgeplan") !== "old", bridgeProf: params.get("bridgeprof") !== "old", deckWidth: params.get("deckwidth") !== "old", bridgeLook: params.get("bridgelook") !== "old", wallFix: params.get("wallfix") !== "old", feetFix: params.get("feet") !== "old", wallEmpty: params.get("wallempty") !== "old", roofFlat: params.get("roofflat") !== "old", looks: params.get("looks") !== "old", parkWidth: params.get("parkclear") !== "old", trafpark: params.get("trafpark") !== "old", movGround: params.get("movground") !== "old", recentre: params.get("recentre") === "1", platformEdge: params.get("platformedge") !== "old", underpassLevel: params.get("underpasslevel") !== "0", tunnels: TUNNELS, underpass: UNDERPASS,         // ?drivecol=legacy: the drive colliders before the audit; ?colfix=0: as before the collision audit
    paint: PAINT_PARAM,                                                                              // ?paint=v1: the road engine's own markings (A/B)
    colBand: params.get("colband") !== "old",                                                       // boot3: the drive colliders' wall samples only where they can be in the car band (colliders.js buildingBlocks; same colliders), ?colband=old = every sample
    deckLanes: params.get("decklanes") !== "old",                                                    // claude/drivecheck round 2: the traffic lanes over a hero road deck held clear of its parapets (rail/roadDeck.js squeezeDeckLanes), ?decklanes=old = as before
    drive4: params.get("drive4") !== "old",                                                         // claude/drive4 (rule bollards-bound-lanes): the traffic lanes / turns keep clear of the surveyed bollards on the carriageway (viewer/street/lanes.js, traffic/trafficGraph.js), ?drive4=old = through them as before
    drive5: params.get("drive5") !== "old",                                                         // claude/drive5 (rules centre-line-drawn / -corridor, car-ways-open): the OSM centre lines out of the buildings (viewer/streets/corridorSnap.js)
    pathTrees: params.get("pathtrees") !== "old",                                                    // claude/moto (rule 27): no LiDAR trunk on a traffic lane / junction turn off the carriageway either (roadTrees.js pathCorridor), ?pathtrees=old = as before
    roadTrees: params.get("roadtrees") !== "old",                                                    // claude/drivecheck round 2 (rule 27): no LiDAR trunk on the DRAWN carriageway (viewer/streets/roadTrees.js: also where no surface is measured), ?roadtrees=old = as before
    deckRail: params.get("deckrail") !== "old",                                                     // claude/deckrail (rule 17): no deck parapet / railing (nor its collider) where the street, another deck or a tram track goes on at the deck's level (bridgeDecks.js markRailCuts), ?deckrail=old = as before
    balcony: params.get("balcony") !== "old",                                                       // claude/balcony (rule 27): the blocks' balconies closed at the sides (facadeGeom.js balcony), ?balcony=old = slab + front parapet only (open ends)
    smallfix2: params.get("smallfix2") !== "old",                                                   // claude/smallfix2 (rule coplanar-gap-over-overlap): the roof clean-up measures the gap over the overlap (Av. Maxime Van Praag 1); ?smallfix2=old = at the corners
    xmas3: params.get("xmas3") !== "old",                                                           // claude/xmas3 (rule rib-shoulders-reach-roof): the ridge / hip ribs' shoulders reach into their roof faces; ?xmas3=old = the fixed section (floating over slopes > 21 deg)
    leafz: params.get("leafz") !== "old",                                                         // claude/leafz (rules strip-merge-whole-span, one-parapet-per-edge, one-buttress-per-spot): the last facade z-fights (Alsemberg 1033A, Gabrielle 48, Van Hamme 56); ?leafz=old = as before
    collide3: params.get("collide3") !== "old",                                                     // claude/collide3 (rule stairs-climbable): the door steps reach the pavement (kit: up to 5 more, maison de maître: up to 3 more; no first riser over 0.25 m) and are walker colliders; ?collide3=old = as before
    zfight: params.get("zfight") !== "old",                                                       // claude/zfight (rule 34): overlapping coplanar UrbIS triangles cut, the steps' buried soffits left out (facadeGeom.js, viewer/coplanarClean.js), the ivy off the shopfronts; ?zfight=old = as before (z-fighting roofs / walls)
    garageEv: params.get("garageev") !== "old",                                                     // claude/facades5 (rule garage-needs-drive): a garage door only with a car way in front (data/bldclass drive), ?garageev=old = every bel-etage + 45 % of the villas by a coin
    stripFit: params.get("stripfit") !== "old",                                                     // claude/facades5 (rule strip-square-to-edge): each cornice / band / eaves strip square to its own edge so collinear pieces merge (facadeGeom.js emitStrips), ?stripfit=old = the face's mean normal (overlapping cornice pieces z-fighting)
    colFeet: params.get("colfeet") !== "old",                                                       // claude/collisions (rule 25): the walls' feet sunk onto the drawn ground BEFORE the building colliders are traced from them (tileData.js), ?colfeet=old = after (colliders from the floating solids)
    gatesOld: params.get("gates") === "old",                                                        // claude/gates (rule house-front-garden-closed): the garden data before the front-gates job (data/gardens/old: the retaining walls' gates / steps read it too), docs/GATES.md
    frontgardenOld: params.get("frontgarden") === "old",                                           // claude/reality1 (rule frontgarden-by-context): the garden data before the boundary followed the house family (data/gardens/fgold)
    roadsR: ROADS_R,                                                                                 // claude/roads (rule 38): smooth lane offsets, the band only off measured streets, restricted service roads out of the traffic (docs/ROADS_R.md), ?roads=old = before
    tramFit: params.get("tramfit") !== "old",                                                       // claude/tramfit (rule 32): the tram tracks fitted to the measured street (data/tramfit, viewer/track.js tramTracks), ?tramfit=old = the OSM ways as they are (rails under the kerb / on the sidewalk)
    cache: params.get("tilecache") !== "0",
    spawn2Old: SPAWN2_OLD,                                                                           // claude/spawn2 (rule tile-cache-pair): ?spawn2=old = the cache's meta and blob evicted / bumped apart (half entries left in place); not in the cache key
    packOld: params.get("tilepack") === "old",                                                       // claude/tilespeed (rule tile-cache-roundtrip): ?tilepack=old = the cache blob layout before (6 of 9 police ring tiles never read back)
    cacheStore: params.get("tilecache") === "idb" ? "idb" : "capi" };                               // perfgame round 4: the Cache API store (viewer/tileCache.js), ?tilecache=idb = IndexedDB as before                                                        // built tiles kept in IndexedDB (viewer/tileCache.js); boot2: ON by default (return visits: cover 30-31 s -> 20-25 s, docs/BOOT.md), ?tilecache=0 off
  const key = `${entry.name}|${lite ? 1 : 0}`;
  const pre = tilePrefetch.get(key);
  if (pre) { tilePrefetch.delete(key); const f = inFlight.get(key); if (f?.p === pre) f.taken = true; pumpBoot(); return pre; }
  // (claude/tilespeed, rule tile-request-once) a build of this tile already running that nobody has taken (a prefetch
  // stream() dropped, a boot / hold prefetch): this request takes it instead of a second build beside it
  const fl = TILE_ONCE ? inFlight.get(key) : null;
  if (fl && !fl.taken) { if (why !== "prefetch") fl.taken = true; traceMark(`request ${key} joined the running build`); return fl.p; }
  const local = () => import("./tileData.js").then((m) => { m.setBuiltTiles(BUILT_TILES); return (lite ? m.buildLiteData : m.buildTileData)(entry, DATA.href); });
  if (!workers.length) return local();
  const w = lite && liteWorker ? liteWorker : viaBoot && bootWorker ? bootWorker : viaHold && holdWorkers.length ? holdWorkers.reduce((a, b) => (b.busy < a.busy ? b : a)) : workers.reduce((a, b) => (b.busy < a.busy ? b : a));   // (boot3: the boot worker; perfgame: the hold workers, the start tile's worker left alone)
  const p = new Promise((resolve, reject) => {
    const id = ++reqId;
    w.busy++;
    const trace = traceReq(entry.name, lite, w, lite ? "far" : viaBoot ? "boot" : viaHold ? "holdpre" : why);
    const watch = TILE_WATCHDOG_S > 0 ? setTimeout(() => { if (pendingReq.has(id)) bootProblem(`tile ${entry.name}${lite ? " (far)" : ""}: no answer from the tile worker in ${TILE_WATCHDOG_S} s (try ?tilecache=0; the worker's own console may say more)`); }, TILE_WATCHDOG_S * 1000) : null;
    pendingReq.set(id, { resolve, reject, w, name: entry.name, watch, trace, retry: () => { clearTimeout(watch); local().then(resolve, reject); } });
    w.postMessage({ id, entry, base: DATA.href, lite, tiles: BUILT_TILES });
  });
  const rec = { p, taken: why !== "prefetch" };
  inFlight.set(key, rec);
  const out = () => { if (inFlight.get(key) === rec) inFlight.delete(key); };
  p.then(out, out);
  return p;
}
/** (claude/tilespeed, rule tile-request-once; ?tileonce=old: as before) the worker requests running, by "name|lite":
 *  { p, taken } (taken: a loadTile has it; else a prefetch nobody has asked for yet) */
const inFlight = new Map();
const TILE_ONCE = params.get("tileonce") !== "old";
/** (tile-request-once) a full tile that is loaded or loading (set in main(): the world's tiles + the stream's pending) */
let tileTaken = () => false;
/** start the worker builds of these manifest tiles now (their loadTile takes the result) */
function prefetchTiles(entries, lite = false, viaBoot = false, viaHold = false) {
  for (const e of entries) {
    const key = `${e.name}|${lite ? 1 : 0}`;
    if (tilePrefetch.has(key)) continue;
    if (TILE_ONCE && (inFlight.has(key) || (!lite && tileTaken(e.name)))) continue;   // (tile-request-once: building, loaded or loading already)
    const p = tileData(e, lite, viaBoot, viaHold, "prefetch");
    if (!lite) prefetchLayers(e);                // (claude/spawn2, rule spawn-layers-early) its other files now, beside the worker build
    p.catch(() => tilePrefetch.delete(key));
    tilePrefetch.set(key, p);
  }
}

/** BOOT PREFETCH (perf audit step 10): the tiles the boot and the first streaming steps load, in the order they load
 *  them (the start tile, the ring nearest first, the far tiles the boot shows under the cover), handed to the worker as
 *  soon as the hide list is complete, so it never idles (it waited ~8 s for the warm-up before). At most BOOT_AHEAD
 *  full tiles are asked for and not yet taken (each ~37 MB of arrays until it is); stream() keeps the list to what it
 *  still wants (a teleport drops the rest). ?bootprefetch=0: off. */
const BOOT_AHEAD = 2;
let bootRing = null;
function bootPrefetch(manifest, entry) {
  if (!workers.length || params.get("bootprefetch") === "0") return;
  const ring = Math.max(0, Math.min(2, +(params.get("ring") ?? 1))), far = Math.max(ring, Math.min(6, +(params.get("far") ?? 3)));
  const T = entry.bounds.x[1] - entry.bounds.x[0];
  const c = (t) => [(t.bounds.x[0] + t.bounds.x[1]) / 2, (t.bounds.z[0] + t.bounds.z[1]) / 2], [hx, hz] = c(entry);
  const dist = (t) => { const [x, z] = c(t); return Math.max(Math.abs(x - hx), Math.abs(z - hz)) / T; };
  const built = manifest.tiles.filter((t) => t.status !== "missing");
  // as the boot and stream() take them: the start tile, its ring as far tiles (under the cover), then the ring in full
  // (?bootlite=0: one full ring tile and the two nearest far tiles under the cover, as before)
  const full = built.filter((t) => dist(t) <= ring + 0.01 && (!QUICK || QUICK.wants(t))).sort((a, b) => dist(a) - dist(b));   // (?quick=1: the radius's tiles only)
  if (GAME_RING_FULL) bootRing = full.map((e) => [e, false]);       // (perf8: the ring in full only, no far versions)
  else if (params.get("bootlite") !== "0" && far > ring) bootRing = [[full[0], false], ...full.slice(1).map((e) => [e, true]), ...full.slice(1).map((e) => [e, false])];
  else {
    const lite = far > ring ? built.filter((t) => dist(t) <= far + 0.01 && dist(t) > ring + 0.01).sort((a, b) => dist(a) - dist(b)).slice(0, 2) : [];
    bootRing = [...full.slice(0, 2).map((e) => [e, false]), ...lite.map((e) => [e, true]), ...full.slice(2).map((e) => [e, false])];
  }
  pumpBoot();
  // perfgame round 2 (?gamefast=old): when the play loader will hold after the cover (a game, or the free-roam boot
  // hold), the full tiles round the spawn that it will wait for are built NOW, in two more workers, beside the start
  // tile (they waited for the cover, then for the single streaming worker one after another: 3-15 s each)
  if (FAST_START) {
    const [sx, sz] = SPAWN ?? c(entry);
    const gap = (t) => Math.max(t.bounds.x[0] - sx, 0, sx - t.bounds.x[1], t.bounds.z[0] - sz, 0, sz - t.bounds.z[1]);
    // (round 3: the whole ring when the loader will wait for it after a boot, ?settlering=old: the near ones; two per
    // hold worker, never on the start tile's worker: four builds landing together on one worker all finished late)
    const ringAll = params.get("settlering") !== "old" && params.get("settlejobs") !== "loads";
    const near = full.filter((t) => t !== entry && (ringAll || gap(t) <= 300)).sort((a, b) => gap(a) - gap(b)).slice(0, 4);
    if (near.length) { openHoldWorkers(2); prefetchTiles(near, false, false, true); }
  }
}
// ONE build at a time per worker: a worker runs every request it holds at once (its handler awaits fetches), so four
// tiles sent together all finished late (the start tile took 11.7 s instead of 3 s, measured): the next goes when one
// is done. Full and far tiles are two chains (two workers: liteWorker above)
// (boot3: chain 2 = the boot worker's full tiles, in parallel with chain 0)
const bootBusy = [false, false, false];
function pumpBoot() {
  if (!bootRing) return;
  for (const chain of [0, 1, 2]) {
    const lite = chain === 1;
    if (chain === 2 && (!bootWorker || !bootWorkerOpen)) continue;
    if (bootBusy[chain] || (lite && !liteWorker && bootBusy[0])) continue;
    const i = bootRing.findIndex((x) => x[1] === lite);
    if (i < 0) continue;
    if (!lite) { let held = 0; for (const k of tilePrefetch.keys()) if (k.endsWith("|0")) held++; if (held >= BOOT_AHEAD) continue; }   // taken by loadTile -> tileData -> pumpBoot()
    const [e] = bootRing.splice(i, 1)[0];
    prefetchTiles([e], lite, chain === 2);
    const p = tilePrefetch.get(`${e.name}|${lite ? 1 : 0}`);
    if (!p) continue;
    bootBusy[chain] = true;
    p.catch(() => {}).finally(() => { bootBusy[chain] = false; pumpBoot(); });
  }
  if (!bootRing.length) bootRing = null;
}

/** Far level of detail of a tile (tileData.js buildLiteData): orthophoto-draped 4 m terrain and
 *  flat-coloured UrbIS solids. 2 draw calls, no shadows, no per-frame work. */
const texLoader = new THREE.TextureLoader();
async function loadLiteTile(entry, group, { probe = false } = {}) {   // (probe: the cars' reflection probe's copy, viewer/carProbe.js: no trees, no main-view compile)
  const TL = traceLite(entry.name + (probe ? " (probe)" : ""));     // (claude/spawn2: __tileTrace.lite)
  const d = await tileData(entry, true);
  TL.mark("data");
  const g = new THREE.Group();
  g.name = `${entry.name}-lite`;
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.BufferAttribute(d.terrain.pos, 3));
  tg.setAttribute("normal", new THREE.BufferAttribute(d.terrain.nrm, 3));
  tg.setAttribute("uv", new THREE.BufferAttribute(d.terrain.uv, 2));
  tg.setIndex(new THREE.BufferAttribute(d.terrain.idx, 1));
  const tm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, color: 0x5d6e45 });
  const textures = [];
  if (entry.files.ortho) {
    const tex = await texLoader.loadAsync(new URL(entry.files.ortho, DATA).href).catch(() => null);
    if (tex) { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tm.map = tex; tm.color.set(0xffffff); textures.push(tex); treeKit()?.noteGround(tex.image); }
    // (claude/autumncrowns, rule autumn-crowns) the photo's canopy turns with the city's crowns (crownLook.js orthoAutumn)
    if (tex && CROWNS_POOL) tm.colorNode = orthoAutumnColor();
    TL.mark("ortho");
  }
  g.add(new THREE.Mesh(tg, tm));
  const bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.BufferAttribute(d.buildings.position, 3));
  bg.setAttribute("normal", new THREE.BufferAttribute(d.buildings.normal, 3));
  if (d.buildings.aFA) {
    // farcity (docs/FARCITY.md): the type's window grid, wall colour, plinth, base AO, roof courses (viewer/farLook.js)
    bg.setAttribute("aFA", new THREE.BufferAttribute(d.buildings.aFA, 4));
    bg.setAttribute("aFB", new THREE.BufferAttribute(d.buildings.aFB, 4));
    const bm = new THREE.Mesh(bg, farBuildingMaterial());
    bm.name = "far-buildings";
    g.add(bm);
  } else {
    bg.setAttribute("color", new THREE.BufferAttribute(d.buildings.color, 3));
    g.add(new THREE.Mesh(bg, sharedMat("lite-buildings", () => new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 }))));
  }
  // its trees, as the full tile's impostors (the same placements and variants: no change when it swaps), so a
  // tile no longer brings a whole forest with it at ~500 m (smooth LOD; none with ?impostors=0)
  let trees = null;
  if (SMOOTH && entry.files.features && !probe) {
    const f = await getJSON(entry.files.features).catch(() => null);
    TL.mark("features");
    const b = { x0: entry.bounds.x[0], x1: entry.bounds.x[1], z0: entry.bounds.z[0], z1: entry.bounds.z[1] };
    if (f?.trees) f.trees = await groundTreesClear(villaTreesClear(cityFuel.treesClear(f.trees)));   // as the full tile (viewer/fuel/cityFuel.js; the villa's built rings)
    const ys = new Map((f?.trees || []).map((t) => [`${t.x},${t.z}`, t.y]));
    trees = f?.trees?.length && ys.values().next().value != null
      ? buildFarTreeField(f.trees, (x, z) => ys.get(`${x},${z}`), (x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) : null;
    if (trees) { g.add(trees.mesh); updaters.push(trees.update); }
    TL.mark("trees");
  }
  if (!probe) await preCompile(g, TILE_FADE);       // its shaders (and its fading copies') before its first frame
  TL.mark("compiled");   // (claude/spawn2: under the play loader the far tiles' data + photo + trees take ~0.5-2 s, this await the rest: the hold's compile queue)   // (claude/spawn2: under the play loader the far tiles' data + photo + trees take ~0.5 s, this await the rest: the hold's compile queue)
  if (group) group.add(g);
  // heap (docs/HEAP.md, ?litedrop=old): its terrain and solids are read by nothing on the CPU once uploaded
  if (LITE_DROP) { dropAfterUpload(g, { tag: "far", filter: (o) => o.name !== "far-trees" && o !== trees?.mesh }); }
  return {
    name: entry.name,
    group: g,
    dispose: () => {
      if (trees) { const i = updaters.indexOf(trees.update); if (i >= 0) updaters.splice(i, 1); trees.dispose?.(); }
      g.traverse((o) => { o.geometry?.dispose(); if (o.material) dropMat(o.material); });
      for (const t of textures) t.dispose();
      g.removeFromParent();
    },
  };
}

// ---------------------------------------------------------------- a tile's other files, early (claude/spawn2)
// (rule spawn-layers-early, docs/perf/SPAWN2_2026-12-03.md; ?spawn2=old: started when loadTile starts, as before)
// loadTile waits for a tile's other files (the street life's worker layout, gardens, plants, stops, furniture, street
// kit, fuel, two-wheelers, ivy, the street-life doc, the orthophoto) only once the tile worker has answered and the
// loadTile has started; under the boot cover / the play loader the ring's answers wait (parked) for the main thread,
// and THEN each layer's fetch, its JSON parse and the street-life worker's queue (one tile after the other, the spawn's
// last tile behind all others) started: 0.3-5 s of waits per tile, street life 4.6-8.9 s. Now a full tile prefetched
// while the cover / the loader is up (the boot ring, the hold's ring) starts them at its worker request; loadTile takes
// them. The same files and the same work, only sooner; after the boot (no cover, no loader) nothing changes.
const LAYERS_EARLY = !SPAWN2_OLD;
const LAYERS_TTL = 120000;                       // (a prefetched tile the stream never loads: its files dropped)
const layerPre = new Map();                     // name -> { at, L }
let coverDone = false;
afterCover().then(() => { coverDone = true; });
/** start one full tile's other files: { streetLife (true: its worker layout posted), fuel, stops, furn, sk, tw, slDoc, gardens, ivy, plants, ortho } */
function tileLayers(entry) {
  const F = entry.files;
  if (VILLA_GARDEN_V3) cityGardens.extraHedges = { H9: VILLA_HEDGE_RUNS };   // (as loadTile sets it before the gardens' fetch)
  return {
    at: performance.now(),
    streetLife: cityStreetLife.prefetch(entry.name),
    fuel: cityFuel.fetchTile(entry.name), stops: cityStops.fetchTile(entry.name), furn: cityFurniture.fetchTile(entry.name),
    sk: cityStreetKit.fetchTile(entry.name), tw: cityTwoWheelers.fetchTile(entry.name),
    slDoc: LAMP_EXTRAS || KERB_BARRIERS ? fetch(new URL(`../streetlife/${entry.name}.json`, DATA)).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null),
    gardens: cityGardens.fetchTile(entry.name), ivy: cityIvy.fetchTile(entry.name), plants: cityPlants.fetchTile(entry.name),
    ortho: F.ortho ? texLoader.loadAsync(new URL(F.ortho, DATA).href).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }).catch(() => null) : null,
  };
}
/** (prefetchTiles) a full tile's worker request while the boot cover / the play loader is up: its other files too */
function prefetchLayers(entry) {
  if (!LAYERS_EARLY || layerPre.has(entry.name) || (coverDone && !playLoader.active)) return;
  const t = performance.now();
  for (const [k, v] of layerPre) if (t - v.at > LAYERS_TTL) { layerPre.delete(k); v.L.ortho?.then((x) => x?.dispose()); }
  layerPre.set(entry.name, { at: t, L: tileLayers(entry) });
  traceMark(`layers ${entry.name} early`);
}
/** loadTile: the files started early for this tile (taken once), or null */
function takeLayers(entry) {
  const p = layerPre.get(entry.name);
  if (!p) return null;
  layerPre.delete(entry.name);
  if (performance.now() - p.at > LAYERS_TTL) { p.L.ortho?.then((x) => x?.dispose()); return null; }
  return p.L;
}

/** Load and build one tile into the shared layer groups. Returns what the viewer needs from it. */
async function loadTile(entry, { layers, contourOn, verbose, why = "stream" }) {
  const F = entry.files;
  const [x0, x1] = entry.bounds.x, [z0, z1] = entry.bounds.z;
  const bounds = { x0, x1, z0, z1 };
  const say = verbose ? log : () => {};
  // per-tile groups inside the shared layers, so the tile can be unloaded
  const own = {};
  for (const k of Object.keys(layers)) { own[k] = new THREE.Group(); own[k].name = `${entry.name}-${k}`; layers[k].add(own[k]); }
  // a streamed tile is built over several frames: hidden until it is whole, then faded in (smooth LOD)
  // perfgame round 7 (?holdfast=old): a tile landing while the play loader covers the screen does not fade in (nobody
  // sees it) and does not wait for its compiles: its own materials build in the hidden frames (async pipelines), its
  // fading copies (needed only when it leaves) and shadow pass compile in the background afterwards
  const holdFast = HOLD_FAST && playLoader.active && !verbose;
  const fadeIn = TILE_FADE && !verbose && !holdFast;
  const TR = traceLoad(entry.name, verbose ? "boot" : holdFast ? why : `${why} (no hold)`);   // (claude/tilespeed: window.__tileTimeline)
  if (fadeIn) for (const g of Object.values(own)) g.visible = false;
  const ups = [];
  const t0 = performance.now();
  // the street-life layer (viewer/streetlife/cityStreetLife.js) builds in its own worker meanwhile, into the features group
  // (claude/spawn2, rule spawn-layers-early) the files a prefetch started already (its worker request under the cover /
  // the loader), else started now (?spawn2=old: always now)
  const E = takeLayers(entry);
  if (E && TR.on) TR.rec.early = Math.round(t0 - E.at);
  const streetLifeP = TR.got("streetlife", cityStreetLife.tile(entry.name, own.features));
  const fuelP = TR.got("fuel", E ? E.fuel : cityFuel.fetchTile(entry.name));         // the petrol stations (viewer/fuel/cityFuel.js), ?fuel=old off
  const stopsP = TR.got("stops", E ? E.stops : cityStops.fetchTile(entry.name));       // the STIB stops and ad panels (viewer/stops/cityStops.js), ?stops=old off
  const furnP = TR.got("furniture", E ? E.furn : cityFurniture.fetchTile(entry.name));    // benches, bike hoops / boxes, bins, glass banks (viewer/furniture2/), ?furniture=old off
  const skP = TR.got("streetkit", E ? E.sk : cityStreetKit.fetchTile(entry.name));      // road signs, plate posts, Villo stations (viewer/streetkit/), ?streetkit=old off
  const twP = TR.got("twowheel", E ? E.tw : cityTwoWheelers.fetchTile(entry.name));    // (motorbike round 2: the shops the parked two-wheelers gather near)
  if (VILLA_GARDEN_V3) cityGardens.extraHedges = { H9: VILLA_HEDGE_RUNS };   // (villa3 job 5: the villa's hedges are the city's modules)
  // (claude/reality2, rule lamp-extras) the street life's shopfront faces: wall lanterns, baskets, green tram poles
  // (rule kerb-furniture) and its school faces: the hairpin barriers along their kerb
  const slDocP = E ? E.slDoc : LAMP_EXTRAS || KERB_BARRIERS ? fetch(new URL(`../streetlife/${entry.name}.json`, DATA)).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null);
  const faceOf = ({ face: f }) => ({ x: f.x, z: f.z, y: f.y, nx: f.nx, nz: f.nz, w: f.w, eaves: f.eaves });
  const frontsP = slDocP.then((d) => (d?.pois || []).filter((p) => p.face && !["atm", "school", "civic"].includes(p.kind)).map(faceOf));
  const schoolsP = slDocP.then((d) => (d?.pois || []).filter((p) => p.face && p.kind === "school").map(faceOf));
  const gardensP = TR.got("gardens", E ? E.gardens : cityGardens.fetchTile(entry.name));   // front-garden walls, railings, gates, hedges (viewer/gardens/), on by default, ?gardens=0 off
  const ivyP = TR.got("ivy", E ? E.ivy : cityIvy.fetchTile(entry.name));           // ivy on walls, climbers on railings (viewer/plants/cityIvy.js), ?ivy=0 off
  const plantsP = TR.got("plants", E ? E.plants : cityPlants.fetchTile(entry.name));     // shrubs, bed plants, beds, window boxes (viewer/plants/), on by default, ?plants=0 off
  // the orthophoto for the textured ground's far blend (docs/materials/GROUND.md), fetched alongside the tile data
  if (E?.ortho && !groundLook()) E.ortho.then((t) => t?.dispose());   // (no textured ground: no far blend, the early photo unused)
  const orthoP = E && groundLook() && F.ortho ? E.ortho : groundLook() && F.ortho ? texLoader.loadAsync(new URL(F.ortho, DATA).href).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }).catch(() => null) : null;
  if (TR.on) TR.got("slDoc", slDocP), TR.got("ortho", orthoP);
  let d = await tileData(entry);                    // (heap: let go at the end, docs/HEAP.md: only what the tile keeps stays)
  if (TR.on) TR.rec.got.data = Math.round(performance.now() - TR.rec.t0);
  const decks = d.bridgeDecks, footRefs = (d.footbridges || []).map((fb) => ({ id: `foot:${fb.id}` }));
  let busy = 0, longest = 0, mark = performance.now(), worst = "";
  const slices = [];
  const frame = (label = "") => { const dt = performance.now() - mark; busy += dt; if (dt > 4) slices.push(`${label} ${dt.toFixed(0)}`); if (dt > longest) { longest = dt; worst = label; }
    TR.step(label, dt);
    if (verbose || fader.hold || (holdFast && HOLD_SLICES && playLoader.active)) { mark = performance.now(); return Promise.resolve(); }   // under the boot cover (perf8: or the play loader, ?holdslices=old): no frame to keep smooth
    const tw = performance.now();
    return new Promise((r) => requestAnimationFrame(() => { mark = performance.now(); TR.wait("frame", mark - tw); r(); })); };   // spread GPU-side work over frames
  const { roads, feats } = d;
  // (falconstutter, ?slicesplit=old: one slice) the "tram" step also placed the stops, furniture, street kit, fuel, gardens and
  // plants: 25-90 ms in one frame for every streamed tile (measured while flying): a frame between them
  const split = (label) => (SPLIT_SLICES ? frame(label) : null);
  // (claude/perf5 round 2) a wait for one of the tile's other files inside a slice is not main-thread work: it is left out
  // of the slice (the falcon boot's "grass field" 1.4-3.6 s and "show" 3.6 s slices were the plants / street-life fetches)
  const waitFor = async (p, label = "?") => { const t = performance.now(); const v = await p; const w = performance.now() - t; mark += w; TR.wait(label, w); return v; };

  const hm = Heightmap.from(d.hdr, d.y, d.orig);
  addBridgeDecks(d.bridgeDecks, hm);
  const ni = d.netInfo;
  say(`tile ${entry.name} built ${tileWorker ? "in the worker" : "on the main thread"}: ${Object.entries(d.times).map(([k, v]) => `${k} ${v} ms`).join(", ")}`);
  say(`road engine: ${ni.roads} roads, ${ni.nodes} nodes, ${ni.errors} errors ${JSON.stringify(ni.byCode)}, ${ni.warnings} warnings/info`);
  if (d.road.atlas) say(`marking atlas: ${d.road.atlas.width}x${d.road.atlas.height} at ${(d.road.atlas.texel * 100).toFixed(1)} cm, ${d.road.atlas.stats.regions} junctions`);
  const ss = d.road.surfaceStats;      // ?roads=surface on a tile with surfaces.json (viewer/surfaces.js)
  if (ss) say(`road surfaces: MEASURED (UrbIS Land cover): ${ss.surfaces} polygons -> ${ss.baseTris} triangles, ${ss.kerbLength} m of kerb; engine markings clipped to them: ${ss.overlayTris} triangles; ${ss.mappedPieces} engine roads/pads on measured ground, ${ss.unmappedPieces} kept as built (${ss.keptEngineTris} + ${ss.keptSideTris} triangles); ${ss.ms} ms`);
  const R = roadMeshes(d.road);
  own.roads.add(...R.meshes);
  // the OSM road bridges' decks this tile carries (viewer/streets/bridgeDecks.js): drawn here, walked / driven via world.decks
  // (before the grass: a deck is a solid for it, no blades through the Carsoel deck's slab; citydefects 2026-11-16)
  const deckMeshes = (d.bridgeDecks || []).map(bridgeDeckMesh);
  // (claude/footbridge, rule footbridge-built; ?footbridge=old: none) the station footbridges this tile holds: drawn with
  // the decks' materials (one mesh, slot groups), in the roads group (the third person's BVH: real treads), walked via
  // world.decks, their stair walls / girder ends at the ground in the car's walls
  for (const fb of d.footbridges || []) {
    deckMeshes.push(Object.assign(bridgeDeckMesh(fb), { name: `footbridge ${fb.id}` }));
    addBridgeDecks([{ id: `foot:${fb.id}`, fn: footTop(fb) }], hm);
    const cols = footCols.has(fb.id) ? [] : footColliders(fb, (x, z) => hm.surface(x, z));     // (once: the car's static walls stay)
    footCols.add(fb.id);
    if (cols.length) { if (window.__driver) window.__driver.addStatic(cols); else (window.__pendingStatics ??= []).push(cols); }
  }
  if (deckMeshes.length) own.roads.add(...deckMeshes);
  await frame("roads");
  const terr = terrainMesh(d.terrain, contourOn, feats, bounds, d.cover, await waitFor(orthoP, "ortho"));
  own.terrain.add(terr);
  if (d.rail && railP) {       // ?trains=1: carved + built in the tile worker (viewer/rail/railData.js), wrapped here
    await frame("terrain mesh");
    const rail = await waitFor(railP, "rail");
    const rt = rail.m.railTileMeshes(d.rail);
    if (rt.group.children.length) own.features.add(rt.group);
    const st = rt.stats;
    await frame("railway");
    if (st.km || st.treesDropped) say(`railway (worker): ${st.km} km of track, ${st.sleepers} sleepers, ${st.masts} masts, ${st.platforms || 0} platforms, ${st.decks || 0} decks, ${st.tris} triangles; ${st.carved} terrain cells carved / filled, ${st.treesDropped} LiDAR trees dropped`);
  }
  // squares OSM leaves out (data/overrides.json); with measured surfaces the UrbIS squares replace them
  const plazas = ss ? { count: 0 } : buildPlazas(await loadOverrides(DATA), bounds, (x, z) => hm.ground(x, z));
  if (plazas.count) own.roads.add(plazas.group);
  // (cortenbosch) hard grounds OSM's recreation grounds drew as lawn: the Lycée Français's yards, track and courts
  // (data/overrides.json grounds, viewer/grounds.js: one mesh, one draw); each entry's own "switch" (?key=old) drops it
  // (?cortenbosch=old: the Lycée's, ?forecourts=old: the church forecourts of claude/snow2)
  // (claude/reality2, rule garage-has-drive) + the paved drive in front of every garage door the facade draws (data/gardens
  // drives: tools/gardens/build_gardens.py, the boundary cut there too); ?garagedrive=old: none
  // (a drive whose end meets the drawn sidewalk over a step > 0.3 m (a retaining wall, the gate's steps: H2, the DTM
  // shows no jump there, the drawn street does) is not drawn: no car gets in, no pavers draped down the steps)
  const driveFlat = (d) => { const r = d.ring, m0x = (r[0][0] + r[1][0]) / 2, m0z = (r[0][1] + r[1][1]) / 2, m1x = (r[2][0] + r[3][0]) / 2, m1z = (r[2][1] + r[3][1]) / 2, L = Math.hypot(m1x - m0x, m1z - m0z) || 1, nx = (m1x - m0x) / L, nz = (m1z - m0z) / L;
    return Math.abs(hm.surface(m1x + nx * 0.4, m1z + nz * 0.4) - hm.surface(m1x - nx * 0.8, m1z - nz * 0.8)) <= 0.3; };
  const garageDrives = params.get("garagedrive") === "old" ? [] : ((await waitFor(gardensP, "gardens"))?.drives || []).filter(driveFlat).map((d, i) => ({ id: `drive-${entry.name}-${i}`, surface: "pavers", courseDeg: 0, ring: d.ring, edge: 0.6, lift: 0.06 }));
  const grounds = buildGrounds([...((await loadOverrides(DATA)).grounds || []).filter(groundOn), ...garageDrives], bounds, (x, z) => hm.surface(x, z));
  if (grounds.mesh) { own.roads.add(grounds.mesh); say(`grounds: ${grounds.tris} triangles (data/overrides.json grounds)`); }
  R.textures.push(...terr.userData.textures);
  await frame("terrain");
  const B = facadeMeshes(null, null, null, null, d.buildings);
  say(`façades: ${B.stats.faces} wall faces, ${B.stats.party} party walls, ${B.stats.street} facing a street; details: ${B.stats.cornices} cornices, ${B.stats.buttresses} buttresses, ${B.stats.ridges} ridge/hip caps, ${B.stats.chimneys} chimneys, ${B.stats.eaves || 0} eaves, ${B.stats.shops} shopfronts (OSM shops)`);
  own.buildings.add(...B.meshes);
  // ?grass=1: our grass (viewer/grass/) reads this tile's terrain, street surfaces and buildings (docs/GRASS.md)
  let plantDoc = await waitFor(plantsP, "plants");
  if (cityGrass.on) { await cityGrass.addTile(entry, DATA, { terrain: terr, roads: [...R.meshes, ...deckMeshes], buildings: B.meshes, feats, bounds, cover: terr.userData.textures[0], types: d.grassTypes, extraSolids: [cityPlants.bedSolid(plantDoc, (x, z) => hm.surface(x, z)), grounds.mesh, villaGrassSolid(THREE, (x, z) => hm.surface(x, z), bounds)].filter(Boolean) }); await frame("grass field"); }   // (no grass in the plants' mulch beds)
  await frame("buildings");
  // rails 1.2 cm above the road; with ?roads=surface 2 cm above H (the engine's markings layer sits up to 1.8 cm above it)
  // ?roads=surface: lamps, parked cars, the walker, the trees and the bollards on the measured street (viewer/streetFit.js)
  const fit = d.road.surfaceData ? streetFit(d.road.surfaceData) : null;
  // a tree on measured ground stands on it (in its pit, viewer/surfaces.js), not on the terrain carved under it
  const treeGround = fit ? (x, z) => (fit.classAt(x, z) >= 0 ? hm.surface(x, z) + CARVE + fit.lift(x, z) : hm.surface(x, z)) : undefined;
  if (feats?.trees) feats.trees = await groundTreesClear(villaTreesClear(cityFuel.treesClear(feats.trees)));   // no LiDAR "tree" on a petrol canopy (viewer/fuel/cityFuel.js) nor in the villa's house / terrace / drive (viewer/villa/villaPlot.js)
  if (PARKFENCE && feats?.trees) feats.trees = await parkFence.treesClear(feats.trees);   // (parkfence) no trunk in a park entrance's opening
  const fo = featureObjects(feats, hm, bounds, d.road.surfaceStats ? 0.02 : 0.012, treeGround);
  own.features.add(fo);
  await frame("rails");
  fo.userData.addTrees();
  cityLeaves.addTile(entry.name, feats?.trees, bounds, treeGround ?? ((x, z) => hm.surface(x, z)));   // (claude/leaves) the crowns that drop leaves
  if (fo.userData.update) ups.push(fo.userData.update);
  await frame("trees");
  // ?roads=surface: lamps, parked cars, the walker and the bollards on the measured street (viewer/streetFit.js)
  const stopsDoc = await waitFor(stopsP, "stops"), furnDoc = await waitFor(furnP, "furniture"), skDoc = await waitFor(skP, "streetkit");
  // claude/tramfit: a STIB pole on a tram platform moves with the platform (viewer/streets/tramPlatforms.js: the
  // platforms beside their fitted tracks); ?tramfit=old: no platform moved, nothing to follow
  if (stopsDoc?.stops) { const n = platformFollow(stopsDoc.stops.map((s) => (s.pole?.platform ? s.pole : null)), feats); if (n) say(`tram platforms: ${n} stop pole(s) moved with their platform`); }
  // (claude/defects1, ?platpole=old: kept) a `platform` pole with no platform drawn under it is an ordinary pole (snapped below)
  if (PLAT_POLE && stopsDoc?.stops) { const n = platformUnflag(stopsDoc.stops, feats); if (n) say(`tram platforms: ${n} platform stop pole(s) with no platform drawn under them`); }
  const lamps = buildLamps(roads, (x, z) => hm.ground(x, z), bounds, { place: cityStreetKit.keepLampsClear(cityFurniture.keepLampsClear(cityStops.keepLampsClear(fit?.placeLamp, stopsDoc), furnDoc), skDoc), lift: fit?.lift });   // its heads join the city lamp-light pool (lampLightPool)
  own.features.add(lamps.group);
  ups.push(lamps.update);
  await frame("lamps");
  addLamps(entry.name, lamps.heads);                 // every lamp lights the street (viewer/lampLight.js)
  cityNight?.addTile(entry.name, lamps.heads, { windows: d.buildings?.walls?.nightWindows, bounds, ground: (x, z) => hm.surface(x, z) });   // ?night=1: its lamps + lit windows join the night pool (fading in); round 3: its ground light map
  await frame("lamp light map");
  // (the street-life layer draws the STIB stops from the Brussels Mobility data: not the OSM bus-stop poles too)
  // (and with the stops kit on, viewer/stops/ draws them: furniture.js keeps its placeholder poles for ?stops=old)
  // (with furniture kit 2 on, viewer/furniture2/ draws the benches and bike parkings: furniture.js keeps them for ?furniture=old)
  const dropKinds = new Set([...((cityStreetLife.on && cityStreetLife.layer) || cityStops.on ? ["bus_stop"] : []), ...(cityFurniture.on && cityFurniture.kit ? ["bench", "bicycle_parking"] : [])]);
  const furnFeats = dropKinds.size ? { ...feats, points: (feats.points || []).filter((p) => !dropKinds.has(p.kind)) } : feats;
  const onRoadDeck = (x, z) => { for (const e of bridgeDeckRefs.values()) if (e.fn(x, z) != null) return true; return false; };
  // where cars drive (viewer/streets/carriageway.js): no garden piece, signal post or tram pole stands there
  // (claude/roads, rule 38: on a measured street the OSM band counts only where a street is drawn: the drive raster's road pieces)
  const drawnRoad = drawnTest(hm.h, d.drive?.ground?.delta);
  const drivenAt = carriageway(roads, { classAt: fit?.classAt, onDeck: onRoadDeck, bandOnMeasured: !ROADS_R, drawn: drawnRoad });
  carriageRefs.set(entry.name, { test: drivenAt, bounds });   // (debug/furnitureAudit.js: window.__carriage)
  // (vivier 2026-11-17) what stands on a road deck stands on the deck, not on the cut terrain under it (the street lamps,
  // signals, the data layers' signs / benches, the parked cars on the Chaussee de Waterloo bridge at Vivier d'Oie: the
  // terrain under a plan deck is the cutting's floor between its walls; a C43 sign stood 1.4 m under the deck)
  const deckY = (x, z) => { for (const e of bridgeDeckRefs.values()) { const y = e.fn(x, z); if (y != null) return y; } return null; };
  const onDeck = (f) => (VIVIER ? (x, z) => deckY(x, z) ?? f(x, z) : f);
  const furn = buildFurniture(furnFeats, roads, onDeck((x, z) => hm.ground(x, z)), bounds, { fit, driven: drivenAt, noSignals: cityTLights.drawing });
  own.features.add(furn.group);
  // the Blender traffic lights at the same sites (viewer/tlights/, ?tlights=old: furniture.js's posts)
  const tlCounts = cityTLights.addTile(entry.name, furn.signals, onDeck((x, z) => hm.ground(x, z)), fit?.lift, bounds, own.features);
  if (tlCounts) say(`traffic lights: ${tlCounts.tl_post} posts, ${tlCounts.tl_post_bike} with a bike head (viewer/tlights)`);
  await frame("furniture");
  // (the tram platforms / shelters on an OSM road deck stand on the deck, not on the cutting under it: the Saint-Job
  // station stop on the Carsoel deck, citydefects 2026-11-16; ?bridgeplan=old as before)
  const deckAt = (x, z) => { for (const e of bridgeDeckRefs.values()) { const y = e.fn(x, z); if (y != null) return y; } return null; };
  const tramSurface = BRIDGE_PLAN ? (x, z) => deckAt(x, z) ?? hm.surface(x, z) + CARVE : (x, z) => hm.surface(x, z) + CARVE;
  const lampFronts = LAMP_EXTRAS ? await waitFor(frontsP, "slDoc") : [];
  const tram = buildTram(feats, tramSurface, bounds, trackProf, onRoadDeck, { shelterSites: cityStops.on, fit, driven: drivenAt, keepOut: PARKFENCE ? await parkFence.keepOutTest() : null, ...(LAMP_EXTRAS && lampFronts.length ? { decoPoles: (poles) => lampExtraSites(lampFronts, [], poles).poles, decoMat: lampMaterials().iron } : {}) });   // (parkfence: no tram pole in a park entrance's approach)
  await split("tram");
  own.features.add(tram.group);
  if (LAMP_EXTRAS && lampFronts.length) {
    // wall lanterns, decorated tram poles' lanterns, flower baskets (viewer/lampExtras.js): no light added, their heads
    // paint the lamp light map as the posts' do
    const inB = (x, z) => x >= bounds.x0 && x <= bounds.x1 && z >= bounds.z0 && z <= bounds.z1;
    const ex = buildLampExtras(lampFronts, lamps.sites, tram.poleSites || [], (x, z) => hm.ground(x, z), inB);
    own.features.add(ex.group);
    addLamps(entry.name + "/extras", ex.heads);
  }
  // citydefects: the baked data layers' points that stand in a driven lane go onto the sidewalk behind the nearest kerb
  // (viewer/streets/carriageway.js docOffLanes; ?furnsnap=old: where their builders put them)
  // (streetprops, rule 30; ?streetprops=old: as before) also where there is no measured street (Flanders: the OSM width
  // decides) and off the tram tracks; the plate posts are not moved here any more: they and their plates (drawn by the
  // street life) were moved together at build time (tools/streetkit/snapProps.mjs), as were the post boxes and Villo
  const lanesAt = FURN_SNAP && (fit || STREET_PROPS) ? carriageway(roads, { classAt: fit?.classAt, onDeck: onRoadDeck, lanesOnly: true, bandOnMeasured: !ROADS_R, drawn: drawnRoad }) : null;
  // (the tracks as the worker drew them: fitted to the street, claude/tramfit, or smoothed with ?tramfit=old: already smooth)
  const tracksAt = STREET_PROPS && lanesAt ? trackIndex((feats.lines || []).filter((l) => l.kind === "tram").map((l) => l.line)) : null;
  // (CLASS T, rule 39; ?rail=old: none) no prop on a track bed (moved off it as off a tram track); a point the data put
  // inside a hero ROAD bridge's footprint: its model draws the deck's furniture (dropped), signs / poles go up on its deck
  const railBedT = railBedP ? await waitFor(railBedP, "railBed") : null;
  const bed = railBedT ? railBedT.rd.railBed(railBedT.doc, bounds, railBedT.heroes) : null;
  const heroDeckY = railBedT?.decks.length ? (x, z) => { for (const f of railBedT.decks) { const y = f(x, z); if (y != null) return y; } return null; } : null;
  const propOpt = STREET_PROPS ? { osm: true, far: PROP_REACH, tram: tracksAt, ground: (x, z) => hm.ground(x, z), ...(bed ? { rail: bed } : {}) } : {};
  await split("lanes");
  const snap = (doc, paths, opt = propOpt) => deckDoc(!lanesAt ? doc : (() => { const r = docOffLanes(doc, paths, lanesAt, fit, opt); snapMoved += r.moved; return r.doc; })(), paths);
  // (vivier) the baked points (y = the DTM at build time) on a road deck: up onto it
  const deckDoc = (doc, paths) => {
    if (!doc || !((VIVIER && bridgeDeckRefs.size) || heroDeckY)) return doc;
    for (const path of paths) {
      let arr = doc; for (const k of path) arr = arr?.[k];
      if (Array.isArray(arr)) for (const p of arr) { if (typeof p?.x !== "number") continue; const y = (VIVIER && bridgeDeckRefs.size ? deckY(p.x, p.z) : null) ?? heroDeckY?.(p.x, p.z) ?? null; if (y != null && y > p.y) p.y = y; }
    }
    return doc;
  };
  let snapMoved = 0;
  // (the STIB stops: not the tram test: a tram-island stop's pole and shelter stand beside the track by design; a pole the
  // stops builder put on an OSM tram platform (pole.platform: on the slab tram.js draws, UrbIS calls it tram road) stays)
  const stopCounts = cityStops.addTile(entry.name, snap(stopsDoc, [["stops", "pole"], ["stops", "shelter"], ["panels"]], STREET_PROPS ? { ...propOpt, tram: null, keep: (p) => p.platform } : {}), own.features, { shelters: tram.shelterSites, deckAt: BRIDGE_PLAN ? deckAt : null });
  const furnSnap = snap(furnDoc, [["benches"], ["bins"], ["hoops"], ["boxes"], ["banks"]], bed ? { ...propOpt, drop: (p) => bed.inHero(p.x, p.z) } : propOpt);
  const furnCounts = cityFurniture.addTile(entry.name, furnSnap, own.features);
  const skCounts = cityStreetKit.addTile(entry.name, snap(skDoc, STREET_PROPS ? [["signs"]] : [["signs"], ["posts"]], STREET_PROPS && SIGN_SIDE ? { ...propOpt, signSide: true } : propOpt), own.features);
  await split("stops, furniture, street kit");
  if (snapMoved) say(`street furniture: ${snapMoved} data-layer points moved out of a driven lane onto the sidewalk (?furnsnap=old)`);
  if (skCounts) say(`streetkit: ${Object.entries(skCounts).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(", ")} (data/streetkit, viewer/streetkit)`);
  const fuelCounts = cityFuel.addTile(entry.name, await waitFor(fuelP, "fuel"), own.features);
  if (fuelCounts) say(`fuel: ${fuelCounts.stations} petrol station(s) (data/fuel, viewer/fuel)`);
  // (citydefects) no generated plant in a yard / gate mouth (data/overrides.json plantsClear; ?plantsclear=old)
  const clearRings = params.get("plantsclear") === "old" ? [] : Object.entries((await loadOverrides(DATA)).plantsClear || {}).filter(([k, v]) => !k.startsWith("_") && !(v?.set === "montjoie" && params.get("montjoie") === "old")).map(([, v]) => v.ring).concat(grounds.rings, CORTENBOSCH ? lyceeFront.clearRings() : [], villaClearRings());   // (+ the grounds' yards, viewer/grounds.js; the Lycée's railing strip)
  const pfClear = PARKFENCE ? await parkFence.clearTest() : null;   // (parkfence) no garden piece / generated plant on a park's fence line
  // (allocrate, ?ringtest=old: the destructuring loop over every ring) index reads + a bounding box per ring (viewer/ringTest.js)
  const clearSet = RING_TEST ? ringSet(clearRings) : null;
  const inClear = clearSet ? (x, z) => clearSet.has(x, z) || !!pfClear?.(x, z) : (x, z) => !!pfClear?.(x, z) || clearRings.some((r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; });   // (+ the park fence line, parkfence)
  // (policefeel 2026-11-17: the garden pieces too, as plantsClear's _doc says: a garden wall + pillar + hedge stood across
  // the police station's vehicle gate)
  // (falcon2, ?gardenslice=old: in one go): in <= 3 ms slices (cityGardens.addTileSliced, viewer/slices.js)
  // (claude/sidewalk round 2, ?sidewalk=old: the terrain only) the garden pieces seat on what is DRAWN: the terrain or a
  // street surface over it (a retaining wall's coping / lawn strip at the garden level, viewer/streets/retainWalls.js)
  const gDelta = params.get("sidewalk") !== "old" ? d.drive?.ground?.delta : null;
  const gardenGround = !gDelta ? (x, z) => hm.surface(x, z) : (x, z) => {
    const h = hm.h, c = Math.min(Math.max((x - h.x0) / h.step, 0), h.cols - 1.001), r = Math.min(Math.max((z - h.z0) / h.step, 0), h.rows - 1.001);
    const c0 = Math.floor(c), r0 = Math.floor(r), fc = c - c0, fr = r - r0, i = r0 * h.cols + c0;
    const v = (k) => { const dl = gDelta[k]; return hm.y[k] + (dl > 0 && dl !== 65535 ? dl * 0.01 : 0); };
    return Math.max(hm.surface(x, z), (v(i) * (1 - fc) + v(i + 1) * fc) * (1 - fr) + (v(i + h.cols) * (1 - fc) + v(i + h.cols + 1) * fc) * fr);
  };
  // (claude/places2) the restyles by switch: the Cortenbosch pass's (no set) with ?cortenbosch, set "places2" with ?places2
  const restyleFor = (rs) => rs && Object.fromEntries(Object.entries(rs).filter(([k, v]) => k.startsWith("_") || (v?.set === "places2" ? params.get("places2") !== "old" : CORTENBOSCH)));
  const gardenCounts = await (GARDEN_SLICE ? cityGardens.addTileSliced : cityGardens.addTile).call(cityGardens, entry.name, await waitFor(gardensP, "gardens"), own.features, gardenGround, (x, z) => onRoadDeck(x, z) || drivenAt.inside(x, z, 0.3) || inClear(x, z), restyleFor((await loadOverrides(DATA)).gardenRestyle));   // (cortenbosch: the lane's beech hedges, gardenRestyle; claude/places2: the Papenkasteel's hedge, set places2)
  await split("gardens");
  // (cortenbosch) the Lycée Français's front: railing, gate, flag poles, lettering (viewer/lyceeFront.js; tile F7)
  const lycee = CORTENBOSCH ? lyceeFront.tile(entry.name, own.features, (x, z) => hm.surface(x, z)) : null;
  if (lycee) say(`lycée front: ${lycee.panels} railing panels, ${lycee.tris} triangles (viewer/lyceeFront.js)`);
  // (TODO 4b) the embassy flag poles on this tile's drawn ground (viewer/embassyFlags.js; ?embassyflags=0 none)
  if (EMBASSYFLAGS) { await loadEmbassyFlags(); const ef = embassyFlags.tile(entry.name, own.features, (x, z) => hm.surface(x, z)); if (ef) say(`embassy flag poles: ${ef.poles}, ${ef.tris} triangles (viewer/embassyFlags.js)`); }
  // (parkfence) the Parc de Wolvendael's and the Parc de la Sauvagère's fences and gates on this tile's drawn ground
  // (viewer/parkFence.js: instanced, the colliders a hero root per park and tile; ?parkfence=0 none)
  if (PARKFENCE) parkFence.tile(entry.name, gardenGround).then((c) => { if (c) say(`park fences: ${Object.entries(c).map(([k, v]) => `${k} ${Object.entries(v).filter(([, n]) => n).map(([q, n]) => `${n} ${q}`).join(" ")}`).join("; ")} (viewer/parkFence.js)`); }).catch((e) => say(`park fences failed: ${e.message}`));
  // (claude/reality1 round 3, rule timber-fence) OSM wooden post-and-rail fences on this tile's drawn ground (viewer/fences/timberFence.js: 2 instanced meshes a tile, the colliders a hero root a tile; ?timberfence=0 none)
  if (TIMBER) timberFence.tile(entry.name, own.features, gardenGround).then((c) => { if (c) say(`timber fences: ${c.posts} posts, ${c.rails} rails (viewer/fences/timberFence.js)`); }).catch((e) => say(`timber fences failed: ${e.message}`));
  if (gardenCounts) say(`gardens: ${Object.entries(gardenCounts).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(", ")} (data/gardens, viewer/gardens)`);
  // (vivier) no generated plant on a road deck: the bank under the Vivier d'Oie deck grew box balls up through its slab
  if (VIVIER && bridgeDeckRefs.size && plantDoc?.plants) { const P = plantDoc.plants, out = []; for (let o = 0; o < P.length; o += 6) if (deckY(P[o], P[o + 1]) == null) out.push(...P.slice(o, o + 6)); plantDoc.plants = out; }
  if (VIVIER && bridgeDeckRefs.size && plantDoc?.beds) { const B = plantDoc.beds, out = []; for (let o = 0; o < B.length; o += 6) if (deckY(B[o], B[o + 1]) == null) out.push(...B.slice(o, o + 6)); plantDoc.beds = out; }
  if (clearRings.length && plantDoc?.plants) { const P = plantDoc.plants, out = []; for (let o = 0; o < P.length; o += 6) if (!inClear(P[o], P[o + 1])) out.push(...P.slice(o, o + 6)); plantDoc.plants = out; }
  if (clearRings.length && plantDoc?.beds) { const B = plantDoc.beds, out = []; for (let o = 0; o < B.length; o += 6) if (!inClear(B[o], B[o + 1])) out.push(...B.slice(o, o + 6)); plantDoc.beds = out; }
  // villa3 job 5: the villa's shrubs from the city's plant kit (viewer/villa/villaPlot.js), after the plot's clear ring
  if (VILLA_GARDEN_V3 && entry.name === "H9" && plantDoc?.plants) plantDoc.plants = plantDoc.plants.concat(villaShrubRows(plantDoc.types || ["box_ball", "laurel", "rhododendron", "hydrangea", "rose", "lavender", "bulbs", "geranium"]));
  // claude/roads (rule 38): no shrub / bed standing in, or hanging its crown over, the drawn carriageway (viewer/plants/plantsClear.js;
  // ?roads=old: as before)
  if (ROADS_R && plantDoc) { const r = plantsOffCarriageway(plantDoc, drivenAt); if (r.plants || r.beds) { plantDoc = r.doc; say(`plants: ${r.plants} shrub(s), ${r.beds} bed(s) off the carriageway (rule 38)`); } }
  const plantCounts = cityPlants.addTile(entry.name, plantDoc, own.features, treeGround || ((x, z) => hm.surface(x, z)), B.kit);   // (on the DRAWN ground: the measured squares / medians' lift, as the trees; window boxes on the façade kit's sills)
  ivyP.then((doc) => cityIvy.addTile(entry.name, doc, own.features)).then((c) => { if (c) say(`ivy: ${c.walls} walls, ${c.leaves} leaf sprays, ${c.stems} stem pieces (worker ${c.workerMs} ms)`); });
  if (plantCounts) say(`plants: ${Object.entries(plantCounts).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(", ")} (data/plants, viewer/plants)`);
  if (furnCounts) say(`furniture2: ${Object.entries(furnCounts).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(", ")} (data/furniture, viewer/furniture2)`);
  if (stopCounts) say(`stops: ${stopCounts.pole} STIB poles, ${stopCounts.shelter} shelters (incl. tram platforms), ${stopCounts.adpanel} ad panels (data/stops, viewer/stops)`);
  await frame(SPLIT_SLICES ? "plants" : "tram");
  // parked cars from the parking lanes as OSM / the type default has them (before the width fit, which drops lanes the
  // measured street is too narrow for), then each one against the measured kerb if it fits there wholly
  let parkDropped = 0;
  const carRoads = fit ? { ...roads, roads: roads.roads.map((r) => (r.meta?.widthFit ? { ...r, lanes: r.meta.unfitLanes ?? undefined } : r)) } : roads;
  // (claude/ground, rule mover-ground) parked cars / two-wheelers on the mover ground (this tile's drive grid + the decks), the top
  // layer; ?movground=old: the terrain + CARVE (the decks over it)
  const parkGround = MOVGROUND && d.drive?.ground ? tileMoverGround(worldRef?.decks ?? [], hm, d.drive) : onDeck((x, z) => hm.surface(x, z) + CARVE);
  const cars = buildCars(carRoads, feats, parkGround, bounds, { place: cityStreetKit.keepCarsClear(cityFurniture.keepCarsClear(fit?.placeCar, furnDoc), skDoc), twoWheel: cityTwoWheelers.picker(await waitFor(twP, "twowheel")),
    // citydefects: the slots by the measured width, built in the worker with the traffic lanes kept clear of them
    // (d.parked: viewer/streets/parkPlace.js widthParking; ?parkclear=old: the old slots above), still kept off the
    // furniture kits' pieces
    filter: PARK_CLEAR && d.parked ? () => { const keep = cityStreetKit.keepCarsClear(cityFurniture.keepCarsClear((x, z, yaw) => ({ x, z, yaw }), furnDoc), skDoc);
      // (trafpark round 2: not under a loaded neighbour's core lane, viewer/traffic/borderPark.js)
      const border = TRAFPARK && trafficTiles.size ? laneHits(d.parked.sites, trafficTiles, entry.name) : null;
      if (border?.size) window.__trafparkBorder = (window.__trafparkBorder || 0) + border.size;
      const out = d.parked.sites.filter((c, i) => keep(c.x, c.z, c.yaw) && !border?.has(i)); parkDropped = d.parked.sites.length - out.length; return out; } : null });
  const twCounts = cityTwoWheelers.addTile(entry.name, cars.twoSites, own.features, parkGround);
  if (twCounts) say(`two-wheelers: ${twCounts.bikes} parked in ${twCounts.slots} slots (viewer/moto/cityTwoWheelers.js)`);
  await frame("parked cars");
  // (claude/reality2, rule kerb-furniture) the bollards near public green timber with a red band (?kerbbarriers=0: all cast iron)
  const bollards = fit ? buildBollards(d.road.surfaceData.bollards, KERB_BARRIERS ? bollardKinds(d.road.surfaceData.bollards || [], greenNear(feats), await frontsP) : null) : null;
  const barrierSites = fit && KERB_BARRIERS ? schoolBarriers(await schoolsP, fit.nearKerb, (x, z) => !drivenAt.inside(x, z, 0.1), (x, z) => x >= bounds.x0 && x <= bounds.x1 && z >= bounds.z0 && z <= bounds.z1) : [];
  const barriers = buildKerbBarriers(barrierSites, (x, z) => hm.ground(x, z) + (fit?.lift?.(x, z) ?? 0));
  if (barriers) own.features.add(barriers);
  if (bollards) own.features.add(bollards);
  if (fit) say(`street on the measured surfaces: ${lamps.count} lamps on the sidewalks, ${cars.count} parked cars against the kerbs (${d.parked ? `by the measured width: ${JSON.stringify(d.parked.stats)}, ${parkDropped} off for furniture` : "the old slots"}), ${bollards?.count ?? 0} bollards (UrbIS Topo CR5702P / CR57L)`);
  own.features.add(cars.group);
  say(`parked cars: ${cars.count} (placed procedurally in the parking lanes)`);
  say(`tram (OSM): ${tram.counts.wireSegments} wire segments, ${tram.counts.poles} poles, ${tram.counts.platforms} platforms, ${tram.counts.shelters} shelters`);
  say(`street furniture (OSM points): ${Object.entries(furn.counts).map(([k, v]) => `${v} ${k}`).join(", ")}`);
  say(`street lamps: ${lamps.count} (placed along the kerbs, ROAD_TYPES lampSpacing; OSM has none here)`);
  say(`buildings: ${d.buildingCount} (${B.triangles} triangles), roads: ${d.road.triangles} triangles in tile, terrain cells carved: ${d.road.carvedCells}; tile ready in ${(performance.now() - t0).toFixed(0)} ms`);

  await frame("bollards");
  const sl = await waitFor(streetLifeP, "streetlife");
  cityNight?.addShops(entry.name, cityStreetLife.layer?.tiles.get(entry.name)?.night?.lights);   // ?night=1: its shop windows + signs join the night pool (fading in)
  if (sl) say(`street life: ${sl.boxes} boxes, ${sl.windows} windows, ${Object.values(sl.props).reduce((a, b) => a + b, 0)} props, ${sl.labels} labels (${sl.labelPages} atlas page(s)); worker ${sl.worker.total} ms, main thread ${sl.mainMs} ms`);
  if (fadeIn) { const tc = performance.now(); await preCompile(Object.values(own), true); mark += performance.now() - tc; }   // shaders + fading copies built before it shows (not counted as a slice)
  if (holdFast && compileFor && TILE_FADE) {
    const fp = Object.values(own).map(fadeProxies).filter(Boolean);
    if (fp.length) compileFor(fp, { last: true }).catch(() => {});  // (background, not awaited; perf8: behind every other job, warmup.js FADE_LAST)
    // (claude/perf7, rule fade-shadow-warm; ?fadeshadowwarm=old: as before) and their SHADOW pass, in the background too
    // (not awaited: the play loader does not wait for it): without it the first tile fade while driving built the
    // shared walls' fading copy in the sun's pass in that frame ("walls:fade" SH, 29-38 ms)
    // (the play loader waits for all of them: areaReady's fadeShadowLeft. claude/perf7 option 2, opt-in ?fadesharedfirst=1:
    // it waits for the SHARED copies' stand-ins only (walls, roofs, details, kit, the 20-34 ms builds), a tile's own copies
    // (1-7 ms builds) warm after play, one a batch (lateFadeShadow). Re-timed on a quiet machine 2026-11-28 (QUIET 3c):
    // the hold no shorter (the warm-ups finish before the ring's tiles), the drive's frames no better: not the default)
    const sp = shadowWarm ? Object.values(own).map(fadeShadowProxies).filter(Boolean) : [];
    const [spShared, spOwn] = FADE_SHARED_FIRST ? splitFadeShadow(sp) : [sp, []];
    if (spShared.length) { fadeShadowLeft++; shadowWarm(spShared).finally(() => { fadeShadowLeft--; }); }
    if (spOwn.length) lateFadeShadow(spOwn);
  }
  for (const u of ups) updaters.push(u);
  for (const g of Object.values(own)) if (fadeIn) { g.visible = true; fader.fade(g, +1); }
  cityKit.addTile(entry.name, B.kit, B.kitWalls, !fadeIn);       // ?kit=1: its kit fades in with it
  // (claude/perf6, rule shared-node-graph; ?kitshadowwarm=old: as before) the façade kit walls' FADING copies in the sun's
  // shadow pass (both of its shared materials, the cut and the far one) were built on the first tile fade while driving
  // (30-33 ms in that frame, police drive 2026-11-26): the first tile that has kit walls under the play loader warms
  // them (two stand-ins far under the city, warmup.js warmShadows; the pins keep the builds)
  if (KIT_SHADOW_WARM && !kitShadowWarmed && B.kitWalls && shadowWarm && playLoader.active) {
    kitShadowWarmed = true;
    const kg = new THREE.Group(); kg.name = "kit-walls-fade-warm";
    for (const m of [B.kitWalls.userData.cutMat, B.kitWalls.userData.plainMat].filter(Boolean)) { const w = new THREE.Mesh(B.kitWalls.geometry, fadeVariant(m)); w.castShadow = true; w.name = "kit-walls-fade-warm"; kg.add(w); }
    shadowWarm([kg]);
  }
  const roofStats = cityRoofs.addTile(entry.name, B.roofKit, own.buildings);   // its roof pieces join the roof pools, fading with its buildings
  if (roofStats) say(`roofs: ${roofStats.stacks} stacks (${roofStats.pots} pots), ${Math.round(roofStats.parapetM)} m of parapet, ${roofStats.velux} roof windows, ${roofStats.pv} solar modules on ${roofStats.pvRoofs} roofs, ${roofStats.flatItems} flat-roof pieces`);
  const dispose = () => {
    cityProps.removeTile(entry.name);               // (props: its knocked-over props back to rest, forgotten)
    removeBridgeDecks(decks);
    removeBridgeDecks(footRefs);
    cityKit.removeTile(entry.name);
    cityRoofs.removeTile(entry.name);               // its instances leave the roof pools
    cityFurniture.removeTile(entry.name);           // its instances leave the furniture pools
    cityTLights.removeTile(entry.name);             // its posts leave the traffic light pools
    carriageRefs.delete(entry.name);
    cityStreetKit.removeTile(entry.name);           // its instances leave the street kit pools
    cityTwoWheelers.removeTile(entry.name);
    cityGardens.removeTile(entry.name);             // its instances leave the garden pools (stand-ins and hedges go with the groups)
    cityPlants.removeTile(entry.name);              // its plants, beds, window boxes leave the plant pools
    cityIvy.removeTile(entry.name);                 // and its ivy
    cityFuel.removeTile(entry.name);                // its instances leave the fuel pools (its slabs / stand-ins go with the groups below)
    cityStops.removeTile(entry.name);               // its instances leave the stop pools (its stand-ins go with the groups below)
    cityStreetLife.removeTile(entry.name);          // its atlas pages and pooled props (its meshes go with the groups below)
    cityGrass.removeTile(entry.name);               // ?grass=1: out of the grass field
    cityLeaves.removeTile(entry.name);              // (claude/leaves) its crowns drop no more leaves
    lamps.release();                                // its lamp heads leave the light pool (the lights stay)
    cityNight?.removeTile(entry.name);              // ?night=1: and the night pool's registry
    for (const u of ups) { const i = updaters.indexOf(u); if (i >= 0) updaters.splice(i, 1); }
    for (const g of Object.values(own)) {
      g.traverse((o) => { if (!o.geometry?.userData?.shared) o.geometry?.dispose(); for (const m of [].concat(o.material || [])) dropMat(m); o.dispose?.(); });
      g.removeFromParent();
    }
    for (const t of R.textures) t.dispose();
    if (trafficTiles.delete(entry.name)) cityTraffic?.removeTile(entry.name);
    if (pedTiles.delete(entry.name)) cityPeds?.removeTile(entry.name);
  };
  await frame("show");
  tramLine?.snapTile(entry.name, feats, bounds);
  if (TRAFFIC && d.traffic) { trafficTiles.set(entry.name, d.traffic); cityTraffic?.addTile(entry.name, d.traffic); }
  await frame("tram line snap");
  const bxyz = d.road.surfaceData?.bollards || [];
  // (props, docs/PROPS.md) each drawn bollard a prop (bends / snaps when hit hard): its circle collider carries the ref
  // (claude/reality2: the bollards drawn by kind, iron / timber: bollards.slot[i] = [its mesh, its instance])
  const bref = (i) => (bollards && cityProps.on ? cityProps.make("bollard", entry.name, bxyz[i * 3], bxyz[i * 3 + 1], bxyz[i * 3 + 2], 0, [{ mesh: bollards.slot[i][0], i: bollards.slot[i][1] }])?.ref : null);
  const drawn = { trees: fo.userData.treesDrawn || [], lamps: lamps.sites || [], bollards: [...Array.from({ length: bxyz.length / 3 }, (_, i) => ({ x: bxyz[i * 3], z: bxyz[i * 3 + 2], ref: bref(i) })), ...barrierLegs(barrierSites)],   // (+ the school barriers' legs: hard posts, rule colliders-match-drawn)
    hiddenBuildings: d.drive?.counts?.hidden || 0 };
  if (bollards && cityProps.on) for (const m of bollards.children) m.userData.refs = [];
  if (bollards && cityProps.on) for (let i = 0; i < bxyz.length / 3; i++) { const [m, j] = bollards.slot[i]; m.userData.refs[j] = drawn.bollards[i].ref; }   // (props: the walker's bollard posts follow a snapped / bent one, cityHook.js)
  const drive = tileDrive(d.drive, roads, bounds, drawn, COLFIX ? own.features : null);
  frame("drive colliders");
  // (claude/peds2) the tile's walk graph to the people (viewer/pedestrians/cityPeds.js): cleared of the drawn furniture
  // (this drive set) in slices there; the drawn benches become seats
  if (PEDS && d.peds) {
    const pt = { packed: d.peds, extra: { col: drive?.col ?? null, grid: d.road?.surfaceData?.grid ?? null, benches: (furnSnap?.benches || []).map((b) => ({ x: b.x, z: b.z, yaw: b.yaw })) } };
    pedTiles.set(entry.name, pt); cityPeds?.addTile(entry.name, pt.packed, pt.extra);
  }
  TR.done({ busy: Math.round(busy) });
  log(`tile ${entry.name}: main-thread work ${busy.toFixed(0)} ms, longest slice ${longest.toFixed(0)} ms (${worst}); slices over 4 ms: ${slices.join(", ") || "none"}; ${tileWorker ? "CPU build in the worker" : "CPU build ALSO on the main thread"}`);
  // roof heights (m TAW, 0 = none) for fly-mode collision: the max of the 2 m cells around the point, so the bird
  // keeps clear of a roof edge it is about to cross
  const rf = d.roofs;
  const roofAt = (x, z) => {
    if (!rf) return 0;
    const fi = (x - rf.x0) / rf.step, fj = (z - rf.z0) / rf.step;
    let h = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = Math.floor(fi + di * 0.5), j = Math.floor(fj + dj * 0.5);
      if (i >= 0 && j >= 0 && i < rf.nx && j < rf.nz) h = Math.max(h, rf.data[j * rf.nx + i]);
    }
    return h;
  };
  // HEAP (docs/HEAP.md, ?tiledrop=old): the worker's build result is let go (each array the tile still uses is held by
  // what uses it: its BufferAttribute, the heightmap, the colliders, the traffic), and the CPU copies of the tile's
  // static meshes go once uploaded: the terrain (held for the Square des Heros' lawn until it is built: herosCity.js),
  // the façades, roofs and details; the roads / decks / plazas / grounds keep position + index (the third person's
  // collision world gathers them whenever a tile streams in: character/cityHook.js), the rest of theirs goes
  const roofCols = d.buildings?.roofKit?.cols ?? null;    // (kept: the falcon's chimneys / stamped boxes, cityGymWorld.js)
  if (TILE_DROP) {
    d = null;
    dropAfterUpload(own.terrain, { tag: `terrain:${entry.name}`, filter: (o) => o.name === "terrain" });
    dropAfterUpload(own.buildings, { tag: `buildings:${entry.name}`, filter: (o) => /^buildings-/.test(o.name) });
    dropAfterUpload(own.roads, { tag: `roads:${entry.name}`, keep: ["position", "index"] });
    for (const t of R.textures) dropTextureData(t);          // (the land-cover mask, the marking atlas: DataTextures; the orthophoto is an image)
  }
  // (kit: the façade kit's placements, read-only: the falcon's perches on the sills / railings, viewer/falconFlight/cityGymWorld.js;
  // roofCols: the roof kit's stacks / housings as boxes [x0, z0, x1, z1, top]: its chimneys, and where the drawn roof grid's
  // stamps are a box's, not the roof's)
  return { name: entry.name, hm, roads, net: ni, bounds, feats, dispose, roofAt, roofs: rf, drive, drawn, lift: fit?.lift, groups: Object.values(own), kit: B.kit ?? null, steps: B.steps ?? null, tunnelLid: ni.tunnels?.lidCells ?? null, roofCols };
}

// ------------------------------------------------------------------ main

async function main() {
  soundGate.mountButton();                          // the mute / unmute button (all sound off by default; ?sound=1 on)
  const manifest = await getJSON("manifest.json");
  BUILT_TILES = manifest.tiles.filter((t) => t.status !== "missing").map((t) => t.name);
  const sel = $("tileSel");
  for (const t of manifest.tiles) {
    const o = new Option(`${t.name}${t.status === "built" ? "" : ` (${t.status})`}`, t.name, false, t.name === TILE);
    o.disabled = t.status === "missing";
    sel.add(o);
  }
  sel.onchange = () => { params.set("tile", sel.value); location.search = params.toString(); };
  let entry = manifest.tiles.find((t) => t.name === TILE);
  // (an ?at outside the built tiles, or on a tile that is not built: Saint-Job, and the ?at start streams its tile in)
  if (BOOT_TILE.derived && (!entry || entry.status === "missing")) { log(`?at: tile ${TILE} is not built, booting I6`); TILE = "I6"; entry = manifest.tiles.find((t) => t.name === TILE); }
  if (!entry || entry.status === "missing") throw new Error(`tile ${TILE} is not built (manifest status: ${entry?.status})`);
  const F = entry.files;
  const [x0, x1] = entry.bounds.x, [z0, z1] = entry.bounds.z;
  const bounds = { x0, x1, z0, z1 };
  // perfgame round 7 (?gamepreload=old): a ?game= start loads its code and car models DURING the boot (the game kit,
  // the police game + its car pack, the falcon game) instead of after the cover (they were part of the ~5 s "Getting
  // ready" behind the play loader)
  if (GAME_START && params.get("gamepreload") !== "old") {
    import("./game/cityGame.js").catch(() => {});
    if (GAME_ID === "police") { import("./police/policeGame.js").catch(() => {}); import("./drive/carPacks.js").then((m) => m.loadPack(m.FLEET_SOURCE)).catch(() => {}); }
    if (GAME_ID === "falcon") import("./falconGame/falconGameDef.js").catch(() => {});
  }
  // perfgame round 5: the player's position for the staged landmark compiles (stagedCompile.js); before the modes exist,
  // the spawn / the start tile's centre
  setStagedFocus(() => { try { return flyer.on ? [flyer.x, flyer.z] : driver.on ? [driver.x, driver.z] : walker.on ? [walker.x, walker.z] : [controls.target.x, controls.target.z]; } catch { return SPAWN ?? [(x0 + x1) / 2, (z0 + z1) / 2]; } });
  let stagedFor = null;
  const heroCompiler = () => (compileFor ? (STAGED ? (stagedFor ||= stagedCompiler(compileFor)) : compileFor) : null);
  // the worker pool starts on the start tile and its ring NOW, in parallel with the landmarks loading below (their
  // builds were one after another, after everything else, before: perf audit 2026-11-13)
  if (workers.length > 1 && params.get("bootprefetch") === "1") {   // ?bootprefetch=1: on (A/B: no clear gain measured, likely CPU contention with the landmarks loading; test on a fresh machine)
    const r = Math.max(0, Math.min(2, +(params.get("ring") ?? 1))), T = x1 - x0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const near = manifest.tiles.filter((t) => t.status !== "missing" && Math.max(Math.abs((t.bounds.x[0] + t.bounds.x[1]) / 2 - cx), Math.abs((t.bounds.z[0] + t.bounds.z[1]) / 2 - cz)) / T <= r + 0.01)
      .sort((a, b) => (a === entry ? -1 : b === entry ? 1 : 0));
    prefetchTiles(near);
  }

  bootStage("renderer");                            // (boot2: the loading bar's stage)
  const gpuTiming = params.get("gpu") !== "0";      // GPU ms per frame in the stats (timestamp queries; ?gpu=0 off)
  // Texture/sampler limits: WebGPU's default is 16 per shader stage, and the facade kit's lod1 material with snow
  // (+ night off) binds 17 (validation error). Ask the adapter for more when it has them (RTX 4050: 48), capped at 32;
  // an adapter at 16 keeps the defaults. ?texlimit=old: the defaults.
  const requiredLimits = {};
  if (params.get("texlimit") !== "old" && navigator.gpu) {
    try {
      const ad = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      const L = ad?.limits;
      if (L?.maxSampledTexturesPerShaderStage > 16) requiredLimits.maxSampledTexturesPerShaderStage = Math.min(32, L.maxSampledTexturesPerShaderStage);
      if (L?.maxSamplersPerShaderStage > 16) requiredLimits.maxSamplersPerShaderStage = Math.min(32, L.maxSamplersPerShaderStage);
    } catch { /* keep the defaults */ }
  }
  const renderer = new THREE.WebGPURenderer({ antialias: !UPSCALE /* --- upscale: TAA instead of MSAA */, powerPreference: "high-performance", reversedDepthBuffer: params.get("rdepth") !== "0", trackTimestamp: gpuTiming, requiredLimits });
  setFarMergeRenderer(renderer);   // perfgame round 7: landmark far merges bake with it (?farlodlm=old: off)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  document.body.prepend(renderer.domElement);
  // ?night=1: the night lights' lighting model (the cluster loop in every lit material), set BEFORE init, never changed
  const nightMod = NIGHT ? await import("./nightLights/cityNight.js") : null;
  await nightMod?.installNightLighting(renderer);
  await renderer.init();
  window.__bootHook?.(renderer, THREE);              // a boot probe's hook (debug/bootTimeline.js), when one is installed
  setAORenderer(renderer);                          // fix3: the AO maps as BC4 KTX2 when the GPU samples BC (viewer/aoTexture.js, ?aoktx2=0 = the PNGs)
  if (params.get("buildaudit") === "1") (await import("./buildAudit.js")).installBuildAudit(renderer);   // perf9: every node build timed (debug/buildAudit.js)
  if (params.get("wgslintern") !== "old") installWgslIntern(renderer);   // perf9: one copy of each WGSL text on the heap (viewer/wgslIntern.js)
  if (params.get("pinbuilds") !== "old") window.__pinBuilds = installPinBuilds(renderer);   // perf5 round 2: a shared material's node build / pipelines never released with the last tile using them (viewer/pinBuilds.js)
  if (params.get("heapdrop") !== "old") installHeapDrop(renderer, { log });   // heap: the drops' renderer hooks + guards (viewer/heapDrop.js); window.__heapDrop
  if (params.get("shadowshare") !== "0") shareShadowNodes(renderer);   // one shadow shader per vertex code, not per material (warmup.js; ?shadowshare=0: three's own)
  // the material library's SHIPPED textures (viewer/materials/textures/scans.json: the default look of every library
  // material, docs/TEXTURE_FACTORY.md) load in parallel with the boot; awaited before the first consumer (the façade
  // kit, the landmarks, the bridges) creates its materials. ?libmat=0: none (every consumer on its own temporary looks)
  const libTex = params.get("libmat") === "0" ? null : Promise.all([import("./materials/scans.js"), import("./materials/shipped.js")]).then(([m, sh]) => m.loadScans(renderer, undefined, { skip: sh.GROUND_HOLD }))
    .then((S) => { log(`material library: ${Object.keys(S).length} shipped texture sets`); return S; })
    .catch((e) => log(`material library textures failed: ${e.message}`));
  // the street surfaces' baked textures (viewer/streets/paving.js, docs/STREET_SURFACES.md), awaited with the library's
  // before the first tile's road materials; ?paving=old: the procedural streets
  const pavingTex = import("./streets/paving.js").then((p) => p.loadPavingTextures(renderer))
    .then((T) => { if (T) log(`street surfaces: ${T.layers.length} baked layers, ${(T.bytesGPU / 1048576).toFixed(1)} MB GPU, ${T.ms} ms`); return T; });
  const backend = renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL2 (fallback)";
  log(`renderer: ${backend}`);

  const scene = new THREE.Scene();
  const bootPipes = params.get("warmup") !== "0" ? openBootPipelines(renderer, scene) : null;   // ?warmup=0: old boot, for A/B
  if (params.get("tileshadowwarm") !== "0") { shadowWarm = (roots) => warmShadows(renderer, scene, roots).catch(() => {}); shadowWarmSlow = (roots) => warmShadows(renderer, scene, roots, { perFrame: 1 }).catch(() => {}); }   // boot3 (preCompile); perf7: the late one, one mesh a batch
  setStagedShadowWarm((roots) => warmShadows(renderer, scene, roots, { perFrame: 1 }).catch(() => {}));   // (falconstutter: a staged landmark's released parts)
  const timeId = PRESETS[params.get("time")] ? params.get("time") : "golden";
  const lighting = new Lighting(scene, renderer, timeId, { sunLight: params.get("sunlight") === "1" });
  setTreeLighting(lighting);
  // (claude/xmasreview, rule season-from-date) the season's uniforms (lawns, shrubs, hedges, ivy, the weather's crowns)
  // on the lighting's day from the first frame (the weather sets them too, but only when it runs: ?weather=old / quick)
  setCityDay(lighting.day);
  // --- perf4 (docs/perf/AUDIT.md step 13): the foliage materials (grass, plants, ivy) take the sun + hemisphere only
  setFoliageLights(lighting);
  setCellCullSun(lighting.sun?.shadow?.camera || null, lodEye);
  // --- perf4 end
  setTreeRenderer(renderer);
  updaters.push(treeBandSettle());     // the tree hand-over / shadow-fade bands follow the camera speed (no static dither, docs/POLISH.md item 2)
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  const contourOn = uniform(0);
  const layers = { terrain: new THREE.Group(), buildings: new THREE.Group(), roads: new THREE.Group(), features: new THREE.Group() };
  for (const g of Object.values(layers)) scene.add(g);
  // --- perf4: ?freeze=1 (opt-in, no measurable gain): the tile layers are static, no per-frame world-matrix walk
  for (const g of Object.values(layers)) freeze(g);
  // --- perf4 end
  // the parked cars of every tile, as one fleet (viewer/carFleet.js; ?cars=box: the old box cars per tile)
  if (params.get("cars") !== "box") { scene.add(carFleet.group); updaters.push(carFleet.update); carFleet.setRenderer(renderer, scene); }
  // CARS LOOK (claude/cars1, docs/rules/car-look.md): the cars' reflection probe (viewer/carProbe.js): the sky AND the
  // city round the player in every car's clear coat, from the far tiles' proxy, one cube face every 3 frames, made
  // before any car material (packMaterial reads carEnv.node). OFF by default since round 2 (GPU p95 +1.8 ms): ?carprobe=1 on
  if (!CARPROBE_OFF) {
    const live = manifest.tiles.filter((t) => t.status !== "missing");
    const near = (x, z, R) => live.filter((t) => Math.max(t.bounds.x[0] - x, x - t.bounds.x[1], 0) ** 2 + Math.max(t.bounds.z[0] - z, z - t.bounds.z[1], 0) ** 2 < R * R)
      .sort((a, b) => Math.hypot((a.bounds.x[0] + a.bounds.x[1]) / 2 - x, (a.bounds.z[0] + a.bounds.z[1]) / 2 - z) - Math.hypot((b.bounds.x[0] + b.bounds.x[1]) / 2 - x, (b.bounds.z[0] + b.bounds.z[1]) / 2 - z));
    const probe = createCarProbe({ renderer, scene, sky: () => scene.environment,
      key: () => ({ dir: lighting.sunDir, color: lighting.keyColor }),
      groundAt: (x, z) => (world.tiles.length ? world.surface(x, z) : NaN),
      tiles: { near, load: (e) => loadLiteTile(e, null, { probe: true }).then((l) => ({ group: l.group, dispose: l.dispose })) } });
    updaters.push(probe.update);
    window.__carProbe = probe;
  }
  if (!NIGHT) updaters.push(lampLightPool(scene));   // the city's lamp lights: ONE fixed pool for the session (light count never changes)
  else cityNight = nightMod.startCityNight({ scene, renderer, updaters, groundAt: (x, z) => world.surface(x, z), log, holding: NIGHT_HOLD ? () => playLoader.active : null });   // ?night=1: instead, the night pool + 2 shadowed lamps (fixed, before the warm-up)
  updaters.push(updateSignals);           // the signal heads' cycle (viewer/traffic/signals.js), shared with the traffic
  // the world: the main tile now, its neighbours streamed in after the first frame (?ring=0|1|2)
  const world = {
    tiles: [],
    // off every loaded tile (a neighbour still streaming in, the edge of the built map): the NEAREST tile, whose grid
    // clamps to its edge there. Until 2026-11-13 it was tiles[0], any tile: its clamped edge could be 30 m off, a wall
    // or a cliff for the car and the walker at a tile edge (docs/collisions/DRIVE_FIX.md)
    at(x, z) {
      let best = null, bd = Infinity;
      for (const t of this.tiles) {
        const b = t.bounds, d = Math.max(b.x0 - x, x - b.x1, 0) + Math.max(b.z0 - z, z - b.z1, 0);
        if (d === 0) return t;
        if (d < bd) { bd = d; best = t; }
      }
      return best || this.tiles[0];
    },
    surface(x, z) { return this.at(x, z).hm.surface(x, z); },
    ground(x, z) { return this.at(x, z).hm.ground(x, z); },
    /** hero road-bridge decks (viewer/rail/bridgeModel.js deckHeightFn): (x, z) -> m TAW or null off them */
    decks: [],
    deckY(x, z) { for (const f of this.decks) { const y = f(x, z); if (y != null) return y; } return null; },
    /** THE MOVER GROUND (rule mover-ground, viewer/drive/moverGround.js): the drawn drive surface the player's car drives, the
     *  layer nearest `near` (the mover's height; null: the top) where two stack. Traffic, trams, parked / knocked cars, props. */
    moverY(x, z, near = null) { return moverGroundY(this.decks, this.at(x, z), x, z, near); },
    /** where feet stand: the road level, plus the kerb height on measured sidewalks / squares (?roads=surface); on a
     *  hero road bridge its deck (the terrain there is the cutting under it) */
    walkY(x, z) { const d = this.decks.length ? this.deckY(x, z) : null; if (d != null) return d; const t = this.at(x, z); return t.hm.surface(x, z) + CARVE + (t.lift ? t.lift(x, z) : 0); },
    /** the highest solid here: ground or a roof (fly-mode collision) */
    heightAt(x, z) { const t = this.at(x, z); return Math.max(t.hm.surface(x, z), t.roofAt ? t.roofAt(x, z) : 0); },
    get h() {
      const b = this.tiles.map((t) => t.bounds);
      return { x0: Math.min(...b.map((q) => q.x0)), z0: Math.min(...b.map((q) => q.z0)), x1: Math.max(...b.map((q) => q.x1)), z1: Math.max(...b.map((q) => q.z1)) };
    },
  };
  worldRef = world;
  await cityGrass.start({ scene, renderer, updaters, world, lighting, log });   // ?grass=1 (default off): our grass, docs/GRASS.md
  cityBirds.start({ scene, renderer, updaters, world, lighting, log });   // ?birds=0: none. The sky flocks (GPU) + the perched pigeons' threats, docs/BIRDS.md
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 6000);
  setMultiDrawViewCamera(camera);                       // the multi-draw sets sort only this camera's draws near to far (?mdsort=0: off)
  // Render pipeline: AO + reflections + bloom + grade (?fx=0: plain render, for slow machines). Set up before the first
  // tile (pipeReady, below) so the shaders can be built while the tile worker works; ?early=0: after it, as before
  const fx = params.get("fx") !== "0";
  let pipe = null, pipeReady = null;
  const setupPipe = async () => {
    await lighting.attach(camera);                      // Firmament's sky needs the camera (no-op for ?sky=old)
    pipe = fx ? createPipeline(renderer, scene, camera, { aoOn: params.get("ao") !== "0", ssrOn: params.get("ssr") !== "0", upscale: UPSCALE ? createUpscaler(renderer, camera) : null }) : null;   // ?ao=0 ?ssr=0: A/B
    window.__pipe = pipe;                              // (debug handle: the dynres probes, debug/dynresHitch.js)
    cityQuality._pipe = pipe; if (params.get("quality")) cityQuality.set(params.get("quality"));   // --- upscale: the settings menu's quality presets
    if (pipe) { pipe.setExposureScale(lighting.exposureScale); pipe.look(timeId); }
    if (params.get("precompile") !== "0") compileFor = (roots, o) => precompile(renderer, roots, camera, scene, { target: pipe?.passTarget ?? null, mrt: pipe?.passMRT ?? null, first: !!o?.first, names: o?.names ?? null, last: !!o?.last });   // ?precompile=0: A/B
    else { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = lighting.exposureScale; }
    // (perf5: AFTER the precompile if / else above: inserted between them it took that else and set the tone-mapping exposure on every page)
    if (compileFor && RAIL_WARM && TRAINS && !railWarmed) { railWarmed = true; railP?.then((rail) => { if (!rail) return; const st = rail.m.railTileMeshes(rail.m.railWarmData()); st.group.name = "rail-warm"; return preCompile(st.group, TILE_FADE); }).catch((e) => log(`rail warm: ${e.message}`)); }
  };

  setLampPool(scene, updaters);                       // perfgame round 6: one city-wide lamp pool (?lamppool=old: per tile)
  if (params.get("lampmodel") !== "0") setLampModel(await loadLampModel());   // the Blender lamp (?lampmodel=0: the old cylinders)
  // The Saint-Job church (tools/blender/stjob.py, viewer/stjobModel.js) in place of its UrbIS solid (HIDE_BU_IDS);
  // ?stjob=0: the UrbIS solid. One model, three LODs by distance to the octagon; shown while its tile is loaded
  // (full or far LOD), since the tiles no longer draw the solid.
  if (HIDE_BU_IDS.length) {
    loadStJob().then((m) => {
      // smooth LOD: the levels cross-fade (dithered, lodFade.js objectFade) over a band around each switch
      // distance instead of THREE.LOD's hard swap (?smooth=0: THREE.LOD)
      const lod = SMOOTH ? new THREE.Group() : new THREE.LOD();
      lod.name = "stjob";
      const levels = STJOB_LODS.map((l, k) => m.make(k));
      if (SMOOTH) { lod.add(...levels); for (const mat of m.materials) withObjectFade(mat); }
      else levels.forEach((g, k) => lod.addLevel(g, k ? STJOB_LODS[k - 1].until : 0));
      lod.position.copy(m.placement.position);
      lod.rotation.y = m.placement.rotationY;
      scene.add(lod);
      const p = m.placement.position;
      const home = manifest.tiles.find((t) => p.x >= t.bounds.x[0] && p.x < t.bounds.x[1] && p.z >= t.bounds.z[0] && p.z < t.bounds.z[1])?.name;
      let n = 0;
      const BANDS = [0.15, 0.12];     // half-width of each switch's band, a share of its distance (170 m: +-25 m, 520 m: +-62 m)
      const settle = [settleRamp(), settleRamp()], rampD = (d, k) => { const s = STJOB_LODS[k].until, w = s * BANDS[k]; return THREE.MathUtils.smoothstep(d, s - w, s + w); };
      const ramp = (d, k) => settle[k](rampD(d, k));     // (timed: lodFade.js settleRamp, ?lodsettle=0 = the band as before)
      updaters.push((camPos) => {
        if (SMOOTH) {
          const d = camPos.distanceTo(p), t1 = ramp(d, 0), t2 = ramp(d, 1);
          const fades = [2 + t1, t1 < 1 ? t1 : 2 + t2, t2];       // outgoing keeps n >= t (2 + t), incoming n < t
          const shown = [t1 < 1, t1 > 0 && t2 < 1, t2 > 0];
          levels.forEach((g, k) => { g.visible = shown[k]; if (shown[k]) g.traverse((o) => { o.userData.fade = fades[k]; }); });
        }
        if (n++ % 30) return;
        lod.visible = world.tiles.some((t) => t.name === home) || liteShown(scene, home);
      });
      log(`Saint-Job church: scripted model, LODs ${m.lods.map((l) => l.tris).join(" / ")} triangles (?stjob=0: the UrbIS solid)`);
      // the peregrine family at the church (viewer/falcons.js, Falcon Lab): ?falcons=0 = none
      if (params.get("falcons") !== "0") {
        import("./falcons.js").then(({ createFalcons }) => createFalcons({ church: m, heightAt: (x, z) => (world.tiles.length ? world.heightAt(x, z) : -1e9) })).then((fam) => {
          scene.add(fam.group);
          window.__falcons = fam; falconsReady = fam;
          window.__falconsOn = (v) => { falconsOn = v; };   // A/B timing (debug/gpuAB.js alternate)
          updaters.push((camPos, cam) => { fam.enabled = lod.visible && falconsOn; fam.update(cam); });
          log(`falcons: the Saint-Job family (female, tiercel, 3 eyases; the eyrie ${fam.nestTris[0]} tris) - ?falcons=0 to leave them out`);
        }).catch((e) => log(`falcons: ${e.message}`));
      }
    }).catch((e) => log(`Saint-Job model failed (${e.message}): the UrbIS solid is hidden, reload with ?stjob=0`));
  }
  // BOOT ORDER (perf audit step 10): the downloads and the systems below start TOGETHER, not one after another (on the
  // live site each await was a round trip: the ground textures were asked for at 12.7 s, the first tile at 16.3 s).
  // Only the first consumer waits for what it needs: the library's textures before the kit and the landmarks make
  // their materials, the landmarks' notes (the UrbIS solids they hide, the Wolvendael pond) before the tile worker
  // builds a tile, the ground textures before the first tile's terrain. ?bootorder=old: the sequence as before (A/B).
  const OLD_ORDER = params.get("bootorder") === "old";
  const groundP = OLD_ORDER ? null : loadGroundTextures(renderer);
  const trackP = params.get("trackprofile") === "0" ? null : () => loadTrackProfile(new URL("../data/transit/tram_profile.json", import.meta.url)).catch((e) => { log(`tram profile: ${e.message}`); return null; });
  const trackEarly = OLD_ORDER || !trackP ? null : trackP();
  bootStage("materials");
  await libTex;                                                    // the library's textures before its first consumer
  await pavingTex;                                                 // the street textures before the first road material
  const together = (fns) => (OLD_ORDER ? fns.reduce((p, f) => p.then(f), Promise.resolve()) : Promise.all(fns.map((f) => f())));
  await together([
    () => cityKit.start({ scene, updaters, log }),                   // ?kit=1: the façade kit (before the first tile and the warm-up)
    () => cityStreetLife.start({ scene, updaters, log, renderer }),            // the street life (shop names, plates, numbers, stops), ?streetlife=0 off
    () => cityFurniture.start({ scene, updaters, log }),             // benches, bike hoops / boxes, bins, glass banks (viewer/furniture2/), ?furniture=old off
    () => cityTLights.start({ scene, updaters, log }),               // the Blender traffic lights (viewer/tlights/), ?tlights=old off
    () => cityStreetKit.start({ scene, updaters, log }),             // road signs, plate posts, Villo stations (viewer/streetkit/), ?streetkit=old off
    () => cityTwoWheelers.start({ scene, updaters, log }),           // parked / traffic two-wheelers (models load ~6 s later), ?twowheelers=0 off
    () => cityGardens.start({ scene, updaters, log }),               // front-garden walls, railings, gates, hedges (viewer/gardens/), on by default, ?gardens=0 off
    () => cityPlants.start({ scene, updaters, log }),                // shrubs, bed plants, beds, window boxes (viewer/plants/), ?plants=0 off
    () => cityIvy.start({ scene, updaters, log }),                   // ivy on walls, climbers on railings (viewer/plants/cityIvy.js), ?ivy=0 off
    () => cityStops.start({ scene, updaters, log }),                 // the STIB shelters / poles and the ad panels (viewer/stops/), ?stops=old off
    () => cityFuel.start({ scene, updaters, renderer, log }),        // the petrol stations (viewer/fuel/), ?fuel=old off
    () => cityRoofs.start({ scene, updaters, log }),                 // the roof tops: stacks, parapets, roof windows, solar, roof furniture (viewer/roofs/), ?roofs=old off
  ]);
  bootStage("landmarks");
  setBootStart(bounds, Math.max(0, Math.min(2, +(params.get("ring") ?? 1))));   // boot2: the ring the boot loads (bootGate.js)
  const heroes = [];
  // the Chapelle de Stalle + its interior cell (tools/blender/stalle*.py, viewer/stalleCity.js) behind ?stalle=1
  if (params.get("stalle") !== "0") heroes.push(() => addStalle({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, getView: () => ({ camera, lighting }), getThird: () => third }));
  // The Uccle town hall (tools/blender/townhall.py, viewer/townhallCity.js) in place of its UrbIS solid, behind
  // ?townhall=1 for now (its BU_ID joins HIDE_BU_IDS before the first tile is built)
  if (params.get("townhall") !== "0") heroes.push(() => addTownHall({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // The Villa van Buuren (tools/blender/vanbuuren.py, viewer/vanbuurenCity.js) in place of UrbIS solid 550409 only,
  // behind ?vanbuuren=1 for now
  if (params.get("vanbuuren") !== "0") heroes.push(() => addVanBuuren({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, renderer }));
  // The villa on Avenue du Prince d'Orange (tools/blender/villa.py, viewer/villa/villaCity.js): a fictional modern villa
  // in place of UrbIS solid 543176; gate, garage, pool, a streamed interior; ?villa=0 off
  if (VILLA_ON) heroes.push(() => addVilla({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, renderer, getView: () => ({ camera, lighting }), getThird: () => third }));
  // The Château de Wolvendael (tools/blender/wolvendael_chateau.py, viewer/wolvendaelCity.js) in place of UrbIS solids
  // 537523 + 538880, and its pond (viewer/water/), behind ?wolvendael=1 for now
  if (params.get("wolvendael") !== "0") heroes.push(() => addWolvendael({ scene, updaters, hide: HIDE_BU_IDS, ponds: PONDS, world, manifest, log, compiler: heroCompiler, renderer, lighting }));
  // The police station, Rue Rouge 17 (tools/blender/police_rouge.py, viewer/policeCity.js) in place of UrbIS solids 528055 +
  // 528772 (BU 1674458), with its yard, behind ?police=1 for now
  if (params.get("police") !== "0") heroes.push(() => addPolice({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, renderer }));
  // The Uccle-Calevoet station building (tools/blender/calevoet_station.py, viewer/calevoetCity.js) in place of UrbIS
  // solid 534568, behind ?calevoet=1 for now
  // the Calevoet pedestrian underpass U1 (tools/blender/underpass.py, viewer/underground/underpassCity.js): its two kiosks
  // in place of UrbIS solids 525169 + 519275, the wells cut in the tile worker, the streamed inside; ?underpass=0 off
  if (UNDERPASS) heroes.push(() => import("./underground/underpassCity.js").then((m) => m.addUnderpass({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, renderer, getThird: () => third })).catch((e) => log(`underpass: ${e.message}`)));
  if (params.get("calevoet") !== "0") heroes.push(() => addCalevoet({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, renderer }));
  // The Papenkasteel / Chateau de Stalle, the castle on the Geleytsbeek (tools/blender/papenkasteel.py, viewer/papenkasteelCity.js)
  // in place of UrbIS solids 528339 + 528019; ?papenkasteel=0 (alias ?geleytsbeek=0) = the UrbIS solids
  if (params.get("papenkasteel") !== "0" && params.get("geleytsbeek") !== "0") heroes.push(() => addPapenkasteel({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler, renderer }));
  // the Eglise Saint-Pierre (tools/blender/stpierre.py, viewer/stpierreCity.js) behind ?stpierre=1
  if (params.get("stpierre") !== "0") heroes.push(() => addStPierre({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // the Russian Orthodox church of Saint-Job (tools/blender/russian.py, viewer/russianCity.js); ?russian=0 = the UrbIS solid
  if (params.get("russian") !== "0") heroes.push(() => addRussian({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // Square des Heros as a hero place (viewer/heros/, docs/landmarks/HEROS.md): the war memorial + steps (tools/blender/heros.py),
  // the dolomite ground, the park cut out of the UrbIS square surface; ?heros=old = the setts plaza as before
  if (HEROS) heroes.push(() => addHeros({ scene, updaters, hide: HIDE_BU_IDS, tile: HEROS_TILE, world, manifest, log, compiler: heroCompiler, renderer }));
  // the Eglise Notre-Dame du Rosaire (tools/blender/rosaire.py, viewer/rosaireCity.js); ?rosaire=0 = the UrbIS solid
  if (params.get("rosaire") !== "0") heroes.push(() => addRosaire({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // The Royal Observatory (tools/blender/observatory.py, viewer/observatoryCity.js) in place of its UrbIS solids,
  // behind ?observatory=1 for now (its solids join HIDE_BU_IDS before the first tile is built)
  if (params.get("observatory") !== "0") heroes.push(() => addObservatory({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // The Eglise Saint-Augustin at Altitude Cent (Forest, just north of Uccle: tools/blender/augustin.py,
  // viewer/augustinCity.js), the skyline landmark; its UrbIS solid is not in the tiles (outside Uccle), nothing hidden
  if (params.get("augustin") !== "0") heroes.push(() => addAugustin({ scene, updaters, world, manifest, log, compiler: heroCompiler }));
  // landmark5 (viewer/landmark5City.js): the Eglise du Sacre-Coeur, Rue Vanderkindere (tools/blender/sacrecoeur.py);
  // ?sacrecoeur=0 = the UrbIS solid
  if (params.get("sacrecoeur") !== "0") heroes.push(() => addLandmark5("sacrecoeur", { scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // ... and the Eglise Saint-Marc, Avenue De Fre (tools/blender/saintmarc.py); ?saintmarc=0 = the UrbIS solid
  if (params.get("saintmarc") !== "0") heroes.push(() => addLandmark5("saintmarc", { scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // castle1 >>> the Chateau Latour de Frein, Rue Engeland 555 (tools/blender/latourdefrein.py, same loader); ?latourdefrein=0 = the UrbIS solid
  if (params.get("latourdefrein") !== "0") heroes.push(() => addLandmark5("latourdefrein", { scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // <<< castle1
  // the public art kit (viewer/publicart/, docs/publicart/PUBLIC_ART_KIT.md): the Dix Monolithes, La Victoire, the Gobert
  // memorial, the milestones and the Charles V stones; ?art=old = the city without them (the monoliths' UrbIS boxes back)
  if (params.get("art") !== "old") heroes.push(() => addPublicArt({ scene, updaters, hide: HIDE_BU_IDS, world, manifest, log, compiler: heroCompiler }));
  // (claude/places2) the park kit's playground pieces in the city's playgrounds (viewer/playgroundCity.js, data/overrides.json
  // playgrounds: the Chênaie garden in front of Le Pigeon Noir); in the background; ?places2=old = none
  if (params.get("places2") !== "old") heroes.push(() => { loadOverrides(DATA).then((ov) => addPlaygrounds({ scene, updaters, world, manifest, log, compiler: heroCompiler, overrides: ov, params })).catch((e) => log(`playgrounds failed (${e.message}): reload with ?places2=old`)); });
  // the Christmas layer (viewer/christmas/, docs/CHRISTMAS.md): 1 Dec - 6 Jan (the real date or ?day=), ?xmas=1 on, ?xmas=0 off:
  // the firs on Place de Saint-Job and the Parvis Saint-Pierre, garlands across the shopping streets, shopfront swags,
  // door wreaths, lamp-post snowflakes; emissive only (no light added). Loads in the background (does not hold the boot),
  // at LOW fetch priority, and only after the cover when no decorated area is in the boot's ring (bootGate.js whenXmasNeeded)
  if (xmasActive(params)) heroes.push(() => {
    window.__xmasPending = true;                    // (?quick=1: quickReady waits until the layer is in or has failed)
    // (claude/xmasreview, rule xmas-low-priority) the layer's modules (xmasCity.js, xmasKit.js, the GLTF / meshopt
    // loaders) are fetched only now: outside the season the boot loads no Christmas code beyond the date switch
    whenXmasNeeded().then(() => import("./christmas/xmasCity.js")).then(({ addChristmas }) => addChristmas({ scene, updaters, world, manifest, log, compiler: heroCompiler, renderer, params }))
      .catch((e) => log(`christmas failed (${e.message}): reload with ?xmas=0`)).finally(() => { window.__xmasPending = false; });
  });
  await together(heroes);                                          // (each awaits only its notes; the models load in the background)
  // flags on the town hall balcony (viewer/flagsCity.js), behind ?flags=1 (needs ?townhall=1); in the background
  // ... and the Lycée Français's three (viewer/lyceeFront.js: once tile F7 has built the poles; ?cortenbosch=old none)
  if (CORTENBOSCH && params.get("flags") !== "0") lyceeFront.flags({ scene, updaters, renderer, compiler: heroCompiler, params, log }).catch((e) => log(`lycée flags failed: ${e.message}`));
  if (EMBASSYFLAGS) embassyFlags.start({ scene, updaters, renderer, compiler: heroCompiler, params, log }).catch((e) => log(`embassy flags failed: ${e.message} (?embassyflags=0: none)`));
  if (TIMBER) timberFence.start(scene);
  if (PARKFENCE) parkFence.start({ scene, updaters, world, compiler: heroCompiler, log }).catch((e) => log(`park fences failed: ${e.message} (?parkfence=0: none)`));
  // (billboards) the big ad boards on gables and roofs, invented posters, the trivision prisms turning (viewer/billboards.js; ?billboards=0 none)
  if (BILLBOARDS) billboards.start({ scene, updaters, compiler: heroCompiler, log }).catch((e) => log(`billboards failed: ${e.message} (?billboards=0: none)`));
  if (params.get("flags") !== "0") addFlags({ scene, updaters, renderer, compiler: heroCompiler, log, params }).catch((e) => log(`flags failed: ${e.message}`));
  // the tram tracks' smooth vertical profile, before the first tile's rails (?trackprofile=0: the old per-point ground)
  // the tile worker starts on the start tile and its ring NOW (the hide list and the ponds are complete): it builds them
  // one after another while the main thread does the rest of the boot (it waited idle for the warm-up before)
  if (!OLD_ORDER) bootPrefetch(manifest, entry);
  // the camera, the sky and the post pipeline now, then ONE forced frame of what is already in the scene (the kit, the
  // street life, furniture, gardens, stops, cars, lamps, the sky; warmup.js warmNow) WHILE the worker builds the first
  // tiles: its node builds run now (the main thread idled here) and its pipelines compile in parallel meanwhile; the
  // boot warm-up's forced frames then find them built. (Not compileAsync: it keeps at most 16 pipelines in flight, 8.5 s
  // for the same scene, and the compile queue waited behind it.)
  // ---- boot3 (docs/BOOT.md section 5): the boot goes on once the pipeline is SET UP; the early warm-up's chunks keep running
  // beside the neighbours' loading (they interleave with the frames and the tile landing as before) and the boot warm-up
  // waits for them (earlyWarm, below). It held the "neighbours" stage 2-4 s after the first tile. ?earlygate=old: before
  const EARLY_GATE_OLD = params.get("earlygate") === "old";
  let earlyWarm = null;
  // ---- /boot3
  if (!OLD_ORDER && params.get("early") !== "0") pipeReady = setupPipe().then(() => { earlyWarm = earlyWarmUp(); return EARLY_GATE_OLD ? earlyWarm : null; });
  const earlyWarmUp = async () => {
    if (!bootPipes) return;
    bootStage("shaders");
    const draw = () => (pipe ? pipe.render(null) : renderer.render(scene, camera));
    // boot2: in chunks with the GPU drained between them (the loading screen keeps moving), ?warmchunk=0: one frame
    const chunk = params.get("warmchunk") === "0" ? 0 : Math.max(1, +(params.get("warmchunk") || 40));
    draw.device = renderer.backend?.device;
    const w = chunk ? await warmNowChunked(scene, draw, { chunk, drainEvery: EARLY_PACE_OLD ? 1 : 0 }) : warmNow(scene, draw);   // (perf8 ?earlypace=old: the GPU drained after every chunk)
    log(`early warm-up: ${w.drawables} drawables built in ${w.ms} ms${w.frames ? ` (${w.frames} chunks)` : ""} (their pipelines compile in parallel while the first tile builds)`);
  };
  if (trackP) trackProf = await (trackEarly ?? trackP());
  // the ground's cover textures (viewer/materials/groundTex.js; ?groundtex=0: the procedural ground), before the first tile
  setGroundTextures(await (groundP ?? loadGroundTextures(renderer)));
  bootStage("tiles");
  const T0 = await loadTile(entry, { layers, contourOn, verbose: true });
  bootStage("tile");
  world.tiles.push(T0);
  const { hm, roads, net } = T0;
  if (params.get("trams") !== "0") {
    try {
      tramLine = await createTramLine(new URL("../data/transit/stib-92.json", import.meta.url), scene, movingGround, trackProf, roadOffFor(world.tiles[0].hm, () => false), MOVGROUND ? oneDeckY : null);
      for (const t of world.tiles) tramLine.snapTile(t.name, t.feats, t.bounds);
      updaters.push(tramLine.update);
      cityNight?.setTram(tramLine);                     // ?night=1: a tram passing a shadowed lamp re-renders its shadow map
      tramLine.update(new THREE.Vector3(cx, 0, cz));
      log(tramLine.info());
    } catch (e) { log(`tram line: ${e.message}`); }
  }
  if (TRAINS) {
    const rail = await railP;
    if (rail) {
      const { loadBridge, placeBridge, warmBridge, deckHeightFn } = await import("./rail/bridgeModel.js");
      const BRIDGES = (await import("./rail/railData.js")).heroBridgeNames(BRIDGES2);
      window.__bridgeNames = BRIDGES;                    // (the falcon waits for each one's proxy: viewer/falconFlight/proxyWatch.js)
      const { openParallelPipelines } = await import("../vendor/engine/parallelPipelines.js");
      for (const name of BRIDGES) {
        whenNeeded(name === "stjob" || name === "calevoet" ? `rail:${name}` : name).then(() => loadBridge(name)).then(async (b) => {   // boot2: far ones after the cover
          const pb = placeBridge(b, { smooth: SMOOTH });
          // a road bridge: its deck carries walk / drive heights, its parapets block the car
          if (b.info.kind === "road_over_rail") {
            world.decks.push(deckHeightFn(b.info));     // its parapets: viewer/heroColliders.js (?colfix=0: the old hand-made rings)
            if (!COLFIX) { const cols = (await import("./rail/bridgeModel.js")).roadBridgeColliders(b.info); if (window.__driver) window.__driver.addStatic(cols); else (window.__pendingStatics ??= []).push(cols); }
          }
          // shaders (+ fading copies) and the shadow pass built before it shows (nothing compiled on a frame)
          const tw = performance.now();
          for (let i = 0; i < 200 && !compileFor && params.get("precompile") !== "0"; i++) await new Promise((r) => setTimeout(r, 100));
          // perfgame round 6 (?farlodmerge=1, off by default): the far level in one draw (viewer/farMerge.js)
          if (FAR_MERGE) await mergeFarLevel(pb.levels[pb.levels.length - 1], { renderer, aoTex: b.aoTex, name: `bridge ${name}` }).then((r) => r && log(`bridge ${name}: far LOD ${r.before} -> ${r.after} draws (${r.slots} slots, means baked)`)).catch((e) => log(`bridge ${name} far merge: ${e.message}`));
          const warm = await warmBridge(pb, { compile: heroCompiler() ?? compileFor, renderer, scene, openParallel: renderer.backend?.isWebGPUBackend ? openParallelPipelines : null }).catch((e) => ({ ms: performance.now() - tw, err: e.message }));
          scene.add(pb.group);
          window.__bridges ??= {}; window.__bridges[name] = { b, pb, warm };
          const p = b.placement.position;
          const home = manifest.tiles.find((t) => p.x >= t.bounds.x[0] && p.x < t.bounds.x[1] && p.z >= t.bounds.z[0] && p.z < t.bounds.z[1])?.name;
          let n = 0;
          updaters.push((camPos) => {
            pb.update(camPos);
            if (n++ % 30) return;
            pb.group.visible = world.tiles.some((t) => t.name === home) || liteShown(scene, home);
          });
          log(`${b.info.kind === "road_over_rail" ? "road bridge" : "railway bridge"} ${name} (${b.info.urbis}, ${b.info.kind === "road_over_rail" ? `${b.info.road} over ${b.info.line}` : `${b.info.line} over ${b.info.road}`}): LODs ${b.lods.map((l) => Math.round(l.tris)).join(" / ")} triangles; warmed in ${Math.round(warm.ms)} ms${warm.err ? ` (${warm.err})` : ""}`);
        }).catch((e) => log(`bridge ${name}: ${e.message}`));
      }
      if (!QUICK || QUICK.with("trains")) try {   // (?quick=1: the trains only with &with=trains)
        const { createTrains } = await import("./rail/trains.js");
        const trains = await createTrains({ rail: rail.doc, parent: scene, clock: tramLine ? () => tramLine.clockSecs : null });
        updaters.push((camPos, cam) => trains.update(camPos, cam));
        trains.update(new THREE.Vector3(cx, 0, cz));
        window.__trains = trains;
        log(trains.info());
      } catch (e) { log(`trains: ${e.message}`); }
    }
  }
  // the road tunnels under the Linkebeek embankments (viewer/rail/tunnelModel.js; the ground through them: the tile worker)
  if (TUNNELS) import("./rail/tunnelModel.js").then(async ({ addTunnels }) => {
    const { openParallelPipelines } = await import("../vendor/engine/parallelPipelines.js");
    await addTunnels({ scene, world, manifest, updaters, compile: () => compileFor, renderer, log, smooth: SMOOTH,
      openParallel: renderer.backend?.isWebGPUBackend ? openParallelPipelines : null });
  }).catch((e) => log(`tunnels: ${e.message}`));
  const cy = hm.ground(cx, cz);

  // UI
  for (const el of document.querySelectorAll("[data-layer]")) el.addEventListener("change", () => { layers[el.dataset.layer].visible = el.checked; });
  $("contours").addEventListener("change", (e) => { contourOn.value = e.target.checked ? 1 : 0; });

  // the orbit / inspection camera (viewer/orbitCam.js, docs/ORBITCAM.md): pivot under the cursor, zoom to the cursor,
  // ground pan, F / double-click frames, RMB + WASD flies, no clipping into the ground or buildings;
  // ?orbitcam=old: three's OrbitControls as before. ?orbitheroes=0: picks / collides with the height fields only
  const ORBITCAM_OLD = params.get("orbitcam") === "old";
  const controls = ORBITCAM_OLD ? new OrbitControls(camera, renderer.domElement)
    : new InspectControls(camera, renderer.domElement, { field: cityField(world), target: new THREE.Vector3(),
      blocked: () => !!(window.__game?.hud?.menuOpen || window.__game?.promptOn || window.__map?.full?.open),   // (a menu / a game prompt's E / the full map has the keys)
      keyMove: params.get("orbitcam2") !== "old",            // orbitcam2: WASD / QE / PgUp-PgDn move without the right button (?orbitcam2=old: RMB only)
      // (the landmark BVHs start building on the camera's first pick / move, not at boot: ~0.2 s of worker time then)
      heroes: params.get("orbitheroes") === "0" ? () => [] : ((m) => () => (m ??= heroBVHs(log)).values())(null) });
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  window.__orbitcam = controls;
  // orbitcam2: the controls card ("?" bottom left, the ? key; once by itself on the first visit; ?orbitcam2=old: none)
  if (!ORBITCAM_OLD && params.get("orbitcam2") !== "old") import("./orbitHelp.js").then(({ createOrbitHelp }) => {
    const help = createOrbitHelp({ isOrbit: () => { try { return controls.enabled && !walker.on && !flyer.on && !driver.on && !third?.on; } catch { return false; } },   // (false until the modes exist)
      blocked: () => !!(playLoader.active || window.__game?.hud?.menuOpen || window.__map?.full?.open) });
    controls.onHelp = () => help.toggle();
    window.__orbitHelp = help;
  }).catch((e) => log(`orbit help: ${e.message}`));
  const walker = new Walker(camera, renderer.domElement, world);
  walker.scene = scene;
  world.hide = COLFIX ? HIDE_BU_IDS : [];  // the UrbIS solids the landmarks replace (out of the colliders on foot too)
  const atP = params.get("at")?.split(",").map(Number);
  const start = atP?.length === 2 ? roadStart(roads, atP[0], atP[1], bounds)
    : TILE === "I6" ? roadStart(roads, 1153.1, 540.1, bounds) : roadStart(roads, cx, cz, bounds);   // ?at=, else Place de Saint-Job on I6
  if (!start) $("btnWalk").disabled = true;
  const yawP = params.get("yaw");                                        // ?yaw=deg: walk facing (0 = -z / north-ish, 90 = -x)
  const walk = () => { if (!start) return; if (third?.on) third.stop(); flyer.stop(); driver.stop(); controls.enabled = false; walker.start(start.x, start.z, yawP != null ? +yawP * Math.PI / 180 : start.yaw); };
  // fly mode: the falcon flight (viewer/falconFlight/cityFlyer.js: the flight model, the air, the pigeons, the strike, in
  // the streaming city; docs/FALCON_FLIGHT.md "In the city"); ?falcon=old: the old arcade flight (viewer/flight.js)
  const OLD_FLIGHT = params.get("falcon") === "old";
  let openParallelFly = null;
  const flyer = OLD_FLIGHT ? new Flyer(camera, renderer.domElement, scene, world)
    : new CityFlyer(camera, renderer.domElement, scene, world, { manifest, base: DATA, hide: HIDE_BU_IDS, log, params, lighting, renderer, compiler: heroCompiler,
      openParallel: renderer.backend?.isWebGPUBackend ? (...a) => (openParallelFly ? openParallelFly(...a) : null) : null });
  if (!OLD_FLIGHT) { import("../vendor/engine/parallelPipelines.js").then((m) => { openParallelFly = m.openParallelPipelines; }); updaters.push((camPos) => flyer.tick(camPos)); }
  window.__flyer = flyer;
  let flyerGltf = null;
  // the bird model: models/bird/bird.glb (the owner's, with its animations), or ?bird=<url>; the placeholder
  // stays when there is none. ?birdscale= if the model is not in metres, ?birdfwd=+z|-z|+x|-x for its nose axis.
  if (OLD_FLIGHT) (async () => {
    const dir = new URL("../models/bird/", import.meta.url).href;
    const cfg0 = await fetch(dir + "bird.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const url = params.get("bird") || dir + (cfg0.model || "bird.glb");
    try {
      const head = await fetch(url, { method: "HEAD" });
      if (!head.ok) return;
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(url);
      // its settings beside it (models/bird/bird.json: nose axis, scale, clip names); the URL overrides them
      const cfg = params.get("bird") ? {} : cfg0;
      const clips = flyer.setModel(gltf, { scale: +(params.get("birdscale") ?? cfg.scale ?? 1), forward: params.get("birdfwd") || cfg.forward || "-z", clips: cfg.clips });
      log(`bird: ${url.split("/").pop()}, clips ${JSON.stringify(clips)}`);
      flyerGltf = gltf;
      // the player is the family's young of the year (the nest start): juvenile plumage (bird.json playerSkin,
      // models/bird/juvenile.jpg on peregrine.glb's UVs; ?birdskin=adult = the adult's) and a perched pose
      if (!params.get("bird")) {
        const { perchClipFor } = await import("./falcons.js");
        flyer.addPerchClip(perchClipFor(gltf.scene));
        const skin = params.get("birdskin") === "adult" ? null : cfg0.playerSkin;
        if (skin) {
          const tex = await new THREE.TextureLoader().loadAsync(dir + skin);
          tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
          gltf.scene.traverse((o) => { if (o.isMesh && o.material?.map) { o.material.map = tex; o.material.needsUpdate = true; } });
        }
      }
    } catch (e) { log(`bird model: ${e.message}`); }
  })();
  // from the Saint-Job eyrie (the nest start: the young falcon's first flight, viewer/flight.js startFromNest), or
  // ?flystart=spire: the tip of the spire (data/overrides.json flyStart), else above the walk start
  const fly = async () => {
    if (third?.on) third.stop(); walker.on = false; driver.stop(); controls.enabled = false;
    // (at boot, ?view=fly: wait up to 15 s for the family and the bird to load)
    for (let i = 0; i < 150 && (!falconsReady || (OLD_FLIGHT && !flyerGltf)) && params.get("falcons") !== "0" && params.get("flystart") !== "spire"; i++) await new Promise((r) => setTimeout(r, 100));
    if (!OLD_FLIGHT) await flyer.ready.catch(() => {});
    // (rule falcon-gym "the v2 in the city") the default v2 falcon, swapped in at the first flight of a page that booted
    // the current bird (not a falcon page: no v2 load in the plain city / the police game until someone flies)
    if (!OLD_FLIGHT) await flyer.ensureModel?.().catch(() => {});
    // the intro plays in view: not under the boot cover
    for (let i = 0; i < 600 && !document.getElementById("cover")?.classList.contains("gone"); i++) await new Promise((r) => setTimeout(r, 100));
    const fam = falconsReady;
    if (fam && params.get("flystart") !== "spire" && (flyerGltf || !OLD_FLIGHT)) {
      const { FALCON_SIZES } = await import("./falcons.js");
      const sp = fam.spots.hop, L = fam.perch.ledge;
      const scrape = fam.toWorld(fam.nestPoint(sp.pos.x, sp.pos.y, sp.pos.z));
      const ledge = fam.toWorld(L.pos.clone());
      const out = L.facing.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), fam.group.rotation.y);
      const span = 6.44 * +(params.get("birdscale") ?? 0.42);
      fam.makeRoom();
      flyer.startFromNest({ scrape, ledge, out, life: FALCON_SIZES.juvenile / span });
      return;
    }
    const fs = (await loadOverrides(DATA)).flyStart;
    if (fs) flyer.start(fs.x, fs.z, Math.atan2(-(fs.toward[0] - fs.x), -(fs.toward[1] - fs.z)), fs.y);
    else { const s = start || { x: cx, z: cz, yaw: 0 }; flyer.start(s.x, s.z, yawP != null ? +yawP * Math.PI / 180 : s.yaw); }
  };
  flyer.onExit = () => setView("stjob");
  // drive mode (viewer/drive/): the hatchback on a street near Saint-Job church (the fly start), ?at=x,z elsewhere
  const driver = new Driver(camera, renderer.domElement, scene, world);
  // (car control round, viewer/drive/movers.js: the trams and trains are solid for the car, the two-wheelers, the walker)
  driver.railSources.push(() => tramLine, () => window.__trains);
  cityNight?.setDriver(driver);                         // ?night=1: the player's car's head / tail lights
  window.__driver = driver;
  cityProps.start({ scene, updaters, driver, log });   // (props: knocked-over street furniture, docs/PROPS.md; ?props=old off)
  cityGrass.pushers = { driver, walker };          // ?grass=1: the car's wheels and the walker lay the grass down
  // every landmark / bridge collides by its own LOD0 (car blocks + character triangles), built once its tiles are in
  // (viewer/heroColliders.js; replaces the hand-made Saint-Job steps and road-bridge parapet rings)
  // (cortenbosch2) the Lycée Français's railing, sliding gate and flag poles (viewer/lyceeFront.js, tile F7) collide like the
  // landmarks: car blocks from their triangles in the 0.3-1.3 m band, the triangles for walk / third person
  if (COLFIX) { const hc = await import("./heroColliders.js"); if (CORTENBOSCH2 && !hc.HERO_ROOTS.includes("lycee-front")) hc.HERO_ROOTS.push("lycee-front"); if (PARKFENCE) for (const n of await parkFence.rootNames()) if (!hc.HERO_ROOTS.includes(n)) hc.HERO_ROOTS.push(n); if (EMBASSYFLAGS) for (const n of await embassyFlags.rootNames()) if (!hc.HERO_ROOTS.includes(n)) hc.HERO_ROOTS.push(n); if (TIMBER) for (const n of await timberFence.rootNames()) if (!hc.HERO_ROOTS.includes(n)) hc.HERO_ROOTS.push(n); if (params.get("places2") !== "old") for (const n of playgroundRootNames(await loadOverrides(DATA), params)) if (!hc.HERO_ROOTS.includes(n)) hc.HERO_ROOTS.push(n); window.__heroCols = hc.createHeroColliders({ scene, world, manifest, driver, log }); }
  else {
    if (params.get("stjob") !== "0") loadStJob().then((m) => driver.addStatic(stjobColliders(m.placement))).catch(() => {});
    for (const cols of window.__pendingStatics ?? []) driver.addStatic(cols);
    window.__pendingStatics = [];
  }
  // ---- motorbike round 2 (docs/MOTO.md): the scooter / Villo modes, ?at= honoured for every vehicle (round 1: an ?at
  // outside the boot tile spawned at Saint-Job: the nearest road was searched in the BOOT tile only)
  let driveAt = null, pendingDriveAt = null;
  const drive = (vehicle = "car") => {      // (vehicle "moto" / "scooter" / "villo": viewer/moto/, docs/MOTO.md)
    // from where the player is (walk / third person / fly): the nearest road of the tile there; else ?at=x,z or Saint-Job
    const here = third?.on ? [third.tp.x, third.tp.z] : walker.on ? [walker.x, walker.z] : flyer.on ? [flyer.x, flyer.z] : null;
    const tileOf = (p) => p && world.tiles.find((t) => p[0] >= t.bounds.x0 && p[0] <= t.bounds.x1 && p[1] >= t.bounds.z0 && p[1] <= t.bounds.z1);
    let T = tileOf(here);
    if (!T && !here && atP?.length === 2) {
      T = tileOf(atP);
      if (!T) { if (driveAt) return driveAt(vehicle); pendingDriveAt = vehicle; return; }   // (stream the ?at tile in first)
    }
    const [px, pz] = T ? (here && tileOf(here) ? here : atP) : atP?.length === 2 ? atP : [1201.6, 549.3];
    const s = (T ? roadStart(T.roads, px, pz, T.bounds) : roadStart(roads, px, pz, bounds)) || start;
    if (!s) return;
    if (third?.on) third.stop(); walker.on = false; flyer.stop(); controls.enabled = false;
    let h = s.yaw + Math.PI;                                       // walk yaw -> car heading (forward = sin h, cos h)
    if (TILE === "I6" && !atP && !T && Math.sin(h) * (1153 - s.x) + Math.cos(h) * (540 - s.z) < 0) h += Math.PI;   // face the church
    const keep = vehicle === "car" ? 1.6 : vehicle === "villo" ? 1.0 : 1.2;
    return driver.start(s.x - Math.cos(h) * keep, s.z + Math.sin(h) * keep, h, vehicle);   // keep right
  };
  const moto = () => drive("moto");
  const rides = (await import("./moto/cityRide.js")).hookRides({ driver, walker, getThird: () => third, drive, updaters, log,
    leaveFoot: () => { if (third?.on) third.stop(); walker.on = false; flyer.stop(); controls.enabled = false; }, focus: () => controls.target,
    onFoot: (m, x, z, h) => { if (m === "third" && third) { third.last = [x, world.walkY(x, z) + 0.6, z, h]; third.resume(); } else walker.start(x, z, h + Math.PI); } });
  const scooter = rides.scooter, villo = rides.villo;
  driver.onExit = () => setView("stjob");
  const views = {
    overview: () => { camera.position.set(cx - 330, cy + 300, cz + 400); controls.target.set(cx, cy, cz); },
    stjob: () => {   // ?at=x,z, else Place de Saint-Job on I6, else the tile centre
      const at = params.get("at")?.split(",").map(Number);
      const [x, z] = at?.length === 2 ? at : TILE === "I6" ? [1153, 540] : [cx, cz], y = hm.surface(x, z);
      const cam = params.get("cam")?.split(",").map(Number);           // ?cam=x,z,height-above-ground
      if (cam?.length === 3) camera.position.set(cam[0], hm.surface(cam[0], cam[1]) + cam[2], cam[1]);
      else camera.position.set(x + 70, y + 45, z + 110);
      // the target 12 m up (a church's body) unless the camera stands at eye level (<= 3 m): then no higher than the
      // camera, or the orbit's polar limit lifts the camera to the target's height (a grass view at 1.7 m ended 16 m up)
      const eye = cam?.length === 3 && cam[2] <= 3;
      controls.target.set(x, eye ? Math.min(y + cam[2], camera.position.y - 0.05) : y + (cam?.length === 3 ? 12 : 0), z);
    },
  };
  let third = null;                       // the third-person character (?view=third), see below
  cityBirds.hook({ walker, driver, getThird: () => third, flyer, getTraffic: () => cityTraffic, camera });   // the birds' threats (docs/BIRDS.md)
  const setView = (v) => {
    // (the inspection camera, already orbiting: a smooth flight to the view, not a cut)
    const wasOrbit = controls.enabled && !walker.on && !flyer.on && !driver.on && !third?.on;
    if (third?.on) third.stop(); walker.on = false; flyer.stop(); driver.stop(); controls.enabled = true;
    controls.glide = wasOrbit; views[v](); controls.update(); controls.glide = false;
    lighting.snapNext = true;
  };
  walker.onExit = () => setView("stjob");
  $("btnOrbit").onclick = () => setView("overview");
  $("btnStJob").onclick = () => setView("stjob");
  $("btnWalk").onclick = walk;
  $("btnFly").onclick = fly;
  $("btnDrive").onclick = () => drive();
  if ($("btnMoto")) $("btnMoto").onclick = moto;
  // B: the motorbike, from any mode (orbit: on the nearest road of the view). FREE ROAM ONLY: a dev key of the key
  // registry (viewer/game/gameKeys.js DEV_KEYS), never in a game (claude/gamekeys)
  bindDev("mode.moto", () => { if (!(driver.on && driver.vehicle === "moto")) moto(); });
  const v0 = params.get("view") || (params.get("at") ? "stjob" : null);   // ?at=x,z&view=walk stands on the nearest road
  if (v0 === "walk") walk(); else if (v0 === "drive") { setView("overview"); drive(); } else if (v0 === "moto" || v0 === "scooter" || v0 === "villo") { setView("overview"); drive(v0); } else if (v0 === "fly") { setView("overview"); fly(); } else setView(v0 === "stjob" ? "stjob" : "overview");
  quickCamera({ camera, controls, world });   // ?quick=1: the camera exactly at the spot (again once its tiles are in: quickReady)
  // third person: a character on foot (viewer/character/cityHook.js, Capsule Lab); the button, ?view=third, the dev panel
  let thirdBoot = null;                   // one start only, however many callers (button, ?view=third, a shared link)
  // villamark: thirdPerson(at) starts AT at = { x, z, bearing? } (radians clockwise from north; none: along the nearest
  // road there), not at the boot tile's road start (the ?at=..&view=third bug: viewer/placeLink.js). An at whose tile
  // is not in yet goes through the teleport (it streams the tile in, then starts third person there).
  let teleportFn = null, pendingThirdAt = null;
  const tileAt = (x, z) => world.tiles.find((t) => x >= t.bounds.x0 && x <= t.bounds.x1 && z >= t.bounds.z0 && z <= t.bounds.z1);
  const atFacing = (at) => { if (at.bearing != null) return at.bearing; const T = tileAt(at.x, at.z), s = T && roadStart(T.roads, at.x, at.z, T.bounds); return s ? -s.yaw : 0; };
  // hold the character at (x, z) until its colliders there are built (cityHook sync), then stand it on them
  const settleThird = async (x, z, yaw) => {
    const top = world.heightAt(x, z) + 40;
    for (let i = 0; i < 80 && !(third.world.ray(x, top, z, 0, -1, 0, 80) < Infinity); i++) { third.tp.start(x, world.walkY(x, z) + 0.6, z, yaw); await new Promise((r) => setTimeout(r, 100)); }
    const hit = third.world.ray(x, top, z, 0, -1, 0, 80);
    third.tp.start(x, (hit < Infinity ? top - hit : world.walkY(x, z)) + 0.05, z, yaw);
  };
  const thirdPerson = async (at = null, { lazy = false } = {}) => {   // lazy (the kit's spawn, ?spawnboot): see SPAWNBOOT
    if (at && !tileAt(at.x, at.z)) {
      const o = { x: at.x, z: at.z, bearing: atFacing(at), exact: true, mode: "third", name: at.name };
      if (teleportFn) return teleportFn(o);
      pendingThirdAt = o; return;                     // (at boot: the teleport is set up below)
    }
    walker.on = false; flyer.stop(); driver.stop(); controls.enabled = false;
    const b = at ? atFacing(at) : 0, yaw = Math.PI - b;   // (bearing -> the character's yaw, as getPlayer reads it back)
    try {
      if (!third) {
        const st = at ? { x: at.x, z: at.z, yaw: -b } : start;   // (cityHook resume: a walk-yaw start, + PI)
        const ti = performance.now();
        const lz = SPAWNBOOT && lazy;
        third = await (thirdBoot ||= (lz ? loadThirdMod() : import("./character/cityHook.js")).then((m) => { (globalThis.__gameTimes ||= []).push(["third import", Math.round(performance.now() - ti)]); return m.startThirdPerson({ scene, camera, renderer, controls, world, start: st, setView, log, ...(lz ? { lazy: true, manifest } : {}) }); }));
        if (third?.world && driver.movers && !third.world.__rail) { third.world.__rail = true; const { railMoverSource } = await import("./drive/movers.js"); third.world.add(railMoverSource(driver.movers)); }
      }
      else if (at) { third.last = [at.x, world.walkY(at.x, at.z) + 0.6, at.z, yaw]; third.resume(); }
      else third.resume();
      if (at) await settleThird(at.x, at.z, yaw);
    } catch (e) { log(`third person: ${e.message}`); controls.enabled = true; }
  };
  $("btnThird").onclick = () => thirdPerson();
  // ?traffic=1: the moving traffic on the lane graph (viewer/traffic/), updated before the parked fleet so a car pulling
  // out is hidden there in the same frame it appears in the traffic
  if (TRAFFIC) {
    try {
      const { createCityTraffic } = await import("./traffic/cityTraffic.js");
      const { env } = await import("./lighting.js");
      const fpos = { x: 0, z: 0 };
      const focusOf = () => {
        if (third?.on) { fpos.x = third.tp.ctl.pos[0]; fpos.z = third.tp.ctl.pos[2]; }
        else if (flyer.on) { fpos.x = flyer.x; fpos.z = flyer.z; }
        else if (driver.on) { fpos.x = driver.x; fpos.z = driver.z; }
        else if (walker.on) { fpos.x = walker.x; fpos.z = walker.z; }
        else { fpos.x = controls.target.x; fpos.z = controls.target.z; }
        return fpos;
      };
      cityTraffic = createCityTraffic({ scene, renderer, camera, ground: movingGround, night: env.uNight, focus: focusOf,
        driver, getThird: () => third, getTram: () => tramLine, log, compile: compileFor });   // (fix4: its batches compiled one by one)
      for (const [n, g] of trafficTiles) cityTraffic.addTile(n, g);
      cityNight?.setTraffic(cityTraffic);               // ?night=1: its cars' head / tail lights
      const ci = updaters.indexOf(carFleet.update);
      updaters.splice(ci >= 0 ? ci : 0, 0, cityTraffic.update);
      window.__traffic = cityTraffic;
      log(`traffic: on (?traffic=1), ${trafficTiles.size} tile graphs; ?trafficdebug=1 draws the lane graph`);
    } catch (e) { log(`traffic: ${e.message}`); console.error(e); }
  }
  // ?peds=0 off: the people (viewer/pedestrians/cityPeds.js) on the walk graphs, after the traffic (their crossings are
  // its obstacles), updated after it
  if (PEDS) {
    try {
      const m = await import("./pedestrians/cityPeds.js");
      const fp = { x: 0, z: 0 };
      const pedFocus = () => {
        if (third?.on) { fp.x = third.tp.ctl.pos[0]; fp.z = third.tp.ctl.pos[2]; }
        else if (flyer.on) { fp.x = flyer.x; fp.z = flyer.z; }
        else if (driver.on) { fp.x = driver.x; fp.z = driver.z; }
        else if (walker.on) { fp.x = walker.x; fp.z = walker.z; }
        else { fp.x = controls.target.x; fp.z = controls.target.z; }
        return fp;
      };
      await m.cityPeds.start({ scene, renderer, camera, ground: movingGround, focus: pedFocus, driver, getThird: () => third, getTram: () => tramLine, getTraffic: () => cityTraffic, log });
      cityPeds = m.cityPeds;
      for (const [n, t] of pedTiles) cityPeds.addTile(n, t.packed, t.extra);
      const ti = cityTraffic ? updaters.indexOf(cityTraffic.update) : -1;
      updaters.splice(ti >= 0 ? ti + 1 : updaters.length, 0, (camPos, cam) => cityPeds.update(camPos, cam));
    } catch (e) { log(`people: ${e.message}`); console.error(e); }
  }
  // (villamark) ?at=x,z&view=third: the character AT x, z facing ?heading / ?look (?atthird=old: the road start as before)
  const AT0 = parseAt(params);
  if (v0 === "third") thirdPerson(AT0 && params.get("atthird") !== "old" ? { x: AT0[0], z: AT0[1], bearing: atBearing(params, AT0[0], AT0[1]), name: PLACE?.fr ?? PLACE?.name } : null);
  // ?interior=1: the pilot interior cell (viewer/interior/cityInterior.js; Interior Lab first)
  if (params.get("interior") === "1") import("./interior/cityInterior.js").then((m) => m.startCityInterior({ scene, renderer, camera, lighting, updaters, getThird: () => third, log })).catch((e) => log(`interior: ${e.message}`));

  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  });

  let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0, frames = 0;
  let stateFreeze = false;       // the smoothness harness (viewer.stateAt): LOD and shadow state set by hand
  const info = renderer.info;
  // GPU time: r187's resolve returns the total of every pass (shadows, scene, post) of the LAST frame
  // it has queries for (each query uid ends in ":f<frame>"), and keeps per-pass times in
  // backend.timestampQueryPool.render.timestamps. fps is capped by vsync; this is the number to watch
  // for headroom (16.7 ms = the 60 Hz budget).
  const gpu = { avg: 0, worst: 0, worstWin: 0, winT: 0, samples: [], pending: false };
  const sampleGpu = () => {
    if (!gpuTiming || gpu.pending || !renderer.backend.trackTimestamp) return;
    gpu.pending = true;
    renderer.resolveTimestampsAsync("render").then((ms) => {
      if (typeof ms === "number" && ms > 0) {
        const per = ms;
        pipe?.upscale?.gpuSample(per);       // --- upscale: the dynamic resolution's input
        gpu.avg = gpu.avg ? gpu.avg * 0.9 + per * 0.1 : per;
        gpu.worstWin = Math.max(gpu.worstWin, per);
        gpu.samples.push(per); if (gpu.samples.length > 600) gpu.samples.shift();
        const now = performance.now();
        if (now - gpu.winT > 1000) { gpu.worst = gpu.worstWin; gpu.worstWin = 0; gpu.winT = now; }
      }
    }).catch(() => {}).finally(() => { gpu.pending = false; });
  };
  // Render pipeline: AO + reflections + bloom + grade (?fx=0: plain render, for slow machines)
  await (pipeReady ?? setupPipe());                   // the sky, the post pipeline and compileFor (set up before the first tile: see above)
  // ---- WEATHER (viewer/weather/cityWeather.js): one Weather + its systems; clear on load = the city as before
  cityWeather.start({ scene, renderer, camera, lighting, updaters, world, pipe, log }).catch((e) => log(`weather: ${e.message}`));
  cityWeather.movers = { driver, walker, third: () => third, traffic: () => window.__traffic };   // snowtracks: who stamps the snow
  // (claude/chimney, rule chimney-smoke-winter) winter chimney smoke from the roof kit's pots / cowls: one draw, the cold
  // season only (SEASON.day), ?chimneysmoke=0 none (viewer/roofs/chimneySmoke.js)
  if (cityRoofs.on) chimneySmoke.start({ scene, updaters, lighting, weather: cityWeather, log });
  // ---- AUTUMN LEAVES (claude/leaves, viewer/leaves/cityLeaves.js, docs/LEAVES.md): on the weather's overhead map
  { let falconObj = null, falconLook = -1e9;
    cityLeaves.movers = { driver, walker, third: () => third, traffic: () => window.__traffic,
      falcon: () => { if (!falconObj && performance.now() - falconLook > 2000) { falconLook = performance.now(); falconObj = scene.getObjectByName("player-falcon") ?? null; } return falconObj; } }; }
  cityLeaves.start({ scene, renderer, camera, updaters, world, weather: cityWeather, pipe, log }).catch((e) => { cityLeaves.dead = true; log(`leaves: ${e.message}`); });
  // ---- /WEATHER
  // ---- CITY SOUND (viewer/audio/citySound.js, docs/SOUND_CITY.md): the sound engine on the live city (traffic, trams,
  // trains, birds, wind, rain, people, bells, crashes). Nothing is built until the speaker button unmutes the first time;
  // ?citysound=old: the city as before (silent: only the vehicles' / games' own sounds)
  if (params.get("citysound") !== "old") {
    Promise.all([import("./audio/citySound.js"), import("./weather/weatherState.js")]).then(([m, { wx }]) => m.hookCitySound({ soundGate, camera, world, driver,
      getTram: () => tramLine, getTrains: () => window.__trains, getTraffic: () => cityTraffic, getFlocks: () => (cityBirds.on ? cityBirds : null), wx, updaters, log }))
      .catch((e) => log(`city sound: ${e.message}`));
  } else log("city sound: off (?citysound=old)");
  const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
  let mapHook = null;                      // ?map=1: the minimap + full map (viewer/map/cityMap.js), set below
  const hazeHook = lighting.firmament ? (rt, d, size) => lighting.hazeHook(rt, d, size) : null;   // ?haze=0: off
  const dev = { haze: params.get("haze") !== "0" };    // live switches (the dev panel)
  const renderFrame = () => (pipe ? pipe.render(dev.haze ? hazeHook : null) : renderer.render(scene, camera));
  const tsel = $("timeSel");
  for (const k of Object.keys(PRESETS)) tsel.add(new Option(k, k, false, k === timeId));
  tsel.onchange = () => { lighting.apply(tsel.value); pipe?.look(tsel.value); };
  // stepLoop(dt): one frame of the loop with a fixed dt (debug/falconCityFlight.js steps it when the tab's frames are
  // throttled); the animation loop passes nothing
  const stepLoop = (dtFixed = null) => {
    if (flyer.on) focus.set(flyer.x, flyer.pos.y, flyer.z).addScaledVector(camera.getWorldDirection(fwd).setY(0).normalize(), 60);
    else if (walker.on || driver.on) focus.copy(camera.position).addScaledVector(camera.getWorldDirection(fwd).setY(0).normalize(), 45);
    else focus.copy(controls.target);
    const half = flyer.on ? THREE.MathUtils.clamp((flyer.pos.y - world.surface(flyer.x, flyer.z)) * 1.6 + 90, 90, 380)   : walker.on || driver.on ? 80 : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.9, 60, 380);
    const now = performance.now(), dt = dtFixed ?? Math.min((now - last) / 1000, 0.1);
    last = now;
    if (dtFixed === null) pipe?.upscale?.frameSample(dt * 1000);   // --- upscale (claude/sharp): DR lowers the scale only on missed frames
    if (!stateFreeze) lighting.update(camera.position.y, world.surface(camera.position.x, camera.position.z), focus, half, dt);
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    if (third?.on) third.update(dt); else if (flyer.on) flyer.update(dt); else if (driver.on) driver.update(dt); else if (walker.on) walker.update(dt); else controls.update();
    fader.update(dt);
    mapHook?.update(dt);
    if (!stateFreeze) { lodEye.value.copy(camera.position); for (const u of updaters) u(camera.position, camera); }
    renderFrame();
    if (pipe && lighting.firmament) pipe.setExposureFactor(lighting.adapt(dt));
    tlightExposure.value = pipe ? pipe.exposureValue : renderer.toneMappingExposure;   // (the lit signal aspects: hue kept)
    sampleGpu();
    frames++;
    if (frames % 10 === 1 && hud.statsOn) {         // (not while the HUD is folded / hidden: no DOM write)
      const r = info.render;
      $("stats").textContent =
        `${backend}  ${fps.toFixed(0)} fps` + (gpu.avg ? `  GPU ${gpu.avg.toFixed(2)} ms (worst ${gpu.worst.toFixed(1)})` : "") +
        (pipe?.upscale ? `  ${pipe.upscale.hudLine()}` : "") + `\n` +      // --- upscale (claude/sharp): the internal scale
        `draw calls ${r.drawCalls ?? r.calls}  triangles ${(r.triangles / 1000).toFixed(0)}k\n` +
        `cam x ${camera.position.x.toFixed(0)} z ${camera.position.z.toFixed(0)} y ${camera.position.y.toFixed(1)} m TAW` +
        (tramLine ? `\n${tramLine.info().split(". Source")[0]}` : "");
    }
  };
  // perfgame round 2 (?holdthrottle=old): while the play loader holds and the area is still building (tiles, compiles,
  // the far landmarks), only one frame in three is drawn behind it: the compile queue's time slices and the tiles'
  // main-thread steps get the rest of the main thread (the last quiet frames are drawn at full rate: the warm-up)
  let holdSkip = 0, holdThrottle = false;
  const mainLoop = () => { if (holdThrottle && playLoader.active && (holdSkip++ % 3)) return; stepLoop(); };
  renderer.setAnimationLoop(mainLoop);
  // Streaming: full-detail tiles within `ring` of the tile under the player (?ring=, default 1),
  // far-LOD tiles out to `far` (?far=, default 3, 0 = none). Hysteresis of one tile for unloading.
  // One full tile per step (nearest first), then up to two lite tiles. Checked every second.
  const ring = Math.max(0, Math.min(2, +(params.get("ring") ?? 1)));
  const far = Math.max(ring, Math.min(6, +(params.get("far") ?? 3)));
  const T = x1 - x0;
  const centre = (t) => [(t.bounds.x[0] + t.bounds.x[1]) / 2, (t.bounds.z[0] + t.bounds.z[1]) / 2];
  const liteGroup = new THREE.Group();
  liteGroup.name = "far-lod";
  scene.add(liteGroup);
  const lite = new Map();                 // name -> lite tile
  // ?horizon=1 (docs/HORIZON.md, opt-in): the real landscape round Uccle (32 km, one static mesh) under / beyond the
  // tiles, cut per pixel by the drawn tiles' fades (viewer/horizon.js); the camera's far plane goes out to 20 km for it
  if (params.get("horizon") === "1") {
    try {
      const hz = await (await import("./horizon.js")).createHorizon({ scene });
      camera.far = Math.max(camera.far, 20000); camera.updateProjectionMatrix();
      const hzTiles = [];
      updaters.push(() => {
        hzTiles.length = 0;
        for (const t of world.tiles) if (t.groups?.[0]) hzTiles.push({ name: t.name, group: t.groups[0] });
        for (const [n, l] of lite) hzTiles.push({ name: n, group: l.group });
        hz.update(hzTiles);
      });
      window.__horizon = hz;
      log(hz.info());
    } catch (e) { log(`horizon: ${e.message}`); }
  }
  const pending = new Set();
  tileTaken = (n) => pending.has(n) || world.tiles.some((t) => t.name === n);   // (claude/tilespeed, tile-request-once)
  let busy = null, firstLite = !!bootPipes, liteSide = 0;
  const BOOT_LITE_RING = params.get("bootlite") !== "0";          // ?bootlite=0: the boot's tiles as before (A/B)
  let streamJump = false;                 // a map teleport: tiles left behind go at once (no far-tile hand-over first)
  /** Fade a tile's groups out, then dispose it (at once with ?tilefade=0). */
  sunCache.fader = fader;                // (perfgame round 3: the sun shadow cache is redrawn while a tile fades)
  globalThis.__sunCache = sunCache;      // (debug/falconStutter.js: full redraws per frame)
  // (claude/renders, ?sunfadecast=old: every tile event redrew the sun shadow cache) a full tile's AREA (its footprint,
  // 0-250 m TAW: what it adds to the pools too) or a far tile's groups (no casters): a redraw only if it meets the light's box
  const tileArea = (b) => new THREE.Box3(new THREE.Vector3(b.x0, 0, b.z0), new THREE.Vector3(b.x1, 250, b.z1));
  const retire = async (groups, dispose, area = null) => {
    const what = area || groups;
    markSunShadowDirty(what);
    if (!TILE_FADE) { dispose(); markSunShadowDirty(what); return; }
    const px = groups.map(fadeProxies).filter(Boolean);     // fading copies it has none of yet: built first
    if (px.length && compileFor) await compileFor(px, { first: true });
    // falcon2 (?retirewarm=old: the scene pass only, as before): their SHADOW pass too (compileAsync builds none), as a
    // landing tile's (preCompile): a retiring tile's new fading copy built its shadow shader on screen (31-56 ms)
    if (px.length && RETIRE_WARM && shadowWarm) await shadowWarm(px);
    let n = groups.length;
    for (const g of groups) fader.fade(g, -1, () => { if (--n === 0) { dispose(); markSunShadowDirty(what); } });
  };
  const stream = async (liteFirst = false) => {   // liteFirst: skip the full tiles this step (boot warm-up)
    // the manifest tile under (or nearest to) the player / orbit target, loaded or not
    const px = flyer.on ? flyer.x : driver.on ? driver.x : walker.on ? walker.x : controls.target.x, pz = flyer.on ? flyer.z : driver.on ? driver.z : walker.on ? walker.z : controls.target.z;
    const built = manifest.tiles.filter((t) => t.status !== "missing");
    const cell = built.map((t) => {
      const dx = Math.max(t.bounds.x[0] - px, 0, px - t.bounds.x[1]), dz = Math.max(t.bounds.z[0] - pz, 0, pz - t.bounds.z[1]);
      return [dx * dx + dz * dz, t];
    }).sort((a, b) => a[0] - b[0])[0][1];
    const [hx, hz] = centre(cell);
    const here = world.tiles.find((t) => t.name === cell.name);
    const dist = (t) => { const [tx, tz] = centre(t); return Math.max(Math.abs(tx - hx), Math.abs(tz - hz)) / T; };
    const byName = (n) => built.find((m) => m.name === n);
    // perfgame round 2 (?unloadgap=old: unload only 3 tiles away, as before): a full tile goes when the player is more than
    // the ring + UNLOAD_MARGIN m from its edge (the ring's tiles are wanted while within ~T m; 150 m of hysteresis), not
    // 2 tiles beyond the ring: up to 25 full tiles stayed loaded (JS heap 1.9 GB), their draws, shadows and updaters
    const edgeGap = (t) => { const b = byName(t.name)?.bounds; return b ? Math.max(b.x[0] - px, 0, px - b.x[1], b.z[0] - pz, 0, pz - b.z[1]) : 0; };
    // ?quick=1 (docs/QUICKTEST.md): full tiles within the quick radius of the player / orbit target or of the camera only
    const qPts = QUICK ? [[px, pz], [camera.position.x, camera.position.z]] : null;
    const leaving = (t) => QUICK ? !QUICK.wants(byName(t.name), qPts, UNLOAD_MARGIN + 40) : (UNLOAD_GAP ? edgeGap(t) > ring * T + UNLOAD_MARGIN && dist(byName(t.name)) > ring + 0.01 : dist(byName(t.name)) > ring + 1.01);
    for (const t of [...world.tiles]) {
      if (t !== here && leaving(t) && world.tiles.length > 1) {
        world.tiles.splice(world.tiles.indexOf(t), 1);
        // smooth LOD: its far tile first, then the full one fades out over it (no hole, no pop)
        if (TILE_FADE && !streamJump && far > ring && dist(byName(t.name)) <= far + 0.01 && !lite.has(t.name) && !pending.has(t.name)) {
          pending.add(t.name);
          try { const l = await loadLiteTile(byName(t.name), liteGroup); lite.set(t.name, l); fader.fade(l.group, +1); } catch (e) { log(`far tile ${t.name} failed: ${e.message}`); }
          pending.delete(t.name);
        }
        retire(t.groups, t.dispose, tileArea(t.bounds));
        log(`- tile ${t.name}`);
      }
    }
    for (const [n, l] of lite) if (dist(byName(n)) > far + 1.01 || world.tiles.some((w) => w.name === n)) { lite.delete(n); retire([l.group], l.dispose); }
    // (perfgame: among tiles of the same ring step, the one nearest the PLAYER first: the street ahead before the far
    // corner of the ring; ?streamorder=old: the manifest's order)
    const gapP = (t) => Math.max(t.bounds.x[0] - px, 0, px - t.bounds.x[1], t.bounds.z[0] - pz, 0, pz - t.bounds.z[1]);
    const want = built.filter((t) => (QUICK ? QUICK.wants(t, qPts) : dist(t) <= ring + 0.01) && !world.tiles.some((w) => w.name === t.name)).sort((a, b) => (STREAM_ORDER ? Math.round(dist(a)) - Math.round(dist(b)) || gapP(a) - gapP(b) : dist(a) - dist(b)));
    // the worker pool builds the next wanted tiles in parallel (one per worker); builds of tiles no longer wanted go
    for (const key of [...tilePrefetch.keys()]) if (key.endsWith("|0") && !want.some((t) => `${t.name}|0` === key)) { tilePrefetch.delete(key); traceMark(`prefetch dropped ${key}`); }
    if (bootRing) bootRing = bootRing.filter(([e, isLite]) => isLite || want.includes(e));   // the boot prefetch: only tiles still wanted
    if (!liteFirst && workers.length > 1) prefetchTiles(want.filter((t) => !pending.has(t.name)).slice(0, workers.length));
    // (perf audit step 10) the far ring streams ALONGSIDE the full tiles (two at a time, in the background): it used to
    // wait until every full tile was in (~35 s), leaving the view past the ring empty
    if (!liteFirst && want.some((t) => !pending.has(t.name)) && BOOT_LITE_RING) {
      for (const t of built.filter((t) => dist(t) > ring + 0.01 && dist(t) <= far + 0.01 && !lite.has(t.name) && !pending.has(t.name)).sort((a, b) => dist(a) - dist(b)).slice(0, liteSide < 2 ? 2 - liteSide : 0)) {
        pending.add(t.name); liteSide++;
        loadLiteTile(t, liteGroup).then((l) => { lite.set(t.name, l); fader.fade(l.group, +1); }, (e) => log(`far tile ${t.name} failed: ${e.message}`))
          .finally(() => { pending.delete(t.name); liteSide--; });
      }
    }
    if (!liteFirst) for (const t of want) {
      if (pending.has(t.name)) continue;
      pending.add(t.name);
      const t0 = performance.now();
      try {
        world.tiles.push(await loadTile(t, { layers, contourOn, verbose: false }));   // (fades in by itself)
        markSunShadowDirty(tileArea(world.tiles[world.tiles.length - 1].bounds));
        const old = lite.get(t.name);
        lite.delete(t.name);
        if (old) retire([old.group], old.dispose);
        log(`+ tile ${t.name} (${(performance.now() - t0).toFixed(0)} ms)`);
      } catch (e) { log(`tile ${t.name} failed: ${e.message}`); }
      pending.delete(t.name);
      return true;                                // one full tile per step: re-check where the player is
    }
    // far LOD: tiles not loaded in full, within `far`, nearest first (two per step)
    const wantLite = built.filter((t) => dist(t) <= far + 0.01 && (!QUICK || QUICK.farRing > 1) && (!liteFirst || dist(t) > ring + 0.01) && !lite.has(t.name) && !world.tiles.some((w) => w.name === t.name) && !pending.has(t.name))
      .sort((a, b) => dist(a) - dist(b)).slice(0, 2);
    await Promise.all(wantLite.map(async (t) => {
      pending.add(t.name);
      try { const l = await loadLiteTile(t, liteGroup); lite.set(t.name, l); if (firstLite) firstLite = false; else fader.fade(l.group, +1); } catch (e) { log(`far tile ${t.name} failed: ${e.message}`); }
      pending.delete(t.name);
    }));
    if (wantLite.length && !want.length && built.filter((t) => dist(t) <= far + 0.01 && !lite.has(t.name) && !world.tiles.some((w) => w.name === t.name)).length === 0)
      log(`far LOD: ${lite.size} tiles (out to ring ${far}), full: ${world.tiles.map((t) => t.name).join(" ")}`);
    return wantLite.length > 0;
  };
  /** the boot's far tiles: every tile of the start tile's ring (as a far tile) plus the nearest of the far ring, at once */
  const streamBootLites = async () => {
    const [hx, hz] = centre(entry);
    const dist = (t) => { const [tx, tz] = centre(t); return Math.max(Math.abs(tx - hx), Math.abs(tz - hz)) / T; };
    const todo = manifest.tiles.filter((t) => t.status !== "missing" && t !== entry && dist(t) <= ring + 0.01 && !lite.has(t.name) && !pending.has(t.name));
    await Promise.all(todo.map(async (t) => {
      pending.add(t.name);
      try { const l = await loadLiteTile(t, liteGroup); lite.set(t.name, l); if (firstLite) firstLite = false; else fader.fade(l.group, +1); } catch (e) { log(`far tile ${t.name} failed: ${e.message}`); }
      pending.delete(t.name);
    }));
    log(`boot: ${todo.length} far tiles round the start tile under the cover`);
  };
  // every pipeline compiled under the cover before it lifts; streamed tiles then reuse them.
  // One neighbour tile and the first far tiles load under the cover too: the first material built
  // emits its shared TSL functions in a different order than all later ones (same code, other WGSL
  // text, so one more compile), and far tiles have their own shaders.
  let landing = null, lateWarm = null, bootHoldPending = false;
  if (bootPipes) {
    // the tiles streamed under the cover hold their fade (smooth LOD): the warm-up then compiles their fading
    // copies too (lodFade.js fadeVariant); the first far tile does not fade, so its own materials compile
    fader.hold = true;
    // ?earlyshow=1 (perf audit 2026-11-13, NOT the default): the far tiles load after the cover lifts (the reveal is ~5 s
    // sooner, but the start tile then shows alone in the void and the first seconds stutter: measured, not kept)
    bootStage("neighbours");
    if (BOOT_LITE_RING && far > ring) {
      // (perf audit step 10) the start tile's ring comes in as FAR tiles under the cover (orthophoto ground + plain
      // solids: a few hundred ms of worker each, not 3-4 s), so the first view is the start tile in a whole
      // neighbourhood, not alone in the void; the full ring tiles then fade in over them one by one (stream(), the
      // usual far -> full hand-over). Before: one full neighbour + the two nearest far tiles under the cover.
      // and ONE full neighbour (the worker built it right after the start tile): a second full tile emits its shared TSL
      // functions in another order than the first (other WGSL text: new pipelines), so the warm-up must see one, or the
      // first full tile after the cover waited ~4 s on its 15 new pipelines (measured)
      if (!GAME_RING_FULL) await streamBootLites();   // (perf8: a game boot's ring comes in full under the play loader)
      // boot3 (docs/BOOT.md section 5; ?bootfull=1 = before): NO full neighbour under the cover. It was held at fade 0 for
      // the warm-up (the reveal frame showed its far tile anyway) and the cover waited ~4 s for its worker build after the
      // start tile's; now the worker builds it right after the start tile all the same and it streams in after the
      // reveal, its new pipelines compiled before it shows (preCompile): the fill-in a few seconds later, not the cover
      if (ring > 0 && params.get("bootfull") === "1") await stream();
    } else {
      if (ring > 0) await stream();
      if (far > ring && params.get("earlyshow") !== "1") await stream(true);
    }
    // ?interior=1: the interior cell's materials compile under the cover too (stand-in meshes with its exact
    // attribute layouts; the cell streaming in later then builds no shader: viewer/interior/interiorModel.js)
    const interiorWarm = params.get("interior") === "1" ? await import("./interior/interiorModel.js").then((m) => m.interiorWarmup()).catch(() => null) : null;
    if (interiorWarm) scene.add(interiorWarm);
    // the loading scene flies onto the city's first camera meanwhile (viewer/loader/), the readout counts the pipelines
    bootStage("warmup");
    { const d = controls.enabled ? camera.position.distanceTo(controls.target) : 60, at = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(d).add(camera.position);
      landing = window.__loader?.land({ p: camera.position.toArray(), t: at.toArray(), fov: camera.fov }); }
    const tick = setInterval(() => bootStage("warmup", { done: bootPipes.progress.done, total: Math.max(1, bootPipes.progress.started) }), 250);
    await earlyWarm;                                  // boot3: the early warm-up's last chunks (EARLY_GATE_OLD: done long before)
    setRevealCamera(camera.position.x, camera.position.z);   // boot3: the public art's reveal check (bootGate.js)
    // the full tiles' FADING copies (lodFade.js fadeVariant): with the ring as far tiles no full tile fades in under the
    // cover, so the start tile's copies are drawn here (stand-ins, removed after): the next full tiles then compile
    // no new pipeline (measured: the first one after the cover waited 3.3 s on 40 of them)
    // boot3 (docs/BOOT.md section 5): + the held tiles' own materials (lodFade.js ownProxies); the start tile's fading copies
    // (~30 node builds, 1.0-1.5 s of the warm-up's forced frames) are compiled AFTER the cover (warmup.js warmLater): the
    // start tile does not fade until the player leaves it, and a streamed tile's fade compiles what it lacks first
    // (preCompile / retire). ?fadedefer=old: all under the cover, as before
    const FADE_DEFER = params.get("fadedefer") !== "old";
    const fadeWarm = TILE_FADE ? world.tiles.flatMap((t) => t.groups.flatMap((g) => [FADE_DEFER ? null : fadeProxies(g), ownProxies(g)])).filter(Boolean) : [];
    if (TILE_FADE && FADE_DEFER) lateWarm = world.tiles.flatMap((t) => t.groups.map(fadeProxies)).filter(Boolean);
    for (const g of fadeWarm) scene.add(g);
    const w = await warmBoot(renderer, scene, bootPipes, neededAtReveal, { lift: COVER_LIFT }).finally(() => clearInterval(tick));   // (boot3: waits only for the jobs the first view needs, bootGate.js neededAtReveal)
    for (const g of fadeWarm) g.removeFromParent();
    interiorWarm?.removeFromParent();
    fader.hold = false;
    log(`warm-up: ${w.ms} ms (${w.phases}), ${w.warmed} drawables, ${w.parallel} pipelines compiled in parallel, ${w.late} after${w.skipped?.length ? `; still compiling in the background (not in the first view): ${w.skipped.join(", ")}` : ""}`);
  }
  // the hand-over: the loading flight is on the city's first camera (at most 3 s more): the cover (that view) cross-fades
  // into the city's frames from the same camera (index.html #cover.gone, 1.1 s), then the loader's worker stops
  if (landing && !COVER_LIFT && !QUICK) await Promise.race([landing, new Promise((r) => setTimeout(r, 3000))]);   // (perf8: not under the play loader)
  // ---- boot2 (docs/BOOT.md): the cover stays up until the GPU has finished a real frame of the city (Mr.doob: no
  // flash of a half-built frame), then fades (index.html #cover.gone, 1.1 s) while the bar completes
  bootStage("gpu");
  if (!COVER_LIFT) {                                 // (perf8: the play loader opens under the cover: no half-built frame is seen)
    await new Promise((r) => requestAnimationFrame(() => r()));
    try { await renderer.backend.device?.queue.onSubmittedWorkDone(); } catch { /* WebGL2 / lost device */ }
  }
  // ---- /boot2
  bootStage("ready");
  // perfgame: a ?game= boot hands the cover over to the play loader (shown first, under nothing): the game kit starts the
  // game behind it and fades it out once the spawn's area is built (game/kit.js startGame); never the city filling in
  { const g = params.get("game");
    if (PLAY_LOADER && g && g !== "0" && g !== "1") {
      playLoader.open({ title: { police: "Police", falcon: "Falcon" }[g] || "Loading the game", kicker: "Starting the game", still: { falcon: "stjob" }[g] ?? null });   // (claude/wintercard: the falcon game's own card, Saint-Job, in its season)
      window.__playLoaderBoot = true;
      setTimeout(() => { if (window.__playLoaderBoot) { window.__playLoaderBoot = false; playLoader.close(); } }, 120000);   // (a game that never starts)
    } else if (BOOT_HOLD) {
      // perfgame round 2 (?boothold=old): the free-roam boot too: the cover hands over to the play loader, which holds
      // until the view's near tiles and the far landmarks' loads are done (areaReady settle), so the first seconds of the
      // city do not stutter on them (overview 1 % low 8 fps measured before)
      playLoader.open({ title: "Uccle", kicker: "Getting the city ready" });
      bootHoldPending = true;
    } }
  $("cover").classList.add("gone");
  document.body.classList.remove("loading");
  window.__coverAt = performance.now(); traceMark("cover lifted");   // (the boot time, for debug/preflight.js and perf runs)
  coverLifted();                                    // boot2: the far landmarks / bridges start now (bootGate.js)
  // perfgame (docs/PERF_GAME.md): from here on a pipeline the precompiles missed is built async (the object shows a few
  // frames later) instead of stalling the frame on the GPU process (?asyncpipes=old: three's sync path)
  if (params.get("asyncpipes") !== "old") window.__asyncPipes = keepPipelinesAsync(renderer, scene);
  if (params.get("compileboost") !== "old") boostCompile(renderer, () => playLoader.active);   // perfgame round 2
  if (params.get("compileslice") !== "old") window.__fineCompile = fineCompile(renderer, () => playLoader.active, Math.max(1, +(params.get("compileslicems") ?? 4) || 4));   // falconstutter
  // perf8 (?compileflush=old): under the play loader the queued compile jobs are done together in one forced frame (warmup.js)
  setCompileFlush({ active: () => playLoader.active, render: () => (pipe ? pipe.render(null) : renderer.render(scene, camera)), renderer, scene, shadowDirty: (objs) => markSunShadowDirty(objs),
    // (perf5 round 2, flushalone) a flush chunk draws the scene pass alone (its MRT target: the same build keys), not the post chain
    renderScene: () => { if (!pipe?.passTarget) return renderer.render(scene, camera); const rt = renderer.getRenderTarget(), mrt = renderer.getMRT(); renderer.setRenderTarget(pipe.passTarget); renderer.setMRT(pipe.passMRT); try { renderer.render(scene, camera); } finally { renderer.setRenderTarget(rt); renderer.setMRT(mrt); } } });
  // perfgame round 3 (?readysweep=old): the landmarks' pipeline windows (vendor/engine/parallelPipelines.js) wrap three's
  // Pipelines.isReady (called on EVERY draw) and restore what they saw at their open: windows that overlap out of order
  // leave a closed window's wrapper in place for good (~0.1 ms a frame, measured in the drive trace). isReady is only
  // a counter there: the instance override is dropped every 3 s (an open window just stops counting its skipped draws)
  if (params.get("readysweep") !== "old") setInterval(() => { const P = renderer._pipelines; if (P && Object.prototype.hasOwnProperty.call(P, "isReady")) delete P.isReady; }, 3000);
  closeBootWorker();                                // boot3: the boot's second tile worker closes once idle
  // perf8 (?rosweep=old): the stand-ins' render objects (warm-up / precompile / bake proxies no longer in the scene) released
  // with their pipelines and node builds pinned (viewer/roSweep.js): ~270 MB of geometry they kept alive (round 3)
  if (params.get("rosweep") !== "old") window.__roSweep = sweepRenderObjects(renderer, scene, { log });
  // (perf8: queued `last`, behind the ring tiles and the landmarks the play loader waits for; the stand-ins dropped after: heap)
  if (lateWarm?.length) { const n = lateWarm.length; warmLater(renderer, scene, lateWarm, compileFor, { last: true }).then(() => log(`boot3: the start tile's fading copies compiled after the cover (${n} groups)`)).catch((e) => log(`late warm-up: ${e.message}`)).finally(() => { lateWarm = null; }); }
  setTimeout(() => window.__loader?.finish(), 1400 + 1000 * +(params.get("loaderhold") || 0));   // ?loaderhold=s: keep it (hand-over checks)
  // ?impkit=1: the far trees' atlas bakes in the background (a grid row per frame; under the boot cover, where the
  // tiles build without frames, it doubled the boot: 12 -> 28 s). When it is ready its shaders compile off the frame,
  // then every far tree dithers in over the tile fade (viewer/treeKitCity.js show)
  { const tk = treeKit(); if (tk) tk.ready.then(async () => { await tk.show(scene, (o) => (compileFor ? compileFor([o]) : renderer.compileAsync(o, camera, scene))); updaters.push(tk.update); }); }
  const loading = (async () => { while (await stream()); })();   // initial fill around the start tile
  busy = loading.finally(() => { busy = null; });
  setInterval(() => { if (!busy) busy = stream().finally(() => { busy = null; }); }, 1000);
  // gpuStats(): GPU ms per frame over the last ≤600 samples (avg, p50, p95, max), for measurements
  const gpuStats = () => {
    const s = [...gpu.samples].sort((a, b) => a - b), q = (p) => s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null;
    // tmean (claude/xmas3, debug/xmasPerf.js): the mean of the 10-90 % band, finer than p50 under the timestamps' quantum
    const band = s.slice(Math.floor(s.length * 0.1), Math.ceil(s.length * 0.9));
    return { n: s.length, avg: s.length ? +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2) : null, p50: q(0.5), p95: q(0.95), max: q(1), tmean: band.length ? +(band.reduce((a, b) => a + b, 0) / band.length).toFixed(3) : null };
  };
  // gpuPasses(): ms per render pass of the last resolved frame, biggest first (uid minus the frame suffix)
  const gpuPasses = () => {
    const t = renderer.backend.timestampQueryPool?.render?.timestamps;
    if (!t) return null;
    const agg = {};
    for (const [uid, ms] of t) { const k = uid.replace(/:f\d+$/, ""); agg[k] = (agg[k] || 0) + ms; }
    return Object.entries(agg).sort((a, b) => b[1] - a[1]).map(([k, ms]) => [k, +ms.toFixed(3)]);
  };
  // the player and the teleport (the minimap's click-to-teleport, the dev panel's Go to): streams the target tile in
  const mode = () => (third?.on ? "third" : flyer.on ? "fly" : driver.on ? (driver.twoWheel ? driver.vehicle : "drive") : walker.on ? "walk" : "orbit");
  const RIDE = new Set(["drive", "moto", "scooter", "villo"]);
  const dir = new THREE.Vector3();
  const getPlayer = () => {
    const m = mode();
    camera.getWorldDirection(dir);
    const bear = Math.atan2(dir.x, -dir.z);                          // radians clockwise from north (-z)
    let x, z, heading, y;
    if (m === "third") { x = third.tp.x; z = third.tp.z; y = third.tp.y; heading = Math.PI - third.tp.ctl.yaw; }
    else if (m === "fly") { x = flyer.x; z = flyer.z; y = flyer.pos.y; heading = -flyer.yaw; }
    else if (RIDE.has(m)) { x = driver.x; z = driver.z; y = driver.state?.y ?? 0; heading = Math.PI - (driver.state?.heading ?? 0); }
    else if (m === "walk") { x = walker.x; z = walker.z; y = camera.position.y; heading = -walker.yaw; }
    else { x = controls.target.x; z = controls.target.z; y = camera.position.y; heading = bear; }
    const fov = 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect);
    return { x, z, heading, bear, mode: m, alt: y - world.surface(x, z), fov };
  };
  // ---- perfgame: AREA READY (docs/PERF_GAME.md). Resolves when the area round (x, z) is built for play: every full tile
  // within `near` m of the point (the rest of the ring is past the far tiles' hand-over distance: it cross-fades in, the
  // smooth-LOD way), the far ring, no tile fading in, the precompile queue empty (tiles, landmarks, fading copies), no
  // pipeline compiling (asyncPipes.js), and `quiet` consecutive frames rendered so (the frames behind the play loader
  // are the warm-up: whatever the first view draws builds its shader there). Reports progress to the play loader.
  // At most maxMs (a slow machine still gets to play). Returns what it waited for.
  let liteHold = 0, fullHold = 0, bootSettled = false, lastLongFrame = 0;
  const HOLD_PARALLEL = params.get("holdparallel") !== "old";
  const SETTLE_RING = params.get("settlering") !== "old";
  const HOLD_THROTTLE = params.get("holdthrottle") !== "old", SETTLE_ALL = params.get("settlejobs") !== "loads";   // (bootHoldPending: declared before the cover lifts)
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 250) lastLongFrame = performance.now(); }).observe({ type: "long-animation-frame" }); } catch { /* no LoAF: settle on the queue only */ }
  const areaReady = async ({ x, z, near = 300, liteNear = 600, nearModels = 900, quiet = 8, maxMs = 45000, label = "", settle = !bootSettled } = {}) => {
    if (settle) maxMs += 25000;
    const t0 = performance.now();
    traceMark(`hold ${label || "?"} start`);
    // (claude/spawn3 debug) one trace per hold: a second hold with the same label (the falcon start holds twice) gets #2
    let tkey = label || "?"; for (let i = 2; window.__areaTrace?.[tkey]?.end != null; i++) tkey = `${label || "?"}#${i}`;
    ((window.__areaTrace ||= {})[tkey] ||= {}).at = Math.round(t0);
    openHoldWorkers(2);
    const built = manifest.tiles.filter((t) => t.status !== "missing");
    const gap = (t) => Math.max(t.bounds.x[0] - x, 0, x - t.bounds.x[1], t.bounds.z[0] - z, 0, z - t.bounds.z[1]);
    const ctr = (t) => [(t.bounds.x[0] + t.bounds.x[1]) / 2, (t.bounds.z[0] + t.bounds.z[1]) / 2];
    const home = built.find((t) => gap(t) === 0) || built[0], [hx, hz] = ctr(home);
    const ringOf = (t) => { const [tx, tz] = ctr(t); return Math.round(Math.max(Math.abs(tx - hx), Math.abs(tz - hz)) / T); };
    // (only tiles the streaming will load in full: the player's tile's ring)
    // (perfgame round 3, ?settlering=old: not): right after a boot (settle) the WHOLE ring in full: what is left of it
    // would otherwise stream in during the first seconds of play (main-thread slices + compiles: 1 % low 12 fps measured)
    const needFull = built.filter((t) => (gap(t) <= near || (settle && SETTLE_RING)) && ringOf(t) <= ring).map((t) => t.name);
    // the far tiles the first views can reach (within liteNear of the point; the rest of the far ring fades in later, km away)
    const needLite = built.filter((t) => { const [tx, tz] = ctr(t); return Math.max(Math.abs(tx - hx), Math.abs(tz - hz)) / T <= far + 0.01 && gap(t) <= liteNear; }).map((t) => t.name);
    const has = (n) => world.tiles.some((t) => t.name === n);
    const needSet = new Set(needFull);
    let q = 0, frames = 0, maxPipes = 1, maxJobs = 1, restOkAt = null;
    const seenAt = new Map();
    const st = { full: 0, lite: 0, jobs: 0, pipes: 0 };
    while (performance.now() - t0 < maxMs) {
      if (!busy) busy = (async () => { while (await stream()); })().finally(() => { busy = null; });
      // (perfgame round 3, ?holdparallel=old: one full tile at a time) the FULL tiles the area needs, up to 3 at a time
      // beside the stream (which adds one per step, each waiting on its compiles and its main-thread slices: ~2-5 s a
      // tile one after another under the loader, measured)
      if (HOLD_PARALLEL) for (const n of needFull) {
        if (fullHold >= 3) break;
        if (has(n) || pending.has(n)) continue;
        const t = built.find((e) => e.name === n);
        pending.add(n); fullHold++;
        const t0 = performance.now();
        loadTile(t, { layers, contourOn, verbose: false, why: "hold" }).then((tile) => {
          world.tiles.push(tile); markSunShadowDirty(tileArea(tile.bounds));
          const old = lite.get(n); lite.delete(n);
          if (old) retire([old.group], old.dispose);
          log(`+ tile ${n} (${(performance.now() - t0).toFixed(0)} ms, under the loader)`);
        }, (e) => log(`tile ${n} failed: ${e.message}`)).finally(() => { pending.delete(n); fullHold--; });
      }
      // the far tiles the area needs, 4 at a time beside the stream (it adds them 2 per full tile step: ~25 s for a ring)
      for (const n of needLite) {
        if (liteHold >= 4) break;
        if (has(n) || lite.has(n) || pending.has(n)) continue;
        const t = built.find((e) => e.name === n);
        pending.add(n); liteHold++;
        loadLiteTile(t, liteGroup).then((l) => { if (has(n)) l.dispose(); else { lite.set(n, l); fader.fade(l.group, +1); } }, (e) => log(`far tile ${n} failed: ${e.message}`))
          .finally(() => { pending.delete(n); liteHold--; });
      }
      await new Promise((r) => requestAnimationFrame(() => r()));
      frames++;
      st.full = needFull.filter(has).length;
      st.lite = needLite.filter((n) => has(n) || lite.has(n)).length;
      st.jobs = compileJobsLeft((names) => nearModel(names, x, z, nearModels)); st.pipes = window.__asyncPipes?.pending ?? 0;
      // (perf8 coverlift: every async pipeline of the device still compiling, the boot's included)
      if (COVER_LIFT && bootPipes?.progress) st.pipes = Math.max(st.pipes, bootPipes.progress.started - bootPipes.progress.done);
      maxJobs = Math.max(maxJobs, st.jobs); maxPipes = Math.max(maxPipes, st.pipes);
      // (only the needed tiles' fades: the rest of the ring keeps streaming in behind, far from the spawn)
      const fading = fader.list.some((f) => needSet.has(String(f.obj.name).split("-")[0]));
      const tilesOk = st.full === needFull.length && st.lite === needLite.length && !fading;
      // settle (a game right after the boot): the far landmarks' staggered loads after the cover (bootGate.js) done too,
      // and no long frame for 1.5 s: their GLB parse / build / compile would otherwise land in the first minute of play
      // (perfgame round 2, ?settlejobs=loads: the far landmarks' COMPILE jobs are not waited for: 25-37 s
      // of serial compile queue after the cover; once loaded they compile in slices and show when done, the pipelines async)
      const settled = !settle || (gatesPending() === 0 && (!SETTLE_ALL || compileJobsLeft((names) => nearModel(names, x, z, 1e9)) === 0) && performance.now() - lastLongFrame > 1000 && !(NIGHT_HOLD && cityNight?.warmPending?.({ x, z, r: near })));   // (perf8 ?nighthold=old: the lamp-shadow warm-up of what the area brought done too; claude/nightload: at night the spawn ring's stand-in keys, cityNight.js nightStep)
      const gpuOk = st.jobs === 0 && st.pipes === 0 && fadeShadowLeft === 0 && settled;
      // (claude/spawn3, rule spawn-leaves-placed, ?spawn3=old: not waited for) the ground leaves round the spawn placed (their
      // field from the overhead bake there), at most LEAF_HOLD_MAX ms past the other conditions
      if (tilesOk && gpuOk) restOkAt ??= performance.now(); else restOkAt = null;
      if (LEAF_HOLD) for (const n of needFull) if (!seenAt.has(n) && has(n)) seenAt.set(n, frames === 1 ? -Infinity : performance.now());   // (when each needed tile joined the world: its ground)
      const leaf = LEAF_HOLD ? leavesState(cityLeaves, x, z, camera.position, Math.max(-Infinity, ...seenAt.values())) : null;
      // (a field older than a tile it covers: ask the weather for a bake now, once per tile arrival, not every 30 s)
      if (leaf && !leaf.ok && leaf.newest > (cityWeather.bakeStartAt ?? -Infinity)) cityWeather.wantBake = true;
      const leavesOk = !leaf || leaf.ok || (restOkAt != null && performance.now() - restOkAt > LEAF_HOLD_MAX);
      q = tilesOk && gpuOk && leavesOk ? q + 1 : 0;
      // (perf8 debug: when each condition first held, ms after the start of the hold: window.__areaTrace)
      { const tr = ((window.__areaTrace ||= {})[tkey] ||= {}), now = Math.round(performance.now() - t0); if (tilesOk) tr.tiles ??= now; if (st.jobs === 0) tr.nearJobs ??= now; if (st.pipes === 0) tr.pipes ??= now; if (gatesPending() === 0) tr.gates ??= now; if (settled) tr.settled ??= now; if (fadeShadowLeft === 0) tr.fadeShadow ??= now; if (tilesOk && gpuOk && leavesOk) tr.all ??= now; if (leavesOk) tr.leaves ??= now; else delete tr.leaves; if (leaf) tr.leafWhy = leaf.why; tr.night = cityNight?.warmPending?.({ x, z, r: near }) ?? null;
        if (fadeShadowLeft) delete tr.fadeShadow; if (!(tilesOk && gpuOk && leavesOk)) delete tr.all;
        if (!tilesOk) delete tr.tiles; if (st.jobs) delete tr.nearJobs; if (st.pipes) delete tr.pipes; if (!settled) delete tr.settled; tr.st = { ...st }; }
      holdThrottle = HOLD_THROTTLE && !(tilesOk && gpuOk);
      // the bar: tiles 70 %, shaders 25 %, the quiet frames the rest
      const f = 0.7 * ((st.full + 0.25 * st.lite) / Math.max(1, needFull.length + 0.25 * needLite.length)) + 0.25 * (tilesOk ? 1 - (st.jobs + st.pipes) / (maxJobs + maxPipes) : 0) + 0.05 * (q / quiet);
      const line = st.full < needFull.length ? `Building the streets (${st.full} / ${needFull.length})` : st.lite < needLite.length ? "Loading the neighbourhood" : st.jobs + st.pipes ? `Compiling shaders (${st.jobs + st.pipes} left)` : !settled ? "Placing the landmarks" : "Drawing the first frames";
      playLoader.progress(f, line);
      if (q >= quiet) break;
    }
    closeHoldWorkers();
    traceMark(`hold ${label || "?"} end`);
    holdThrottle = false;
    if (q >= quiet) bootSettled = true;
    const r = { ms: Math.round(performance.now() - t0), frames, full: needFull.length, lite: needLite.length, ok: q >= quiet, ...st };
    log(`area ready${label ? ` (${label})` : ""}: ${r.ms} ms, ${r.full} full + ${r.lite} far tiles, ${frames} frames${r.ok ? "" : " (time limit)"}`);
    window.__areaReady = r;
    { const tr = window.__areaTrace?.[tkey]; if (tr) { tr.end = r.ms; tr.ok = r.ok; } }
    return r;
  };
  // teleport: park the camera over the target (orbit), let the streaming load the tile under it (the orbit target
  // drives the streaming), then start the same mode there, facing along the street (the side nearest the old heading)
  if (bootHoldPending) {
    bootHoldPending = false;
    const P0 = getPlayer();
    areaReady({ x: P0.x, z: P0.z, label: "boot", near: BOOT_HOLD_NEAR }).catch((e) => log(`boot hold: ${e.message}`)).finally(() => playLoader.close());
  }
  const teleport = async (o) => {
    // perfgame (docs/PERF_GAME.md): the play loader covers the jump and holds until the area is built (areaReady);
    // ?playloader=old or { hold: false }: the jump as before (the scene fills in in front of the player)
    if (!PLAY_LOADER || o.hold === false) return teleportNow(o);
    // the inspection camera (orbitCam.js) to a place whose tile is already in: a smooth flight, no loader
    if (!ORBITCAM_OLD && !o.mode && mode() === "orbit" && world.tiles.some((t) => o.x >= t.bounds.x0 && o.x <= t.bounds.x1 && o.z >= t.bounds.z0 && o.z <= t.bounds.z1)) {
      controls.glide = true;
      try { const r = await teleportNow(o); await o.after?.(r); return r; } finally { controls.glide = false; }
    }
    const label = o.label ?? o.name;
    playLoader.open(playLoader.active ? {} : { title: label || "On the way", kicker: "Travelling" });
    try {
      const tq = performance.now();
      const r = await teleportNow(o);
      (globalThis.__gameTimes ||= []).push(["teleportNow", Math.round(performance.now() - tq), r.tileMs]);   // (claude/nightload debug)
      await o.after?.(r);                                  // (the dev panel's Go to: its camera, set before the area check)
      // (claude/policespawn) a character booted lazily this very moment has drawn no frame yet: getPlayer's third.tp.x / z
      // (the interpolated sample, set in its update) still read 0, 0, and the hold waited for the ring round the map's
      // origin instead of the spawn (and collidersNear there, to its limit): take the controller's own position
      const P = SPAWNBOOT && r.mode === "third" && third ? { ...getPlayer(), x: third.tp.ctl.pos[0], z: third.tp.ctl.pos[2], mode: "third" } : getPlayer();
      // (an orbit / aerial view sees past the street: the ring's full tiles within 550 m, not 300)
      r.ready = await areaReady({ x: P.x, z: P.z, label, near: P.mode === "orbit" || P.mode === "fly" ? 550 : 300 });
      // (claude/policespawn) third person: the character's colliders round the spawn are in before the loader lifts
      // (the lazy collision world builds them nearest-first during the area hold), then it stands on them again (it
      // stood on the terrain heightfield until its tile's kerbs / platforms were in)
      if (SPAWNBOOT && r.mode === "third" && third?.collidersNear) {
        const tc = performance.now();
        await third.collidersNear(P.x, P.z, 150);
        await settleThird(P.x, P.z, third.tp.ctl.yaw);
        (globalThis.__gameTimes ||= []).push(["colliders near spawn (after the area)", Math.round(performance.now() - tc)]);
      }
      return r;
    } finally { await playLoader.close(); }
  };
  const teleportNow = async ({ x, z, yaw: dirAng, bearing = null, exact = false, mode: wantMode = null }) => {   // exact: face that way (the dev panel's places), not the street side nearest the old heading; mode: start that mode there (the game kit)
    const t0 = performance.now();
    const entry = manifest.tiles.find((t) => t.status !== "missing" && x >= t.bounds.x[0] && x < t.bounds.x[1] && z >= t.bounds.z[0] && z < t.bounds.z[1]);
    if (!entry) throw new Error("outside the built tiles");
    const before = getPlayer();
    let b = bearing ?? Math.atan2(Math.cos(dirAng), -Math.sin(dirAng));       // the street's bearing (villamark: or the bearing asked, radians clockwise from north)
    if (bearing == null && !exact && Math.abs(Math.atan2(Math.sin(b - before.heading), Math.cos(b - before.heading))) > Math.PI / 2) b += Math.PI;
    const m = wantMode || before.mode;
    if (third?.on) third.stop(); walker.on = false; flyer.stop(); driver.stop(); controls.enabled = true;
    const loaded = world.tiles.some((t) => t.name === entry.name);
    const [, hmax] = entry.counts?.terrainMinMax || [60, 100];
    controls.target.set(x, hmax, z);
    camera.position.set(x - Math.sin(b) * 160, hmax + 140, z + Math.cos(b) * 160);
    controls.update();
    lighting.snapNext = true;
    streamJump = true;
    while (!world.tiles.some((t) => t.name === entry.name)) {
      if (!busy) busy = (async () => { while (await stream()); })().finally(() => { busy = null; });
      await Promise.race([busy, new Promise((r) => setTimeout(r, 150))]);
    }
    streamJump = false;
    const tTile = performance.now() - t0;
    if (m === "walk") walker.start(x, z, -b);
    else if (m === "fly") { controls.enabled = false; flyer.start(x, z, -b, world.surface(x, z) + 45); }
    else if (RIDE.has(m)) { controls.enabled = false; await driver.start(x, z, Math.PI - b, wantMode ? (m === "drive" ? "car" : m) : null); }
    else if (m === "third") {
      controls.enabled = false;
      if (!third) await thirdPerson({ x, z, bearing: b });      // (villamark: a teleport into third person before it was ever started)
      third.last = [x, world.walkY(x, z) + 0.6, z, Math.PI - b];
      third.resume();
      // its colliders for the new tile are built a moment later (cityHook sync): hold it in place until the ground is there
      const ts = performance.now();
      await settleThird(x, z, Math.PI - b);
      (globalThis.__gameTimes ||= []).push(["settleThird", Math.round(performance.now() - ts)]);   // (claude/nightload debug)
    } else { const y = world.surface(x, z); controls.target.set(x, y, z); camera.position.set(x - Math.sin(b) * 110, y + 70, z + Math.cos(b) * 110); controls.update(); }
    lighting.snapNext = true;
    return { ms: performance.now() - t0, tileMs: +tTile.toFixed(0), tile: entry.name, loaded: !loaded, mode: m };
  };
  // (motorbike round 2: a ?view=moto|scooter|villo|drive&at= outside the boot tile: stream it in, then start there)
  driveAt = async (vehicle) => { await teleport({ x: atP[0], z: atP[1], yaw: 0 }); controls.enabled = false; return drive(vehicle); };
  if (pendingDriveAt) { const v = pendingDriveAt; pendingDriveAt = null; driveAt(v).catch((e) => log(`?at start: ${e.message}`)); }
  teleportFn = teleport;                                // (villamark: an ?at=..&view=third outside the boot tile)
  if (pendingThirdAt) { const o = pendingThirdAt; pendingThirdAt = null; teleport(o).catch((e) => log(`?at third person: ${e.message}`)); }
  (globalThis.__gameTimes ||= []).push(["cover->panel", Math.round(performance.now() - (window.__coverAt || 0))]);
  // the dev panel (viewer/devPanel.js; ?panel=0: the old HUD only)
  if (params.get("panel") !== "0") {
    try {
      // perfgame round 7 (?panelwait=old: awaited): the panel's code loads beside the game kit, not before it (0.6 s)
      const mkPanel = ({ createDevPanel }) => createDevPanel({ teleport, getPlayer, manifest, getLite: () => lite, frames: () => frames, gpuPasses, renderer, scene, camera, controls, lighting, pipe, world, layers, contourOn, setView, walk, fly, drive, moto, scooter, villo, thirdPerson, driver, getThird: () => third, getTram: () => tramLine, flyer, walker, tsel, dev, gpuStats, resetGpu: () => { gpu.samples.length = 0; }, params, log, fader });
      if (params.get("panelwait") === "old") mkPanel(await import("./devPanel.js"));
      else import("./devPanel.js").then(mkPanel).catch((e) => log(`dev panel: ${e.message}`));
    } catch (e) { log(`dev panel: ${e.message}`); }
  }
  // villamark (rule enterable-places-findable): walk into an enterable place (data/places/enterable.json): third person
  // at its entry spot facing its door. near: from its Walk in prompt (the area is built: no loader); else (the map's
  // search) through the play loader
  const enterPlace = (p, { near = false } = {}) => teleport({ x: p.entry[0], z: p.entry[1], bearing: p.heading * Math.PI / 180, exact: true, mode: "third", name: p.fr, label: p.fr, hold: near ? false : undefined });
  if (params.get("enterprompt") !== "0") import("./enterPrompt.js").then((m) => m.startEnterPrompt({ getPlayer, camera, world, params, log,
    enter: (p) => enterPlace(p, { near: true }),
    blocked: () => !!(playLoader.active || document.body.classList.contains("loading") || window.__map?.full?.open || window.__game?.hud?.menuOpen || window.__game?.promptOn || window.__game?.current) }))
    .catch((e) => log(`walk in prompt: ${e.message}`));
  window.__enterPlace = (id) => import("./placeLink.js").then((m) => m.loadEnterable()).then((l) => { const p = l.find((q) => q.id === id); if (!p) throw new Error(`no enterable place "${id}"`); return enterPlace(p); });
  // ?map=1: the minimap (bottom left) and the full map (M) with click-to-teleport (viewer/map/, docs/MAP.md)
  if (params.get("map") !== "0") {
    import("./map/cityMap.js").then((mm) => mm.startCityMap({ getPlayer, teleport, getTrams: () => tramLine?.positions() ?? null, log, enter: (id) => window.__enterPlace(id) })).then((h) => { mapHook = h; window.__map = h; })
      .catch((e) => log(`map: ${e.message}`));
  }
  // ---- GAME KIT (viewer/game/, docs/GAMEKIT.md): the start menu, missions, the player HUD; ?game=0 = free roam as before
  if (params.get("game") !== "0") {
    (globalThis.__gameTimes ||= []).push(["cover->kit call", Math.round(performance.now() - (window.__coverAt || 0))]);
    import("./game/cityGame.js").then((g) => g.startGameKit({ scene, camera, renderer, controls, world, manifest, params, log, getPlayer, teleport, setView, walk, fly, drive,
      thirdPerson, driver, walker, flyer, getThird: () => third, getMap: () => mapHook, getTraffic: () => window.__traffic ?? null,
      pause: (on) => renderer.setAnimationLoop(on ? null : mainLoop), updaters, areaReady }))
      .then((k) => { window.__game = k; }).catch((e) => { log(`game kit: ${e.message}`); clearBoot(); });
  }
  // ---- /GAME KIT
  // stateAt(pos, focus, half, dt): the smoothness harness (docs/SMOOTH_LOD.md): every LOD, fade and the shadow box
  // as if the camera were at `pos` (looking at `focus`), while the view camera stays where it is; freeze(true)
  // keeps the animation loop from resetting it. Frames rendered that way show only what the LOD state changes.
  const stateAt = (pos, f = pos, h = 80, dtS = 1 / 60) => {
    lodEye.value.copy(pos);
    for (const u of updaters) u(pos, camera);
    lighting.update(pos.y, world.surface(pos.x, pos.z), f, h, dtS);
  };
  /** The drive colliders of the loaded tiles against what is drawn (viewer/drive/colliderAudit.js): per tile + total. */
  const auditColliders = async (names = null) => {
    const { auditTile, sumAudits } = await import("./drive/colliderAudit.js");
    const list = world.tiles.filter((t) => t.drive && t.drawn && (!names || names.includes(t.name))).map((t) => auditTile(t));
    return { total: sumAudits(list), tiles: list };
  };
  /** The JOINS check (viewer/contactAudit.js, tools/mesh_audit/contact.js): a hero / bridge ("bridge-verrewinkel") or a
   *  tile's roads ("roads:F7") against the generated ground of the loaded tiles. */
  const contactAudit = async (what, options) => (await import("./contactAudit.js")).contactAudit({ scene, world }, what, options);
  /** The collision test of a loaded tile (viewer/drive/collisionTest.js): drawn solids vs the car colliders (static, every
   *  cell) + scripted drive and walk routes. The walk routes use the third-person collision world when it is running. */
  const collisionTest = async (name, opts = {}) => {
    const m = await import("./drive/collisionTest.js");
    let makeController = null;
    if (opts.walk !== false) {
      const { CharacterController } = await import("./character/controller.js");
      const col = await (await import("./character/cityHook.js")).cityCollision({ scene, world, log });
      for (let i = 0; i < 300 && !col.ready(name); i++) await new Promise((r) => setTimeout(r, 200));
      makeController = (x, y, z) => {
        const c = new CharacterController(col.cw);
        if (y == null) { const top = world.walkY(x, z) + 3, t = col.cw.ray(x, top, z, 0, -1, 0, 40); y = (t < Infinity ? top - t : world.walkY(x, z)) + 0.05; }
        c.teleport(x, y, z); return c;
      };
    }
    return m.collisionTest({ scene, world, driver, makeController }, name, opts);
  };
  window.viewer = { jobsLeft: () => compileJobsLeft(), updaters, auditColliders, contactAudit, collisionTest, thirdPerson: () => thirdPerson(), getThird: () => third, tram: () => tramLine, loading, lite, controls, scene, camera, renderer, net, hm, frames: () => frames, setView, lighting, gpuStats, gpuPasses, resetGpu: () => { gpu.samples.length = 0; },
    world, fader, stateAt, groundLook, areaReady, teleport,
    // A/B of the ground: on = textured (default), off = the procedural ground, swapped on every full tile's terrain
    groundAB: (on) => { for (const g of layers.terrain.children) g.traverse((o) => { if (!o.userData.groundAB) return; o.userData.groundTex ??= o.material; o.material = on ? o.userData.groundTex : o.userData.groundAB(); }); }, step: (dt) => { renderer._nodes?.nodeFrame?.update(); if (renderer.info.autoReset) renderer.info.reset(); stepLoop(dt); },   /* (claude/sharp) the paused loop skipped three's per-frame update: FRAME nodes (the TAAU resolve!) never ran, every stepped frame showed the same image */ freeze: (on) => { stateFreeze = !!on; }, pause: (on) => renderer.setAnimationLoop(on ? null : mainLoop),
    renderFrame: () => { if (!stateFreeze) { lodEye.value.copy(camera.position); for (const u of updaters) u(camera.position, camera); } renderFrame(); },
    /** the TAAU upscaler (viewer/upscale.js: its cycle / phase) or null: debug/tourPhase.js lands a capture on a fixed phase */
    upscale: () => pipe?.upscale ?? null };
  // ?quick=1 (docs/QUICKTEST.md): window.__quickReady once the spot is built (tiles, landmarks, compiles, quiet frames)
  if (QUICK) quickReady({ world, manifest, scene, camera, controls, fader, loading, lighting, log, frames: () => frames, jobsLeft: () => compileJobsLeft() }).catch((e) => log(`quick ready: ${e.message}`));
}

main().catch((e) => { log(`ERROR: ${e.message}`); console.error(e); });
