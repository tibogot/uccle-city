// tools/bike/tdzScan.mjs (claude/biketerrain): a cheap static guard against "Cannot access 'x' before initialization"
// in the look modules the node tests never construct (their TSL materials need a browser canvas). Per top-level
// function (a line starting `function` / `export function` / `async function` at column 0, up to the next `}` at
// column 0), every `const` / `let` name is looked for on the lines ABOVE its declaration in the same function; a
// hit is a use before initialization (a TDZ error at the first call). Strings and comments are stripped first. A
// nested function's own parameter or variable of the same name declared further down would be a false positive.
import fs from "node:fs";

const strip = (l) => l
  .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""')
  .replace(/\/\/.*$/, "");

/** the names a line declares with const / let (plain names + simple { a, b: c } / [ a, b ] patterns) */
export function declNames(l) {
  const out = [];
  const re = /\b(?:const|let)\s+([^;]+)/g;
  let m;
  while ((m = re.exec(l))) {
    // split on top-level commas; a part's name is what stands before its first '='
    let depth = 0, cur = "";
    const parts = [];
    for (const ch of m[1]) {
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) depth--;
      if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
    }
    parts.push(cur);
    for (const p of parts) {
      const lhs = p.split("=")[0].trim();
      if (/^[{[]/.test(lhs)) {
        for (const n of lhs.replace(/[{}[\]]/g, "").split(",")) {
          const k = n.split(":").pop().trim();
          if (/^[A-Za-z_$][\w$]*$/.test(k)) out.push(k);
        }
      } else if (/^[A-Za-z_$][\w$]*$/.test(lhs)) out.push(lhs);
    }
  }
  return out;
}

/** -> [{ file, fn, name, used, declared }] (1-based line numbers) */
export function tdzScan(file, src = fs.readFileSync(file, "utf8")) {
  const lines = src.split(/\r?\n/).map(strip);
  const hits = [];
  let i = 0;
  while (i < lines.length) {
    const m = /^(?:export\s+)?(?:async\s+)?function\*?\s+([\w$]+)/.exec(lines[i]);
    if (!m) { i++; continue; }
    let j = i + 1;
    while (j < lines.length && !/^}/.test(lines[j])) j++;
    // only the function body's own statements (indent 2, the code style): a nested block / loop / callback may
    // reuse a name legally; an arrow's parameters are dropped from a line before it is searched
    const top = (l) => /^  \S/.test(l);
    const noParams = (l) => l.replace(/\(([^()]*)\)\s*=>/g, "() =>").replace(/\b[A-Za-z_$][\w$]*\s*=>/g, "=>");
    for (let d = i + 1; d < j; d++) {
      if (!/^  (?:const|let)\b/.test(lines[d])) continue;
      for (const name of declNames(lines[d].replace(/=>[\s\S]*$/, ""))) {
        const re = new RegExp(`(?<![.\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$:])`);
        for (let u = i + 1; u < d; u++) {
          if (top(lines[u]) && re.test(noParams(lines[u]))) { hits.push({ file, fn: m[1], name, used: u + 1, declared: d + 1 }); break; }
        }
      }
    }
    i = j + 1;
  }
  return hits;
}
