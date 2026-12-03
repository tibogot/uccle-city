---
status: provisional
added: 2026-12-03
check: `leafzfacade` (tools/audit/leafzCheck.mjs S1-S4, C1) + `zfight` (worstDetails <= 2 m2 on 11 tiles incl. D6 H1 C5)
---
**Rule.** The merge of collinear strip pieces (viewer/facadeGeom.js emitStrips, rule strip-square-to-edge) finds a
cluster from ANY point of its span: the cluster is indexed in every 8 m cell along its whole extent and re-indexed as it
grows, never only at its seed's two ends and middle. Pieces whose heights (top y, and the strip's own height h, so its
bottom) differ by up to 6 cm merge where their spans overlap; the merged strip takes the longest piece's top and height.
Pieces that only touch keep their own. A census gate never hides one building behind a tile-wide total: the worst
building's own detail pairs have a ceiling (`worstDetails`), on the tiles where the owner saw it. `?leafz=old`: as before.

**Why.** Owner flicker spot Chaussée d'Alsemberg 1033A (D6, UrbIS building 1719092, a 78 m block): its rear cornice was
drawn twice, the whole 78 m strip and a 52 m copy of its south end, front and top coplanar (9 pairs, 21.95 m2). The merge
looked a new piece up by its middle in a 3 x 3 block of 8 m cells, but a cluster was indexed only at its seed's A, middle
and B: a piece whose middle lay more than ~12 m from those three points never met the long cornice it lay on. Rue
Gabrielle 48 had the other half: two parapet inner faces over one edge, the same top, bottoms 5 cm apart, kept apart by
the section key's 1 cm height. The census listed all three buildings city-wide (claude/facades5: "the next worst, not
looked at"), but the gate's row built 8 other tiles and ceilinged only their totals.
