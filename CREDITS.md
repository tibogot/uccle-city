# Credits and data licences

> **Status (2026-11-02, session 1b):** every dataset row below was checked against
> the dataset's own page on that date. The UrbIS rows were checked through the
> datastore.brussels metadata API (`backend.datastore.brussels/rest/metadata/datasetfulldetail/<id>`),
> which is what the dataset pages display. The OSM row was checked on
> https://www.openstreetmap.org/copyright.

## Datasets

| Dataset | Used for | Licence | Attribution to show | Verified |
|---|---|---|---|---|
| OpenStreetMap, via the Overpass API (G4 was fetched from the `overpass.kumi.systems` mirror; `overpass-api.de` reset connections from this environment) | streets, lanes, oneway, roundabouts, tram lines, crossings, trees, parks | **ODbL 1.0** (Open Data Commons Open Database License), from the OpenStreetMap Foundation. The copyright page says: credit OpenStreetMap and its contributors; if you alter or build upon the data, distribute the result only under the same licence. | "© OpenStreetMap contributors", linking to https://www.openstreetmap.org/copyright | 2026-11-02, https://www.openstreetmap.org/copyright |
| **UrbIS - 3D Constructions**, Paradigm (paradigm.brussels), dataset `e9ec2aa4-cffd-11ee-bccc-00090ffe0001`. Release used: `20261003` (SHP, 1 km sheets). | building solids (LoD2): roofs, walls, footprints | **CC0 1.0** ("Creative Commons (CC-0) - no conditions for reuse, the data is in the public domain", https://creativecommons.org/publicdomain/zero/1.0/). Access: "No limitations to public access". | Not required by CC0. We credit voluntarily: "UrbIS – © Paradigm (paradigm.brussels), CC0". | 2026-11-02, https://datastore.brussels/web/data/dataset/e9ec2aa4-cffd-11ee-bccc-00090ffe0001 |
| **Digital terrain model** (DTM 2021, from the LiDAR flight of 2021-10-09, 0.5 m GeoTIFF), Paradigm, dataset `1d7bd49d-fe83-4388-af85-6f5dc8ec7909`. Note: it is listed as "Digital terrain model", not as an UrbIS product. | terrain heightmap | **CC0 1.0** (same wording as above). Access: "No limitations to public access". | Not required. Voluntary: "Digital terrain model 2021 – © Paradigm (paradigm.brussels), CC0". | 2026-11-02, https://datastore.brussels/web/data/dataset/1d7bd49d-fe83-4388-af85-6f5dc8ec7909. The metadata does **not** state the height datum or embed a CRS in the GeoTIFFs (see CONTRACT 2.1). |
| **Orthophoto 2024 (North-South axis)**, Paradigm, dataset `791c9293-e20e-4189-8bdc-e73f8b2fa54c`, read through the raster WMS `geoservices-grid.irisnet.be/geoserver/urbisgrid/wms` (layer `Ortho2024NS`, 25 cm/px) | real roof colours (`roofColor`); the image itself is not published | **CC0 1.0** (same wording as the other Paradigm datasets) | Not required. Voluntary: "Orthophoto 2024 – © Paradigm (paradigm.brussels), CC0". | 2026-11-03, https://datastore.brussels/web/data/dataset/791c9293-e20e-4189-8bdc-e73f8b2fa54c |
| **UrbIS - Digital surface model** (DSM 2021, 0.5 m, same LiDAR flight as the DTM), Paradigm, dataset `8c2d921e-6a53-11ed-bfb5-010101010000` | trees: canopy height model (DSM − DTM) → tree positions, heights, crowns | **CC0 1.0** (same wording as the other Paradigm datasets) | Not required. Voluntary: "UrbIS Digital surface model 2021 – © Paradigm (paradigm.brussels), CC0". | 2026-11-03, https://datastore.brussels/web/data/dataset/8c2d921e-6a53-11ed-bfb5-010101010000 |
| **UrbIS - Land cover** (*Occupation du sol*), Paradigm, dataset `b718705d-f70f-11ee-8282-00090ffe0001`. Release used: `20261002` (GPKG, whole region, sheet code 04000), https://urbisdownload.datastore.brussels/UrbIS/Vector/M8/UrbIS-Landcover/GPKG/UrbISLandCover_31370_GPKG_04000_20261002.zip | measured street surfaces (`StreetSurfaces`: roadway, sidewalk, junction, median, tram, parking, square) -> `data/tiles/<T>/surfaces.json`, drawn with `?roads=surface` | **CC0 1.0** (dataset page; Atom rights "No limitations to public access") | Not required. Voluntary: "UrbIS Land cover – © Paradigm (paradigm.brussels), CC0". | 2026-11-04, https://datastore.brussels/web/data/dataset/b718705d-f70f-11ee-8282-00090ffe0001 |
| **UrbIS - Topo** road lines (kerb `BR0101L`), Paradigm, served by Brussels Mobility as WFS layer `bm_urbis_topo:road_line` (https://data-mobility.irisnet.be/geoserver/ows) | the kerbs derived from Land cover are checked against the surveyed kerb lines (`surfaces.json` `kerbCheck`); the bollards drawn with `?roads=surface` are the surveyed fixed bollards (`CR5702P`, layer `bm_urbis_topo:pole_point`) and bollard lines (`CR57L`, `pole_line`) | **CC0 1.0** (UrbIS Topo; record https://geobru-geonetwork.irisnet.be/geonetwork/srv/api/records/10ded91e-6a63-11ed-9d77-010101010000) | Not required. Voluntary, as above. | 2026-11-04 |
| **UrbIS - Topo** road markings (`CR2301L` zebra edges, `CR2302L` stop lines, `CR2303L` give-way, `CR21*`/`CR22*` lines, `CR24*P` arrows), WFS layers `bm_urbis_topo:marking_line` / `marking_point` | measured crossings, stop and give-way lines painted by paint v2 (`pipeline/build_markings.py` -> `markings.json`, `viewer/streets/measuredPaint.js`); the Road Checker | **CC0 1.0** (UrbIS Topo) | Not required. Voluntary. | 2026-11-10 |
| **Brussels Mobility** pedestrian crossing polygons (`bm_pedestrian:pedestrian_crossing_surfaces_2d`), marking inventory (`bm_equipment:marking_line` / `marking_polygon` / `marking_point`) and traffic signs (`bm_equipment:traffic_signs`, B1 / B5), same WFS | crossing outlines and stop / give-way evidence for paint v2; the Road Checker and the Road Lab | **Not stated on the WFS**: asked, `docs/roads/brussels_mobility_request.md`. Credit "Brussels Mobility" until answered | "Brussels Mobility (Bruxelles Mobilité)" | 2026-11-10 |
| **Brussels Mobility** street-tree inventory (`bm_public_space:trees`, same WFS), commune UCCLE | the Tree Lab's "Drève de Lorraine" layout: the 520 live copper beeches with height / crown / circumference (`data/trees/bm_copper_beech.json`, `tools/trees/copper_beech_rows.py`) and its "Avenue Winston Churchill + Avenue de Fré" layout: the 276 live horse chestnuts (`data/trees/bm_horse_chestnut.json`, `tools/trees/horse_chestnut_rows.py`); species shares in `docs/trees/SPECIES_DATA.md` | **CC0** (docs/trees/SPECIES_DATA.md) | Not required. Voluntary: "Brussels Mobility (Bruxelles Mobilité)" | 2026-11-14 |
| **Inventaire du patrimoine architectural** (Irismonument inventory), urban.brussels, WFS gis.urban.brussels | the building types from evidence: each record's position, build year, style and typology words only (data/bldclass/, tools/bldclass/build_evidence.py, rule bldclass-evidence); no photo, no text | **CC BY 4.0** (the service's licence field; citation of the source required) | "Inventaire du patrimoine architectural, urban.brussels (CC BY 4.0)", on screen in the viewer's credit line | 2026-11-26 (owner-confirmed: kept) |
| **UrbIS - Transport networks**, Paradigm, dataset `af847c40-848b-11ee-9a1f-00090ffe0001`. Release used: `20261002` (GPKG). | checking the OSM road graph and street names (not in any output file yet) | **CC0 1.0** (same wording). Access: "No limitations to public access". | Not required. Voluntary, as above. | 2026-11-02, https://datastore.brussels/web/data/dataset/af847c40-848b-11ee-9a1f-00090ffe0001 |

The exact download URLs, the Atom feeds that list every sheet and release, and
the check dates are in `pipeline/sources.json`.

### What this means for our files

- **ODbL share-alike.** Everything under `data/tiles/` and `data/roads/` that is
  built from OSM is a *derivative database*. If it is published (and pushing it
  to a public GitHub repo counts), it must be offered under **ODbL 1.0** with
  the OSM attribution above. Done: `data/LICENSE` licenses `data/` as ODbL 1.0 with the attributions, and
  code keeps its own licence.
- **Mixing UrbIS into an ODbL database.** UrbIS and the DTM are CC0, so they
  add no conditions: they can go into the ODbL `data/` folder freely. UrbIS-only
  layers (buildings, terrain) are still kept in their own files with their own
  source tag, so they can be reused outside the ODbL database.
- **Overpass API usage policy.** overpass-api.de is a free shared service. Use
  one bounding-box query for the whole study area, cache the result in
  `data/raw/osm/`, and don't hammer it (their guidance: well under 10,000
  queries and 1 GB a day per user). `pipeline/fetch_osm.py` makes one request.
  The kumi.systems and maps.mail.ru mirrors are separate free services; the same restraint applies.
  `data/raw/osm/landmarks.json` (places of worship) came from maps.mail.ru, osm_base
  2026-11-03.
  Its data can lag: the extract used for G4 has `timestamp_osm_base`
  2026-06-01T08:52:28Z, five months before the fetch.

## Textures (CC0)

- `models/parkkit/detail_rock_surface_nor_1k.jpg`: the normal map of **"Rock Surface"** by Poly Haven
  (https://polyhaven.com/a/rock_surface), **CC0 1.0**. Used as a close-up DETAIL normal (rough concrete) on the park
  rock kit (viewer/parkKit.js; no colour taken from it). Source files and the tested-but-not-shipped scan
  ("Namaqualand Cliff 02", Dario Barresi / Rico Cilliers, CC0) are listed in data/raw/cc0/polyhaven/SOURCES.md.

## Code and libraries

| Component | Licence | Notes |
|---|---|---|
| `vendor/roads/` (from tibogot/game-engine-v1 @ 60e7f43) | No licence file upstream, same owner as this repo | See `vendor/roads/ORIGIN.md`. |
| three.js (3D viewer, later) | MIT | |
| proj4js (browser projection, if used) | MIT | |
| pyproj / PROJ | MIT | pipeline |
| shapely / GEOS | BSD-3 / LGPL-2.1 | pipeline |
| numpy | BSD-3 | pipeline |
| pyogrio / GDAL | MIT / MIT | pipeline (reads UrbIS vector formats) |
| rasterio | BSD-3 | pipeline (reads the DTM) |
| mapbox-earcut (Python) | ISC | pipeline (triangulates 3D faces) |
| scipy | BSD-3 | pipeline (tree peaks in the canopy height model) |
| mrdoob/slop-newyork (techniques and adapted code in `viewer/lighting.js`, `post.js`, `tslkit.js`, `facades.js` interiors, `trees.js` approach) | MIT, © 2026 Mr.doob | Notice kept in `viewer/tslkit.js`; source credited in each file header. |
| mrdoob/slop-newyork pedestrians (`vendor/slop-ped/pedestrians.js`: bodies, clothes shader, GPU skinning, `PersonRig` gait), commit `536a907c`; the crowd's baked clips (`models/pedestrians/clips.*`) are generated from that gait code by `tools/peds/bakeGait.mjs` | MIT, © 2026 Mr.doob | `vendor/slop-ped/LICENSE` and `ORIGIN.md`. Used by `viewer/pedestrians/` and `labs/pedestrian-lab.html`. No third-party animation clips (no Mixamo, no UAL yet) |
| Brussels bench (`models/furniture/brussels_furniture.glb`, piece `bench`) | ours (scripted: `claude/furniture` `tools/blender/furniture.py`) | Copied from the furniture branch for the Pedestrian Lab's benches; keep one copy when the branches merge |
| Quaternius **Universal Animation Library** (Standard, free tier; https://quaternius.com/packs/universalanimationlibrary.html, downloaded from https://quaternius.itch.io/universal-animation-library on 2026-11-11, raw in `data/raw/characters/ual1/`, git-ignored) | **CC0 1.0** (License.txt in the pack) | Clips Sitting_Idle_Loop, Sitting_Talking_Loop, Idle_Talking_Loop retargeted onto the crowd skeleton by `tools/peds/bakeGait.mjs` into `models/pedestrians/clips.bin` (sit, sitTalk, talk) |
| **MakeHuman / MPFB 2.0.18** (Blender add-on, github.com/makehumancommunity/mpfb2) + asset packs makehuman_system_assets, hair01 (`sonntag78_junglebook_hair` by sonntag78), shirts01 (`elvs_crude_t-shirt_male` by elvs, `namuhekam_male_polo_shirt` by namuhekam), pants01 (`cortu_cargo_pants` by Cortu) from static.makehumancommunity.org, 2026-11-25 | MPFB code GPL v3 (not shipped, only run in Blender); its assets **CC0 1.0**; output: no claim by the MakeHuman team (LICENSE.md section D); every pack asset used is **CC0** (no CC-BY pack used) | The kid candidates `models/kid/candidates/kid_a|b|c.glb` (tools/blender/kidMakeHuman.py, docs/KIDCHAR.md); credit voluntary |
| mrdoob/slop-newyork tree system (`vendor/slop-trees/`: `trees.js`, `building-collision.js`, tree material), commit `737b7691` | MIT, © Mr.doob | `vendor/slop-trees/LICENSE` and `ORIGIN.md`. Used by `viewer/treesSlop.js` |

## Material scans (CC0, Material Lab and viewer/materials/)

Raw 2k JPG maps in `data/raw/textures/<source>/<id>/` (git-ignored, read as image data only; fetched by
`tools/textures/fetch_textures.py`). Processed by `tools/textures/process_textures.py` (1024 px, albedo + packed
normal / roughness / AO) and `tools/textures/encode_ktx2.mjs` (Basis UASTC + zstd KTX2 through the MIT `ktx2-encoder`
npm package, build time only) into `viewer/materials/textures/` (`<mat>_albedo.ktx2`, `<mat>_nra.ktx2`, WebP fallback).
All CC0 (public domain, no attribution required); credited anyway. Downloaded and checked 2026-11-05.

| Library material | Asset | Source | Licence |
|---|---|---|---|
| brick_red_brussels | Red Brick (`red_brick`), Rob Tuytel | https://polyhaven.com/a/red_brick | CC0 |
| stone_white | Sandstone Blocks 08 (`sandstone_blocks_08`) | https://polyhaven.com/a/sandstone_blocks_08 | CC0 |
| stone_blue | Granite Tile 04 (`granite_tile_04`) | https://polyhaven.com/a/granite_tile_04 | CC0 |
| slate | Roof Slates 02 (`roof_slates_02`) | https://polyhaven.com/a/roof_slates_02 | CC0 |
| cobbles | Cobblestone Floor 08 (`cobblestone_floor_08`) | https://polyhaven.com/a/cobblestone_floor_08 | CC0 |
| asphalt | Asphalt 02 (`asphalt_02`) | https://polyhaven.com/a/asphalt_02 | CC0 |
| paving_concrete | Concrete Tiles (`concrete_tiles`) | https://polyhaven.com/a/concrete_tiles | CC0 |
| copper_patina | Metal 058 C (`Metal058C`) | https://ambientcg.com/view?id=Metal058C | CC0 |

Poly Haven licence: https://polyhaven.com/license (CC0). ambientCG licence: https://docs.ambientcg.com/license/ (CC0).
No AI-generated maps, no web-search images.

### Ground textures (the terrain's land covers, 2026-11-13, docs/materials/GROUND.md)

Fetched by `tools/textures/ground_textures.py` (same pipeline), 1024 px KTX2 (UASTC + RDO) committed in
`viewer/materials/textures/ground/`. All CC0.

| Cover | Asset | Source | Licence |
|---|---|---|---|
| lawn | Grass 004 (`Grass004`) | https://ambientcg.com/view?id=Grass004 | CC0 |
| rough | Grass 001 (`Grass001`) | https://ambientcg.com/view?id=Grass001 | CC0 |
| dry | Ground 003 (`Ground003`) | https://ambientcg.com/view?id=Ground003 | CC0 |
| forest | Forest Leaves 02 (`forest_leaves_02`), Rob Tuytel | https://polyhaven.com/a/forest_leaves_02 | CC0 |
| gravel | Gravel 037 (`Gravel037`) | https://ambientcg.com/view?id=Gravel037 | CC0 |
| soil | Ground 048 (`Ground048`) | https://ambientcg.com/view?id=Ground048 | CC0 |
| sand | Ground 054 (`Ground054`) | https://ambientcg.com/view?id=Ground054 | CC0 |

### Candidates for the Material Lab review (2026-11-12)

Fetched by `tools/textures/candidates.py` (same pipeline; 1K, KTX2 + WebP into `viewer/materials/textures/cand/`,
git-ignored and rebuilt by the tool; only the owner's picks get committed). All CC0.

| Library material | Asset | Source | Licence |
|---|---|---|---|
| brick_red_brussels | Brick Wall 006 (`brick_wall_006`), Jan Burghardt | https://polyhaven.com/a/brick_wall_006 | CC0 |
| brick_red_brussels | Brick Wall 001 (`brick_wall_001`), Rob Tuytel, Dimitrios Savva | https://polyhaven.com/a/brick_wall_001 | CC0 |
| brick_red_brussels | Bricks 085 (`Bricks085`) | https://ambientcg.com/view?id=Bricks085 | CC0 |
| brick_yellow | Bricks 105 (`Bricks105`) | https://ambientcg.com/view?id=Bricks105 | CC0 |
| brick_yellow | Bricks 016 (`Bricks016`) | https://ambientcg.com/view?id=Bricks016 | CC0 |
| brick_yellow | Yellow Brick (`yellow_brick`), Rob Tuytel | https://polyhaven.com/a/yellow_brick | CC0 |
| brick_dark | Bricks 055 (`Bricks055`) | https://ambientcg.com/view?id=Bricks055 | CC0 |
| brick_dark | Bricks 057 (`Bricks057`) | https://ambientcg.com/view?id=Bricks057 | CC0 |
| brick_dark | Dark Brick Wall (`dark_brick_wall`), Dario Barresi, Dimitrios Savva | https://polyhaven.com/a/dark_brick_wall | CC0 |
| brick_dark | Bricks 056 (`Bricks056`) | https://ambientcg.com/view?id=Bricks056 | CC0 |
| mortar | Grey Plaster (`grey_plaster`), Rob Tuytel | https://polyhaven.com/a/grey_plaster | CC0 |
| mortar | Plaster 001 (`Plaster001`) | https://ambientcg.com/view?id=Plaster001 | CC0 |
| stone_white | Bricks 008 (`Bricks008`) | https://ambientcg.com/view?id=Bricks008 | CC0 |
| stone_white | Bricks 024 (`Bricks024`) | https://ambientcg.com/view?id=Bricks024 | CC0 |
| stone_white | White Sandstone Bricks 03 (`white_sandstone_bricks_03`), Rob Tuytel | https://polyhaven.com/a/white_sandstone_bricks_03 | CC0 |
| stone_blue | Stone Tile Wall (`stone_tile_wall`), Charlotte Baglioni | https://polyhaven.com/a/stone_tile_wall | CC0 |
| stone_blue | Stone Wall 02 (`stone_wall_02`), Dario Barresi, Charlotte Baglioni | https://polyhaven.com/a/stone_wall_02 | CC0 |
| render_white | Plaster 002 (`Plaster002`) | https://ambientcg.com/view?id=Plaster002 | CC0 |
| render_white | Plaster 004 (`Plaster004`) | https://ambientcg.com/view?id=Plaster004 | CC0 |
| render_white | White Stucco (`white_stucco`), Amal Kumar | https://polyhaven.com/a/white_stucco | CC0 |
| render_white | Painted Plaster Wall (`painted_plaster_wall`), Amal Kumar | https://polyhaven.com/a/painted_plaster_wall | CC0 |
| render_painted | Painted Plaster Wall (`painted_plaster_wall`), Amal Kumar | https://polyhaven.com/a/painted_plaster_wall | CC0 |
| render_painted | Beige Wall 002 (`beige_wall_002`), Dimitrios Savva, Rico Cilliers | https://polyhaven.com/a/beige_wall_002 | CC0 |
| render_painted | Plaster 007 (`Plaster007`) | https://ambientcg.com/view?id=Plaster007 | CC0 |
| slate | Roof Slates 03 (`roof_slates_03`), Rob Tuytel | https://polyhaven.com/a/roof_slates_03 | CC0 |
| slate | Roofing Tiles 003 (`RoofingTiles003`) | https://ambientcg.com/view?id=RoofingTiles003 | CC0 |
| slate | Grey Roof Tiles 02 (`grey_roof_tiles_02`), Rob Tuytel | https://polyhaven.com/a/grey_roof_tiles_02 | CC0 |
| roof_tiles_red | Clay Roof Tiles 02 (`clay_roof_tiles_02`), Amal Kumar | https://polyhaven.com/a/clay_roof_tiles_02 | CC0 |
| roof_tiles_red | Clay Roof Tiles 03 (`clay_roof_tiles_03`), Amal Kumar | https://polyhaven.com/a/clay_roof_tiles_03 | CC0 |
| roof_tiles_red | Roofing Tiles 014 B (`RoofingTiles014B`) | https://ambientcg.com/view?id=RoofingTiles014B | CC0 |
| roof_tiles_red | Roofing Tiles 007 (`RoofingTiles007`) | https://ambientcg.com/view?id=RoofingTiles007 | CC0 |
| roof_tiles_flat_dark | Roofing Tiles 013 A (`RoofingTiles013A`) | https://ambientcg.com/view?id=RoofingTiles013A | CC0 |
| roof_tiles_flat_dark | Roofing Tiles 009 (`RoofingTiles009`) | https://ambientcg.com/view?id=RoofingTiles009 | CC0 |
| roof_tiles_flat_dark | Grey Roof 01 (`grey_roof_01`), Rob Tuytel | https://polyhaven.com/a/grey_roof_01 | CC0 |
| zinc_roof | Metal 032 (`Metal032`) | https://ambientcg.com/view?id=Metal032 | CC0 |
| zinc_roof | Metal 049 C (`Metal049C`) | https://ambientcg.com/view?id=Metal049C | CC0 |
| lead_roof | Metal 046 B (`Metal046B`) | https://ambientcg.com/view?id=Metal046B | CC0 |
| lead_roof | Metal 055 A (`Metal055A`) | https://ambientcg.com/view?id=Metal055A | CC0 |
| copper_patina | Metal 058 B (`Metal058B`) | https://ambientcg.com/view?id=Metal058B | CC0 |
| painted_metal_white | Painted Metal 012 (`PaintedMetal012`) | https://ambientcg.com/view?id=PaintedMetal012 | CC0 |
| painted_metal_white | Painted Metal 010 (`PaintedMetal010`) | https://ambientcg.com/view?id=PaintedMetal010 | CC0 |
| painted_metal_white | Metal 016 (`Metal016`) | https://ambientcg.com/view?id=Metal016 | CC0 |
| cast_iron_green | Green Metal Rust (`green_metal_rust`), Rob Tuytel | https://polyhaven.com/a/green_metal_rust | CC0 |
| cast_iron_green | Painted Metal 006 (`PaintedMetal006`) | https://ambientcg.com/view?id=PaintedMetal006 | CC0 |
| wood_frame_white | Wood 049 (`Wood049`) | https://ambientcg.com/view?id=Wood049 | CC0 |
| wood_frame_white | Plywood (`plywood`), Rob Tuytel | https://polyhaven.com/a/plywood | CC0 |
| wood_frame_dark | Wood 051 (`Wood051`) | https://ambientcg.com/view?id=Wood051 | CC0 |
| wood_frame_dark | Wood 060 (`Wood060`) | https://ambientcg.com/view?id=Wood060 | CC0 |
| cobbles | Cobblestone Floor 03 (`cobblestone_floor_03`), Rob Tuytel | https://polyhaven.com/a/cobblestone_floor_03 | CC0 |
| cobbles | Cobblestone Square (`cobblestone_square`), Rob Tuytel | https://polyhaven.com/a/cobblestone_square | CC0 |
| cobbles | Paving Stones 070 (`PavingStones070`) | https://ambientcg.com/view?id=PavingStones070 | CC0 |
| paving_concrete | Concrete Pavement (`concrete_pavement`), Charlotte Baglioni | https://polyhaven.com/a/concrete_pavement | CC0 |
| paving_concrete | Concrete Pavement 03 (`concrete_pavement_03`), Charlotte Baglioni | https://polyhaven.com/a/concrete_pavement_03 | CC0 |
| asphalt | Asphalt 04 (`asphalt_04`), Jenelle van Heerden, Sergej Majboroda | https://polyhaven.com/a/asphalt_04 | CC0 |
| asphalt | Asphalt 015 (`Asphalt015`) | https://ambientcg.com/view?id=Asphalt015 | CC0 |
| asphalt | Asphalt 020 S (`Asphalt020S`) | https://ambientcg.com/view?id=Asphalt020S | CC0 |
| concrete_white | Concrete 034 (`Concrete034`) | https://ambientcg.com/view?id=Concrete034 | CC0 |
| concrete_white | Concrete 046 (`Concrete046`) | https://ambientcg.com/view?id=Concrete046 | CC0 |
| concrete_white | Concrete Wall 008 (`concrete_wall_008`), Dario Barresi, Charlotte Baglioni | https://polyhaven.com/a/concrete_wall_008 | CC0 |
| rockwork_concrete | Rock 030 (`Rock030`) | https://ambientcg.com/view?id=Rock030 | CC0 |
| rockwork_concrete | Rock 023 (`Rock023`) | https://ambientcg.com/view?id=Rock023 | CC0 |

Quixel Megascans (Fab Standard License, NOT CC0) are NOT in the repo: the owner downloads them into
`data/raw/megascans/` (git-ignored) for the lab only; see docs/materials/MEGASCANS_LIST.md.


### PBR sets (the shared module viewer/materials/pbrSets.js, claude/bikemat 2026-12-03, rule textures-licensed)

Downloaded 2026-12-03 from the official APIs (api.polyhaven.com, ambientcg.com/api/v2) by `tools/textures/pbr_sets.py`
(raw 2K JPG in `tools/textures/_raw/`, git-ignored, read as image data only), resized + packed (albedo; normal x,y +
roughness + AO) and encoded to KTX2 UASTC + RDO by `tools/textures/encode_ktx2.mjs --pbr` into
`viewer/materials/textures/pbr/`. Each set's record (URL, licence, authors, size, calibration, bytes) is in
`viewer/materials/textures/pbr/pbr.json`. All **CC0 1.0** (public domain, no attribution required); credited anyway.
Used by the bike lab (debug/bikeSpotLook.js) and the Material Lab; not switched into the city.

| Set | Asset | Authors | Source | Licence |
|---|---|---|---|---|
| asphalt_worn (1K) | Asphalt 01 (`asphalt_01`) | Dario Barresi, Charlotte Baglioni | https://polyhaven.com/a/asphalt_01 | CC0 (https://polyhaven.com/license) |
| concrete_cast (1K) | Granular Concrete (`granular_concrete`) | Dario Barresi, Michael Jenkins | https://polyhaven.com/a/granular_concrete | CC0 (https://polyhaven.com/license) |
| plywood (1K) | Plywood (`plywood`) | Rob Tuytel | https://polyhaven.com/a/plywood | CC0 (https://polyhaven.com/license) |
| steel_scratched (512) | Metal 038 (`Metal038`) | Lennart Demes (ambientCG) | https://ambientcg.com/view?id=Metal038 | CC0 (https://docs.ambientcg.com/license/) |
| dirt_packed (1K) | Dirt (`dirt`) | Charlotte Baglioni | https://polyhaven.com/a/dirt | CC0 (https://polyhaven.com/license) |

Not used: Quixel Megascans (Fab Standard License: assets may ship incorporated in a project but not be redistributed
"on a standalone basis"; a web build serves the raw texture files to every visitor, which is not clearly allowed: CC0
stays the rule for the public site, docs/MATERIALS.md).


## 3D models (CC0 packs, Car Lab comparison)

Raw downloads in `data/raw/cars/<source>/` (git-ignored, read as data only). Converted by `tools/cars/convertPacks.mjs`
into `models/cars/kenney.glb` and `models/cars/quaternius.glb` (palette baked to vertex colours, rescaled, re-oriented);
used by the Car Lab (`labs/car-lab.html?mode=compare`, `?mode=street`) and as optional drive-mode cars (`?car=`).
Not in the city's parked cars (the owner picks first).

| Asset | Author / source | Licence | Used | Verified |
|---|---|---|---|---|
| **Car Kit** 3.1 (2026-04-02), kenney.nl/assets/car-kit | Kenney (www.kenney.nl) | **CC0 1.0** (`License.txt` in the pack: "You can use this content for personal, educational, and commercial purposes. Support by crediting 'Kenney' or 'www.kenney.nl' (this is not a requirement)") | hatchback-sports, sedan, taxi, suv, van, delivery | 2026-11-05, the pack's License.txt and the asset page |
| **Cars Pack** (Nov 2018), quaternius.com/packs/cars.html; GLBs from the poly.pizza "Cars Bundle" (poly.pizza/bundle/Cars-Bundle-FE5IWe6OMk; the Google Drive download was over quota) | Quaternius (quaternius.com) | **CC0 1.0** (asset page: "CC0 … free to use in personal and commercial projects"; poly.pizza lists each model "Public Domain (CC0)") | NormalCar1 (saloon), NormalCar2 (small hatchback), Taxi, SUV, Police car | 2026-11-05, quaternius.com/packs/cars.html and the poly.pizza bundle page |

Credit shown voluntarily in the Car Lab: "Kenney (kenney.nl), CC0", "Quaternius (quaternius.com), CC0".

`models/cars/faceted.glb` is ours: generated entirely by `tools/blender/carFaceted.py` (generic proportions of European
car classes, no real brand's design, no logos; plate characters are random, no real registration). The taxi livery
(black, yellow chequer band, amber TAXI roof sign) follows photos of Brussels taxis on Wikimedia Commons (Category:Taxis
in Brussels, e.g. "Taxi in Brussels 2026.jpg", "Skoda Taxis in Brussels.jpg"), used as reference only, not included.

## 3D characters (third-person slot, Capsule Lab and `?view=third`)

Raw downloads in `data/raw/characters/polypizza/` (git-ignored, read as data only). Converted by
`tools/characters/convertCharacters.mjs` into `models/characters/hoodie.glb` and `casual.glb` (7 of 24 clips kept,
buffer compacted); at load `viewer/character/characterModel.js` merges the four parts into one skinned mesh with the
material colours baked to vertex colours.

| Asset | Author / source | Licence | Used | Verified |
|---|---|---|---|---|
| **Hoodie Character** (poly.pizza/m/gKLBoRsyKe) and **Casual Character** (poly.pizza/m/kZ3DmIoGip), from the **Ultimate Modular Men Pack** (Feb 2022), quaternius.com/packs/ultimatemodularcharacters.html (the pack's Google Drive download was over quota) | Quaternius (quaternius.com) | **CC0 1.0** (pack page: "CC0", linked to creativecommons.org/publicdomain/zero/1.0; poly.pizza lists both "Public Domain (CC0)") | the meshes, skeleton and the Idle_Neutral / Walk / Run clips (Run also held as the jump / fall pose) | 2026-11-05, the pack page and both poly.pizza pages |

| **Universal Animation Library 1** (Standard, free tier) and **Universal Animation Library 2** (Standard, free tier), quaternius.com/packs/universalanimationlibrary.html and .../universalanimationlibrary2.html, itch.io/quaternius; raw zips + extracted files in `data/raw/characters/ual1/` and `ual2/` (git-ignored; UAL1 downloaded 2026-11-11, UAL2 2026-11-06) | Quaternius (quaternius.com) | **CC0 1.0** (`License.txt` in both packs: "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication") | **the default third-person character** (`?char=ual`): the UAL1 **mannequin** (placeholder body, its two materials baked to vertex colours) and its universal rig; clips Idle_Loop, Walk_Loop, Jog_Fwd_Loop, Sprint_Loop, Crouch_Idle_Loop, Crouch_Fwd_Loop, Jump_Start, Jump_Loop, Jump_Land, Roll, Idle_Talking_Loop (UAL1) and Idle_FoldArms_Loop, Idle_TalkingPhone_Loop (UAL2); stair clips synthesised from Walk_Loop. Built by `tools/characters/ualBuild.mjs` into `models/characters/ual.glb` + `ual.json` | 2026-11-16, both packs' License.txt |

The free tiers hold 43 clips each (UAL1: locomotion walk / jog / sprint / crouch, jump, roll, swim, sit, pistol, sword,
spell, emotes; UAL2: farming, combat, parkour climb / slide, zombie, idles) on the same 65-bone rig; no start / stop /
turn / strafe / stairs clips (those are in the paid tiers): the turn on the spot is stepped with the walk, the stairs
are synthesised offline (`ualBuild.mjs`). UAL2's female mannequin (`Mannequin_F`) shares the rig; not used yet.

**The kid** (`models/characters/kid.glb`, claude/kid, docs/KID.md): made by our script `tools/characters/kid.py` FROM the UAL1
mannequin above (CC0): its rig and skin weights, re-proportioned into an 11-12 year old, the mesh fused + re-made
(voxel remesh, a sculpted kid head of ellipsoids), clothes / hair / cap / face built by the script; the clips are the
same CC0 UAL1 + UAL2 clips on its joints (`ualBuild.mjs --kid`), plus Sitting_Idle_Loop, Sitting_Enter, Sitting_Exit,
Push_Loop, PickUp_Table and Death01 (UAL1). No other source. Checked and NOT used (2026-11-18): Quaternius' **Universal
Base Characters** (quaternius.com/packs/universalbasecharacters.html, itch.io; CC0 per both pages): its free Standard tier
has 2 base bodies + 5 hairstyles, the TEEN bodies are in the paid Source tier only; none is a 10-13 kid.

Not used: Quaternius' newer packs under the "Quaternius Asset Licence" (only the CC0 pack above is used), and
three.js's example Soldier.glb (Mixamo, not shippable; it was only loaded by URL in a test, never copied).

## Public transport

| Data | Licence | Notes |
|---|---|---|
| STIB-MIVB GTFS static feed (line 92 shapes, stops, timetable), via the Belgian Mobility open-data platform, data.belgianmobility.io | CC BY 4.0 | **Source: STIB-MIVB – Open Data – 20261026** (GTFS 2_24_20261026_010708). Raw feed in `data/raw/gtfs/` (not committed); derived `data/transit/stib-92.json` by `pipeline/build_transit.py`. Shown in the viewer's log. |

| NMBS/SNCB GTFS static feed (feed_version 2026-11-05), via the Belgian National Access Point transportdata.be | SNCB standard licence for timetable re-use (free; agreement to be accepted with gtfs@sncb.be before publishing, see docs/trains/RESEARCH.md) | Raw feed `data/raw/gtfs/sncb.zip` (not committed); derived `data/transit/sncb-uccle.json` by `pipeline/build_trains.py`, credited in the viewer log. Track geometry: OpenStreetMap (ODbL); bridges / tunnels / DTM: UrbIS (CC0). |

## Railway reference photos (docs/trains/compare/*.jpg only, never shipped with the viewer)

Wikimedia Commons photos beside our renders (credited in each image); originals in `data/raw/refs/trains/` (not committed,
SOURCES.json has the pages): Stratoswift (CC BY-SA 4.0; one CC BY 4.0): "Chaussée de Saint-Job, viaduc ferroviaire ..." (x4),
"Calevoet Viaduc - Soir", "AM 08049 - S1 1966 - Uccle-Calevoet - 27 mars 2025", "AM 08579 - S19 - Saint-Job - 24-07-2025",
"AM 08573 / 08558 ... Uccle-Calevoet", "Gare de Calevoet et train 4 mars 2024", "Gare de Saint-Job (nouveau pont) 11 novembre 2024",
"AM 08176 + 08206 - IC 4011 - Saint-Job"; Sjenghai (CC BY-SA 4.0): "Uccle-Ukkel - Infrabel ligne-lijn 26 + AM-MS86 ...",
"Infrabel ligne-lijn 124 - ... Gare d'Uccle Stalle ..."; Japplemedia (CC BY 4.0): "Station Sint-Job 2025".

## Sounds

| What | Files | Source | Licence |
|---|---|---|---|
| Engine loops "gen6" (a four-cylinder, 9 RPM points x throttle / coasting, 1 s, 16-bit 48 kHz) | `sounds/engines/gen6/**` (+ the two `.esc` configs) | Rendered by the owner's Thunderline project (game-engine-v1, `public/sounds/thunderline/engines/gen6/`, recipe in `games/thunderline/assets-src/engines/README.md`) with **enginesound** 1.5.0 by DasEtwas (https://github.com/DasEtwas/enginesound): its `example6.esc`, and an off-load variant | The tool is MIT; the renders are our own output (the owner's) |
| Engine model + loop engine (code) | `viewer/audio/engineModel.js`, `viewer/audio/engineLoops.js` | Ported from the owner's Thunderline (`games/thunderline/proto/kit/engineModel.js`, `engineLoops.js`) | the owner's own code |

## Build tools

| Tool | Licence | Use |
|---|---|---|
| esbuild 0.25 | MIT | `tools/build_worker.mjs` bundles the tile worker (`viewer/tileWorker.bundle.js`) |
| three.js earcut (inside the worker bundle) | ISC / MIT | road polygon triangulation (via vendor/roads) |

## Falcon reference photos (docs/falcons/compare_*.jpg only, never shipped with the viewer)

The realism checks of the Saint-Job falcons (docs/FALCONS.md) put these Wikimedia Commons photos beside our renders,
credited in each image. The originals stay in `data/raw/refs/falcons/` (git-ignored; SOURCES.json has the page URLs).

| File (Wikimedia Commons) | Author | Licence |
|---|---|---|
| Peregrine falcon chicks on Derby Cathedral 2018.jpg | Nick Moyes | CC BY-SA 4.0 |
| Wanderfalkenjunge Allenberg.jpg | Martin Lindner | CC BY-SA 4.0 |
| Peregrine Falcon, Town Hall, Leeds - geograph.org.uk - 4878908.jpg | Mark Stevenson | CC BY-SA 2.0 |
| Les tours de la Cathédrale St-Michel (2008).jpg | Eric PROCES | CC BY-SA 4.0 |
| Falco peregrinus St John's Church Bath 5.jpg | Stewart Black | CC BY 2.0 |
| Falco peregrinus -England -flying-8.jpg | Steve Childs | CC BY 2.0 |
| Faucon pelerin ND reims 1530624.jpg | G.Garitan | CC BY-SA 4.0 |


## Tree textures (tree textures lab only: `labs/tree-textures-lab.html`, not in the city)

Raw downloads in `data/raw/textures/trees/<source>/<id>/` (git-ignored, read as data only) by
`tools/textures/fetch_tree_textures.py`; processed by `tools/textures/process_tree_textures.py` into KTX2 (Basis UASTC
+ zstd, 1024 px) in `viewer/trees/textures/` (manifest `tree_textures.json`).

| Asset | Source | Licence | Used as |
|---|---|---|---|
| **Bark009** (camouflage bark), https://ambientcg.com/view?id=Bark009 | ambientCG (Lennart Demes) | **CC0 1.0** | plane bark, option B |
| **Bark Platanus** (`bark_platanus`), https://polyhaven.com/a/bark_platanus | Poly Haven | **CC0 1.0** | plane: old dark foot (B2) and alt (B3) |
| **Chinese Hackberry Bark** (`chinese_hackberry_bark`), https://polyhaven.com/a/chinese_hackberry_bark | Poly Haven | **CC0 1.0** | beech bark, option B |
| **Bark005**, https://ambientcg.com/view?id=Bark005 | ambientCG | **CC0 1.0** | beech: mossy foot (B2) and alt (B3) |
| **LeafSet010** (green maple leaves), https://ambientcg.com/view?id=LeafSet010 | ambientCG | **CC0 1.0** | the scanned leaves of the plane's spray (leaves C), baked by `tools/blender/leafAtlas.py --scan` |
| **LeafSet024** (round leaves), https://ambientcg.com/view?id=LeafSet024 | ambientCG | **CC0 1.0** | the scanned leaves of the beech's spray (leaves C) |

The modelled leaf sprays (leaves B: `leaf_plane`, `leaf_beech`) are ours, generated by `tools/blender/leafAtlas.py`.
CC0 needs no credit; credited voluntarily: "Poly Haven (polyhaven.com), CC0", "ambientCG (ambientcg.com), CC0".

**Quixel Megascans** (slot C / D in the lab): not used. Under the Fab Standard License (NOT CC0): if the owner adds
them they stay local and lab-only (`data/raw/textures/trees/megascans/`), never committed raw or redistributed.

Reference photos for `docs/trees/textures/*.jpg` (Wikimedia Commons, in the composites only, never shipped with the
viewer; list in `data/raw/refs/trees/textures/SOURCES.json` by `tools/textures/fetch_tree_refs.py`). A composite with a
CC BY-SA photo is shared under the same licence.

| File | Author | Licence |
|---|---|---|
| Siemianowice Platanus × hispanica bark.jpg | Adrian Tync | CC BY-SA 4.0 |
| Platanus acerifolia leaves (1).jpg | Fanghong | CC BY 2.5 |
| Fagus sylvatica (bark)1.JPG | Fraxinus Croat | CC BY-SA 3.0 |
| Fagus sylvatica trunk TK 2022-04-30 2.jpg | T. Kebert | CC BY-SA 4.0 |
| Fagus sylvatica TK 2021-05-22 1.jpg | T. Kebert | CC BY-SA 4.0 |

## Falcon models and animations (the Falcon Gym, `labs/falcon-gym.html`, docs/FALCON_GYM.md)

Licences read on 2026-11-25: the Sketchfab rows from the public API (`https://api.sketchfab.com/v3/models/<id>`), the Mesh2Motion row from the repository's own licence files. The downloads are untrusted data: only Blender's glTF importer reads them (`tools/blender/falconV2b.py`).

| Asset | Author | Licence | Used for | Verified |
|---|---|---|---|---|
| **Falcon_ Merged Animations** (7,268 faces), https://sketchfab.com/3d-models/falcon--merged-animations-c9b736ae21644ac8ba8d8a042a0f8be4 (id `c9b736ae21644ac8ba8d8a042a0f8be4`) | Hector Bonada (sketchfab.com/HectorBonada) | **CC BY 4.0** (http://creativecommons.org/licenses/by/4.0/): "Author must be credited. Commercial use is allowed." | the falcon v2, near and far (`models/bird/v2/falcon_v2.glb`, `falcon_v2_far.glb`, `falcon_v2_juvenile*.ktx2`: re-rigged by script onto our bird rig's bone names, its own weights and motion kept; tools/blender/falconV2b.py) | 2026-11-25, Sketchfab API |
| **Mesh2Motion** bird rig + clips (`static/assets/bird/`: model, skeleton, flap, glide, idle, walk, hop, take-off, land), https://github.com/Mesh2Motion/mesh2motion-app commit `2609e034` | Scott Petrovic and contributors (mesh2motion.org) | art assets **CC0 1.0** (`LICENSE-CC0.MD`: "All 3d models, blend files, rigs, animations"); code **MIT** (`LICENSE-MIT.MD`) | the bird rig's bone names the v2 is named after; `models/bird/v2/m2m/*.glb` (decoded copies of the clips, played on the current falcon in the gym). `models/bird/peregrine.glb` has the same 55-bone bird rig (the fly-mode bird's source, see models/bird/README.md) | 2026-11-25, both licence files and the README |

Credit to show (CC BY): "Falcon_ Merged Animations by Hector Bonada (Sketchfab), CC BY 4.0", in the game's credits wherever v2 ships (the Falcon Gym's title line shows it). Changes made: re-rigged onto our bone names, its idle / take-off / glide / landing re-timed into clips, new clips (walk, hop, stoop, talons, flare), the eyes darkened, a juvenile plumage painted, textures resized, a simplified far version. The earlier v2 base, "Peregrine Falcon" by Joacooficial (Sketchfab, CC BY 4.0), is no longer shipped (2026-11-25: its separate feather cards opened gaps when folded); its build script tools/blender/falconV2.py is kept.

## National flags (the embassy flags, viewer/flags/atlas/embassy_flags.png)

The national flags flown in front of the embassies (rule embassy-flags) are the Wikimedia Commons SVGs below, rasterised at build time into one atlas by `tools/flags/build_atlas.mjs` (sources: `data/flags/embassy_sources.json`, the files in `data/raw/flags/commons/`, not committed). Every one is in the **public domain** (official national symbols), as its file page says; no credit is required, the authors are listed for the record.

| Flag | File (Wikimedia Commons) | Author (file page) | Licence |
|---|---|---|---|
| eu | [Flag of Europe.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Europe.svg) | User:Verdy p, User:-xfi-, User:Paddu, User:Nightstallion, User:Funakoshi, User:Jeltz, User:Dbenbenn, User:Zscout370 | Public domain (pd) |
| hungary | [Flag of Hungary.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Hungary.svg) | SKopp | Public domain (pd) |
| bulgaria | [Flag of Bulgaria.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Bulgaria.svg) | SKopp | Public domain (pd) |
| romania | [Flag of Romania.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Romania.svg) | AdiJapan | Public domain (pd) |
| ukraine | [Flag of Ukraine.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Ukraine.svg) | Government of Ukraine | Public domain (pd) |
| burkina_faso | [Flag of Burkina Faso.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Burkina_Faso.svg) | Drawn by SKopp, rewritten by Gabbe and Андрей Перцев | Public domain (pd) |
| eritrea | [Flag of Eritrea.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Eritrea.svg) | Unknown authorUnknown author | Public domain (pd) |
| kenya | [Flag of Kenya.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Kenya.svg) | User:Pumbaa80 | Public domain (pd) |
| angola | [Flag of Angola.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Angola.svg) | Original: Henrique de Carvalho Santos Vector: SKopp | Public domain (pd) |
| nicaragua | [Flag of Nicaragua.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Nicaragua.svg) | C records | Public domain (pd) |
| afghanistan | [Flag of Afghanistan (2013–2021).svg](https://commons.wikimedia.org/wiki/File:Flag_of_Afghanistan_(2013%E2%80%932021).svg) | Unknown authorUnknown author | Public domain (pd) |
| eswatini | [Flag of Eswatini.svg](https://commons.wikimedia.org/wiki/File:Flag_of_Eswatini.svg) | Sobhuza II | Public domain (pd) |
