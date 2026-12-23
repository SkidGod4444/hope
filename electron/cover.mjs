// A plain grey box over Hope's own pill in a picture of the screen, so the pill can stay on screen
// while an agent looks (the user, 2026-12-17: it shouldn't disappear midway). Checked by
// scripts/check_cover.mjs.

/** The box's grey (all of red, green and blue). */
export const GREY = 128;

/** Where `win` (screen points) is in a picture `pic` (pixels) of `display` (points): a box rounded
 * outward and cut to the picture, or null when it isn't on that display. */
export function pictureRect(win, display, pic) {
  if (!win || !display || !pic) return null;
  const kx = pic.width / display.width;
  const ky = pic.height / display.height;
  const x0 = Math.max(0, Math.floor((win.x - display.x) * kx));
  const y0 = Math.max(0, Math.floor((win.y - display.y) * ky));
  const x1 = Math.min(pic.width, Math.ceil((win.x + win.width - display.x) * kx));
  const y1 = Math.min(pic.height, Math.ceil((win.y + win.height - display.y) * ky));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Fills `rect` of a 4-bytes-a-pixel bitmap with opaque grey (the same in BGRA or RGBA). */
export function coverBitmap(buf, width, height, rect) {
  for (let y = rect.y; y < Math.min(height, rect.y + rect.h); y++) {
    for (let x = rect.x; x < Math.min(width, rect.x + rect.w); x++) {
      const i = (y * width + x) * 4;
      buf[i] = GREY;
      buf[i + 1] = GREY;
      buf[i + 2] = GREY;
      buf[i + 3] = 255;
    }
  }
  return buf;
}

/** The pill's bounds read before and after a picture is taken (it can grow or shrink meanwhile):
 * the box around both, or the one there is, or null. */
export function unionBox(a, b) {
  if (!a || !b) return a ?? b ?? null;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}
