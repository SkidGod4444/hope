// The glass look (electron/glass-look.mjs): how see-through a window is, decided from what's under
// it (Apple's glass, the older system blur, or nothing) and macOS's "Reduce transparency"; and the
// proof that words stay readable on it. The worst thing that can be behind glass is plain white
// (dark theme) or plain black (light theme): a blur can't make it any worse. With the tint the app
// gives the glass and the frost the page paints (the --glass-* numbers in ui/src/styles.css, read
// here), main and secondary text must keep WCAG AA (4.5:1) even then, on the window and on every
// kind of panel. Apple's glass and the system blur are counted as perfectly clear: whatever they
// add of their own is not counted on (and hasn't been measured).
//   node scripts/check_glass_look.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GLASS_TINT, SOLID_TINT, contrast, glassLook, lookMessage, over, overlayLook, worstContrast } from "../electron/glass-look.mjs";

let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

// ---------- what a window gets ----------
const looks = [
  // [material, reducedTransparency, tint, frost, what]
  ["glass", false, GLASS_TINT, "clear", "Apple's glass: a light tint, the page frosts it (see-through)"],
  ["glass", true, SOLID_TINT, "solid", "Apple's glass, Reduce transparency on: near-solid tint, solid page"],
  ["vibrancy", false, 0, "clear", "older macOS (the system blur): no tint to set, the page frosts it"],
  ["vibrancy", true, 0, "solid", "older macOS, Reduce transparency on: solid page"],
  ["none", false, 0, "none", "Windows, Linux, snapshots: plain cards, as before"],
  ["none", true, 0, "none", "no glass, Reduce transparency on: plain cards, as before"],
  ["", false, 0, "none", "glass that couldn't be made: plain cards"],
];
for (const [material, reducedTransparency, tint, frost, what] of looks) {
  const got = glassLook({ material, reducedTransparency });
  ok(got.tint === tint && got.frost === frost, `${what} (tint ${got.tint}, ${got.frost})`);
}
ok(GLASS_TINT >= 0.55 && GLASS_TINT <= 0.7, `mostly solid: the glass is tinted ${GLASS_TINT}, more than 0.45 (still too much glass), under near-solid 0.85`);
ok(SOLID_TINT >= 0.9, `Reduce transparency: the glass is tinted ${SOLID_TINT} (near-solid)`);
ok(glassLook({ material: "glass" }).frost === "clear", "nothing known about Reduce transparency: see-through");

// What the page is told (the `look` message): the material as before, plus the frost.
const msg = (o) => JSON.stringify(lookMessage(o));
ok(msg({ material: "glass", reducedTransparency: false, snapshot: false }) === JSON.stringify({ material: "glass", frost: "clear", standin: false }), "the page is told: glass, clear");
ok(msg({ material: "glass", reducedTransparency: true, snapshot: false }) === JSON.stringify({ material: "glass", frost: "solid", standin: false }), "the page is told: glass, solid (Reduce transparency)");
ok(msg({ material: "none", reducedTransparency: true, snapshot: true }) === JSON.stringify({ material: "none", frost: "none", standin: false }), "a snapshot on plain cards: none, and no stand-in backdrop");
ok(msg({ material: "glass", reducedTransparency: false, snapshot: true }) === JSON.stringify({ material: "glass", frost: "clear", standin: true }), "a snapshot asked to draw glass: the stand-in backdrop");

// A small card over other apps (the answer beside the pointer): never glass under it; on a Mac the
// card is drawn as glass.
const ov = (o) => JSON.stringify(overlayLook(o));
ok(ov({ mac: true }) === JSON.stringify({ material: "none", frost: "clear", standin: false }), "the answer card on a Mac: drawn as glass");
ok(ov({ mac: true, reducedTransparency: true }) === JSON.stringify({ material: "none", frost: "solid", standin: false }), "the answer card on a Mac, Reduce transparency: solid");
ok(ov({ mac: false }) === JSON.stringify({ material: "none", frost: "none", standin: false }), "the answer card on Windows and Linux: the plain card, as before");
ok(ov({ mac: true, snapshot: true }) === JSON.stringify({ material: "none", frost: "none", standin: false }), "the answer card in a snapshot (a Mac too): the plain card, the same on every system");
ok(ov({ mac: false, snapshot: true, snapshotMaterial: "glass" }) === JSON.stringify({ material: "none", frost: "clear", standin: true }), "a snapshot asked to draw glass: the glass card over the stand-in backdrop");

// ---------- the maths ----------
const near = (a, b) => Math.abs(a - b) < 0.01;
ok(near(contrast([0, 0, 0], [255, 255, 255]), 21), "contrast: black on white is 21:1");
ok(near(contrast([255, 255, 255], [255, 255, 255]), 1), "contrast: white on white is 1:1");
ok(near(contrast([119, 119, 119], [255, 255, 255]), 4.48), "contrast: #777 on white is 4.48:1 (just under AA)");
ok(over([0, 0, 0], 0.5, [255, 255, 255]).every((v) => v === 127.5), "half black over white is mid grey");
ok(over([10, 20, 30], 1, [255, 255, 255]).join() === "10,20,30" && over([10, 20, 30], 0, [1, 2, 3]).join() === "1,2,3", "fully solid hides what's under; fully clear shows it");
// A check that can fail: a thin frost over the worst backdrop is not readable.
const thin = worstContrast({ ink: [242, 242, 242], paper: [28, 28, 30], fill: [28, 28, 30], dark: true, tint: 0.1, frost: 0.2, muted: 0.64, panels: [] });
ok(thin.worst < 4.5, `a thin frost (0.2 over a 0.1 tint) fails, as it should (${thin.worst.toFixed(2)}:1)`);
const solid = worstContrast({ ink: [242, 242, 242], paper: [28, 28, 30], fill: [28, 28, 30], dark: true, tint: 0, frost: 1, muted: 1, panels: [] });
ok(near(solid.worst, contrast([242, 242, 242], [28, 28, 30])), "a solid frost is the page's own contrast, whatever is behind");

// ---------- the page's numbers (ui/src/styles.css) keep words readable ----------
const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ui", "src", "styles.css"), "utf8");
/** The block between `/* glass:<name> *​/` and the next `/* glass:end *​/`. */
const block = (name) => {
  const m = new RegExp(`/\\* glass:${name} \\*/([\\s\\S]*?)/\\* glass:end \\*/`).exec(css);
  if (!m) throw new Error(`styles.css has no "glass:${name}" block`);
  return m[1];
};
const num = (text, prop) => {
  const m = new RegExp(`${prop}:\\s*([0-9.]+)\\s*;`).exec(text);
  return m ? Number(m[1]) : NaN;
};
/** `--name: rgba(r, g, b, a);` or `rgb(r g b / a)` as [r, g, b, a]. */
const rgba = (text, prop) => {
  const m = new RegExp(`${prop}:\\s*rgba?\\(([^)]+)\\)`).exec(text);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p[3] ?? 1];
};
const hex = (text, prop) => {
  const m = new RegExp(`${prop}:\\s*#([0-9a-f]{6})`, "i").exec(text);
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
};

const THEMES = {
  light: { ink: [18, 18, 18], paper: [255, 255, 255], dark: false },
  dark: { ink: [242, 242, 242], paper: [28, 28, 30], dark: true },
};
const PANELS = ["--glass-panel", "--glass-control", "--glass-control-hover", "--glass-control-press", "--glass-bubble"];
for (const [theme, t] of Object.entries(THEMES)) {
  const b = block(theme);
  const fill = hex(b, "--glass-paper");
  const muted = num(b, "--glass-muted");
  const panels = PANELS.map((p) => [p, rgba(b, p)]);
  ok(!!fill && muted > 0 && muted <= 1 && panels.every(([, v]) => v), `${theme}: styles.css has the glass numbers (paper, muted ${muted}, ${PANELS.length} panel fills)`);
  if (!fill || !panels.every(([, v]) => v)) continue;
  const cases = [
    // [what, tint, the frost's number]
    ["on Apple's glass", glassLook({ material: "glass", reducedTransparency: false }).tint, "--glass-frost"],
    ["on the reading pane (chats)", glassLook({ material: "glass", reducedTransparency: false }).tint, "--glass-frost-pane"],
    ["on the older system blur", glassLook({ material: "vibrancy", reducedTransparency: false }).tint, "--glass-frost-blur"],
    // No glass under these (their window is bigger than the card): the frost alone.
    ["on a small overlay (the answer card, a menu)", 0, "--glass-frost-overlay"],
  ];
  ok(num(b, "--glass-frost-pane") >= num(b, "--glass-frost-blur"), `${theme}: the reading pane's frost is at least the older blur's (it has no tint there either)`);
  for (const [what, tint, prop] of cases) {
    const frost = num(b, prop);
    if (!(frost > 0 && frost < 1)) {
      ok(false, `${theme} ${what}: ${prop} is a number between 0 and 1 (${frost})`);
      continue;
    }
    const r = worstContrast({ ...t, fill, tint, frost, muted, panels: panels.map(([, v]) => v) });
    ok(r.ink >= 4.5, `${theme} ${what} (frost ${frost}, tint ${tint}): main text ${r.ink.toFixed(2)}:1 over the worst backdrop`);
    ok(r.muted >= 4.5, `${theme} ${what}: secondary text (${muted}) ${r.muted.toFixed(2)}:1 on the window`);
    ok(r.onPanels >= 4.5, `${theme} ${what}: secondary text ${r.onPanels.toFixed(2)}:1 on the least readable panel`);
    // Mostly solid with a hint of glass: a fifth showing was too much, then a tenth to a fifth
    // ("more solid"), so a twentieth to a tenth shows on a window and the pane you read in is
    // frosted more (2–6%). A small overlay blurs nothing behind it: kept strong.
    const [least, most] = { "--glass-frost-overlay": [0.08, 0.12], "--glass-frost-pane": [0.02, 0.06] }[prop] ?? [0.05, 0.1];
    ok(r.shows >= least && r.shows <= most, `${theme} ${what}: ${(r.shows * 100).toFixed(0)}% of what's behind shows through (${least * 100}–${most * 100}%)`);
  }
}
// The sign-in card sits on the garden (always dark): its frost over the brightest and darkest the
// picture gets behind the form, with the form's own text colours (ui/src/account.css). The
// brightest: the mean of the brightest patch of the picture's right 45% (the form's side) after a
// blur like the card's, measured from garden.webp on 2026-12-16: rgb(206, 204, 202).
const GARDEN = [[206, 204, 202], [5, 8, 18]];
const acct = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ui", "src", "account.css"), "utf8");
const macCard = /\/\* glass:sign-in \*\/([\s\S]*?)\/\* glass:end \*\//.exec(acct)?.[1] ?? "";
const card = rgba(macCard, "--acct-glass");
ok(/html\.account \{[^}]*--acct-glass: #171c29;[^}]*--acct-glass-blur: none;/.test(acct) && /^html\.account\.mac \{/m.test(macCard), "sign-in: glass on a Mac only; Windows and Linux keep the solid card");
ok(!!card && card[3] < 0.9, `sign-in: the card is see-through glass (${card?.[3]})`);
if (card) {
  for (const [name, fg] of [["main text", [243, 245, 250]], ["secondary text", [170, 178, 197]]]) {
    const worst = Math.min(...GARDEN.map((back) => contrast(fg, over(card.slice(0, 3), card[3], back))));
    ok(worst >= 4.5, `sign-in: ${name} ${worst.toFixed(2)}:1 on the card over the brightest of the garden`);
  }
}
ok(/@media \(prefers-reduced-transparency: reduce\)[^}]*html\.account[^}]*--acct-glass: #[0-9a-f]{6}/.test(acct), "sign-in: Reduce transparency makes the card solid");
ok(/@media \(prefers-reduced-transparency: reduce\)\s*{\s*html\[data-frost="clear"\]\s*{[^}]*--glass-frost: 1;/.test(css) && /html\[data-frost="solid"\]\s*{[^}]*--glass-frost: 1;/.test(css), "the pages go solid when main says so, and when the browser says so");

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log("all passed");
