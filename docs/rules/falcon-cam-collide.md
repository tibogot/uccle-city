---
status: provisional
added: 2026-12-02
check: `falconcam` (tools/falconCamTest.mjs: the chase camera through a test street with the city column's semantics: a façade with the free look swung into it, a corner, a Saint-Job-like gap, crowns, a rail bridge, perched against a wall and on a sill in a window recess; --old / self-test: ?falconcam=old fails)
---
**Rule.** The falcon's chase camera never goes through a wall, a roof, a crown, a deck or the ground, and it moves
smoothly round them. `falconCamera.js` boomTo:

- **A sphere cast along the boom.** From a pivot just over the bird (moved off a wall the bird stands against) toward the
  eased chase spot, through the world's solid at each height (`o.colY`: the city's column, the crowns whole). The HARD
  sphere (0.25 m: the lens plus the near plane's corners) never enters a solid. The SOFT one (0.6 m) starts the pull-in
  before the wall reaches the lens. A start inside a crown's leaves (the bird in them) is skipped.
- **Smooth.** The boom length comes in fast (~12 /s) and goes back out slowly (~2.2 /s), always clamped to the hard
  limit. No jump onto a roof: only a floor under the bird lifts the chase spot (the street, a roof it flies over). A
  solid rising past the bird is the boom's to come in front of.
- **A wall right behind the bird** (the boom under its minimum, 0.62 x span + 0.45 m): the boom swings up over the bird,
  leaning away from the wall, eased, and casts again. Perched, it settles in ~1 s and is then at rest.
- **A recess** (a sill between jambs, the façade over it: the city's column is the building's solid up to its roof):
  behind and over the bird are both walls. The boom takes the freest way out (16 headings x 3 pitches, the ideal and the
  open side preferred), searched once and kept while it stays free, eased in. The soft limit is never more than 0.35 m
  short of the hard one (a jamb by the pivot held the boom at 0 m: the lens on the bird's head, the browser look).
- **The strike camera's spot** goes through the cast too.
- **The near plane** is 0.1 m while the falcon flies (as the walker's camera). At the city's 0.3 m, its corners reached
  0.6 m off the lens and cut into a wall.
- `?falconcam=old`: the camera before.

**Why.** Owner, 2026-12-02: "the camera collision might be not so good". The chase camera had no walls. It was lifted
over the floor at its spot and half way to the bird: when the spot crossed a façade, the floor there was the roof, and
the camera jumped onto it. While it eased, it went through the wall. Its line-of-sight fix only lifted or pulled in for
the bird's visibility, and it kept the lens out of the bird's wings by pushing it radially, into the wall behind a
perched bird. Nothing tested the camera against a solid. (This round's first boom, in the browser: perched on a sill in
a window recess, the lens fell to 0.3 m, on the bird's head; the test street had no recess. It has one now.) In the test street: with the free look swung toward a façade,
28 frames in the wall. Perched against a wall: 13 frames in it, and the bird hidden 175 frames.

**Check.** `falconcam`: 8 runs at 60 Hz (a sill in a recess among them: the boom >= 1 m off the bird). Each frame the lens's 0.2 m sphere is in no solid. No step over 0.45 m a frame
relative to the bird. At most 6 reversals of the camera-bird distance (no jitter). The bird stays in view. Perched, the
camera is at rest (< 0.1 mm). ?falconcam=old fails.
