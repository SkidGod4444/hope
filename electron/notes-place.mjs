// Where one of Hope's notes goes on the screen, and which notes are up. Pure (no Electron), so it
// can be checked on its own: scripts/check_notes.ts.
//
// A note is about something on the screen (a row of a list, a button, a window: a box in screen
// points, or a point). It goes beside that thing and stays there:
//
// - beside it, 10 px away: to its right if there's room, else its left, else under it, else over it;
// - never on the thing itself, unless the thing leaves no room on any side (it fills the screen):
//   then the note sits on its top right corner, with no tail;
// - always on the screen, 8 px in from its edge;
// - never on another note: it slides along its side of the thing past the notes already there, so
//   notes about the rows of a list make a column beside the list, in the rows' order;
// - and it keeps off what the other notes are about, when it can.
//
// The rules rank in that order when they can't all hold: on the screen first, then off its own
// thing, then off the other notes.

/** How many notes can be up at once. One more takes the oldest down (`admit`). */
export const NOTE_CAP = 5;
/** From the thing to its note: the note's tail lives in this gap. */
export const GAP = 10;
/** A note keeps this far from the screen's edge. */
export const EDGE = 8;
/** Between two notes. */
export const APART = 8;
/** The tail keeps this far from the note's corners (they're round). */
const TAIL_MIN = 12;
/** Each side further down the order (right, left, below, above) costs as much as sliding this far. */
const SIDE_COST = 240;
/** Covering what another note is about costs as much as sliding this far (half a side: a note
 * would sooner cover a little of another thing than leave its own). */
const AVOID_COST = 120;
/** When no side has a free place: every place on the screen this far apart is tried. */
const GRID = 8;

/** Whether `r` is wholly inside `wa`. */
export const inside = (r, wa) => r.x >= wa.x && r.y >= wa.y && r.x + r.width <= wa.x + wa.width && r.y + r.height <= wa.y + wa.height;
/** Whether two boxes share any area (touching edges don't). A point (a box with no width and no
 * height) strictly inside a box counts. */
export function overlaps(a, b) {
  const span = (lo, len, olo, olen) => (len === 0 || olen === 0 ? lo + len > olo && olo + olen > lo : lo < olo + olen && olo < lo + len);
  return span(a.x, a.width, b.x, b.width) && span(a.y, a.height, b.y, b.height);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/**
 * @param {{x:number,y:number,width:number,height:number}} target what the note is about (a point: no width or height)
 * @param {{width:number,height:number}} size the note as drawn
 * @param {{x:number,y:number,width:number,height:number}} wa the work area of the screen it's on
 * @param {{x:number,y:number,width:number,height:number}[]} [taken] the notes already up on that screen
 * @param {{x:number,y:number,width:number,height:number}[]} [avoid] what those notes are about
 * @returns {{x:number,y:number,width:number,height:number,side:"right"|"left"|"below"|"above"|"over",tail:number|null}}
 *   the note's box; the side of the thing it's on; and where its tail is, in px along the edge that
 *   faces the thing (from the note's top, or its left), or null when it has none.
 */
export function placeNote(target, size, wa, taken = [], avoid = []) {
  const W = Math.round(size.width);
  const H = Math.round(size.height);
  const t = { x: Math.round(target.x), y: Math.round(target.y), width: Math.round(target.width), height: Math.round(target.height) };
  // Where the note's top left corner may be.
  const lo = { x: wa.x + EDGE, y: wa.y + EDGE };
  const hi = { x: wa.x + wa.width - EDGE - W, y: wa.y + wa.height - EDGE - H };
  const cx = t.x + t.width / 2;
  const cy = t.y + t.height / 2;
  const at = (x, y) => ({ x: Math.round(x), y: Math.round(y), width: W, height: H });
  const free = (r) => !taken.some((n) => overlaps(r, n));
  /** The tail: at the thing's middle, kept on the note's own edge. */
  const tailOf = (r, side) => {
    const [len, mid, from] = side === "right" || side === "left" ? [H, cy, r.y] : [W, cx, r.x];
    return len < 2 * TAIL_MIN ? null : Math.round(clamp(mid - from, TAIL_MIN, len - TAIL_MIN));
  };

  // Each side in turn. Across from the thing the note is fixed (10 px off it, or further when the
  // thing is off the screen on that side); along it, it starts level with the thing and may slide.
  const sides = [
    { side: "right", fixed: Math.max(t.x + t.width + GAP, lo.x), ok: (v) => v <= hi.x, base: cy - H / 2 },
    { side: "left", fixed: Math.min(t.x - GAP - W, hi.x), ok: (v) => v >= lo.x, base: cy - H / 2 },
    { side: "below", fixed: Math.max(t.y + t.height + GAP, lo.y), ok: (v) => v <= hi.y, base: t.x },
    { side: "above", fixed: Math.min(t.y - GAP - H, hi.y), ok: (v) => v >= lo.y, base: t.x },
  ];
  let best = null;
  let roomy = null; // the first side with room, wherever the other notes are
  sides.forEach((s, rank) => {
    if (!s.ok(s.fixed)) return;
    const vertical = s.side === "right" || s.side === "left"; // the note slides up and down
    const [min, max, len] = vertical ? [lo.y, hi.y, H] : [lo.x, hi.x, W];
    if (max < min) return;
    const base = clamp(s.base, min, max);
    const make = (v) => (vertical ? at(s.fixed, v) : at(v, s.fixed));
    if (!roomy) roomy = { r: make(base), side: s.side };
    // Level with the thing, or just past each note in the way, either way along the side.
    const tries = [base];
    for (const n of taken) {
      const [nlo, nlen] = vertical ? [n.y, n.height] : [n.x, n.width];
      tries.push(nlo + nlen + APART, nlo - APART - len);
    }
    for (const v of tries) {
      if (v < min || v > max) continue;
      const r = make(v);
      if (!free(r)) continue;
      const cost = rank * SIDE_COST + Math.abs(v - base) + AVOID_COST * avoid.filter((a) => overlaps(r, a)).length;
      if (!best || cost < best.cost) best = { r, side: s.side, cost };
    }
  });
  if (best) return { ...best.r, side: best.side, tail: tailOf(best.r, best.side) };

  if (roomy) {
    // No side has a free place. Anywhere on the screen that's off the thing and off the other
    // notes, the nearest to the thing.
    let near = null;
    for (let x = lo.x; x <= hi.x; x += GRID)
      for (let y = lo.y; y <= hi.y; y += GRID) {
        const r = at(x, y);
        if (overlaps(r, t) || !free(r)) continue;
        const dx = Math.max(t.x - (r.x + W), r.x - (t.x + t.width), 0);
        const dy = Math.max(t.y - (r.y + H), r.y - (t.y + t.height), 0);
        const d = Math.hypot(dx, dy) + Math.hypot(x + W / 2 - cx, y + H / 2 - cy) / 1000;
        if (!near || d < near.d) near = { r, d, side: dx >= dy ? (r.x >= t.x + t.width ? "right" : "left") : r.y >= t.y + t.height ? "below" : "above" };
      }
    if (near) return { ...near.r, side: near.side, tail: tailOf(near.r, near.side) };
    // The screen is full of notes: beside the thing all the same, on another note.
    return { ...roomy.r, side: roomy.side, tail: tailOf(roomy.r, roomy.side) };
  }

  // The thing leaves no room on any side: on its top right corner, under any note already there.
  const x = clamp(Math.min(t.x + t.width, wa.x + wa.width) - EDGE - W, lo.x, hi.x);
  let y = clamp(Math.max(t.y, wa.y) + EDGE, lo.y, hi.y);
  const first = y;
  for (let i = 0; i <= taken.length && !free(at(x, y)); i++) {
    const hit = taken.find((n) => overlaps(at(x, y), n));
    y = hit.y + hit.height + APART;
    if (y > hi.y) {
      y = first;
      break;
    }
  }
  return { ...at(x, y), side: "over", tail: null };
}

// ---------- which notes are up ----------
// The list is in the order the notes went up (oldest first). Each has an `id` and whether it's `pinned`.

/** `note` goes up: under `cap` there's room; at it, the oldest note that isn't pinned comes down
 * (all pinned: the oldest). A note shown again under its own id takes its own place. */
export function admit(list, note, cap = NOTE_CAP) {
  let kept = list.filter((n) => n.id !== note.id);
  const evicted = [];
  while (kept.length >= cap) {
    const out = kept.find((n) => !n.pinned) ?? kept[0];
    evicted.push(out.id);
    kept = kept.filter((n) => n !== out);
  }
  return { list: [...kept, note], evicted };
}

/** A note's time is up: it comes down unless it's pinned. */
export const expire = (list, id) => list.filter((n) => n.id !== id || n.pinned);

/** Cleared (by the agent, or dismissed by the user): that note, pinned or not; no id: all of them. */
export const without = (list, id) => (id == null ? [] : list.filter((n) => n.id !== id));
