// Gate row `treelab` (rule lab-city-path, claude/treeround): the Tree Lab's catalogue (labs/tree-catalog.js, the
// default of labs/tree-lab.html) draws the trees through the CITY's code, never a lab copy:
//   - the street trees through treesStylized.js buildStylizedTreeField (the city pool), no makeSpecies / createStylizedTrees
//     of its own, no buildField with a variantOf (that bypasses the pool), the variant chosen by the city's `vi`;
//   - the shrubs through bushPool().addBushes, the far trees through treeKitCity.js treeKit(), the crowns' species
//     through crownSeason.js setCrownSpecies / speciesAt, the time of day through viewer/bike/bikeTime.js;
//   - the city's renderer path (post.js createPipeline + upscale.js createUpscaler), the season from the URL (reload);
//   - our own panel (viewer/panelUI.js), no lil-gui, no light made, no DynamicDrawUsage.
//   node tools/audit/treeLabCheck.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const lab = read("labs/tree-catalog.js"), src = code(lab), html = read("labs/tree-lab.html");
const fails = [];
const ok = (cond, what) => { if (!cond) fails.push(what); console.log(`${cond ? "ok  " : "FAIL"} ${what}`); };
const imports = (mod, names) => {
  const m = src.match(new RegExp(`import \\{([^}]*)\\} from "\\.\\./${mod.replace(/[.\/]/g, (c) => `\\${c}`)}";`));
  return !!m && names.every((n) => new RegExp(`\\b${n}\\b`).test(m[1]));
};

ok(/else import\("\.\/tree-catalog\.js"\)/.test(html) && /tq\.get\("old"\) === "1"/.test(html), "tree-lab.html: the catalogue by default, ?old=1 the species studies");
ok(imports("viewer/treesStylized.js", ["buildStylizedTreeField", "bushPool", "setTreeRenderer", "setTreeLighting", "treeBandSettle", "STREET"]), "the trees, shrubs, band settle from viewer/treesStylized.js");
ok(imports("viewer/treeKitCity.js", ["treeKit"]), "the far trees: the city's impostor kit (treeKit)");
ok(imports("viewer/leaves/crownSeason.js", ["setCrownSpecies", "CROWNS"]), "the crowns' species / season: crownSeason.js");
ok(imports("viewer/bike/bikeTime.js", ["applyLabTime", "labTimeFromUrl"]), "the time of day: viewer/bike/bikeTime.js");
ok(imports("viewer/post.js", ["createPipeline"]) && imports("viewer/upscale.js", ["createUpscaler"]), "the city's renderer path: post.js + the TAAU upscaler");
ok(imports("viewer/panelUI.js", ["Panel"]) && !/lil-gui/.test(src), "our own panel (panelUI.js), no lil-gui");
ok(/buildStylizedTreeField\(trees, ground, \(\) => true\)/.test(src), "one city tree field (the pool path: no variantOf option)");
ok(!/\bmakeSpecies\s*\(|createStylizedTrees|\.buildField\(/.test(src), "no lab species / vendor build / buildField(.., variantOf) (they bypass the city pool)");
ok(/vi: viFor\(v\)/.test(src) && /STREET\.variantOfIndex\(i\)/.test(src), "the variants through the city's own index field (vi -> variantOfIndex)");
ok(/pool\.addBushes\("lab", shrubs, bushList\)/.test(src) && /bushEnd\(type, h\)/.test(src), "the shrubs in the city's addBushes list format, every kind");
ok(/setCrownSpecies\(\{ trees: labelled \}\)/.test(src), "the catalogue rows through the city's species lookup");
ok(/location\.search = /.test(src) && /season: "winter", day: 355/.test(src), "the season: a reload with ?day= / ?season= (the city reads it at boot)");
ok(!/new THREE\.\w*Light\(|\.add\(\s*new THREE\.\w*Light/.test(src), "no light made (fixed light count)");
ok(!/DynamicDrawUsage/.test(src), "no DynamicDrawUsage");
ok(/resolveTimestampsAsync/.test(src) && /abTrees/.test(src) && /drawCalls/.test(src), "perf readout: draws, triangles, GPU ms, trees on / off A/B");
ok(/IMP\.start/.test(src) && /lodDist/.test(src) && /dolly/.test(src), "LOD distances, the impostor hand-over and the dolly");

console.log(fails.length ? `TREE LAB: FAIL (${fails.length})` : "TREE LAB: PASS");
process.exitCode = fails.length ? 1 : 0;
