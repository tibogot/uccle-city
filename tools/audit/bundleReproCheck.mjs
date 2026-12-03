// Gate row `bundlerepro` (rule bundle-same-everywhere, claude/smallfix1 2026-12-03): the tile-worker bundle is the same
// bytes (and so the same __TILE_CODE_HASH) whatever checkout builds it.
//
// Root cause it guards: esbuild writes a "// <path>" comment per bundled module, relative to the working dir. The two
// node_modules modules (meshoptimizer, three's earcut) were written as "// ../../uccle-city/tools/worker/node_modules/..."
// in a worktree (tools/worker/node_modules is a junction there and tools/build_worker.mjs resolved through it), so a
// branch committed a bundle with another stamp and tools/merge.mjs re-committed it after nearly every merge.
//
//   1. tools/build_worker.mjs is a thin caller of tools/tour/freshBundle.mjs buildBundle (one builder, no own esbuild call)
//   2. the committed bundle carries no checkout-dependent path comment (every module comment is repo-relative)
//   3. the same sources built from three places give one hash: in place; a git-archive copy elsewhere on disk (LF, a
//      different absWorkingDir: "../../.." comments before the fix); the same copy with every source turned CRLF
//   4. self-test: esbuild's raw output for the copy DOES carry the "../" node_modules comments (the check can see the
//      case), canonical() turns a worktree-junction comment into the main checkout's, CRLF into LF, and is idempotent
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildBundle, canonical } from "../tour/freshBundle.mjs";

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const check = (name, ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${msg}`); };

// 1. one builder
const bw = fs.readFileSync(path.join(HERE, "tools/build_worker.mjs"), "utf8").replace(/\r\n/g, "\n");
const code = bw.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
check("build_worker.mjs uses buildBundle", /import \{[^}]*buildBundle[^}]*\} from "\.\/tour\/freshBundle\.mjs"/.test(code) && !/esbuild/.test(code) && /--out/.test(code),
  "tools/build_worker.mjs builds through tools/tour/freshBundle.mjs buildBundle (no esbuild call of its own) and takes --out");

// 2. the committed bundle
const committed = fs.readFileSync(path.join(HERE, "viewer/tileWorker.bundle.js"), "utf8").replace(/\r\n/g, "\n");
const pathComments = committed.split("\n").filter((l) => /^\/\/ \S+\.(m?js|json)$/.test(l));
const bad = pathComments.filter((l) => /^\/\/ (\.\.\/|[A-Za-z]:|\/)/.test(l) || (/node_modules\//.test(l) && !l.startsWith("// tools/worker/node_modules/")));
check("committed bundle has repo-relative module comments", pathComments.length > 10 && bad.length === 0,
  `${pathComments.length} module comments, ${bad.length} checkout-dependent${bad.length ? ": " + bad.slice(0, 3).join(" | ") : ""}`);

// 3. three places, one hash
const here = await buildBundle(HERE);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bundlerepro-"));
try {
  const lf = path.join(tmp, "lf", "deeper", "dir");   // deeper than the checkout: a longer "../" chain
  fs.mkdirSync(lf, { recursive: true });
  execFileSync("git", ["archive", "--format=tar", "-o", path.join(lf, "src.tar"), "HEAD", "viewer", "vendor"], { cwd: HERE });
  execFileSync("tar", ["-xf", "src.tar"], { cwd: lf });   // (relative: GNU tar reads "C:..." as a remote host)
  // the archive is HEAD; the in-place build is the working copy: compare like with like (a dirty worker source = HEAD's
  // copy rebuilt in place is not possible, so the in-place side is rebuilt from a second copy when the tree is dirty)
  const dirty = execFileSync("git", ["status", "--porcelain", "--", ...here.inputs], { cwd: HERE, encoding: "utf8" }).trim();
  const crlf = path.join(tmp, "crlf");
  fs.cpSync(lf, crlf, { recursive: true });   // (before the LF pass below: the copy keeps the archive's own line ends until walk)
  // (git archive applies core.autocrlf: on this laptop the archive is CRLF already; both copies are made explicit)
  const walk = (d, eol, n = { c: 0 }) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, eol, n); else if (/\.(m?js|json)$/.test(e.name)) { const t = fs.readFileSync(p, "utf8"); const c = t.replace(/\r\n/g, "\n").replace(/\n/g, eol); if (c !== t) { fs.writeFileSync(p, c); n.c++; } } } return n.c; };
  const nLf = walk(lf, "\n"), nCrlf = walk(crlf, "\r\n"), nConv = `${nLf} to LF / ${nCrlf}`;
  const a = await buildBundle(lf), b = await buildBundle(crlf);
  const ref = dirty ? a.hash : here.hash;
  check("in place = elsewhere on disk (LF)", a.hash === ref, `in place ${here.hash}${dirty ? " (worker sources dirty: compared copy to copy)" : ""}, archive copy in ${path.relative(HERE, lf).replace(/\\/g, "/")} ${a.hash}`);
  check("LF = CRLF sources", b.hash === a.hash && !/\r/.test(b.code), `LF copy ${a.hash}, CRLF copy ${b.hash} (${nConv} files turned CRLF)`);

  // 4. self-test
  const { build } = await import(pathToFileURL(path.join(HERE, "tools/worker/node_modules/esbuild/lib/main.js")).href);
  const raw = await build({ entryPoints: [path.join(lf, "viewer", "tileWorker.js")], bundle: true, format: "esm", target: "es2022", write: false, legalComments: "inline",
    nodePaths: [path.join(HERE, "tools/worker/node_modules")], absWorkingDir: lf, preserveSymlinks: true, logLevel: "silent" });
  const rawText = raw.outputFiles[0].text;
  const rawBad = (rawText.match(/^\/\/ \.\.\/[^\n]*node_modules\/[^\n]*$/gm) || []).length;
  check("self-test: the raw build elsewhere is checkout-dependent", rawBad >= 2, `${rawBad} "// ../...node_modules/..." comments in esbuild's own output for the copy (canonical() removes them)`);
  const j = "x\r\n// ../../uccle-city/tools/worker/node_modules/three/src/extras/lib/earcut.js\r\n// viewer/tileData.js\r\n// C:/a/b/node_modules/meshoptimizer/m.js\n";
  const cj = canonical(j);
  check("self-test: canonical()", cj === "x\n// tools/worker/node_modules/three/src/extras/lib/earcut.js\n// viewer/tileData.js\n// tools/worker/node_modules/meshoptimizer/m.js\n" && canonical(cj) === cj,
    "a worktree-junction comment and an absolute one become the main checkout's, CRLF -> LF, a repo path untouched, idempotent");
  // the CLI: build_worker.mjs --out writes the same thing (and leaves the committed file alone)
  const out = path.join(tmp, "out.js");
  const before = fs.statSync(path.join(HERE, "viewer/tileWorker.bundle.js")).mtimeMs;
  const r = spawnSync(process.execPath, [path.join(HERE, "tools/build_worker.mjs"), "--out", out], { cwd: tmp, encoding: "utf8" });
  const outText = r.status === 0 ? fs.readFileSync(out, "utf8") : "";
  check("build_worker.mjs --out = buildBundle", r.status === 0 && outText === here.code && fs.statSync(path.join(HERE, "viewer/tileWorker.bundle.js")).mtimeMs === before,
    r.status === 0 ? `${(outText.length / 1024).toFixed(0)} KB, ${outText === here.code ? "same bytes" : "DIFFERENT bytes"}, committed file untouched` : `exit ${r.status}: ${r.stderr.slice(0, 200)}`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

console.log(fails ? `bundlerepro: ${fails} FAIL` : "bundlerepro: all pass");
process.exit(fails ? 1 : 0);
