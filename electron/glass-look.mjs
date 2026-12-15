// The glass look: how see-through a window is.
//
// On macOS 26+ Apple's Liquid Glass sits under each window's page (main.mjs, applyGlass). The app
// tints that glass a little toward the page's colour, and the page paints a frost over it (the
// --glass-* numbers in ui/src/styles.css): together they let the desktop show through softly
// blurred, like Control Center, while words stay readable over anything. Older macOS has the
// system blur and no tint to set: the page's frost is a little stronger there.
//
// macOS's "Reduce transparency" (System Settings › Accessibility › Display) turns it all back to
// near-solid: a strong tint and a solid page.
//
// Nothing here touches a window: main.mjs asks, then acts. Checked by scripts/check_glass_look.mjs,
// which also proves text keeps WCAG AA (4.5:1) over the worst backdrop with these numbers.

/** How far the glass is tinted toward the page's colour when see-through (0.85 was near-solid; 0.3 and 0.45 were too much glass). */
export const GLASS_TINT = 0.6;
/** The tint under "Reduce transparency": near-solid, the glass keeps only its lit edge. */
export const SOLID_TINT = 0.94;

/**
 * What a window gets. `material`: what main put under the page ("glass" Apple's glass, "vibrancy"
 * the older system blur, "none" or "" nothing). `reducedTransparency`: the system setting.
 * Returns `tint` (for the native glass; 0 = none to set) and `frost` for the page: "clear"
 * (see-through), "solid" (nothing shows through), or "none" (plain cards: no glass at all).
 */
export function glassLook({ material, reducedTransparency = false }) {
  if (material !== "glass" && material !== "vibrancy") return { tint: 0, frost: "none" };
  const glass = material === "glass";
  if (reducedTransparency) return { tint: glass ? SOLID_TINT : 0, frost: "solid" };
  return { tint: glass ? GLASS_TINT : 0, frost: "clear" };
}

/** The `look` message a page gets. `standin`: a snapshot asked to draw glass (a made-up backdrop). */
export function lookMessage({ material, reducedTransparency = false, snapshot = false }) {
  const m = material || "none";
  return { material: m, frost: glassLook({ material: m, reducedTransparency }).frost, standin: !!snapshot && m !== "none" };
}

/**
 * The same for a small card over other apps (the answer beside the pointer, the teaching label):
 * its window is see-through with no glass under it, and on a Mac (`mac`) the card itself is drawn
 * as glass. `snapshotMaterial`: what a snapshot was asked to draw (snapshots draw plain cards).
 */
export function overlayLook({ mac, reducedTransparency = false, snapshot = false, snapshotMaterial = "none" }) {
  const glassy = snapshot ? snapshotMaterial === "glass" || snapshotMaterial === "vibrancy" : !!mac;
  const { frost, standin } = lookMessage({ material: glassy ? "glass" : "none", reducedTransparency, snapshot });
  return { material: "none", frost, standin };
}

// ---------- readability (WCAG 2) ----------
const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** WCAG contrast of two solid colours ([r, g, b], 0–255). */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `top` at `alpha` painted over `bottom`. */
export const over = (top, alpha, bottom) => top.map((v, i) => v * alpha + bottom[i] * (1 - alpha));

/**
 * Text contrast on a frosted window over the worst thing that can be behind it: plain white in the
 * dark theme, plain black in the light one (a blur only averages what's behind, so nothing is worse).
 * The glass itself is counted as perfectly clear. Layers, bottom up: the backdrop, the app's `tint`
 * (the theme's `paper`), the page's `frost` (of `fill`), then a panel ([r, g, b, a]) if the text is
 * on one. `muted`: secondary text is the ink at this strength.
 * Returns the contrast of main text (`ink`), of secondary text on the window (`muted`) and on the
 * worst panel (`onPanels`), the least of all (`worst`), and how much of the backdrop still shows
 * through the window (`shows`, 0–1).
 */
export function worstContrast({ ink, paper, fill, dark, tint, frost, muted, panels = [] }) {
  const back = dark ? [255, 255, 255] : [0, 0, 0];
  const win = over(fill, frost, over(paper, tint, back));
  const soft = (bg) => contrast(over(ink, muted, bg), bg);
  const r = {
    ink: contrast(ink, win),
    muted: soft(win),
    onPanels: Math.min(Infinity, ...panels.map(([pr, pg, pb, pa]) => soft(over([pr, pg, pb], pa, win)))),
    shows: (1 - tint) * (1 - frost),
  };
  if (!panels.length) r.onPanels = r.muted;
  r.worst = Math.min(r.ink, r.muted, r.onPanels);
  return r;
}
