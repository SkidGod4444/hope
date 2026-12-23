// The pill stays on screen while Hope takes pictures of it (the user, 2026-12-17: "our top pill
// should stay and not disappear midway"): instead of hiding it, the picture gets a plain grey box
// where it is (electron/cover.mjs).
// Usage: node scripts/check_cover.mjs
import { coverBitmap, pictureRect, unionBox, GREY } from "../electron/cover.mjs";

let failed = 0;
const eq = (what, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    failed++;
    console.error(`FAIL ${what}: got ${g}, want ${w}`);
  }
};

// A 1440×900 display at (0, 0) in a 1568×980 picture: a pixel is 0.918 points (1568/1440 = 1.0889 px a point).
const display = { x: 0, y: 0, width: 1440, height: 900 };
const pic = { width: 1568, height: 980 };
eq("the pill's spot, rounded outward", pictureRect({ x: 620, y: 30, width: 200, height: 40 }, display, pic), { x: 675, y: 32, w: 218, h: 45 });
// A second display to the right: points are measured from its own corner.
eq("on a display to the right", pictureRect({ x: 2060, y: 30, width: 200, height: 40 }, { x: 1440, y: 0, width: 1440, height: 900 }, pic), { x: 675, y: 32, w: 218, h: 45 });
eq("on another display: nothing to cover", pictureRect({ x: 2060, y: 30, width: 200, height: 40 }, display, pic), null);
eq("half off the edge: cut to the picture", pictureRect({ x: 1400, y: -10, width: 100, height: 40 }, display, pic), { x: 1524, y: 0, w: 44, h: 33 });
eq("a part point: the box starts before it, never after", pictureRect({ x: 620.5, y: 30.5, width: 200, height: 40 }, display, pic).x, 675);
eq("nothing shown", pictureRect(null, display, pic), null);

// Read before and after the picture is taken: the pill can grow meanwhile (seen live: 149 then 226
// points wide), so the box covers both.
eq("grown while the picture was taken", unionBox({ x: 602, y: 38, width: 149, height: 40 }, { x: 563, y: 38, width: 226, height: 40 }), { x: 563, y: 38, width: 226, height: 40 });
eq("shrunk meanwhile", unionBox({ x: 563, y: 38, width: 226, height: 40 }, { x: 602, y: 38, width: 149, height: 40 }), { x: 563, y: 38, width: 226, height: 40 });
eq("gone after", unionBox({ x: 602, y: 38, width: 149, height: 40 }, null), { x: 602, y: 38, width: 149, height: 40 });
eq("shown only after", unionBox(null, { x: 602, y: 38, width: 149, height: 40 }), { x: 602, y: 38, width: 149, height: 40 });
eq("never shown", unionBox(null, null), null);

// Filling: every pixel in the box is grey and opaque; none outside changes.
const w = 4, h = 3;
const buf = Buffer.alloc(w * h * 4, 7);
coverBitmap(buf, w, h, { x: 1, y: 1, w: 2, h: 1 });
const px = (x, y) => [...buf.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
eq("inside", px(1, 1), [GREY, GREY, GREY, 255]);
eq("inside, its right end", px(2, 1), [GREY, GREY, GREY, 255]);
eq("left of it", px(0, 1), [7, 7, 7, 7]);
eq("right of it", px(3, 1), [7, 7, 7, 7]);
eq("above it", px(1, 0), [7, 7, 7, 7]);
eq("below it", px(1, 2), [7, 7, 7, 7]);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("cover: all checks passed");
