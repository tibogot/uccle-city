---
status: provisional
added: 2026-12-02
check: `crowns` (tools/audit/crownsCheck.mjs "no moving blobs" rows: the LOD morph sweep at blob scale, the leaf levels' monotony and shares, the patch field's uniformity, the --old-thin mutation, the wiring)
---
**Rule.** A thinning or turning crown never shows a single leaf card as a blob. Each card of the tree pool is a dense
cluster of ~70 leaves about a pad wide (viewer/treesStylized.js leafMask), so: (1) the November thinning takes a card's
leaves a THIRD AT A TIME (THIN_LEVELS: one RGBA mask, .r all leaves + twigs, .b two thirds, .a a third, .g twigs only;
each level a random subset of the one before, the leaves falling one by one), its step by the card's own hash, so the
cards of a crown are at most one level apart, and a card's colour goes toward the twigs' by its level; (2) the turn,
hue mix and leaf-miner browning come from a smooth patch field over the crown (crownSeason.js crownField: 3 m value
noise through its own CDF, so the shares are unchanged), read at the card's DRAWN corners (vertex stage, interpolated
over the card), never from one random number per card. The depth, colour and shadow passes read the same graph; the
far impostors take the levels' twig share (bareShare). No draw, pass, texture or light more (the RG mask becomes RGBA).
`?crownthin=old` = whole cards and one hash per card, as claude/autumncrowns.

**Why.** The owner (2026-12-02) saw "moving blobs that appear" in the autumn trees while driving and flying. The
autumncrowns thinning dropped whole cards: late in November a bare crown kept a few dense, card-sized leaf clusters,
coloured by one hash per card, and the nested LODs (vendor stylizedTrees.js lodMorph) grow a clump's kept cards over the
ones they shrink away as the camera moves, so those clusters grew, moved and came and went. The gate rows of
autumncrowns compared MEANS (a crown's mean colour per LOD), which a card-sized blob does not change.

**Check.** Gate row `crowns`: synthetic crowns with the vendor's card layout drawn at 11 steps through both morph bands;
the share of ~1.5 m blocks whose colour flips per step over the summer crown's stays <= 6 % and <= 0.6 x the crowns of
before (which fail it: `--old-thin`); the levels never go back and keep the leaf share at 1 - thin; the field is uniform.
