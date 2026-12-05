---
status: provisional
added: 2026-12-05
check: `perf10` (tools/audit/perf10Check.mjs: its wiring checks read the sources through `eol()`, and a CRLF copy of viewer/multiDraw.js fails the raw regex and passes the normalised one)
---
**Rule.** A gate check that matches source TEXT (a regex over readFileSync of a viewer / tools file) reads it with the
line endings normalised (`.replace(/\r\n/g, "\n")`) before any pattern that spans a line break (`\n`, `$` with `m`,
`^...` over two lines). The same check must pass on an LF worktree and on the CRLF main checkout.

**Why.** The main checkout has core.autocrlf on: a file the merge writes there is checked out with CRLF, while the job
worktrees hold LF. claude/perf10's row passed on its worktree (LF) and failed in tools/merge.mjs's gate in the main
checkout (2026-12-05, merge3): `/...logB\); \}\n    if \(MD_DIFF\).../` does not match `}\r\n    if`. The merge was
undone (nothing pushed), the check fixed on the branch, the merge run again.

**How to apply.** One helper per check: `const eol = (t) => t.replace(/\r\n/g, "\n"); const src = (f) => eol(readFileSync(...))`.
A worktree run does not prove a text check: run it once on a CRLF copy of the file (sed 's/$/\r/') when it spans lines.
