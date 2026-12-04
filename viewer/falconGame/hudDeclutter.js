// HUD LABELS THAT NEVER OVERLAP (claude/smallfix2, rule hud-labels-declutter; ?smallfix2=old = the labels as before).
// The clean-up run marks the two bins nearest the falcon (litter.js markers: a ring on each bin, its label under it).
// Two bins a few metres apart (a pair on the Place, one behind the other along the view) project a few pixels apart
// and the two labels ("BIN · 120 m" over "BIN · 125 m") were drawn one over the other: unreadable. Pure layout here, no
// DOM read (the width is estimated from the text: no forced layout per frame):
//   - the labels are placed in priority order (the hot bin, then the nearer one);
//   - each one tries under its ring, then over it; a slot is taken when it misses every label already placed AND every
//     other ring; failing that, a slot that misses the labels only (it may cross a ring, never a label);
//   - no free slot: that label is hidden (its ring stays). Two labels never overlap.
//
//   const L = [{ on, x, y, text, pri }, ...];  declutterLabels(L);  -> each item gets .show and .up (over its ring)

export const LABEL = { charW: 7.2, padW: 4, h: 15, ring: 22, gap: 3, sep: 2 };

/** the label's box for an item at (x, y) (the ring's centre, px): under (up false) or over the ring */
export function labelBox(it, up, K = LABEL) {
  const w = (it.text?.length || 0) * K.charW + K.padW, top = up ? it.y - K.ring - K.gap - K.h : it.y + K.ring + K.gap;
  return [it.x - w / 2, top, it.x + w / 2, top + K.h];
}
const hit = (a, b, s) => a[0] < b[2] + s && b[0] < a[2] + s && a[1] < b[3] + s && b[1] < a[3] + s;

/** place the labels of the items that are on (in place: .show, .up); returns the number hidden */
export function declutterLabels(items, K = LABEL) {
  const on = [];
  for (let i = 0; i < items.length; i++) { const it = items[i]; it.show = false; it.up = false; if (it.on) on.push(i); }
  on.sort((a, b) => (items[a].pri ?? a) - (items[b].pri ?? b));
  const rings = on.map((i) => [items[i].x - K.ring, items[i].y - K.ring, items[i].x + K.ring, items[i].y + K.ring]);
  const placed = [];
  let hidden = 0;
  for (let k = 0; k < on.length; k++) {
    const it = items[on[k]];
    let got = null;
    for (const strict of [true, false]) {
      for (const up of [false, true]) {
        const b = labelBox(it, up, K);
        if (placed.some((q) => hit(q, b, K.sep))) continue;
        if (strict && rings.some((r, j) => j !== k && hit(r, b, 0))) continue;
        got = { b, up }; break;
      }
      if (got) break;
    }
    if (got) { placed.push(got.b); it.show = true; it.up = got.up; } else hidden++;
  }
  return hidden;
}

/** (rule hud-labels-declutter, the guide arrow) the arrow (hunt.js) to the bin the falcon carries litter to sits ON that
 *  bin's ring when the bin is on screen, and its label ("the bin · 90 m") was drawn over the bin's own ("BIN · 95 m").
 *  The bin's ring + label already mark it: the arrow is hidden while its target is marked on screen (litter.js sets
 *  home.marked when the nearest bin's marker is on, its ring projected on screen; the arrow's own "inside" margin is
 *  narrower, so at the screen's side the clamped arrow landed on the ring too: ahead = in front of the camera). Off
 *  screen the arrow stays (it points to the edge). */
export function arrowOverMarker(home, ahead) { return !!(ahead && home && home.marked); }
