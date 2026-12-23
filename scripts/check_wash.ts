// Hope's blue wash (ui/src/wash.css): the one colour the pill at the top of the screen, the text
// cloud beside the pointer and the notes beside things are all drawn in, over Apple's glass where
// there is some. This holds them to it:
//
// - the wash's numbers are written once (wash.css), and the pill, the cloud and the notes all read
//   them from there, so none can drift from the others;
// - on the cloud and the notes the words, the quieter lines, a command's box, the row under the
//   words and the buttons keep WCAG AA (4.5:1) over the worst that can be behind glass (plain white
//   in the dark theme, plain black in the light one) and over the other kind of wallpaper, with
//   Apple's glass counted as perfectly clear.
// Usage: bun scripts/check_wash.ts
import fs from "node:fs";
import { contrast, over } from "../electron/glass-look.mjs";

let failed = 0;
let checks = 0;
const ok = (what: string, yes: boolean, got?: unknown) => {
  checks++;
  if (!yes) {
    failed++;
    console.error(`FAIL ${what}${got === undefined ? "" : `\n  got:  ${JSON.stringify(got)}`}`);
  }
};
const eqs = (what: string, got: unknown, want: unknown) => ok(`${what}`, JSON.stringify(got) === JSON.stringify(want), { got, want });
const read = (p: string) => {
  try {
    return fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  } catch {
    return "";
  }
};
const wash = read("ui/src/wash.css");
const pill = read("ui/src/pill.css");
const styles = read("ui/src/styles.css");
const notes = read("ui/src/notes.css");
const main = read("ui/src/main.tsx");

// ---------- 1. one place ----------
const block = (css: string, tag: string, name: string) => css.split(`/* ${tag}:${name} */`)[1]?.split(`/* ${tag}:end */`)[0] ?? "";
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgba = (v: string) => (v.match(/[\d.]+/g) ?? []).map(Number);
function numbers(theme: "light" | "dark") {
  const b = block(wash, "wash", theme);
  const v = (k: string) => b.match(new RegExp(`--wash${k}:\\s*([^;]+);`))?.[1].trim() ?? "";
  return { wash: v(""), ink: v("-ink"), frost: Number(v("-frost")), quiet: Number(v("-quiet")), panel: v("-panel"), row: v("-row") };
}
for (const theme of ["light", "dark"] as const) {
  const n = numbers(theme);
  ok(`${theme}: wash.css says the wash, the words' colour, how much is painted and how strong quiet words are`, /^#[0-9a-f]{6}$/i.test(n.wash) && /^#[0-9a-f]{6}$/i.test(n.ink) && n.frost > 0 && n.frost < 1 && n.quiet > 0 && n.quiet <= 1, n);
  // The pill: its four numbers are the wash's, by name.
  const p = block(pill, "pill", theme);
  for (const [mine, theirs] of [["--pill-wash", "--wash"], ["--pill-ink", "--wash-ink"], ["--pill-frost", "--wash-frost"], ["--pill-quiet", "--wash-quiet"]]) {
    ok(`${theme}: the pill's ${mine} is ${theirs}`, new RegExp(`${mine}:\\s*var\\(${theirs}\\);`).test(p), p.trim());
  }
  ok(`${theme}: the pill writes no colour of its own there`, !/#[0-9a-f]{3,8}\b/i.test(p), p.trim());
}
// The cloud (styles.css) and the notes (notes.css): the same, by name.
const cloud = block(styles, "cloud", "wash");
for (const [mine, theirs] of [["--dm-paper", "--wash"], ["--dm-ink", "--wash-ink"], ["--dm-glass", "--wash-fill"], ["--dm-fill-overlay", "--wash-fill"], ["--dm-muted", "--wash-muted"], ["--dm-surface", "--wash-panel"], ["--dm-ask-card", "--wash-panel"]]) {
  ok(`the cloud's ${mine} is ${theirs}`, new RegExp(`${mine}:\\s*var\\(${theirs}\\);`).test(cloud), cloud.trim().slice(0, 200));
}
ok("the cloud writes no colour of its own there", cloud.length > 0 && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(cloud), cloud.trim().slice(0, 200));
const note = block(notes, "note", "wash");
for (const [mine, theirs] of [["--note-paper", "--wash-fill"], ["--note-ink", "--wash-ink"], ["--note-muted", "--wash-muted"]]) {
  ok(`a note's ${mine} is ${theirs}`, new RegExp(`${mine}:\\s*var\\(${theirs}\\);`).test(note), note.trim());
}
ok("a note writes no colour of its own there", note.length > 0 && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(note), note.trim());
// The wash's two blues are written in wash.css and nowhere else in the app.
{
  const blues = [numbers("light").wash, numbers("dark").wash].filter(Boolean);
  const elsewhere: string[] = [];
  for (const dir of ["ui/src", "electron"]) {
    for (const f of fs.readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }) as string[]) {
      if (!/\.(css|tsx?|mjs|cjs)$/.test(f) || f === "wash.css") continue;
      const text = read(`${dir}/${f}`);
      // (A comment may name them; a declaration or a string may not.)
      const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      if (blues.some((b) => code.toLowerCase().includes(b.toLowerCase()))) elsewhere.push(`${dir}/${f}`);
    }
  }
  ok("the wash's blues are written in wash.css only", blues.length === 2 && elsewhere.length === 0, elsewhere);
  ok("every window's page has the wash (main.tsx brings wash.css in)", /import "\.\/wash\.css";/.test(main));
  ok("what's painted is see-through only over Apple's real glass, and solid under Reduce transparency", /html\[data-material="glass"\]\[data-frost="clear"\]:not\(\[data-wash="solid"\]\)\s*{\s*--wash-fill:\s*color-mix\(in srgb, var\(--wash\) calc\(var\(--wash-frost\) \* 100%\), transparent\);/.test(wash) && /prefers-reduced-transparency: reduce[^}]*{[^}]*--wash-fill:\s*var\(--wash\);/.test(wash));
  ok("quiet words are the words' colour at the wash's strength", /--wash-muted:\s*color-mix\(in srgb, var\(--wash-ink\) calc\(var\(--wash-quiet\) \* 100%\), transparent\);/.test(wash));
}

// ---------- 2. readable ----------
for (const [theme, back, other] of [["light", [0, 0, 0], [255, 255, 255]], ["dark", [255, 255, 255], [0, 0, 0]]] as const) {
  const n = numbers(theme);
  if (!n.wash) continue;
  const [w, ink] = [hex(n.wash), hex(n.ink)];
  const on = (layer: string, bg: number[]) => {
    const [r, g, b, a = 1] = rgba(layer);
    return over([r, g, b], a, bg);
  };
  // Over real glass (some of what's behind shows), and drawn solid (nothing does).
  for (const [where, bg] of [["over the worst behind glass", over(w, n.frost, [...back])], ["over the other kind of wallpaper", over(w, n.frost, [...other])], ["drawn solid", w]] as const) {
    const quiet = (b: number[]) => contrast(over(ink, n.quiet, b), b);
    ok(`${theme}, ${where}: the answer's words keep 4.5:1`, contrast(ink, bg) >= 4.5, contrast(ink, bg));
    ok(`${theme}, ${where}: the quieter lines keep 4.5:1`, quiet(bg) >= 4.5, quiet(bg));
    const box = on(n.panel, bg);
    ok(`${theme}, ${where}: a command in its box keeps 4.5:1`, contrast(ink, box) >= 4.5, contrast(ink, box));
    ok(`${theme}, ${where}: and the quiet words in that box`, quiet(box) >= 4.5, quiet(box));
    const row = on(n.row, bg);
    ok(`${theme}, ${where}: the row under the words keeps 4.5:1 for its quiet words`, quiet(row) >= 4.5, quiet(row));
    // A button in the words' colour, written in the wash; and a quiet one, the words on a box.
    ok(`${theme}, ${where}: Allow once (the wash on the words' colour) keeps 4.5:1`, contrast(w, ink) >= 4.5, contrast(w, ink));
    ok(`${theme}, ${where}: a quiet button keeps 4.5:1`, contrast(ink, box) >= 4.5, contrast(ink, box));
    ok(`${theme}, ${where}: a box can be told from the cloud`, contrast(box, bg) >= 1.08, contrast(box, bg));
  }
}

// ---------- 3. on Apple's glass the cloud's window is its card ----------
// Apple's glass fills a whole window, so there the window is cut to the card as drawn (as the pill's
// is): the card's corner by the pointer stays exactly where it is in the wider window, whatever size
// the card is, so nothing on the card moves when the window is cut to it or when its words grow.
{
  const { place, corner, PAD, CARD_W, MAX_H, cardWindow, CARD_MIN } = (await import("../electron/caption-place.mjs")) as any;
  ok("caption-place has cardWindow", typeof cardWindow === "function");
  if (typeof cardWindow === "function") {
    const wa = { x: 0, y: 25, width: 1512, height: 944 };
    const sizes = [undefined, { w: 432, h: 384 }, { w: 312, h: 277 }];
    const pointers = [{ x: 400, y: 300 }, { x: 1500, y: 300 }, { x: 400, y: 960 }, { x: 1505, y: 965 }, { x: 4, y: 30 }];
    for (const size of sizes) {
      const W = size?.w ?? CARD_W;
      const H = size?.h ?? MAX_H;
      for (const p of pointers) {
        const r = place(p, wa, null, size);
        const win = { x: r.x, y: r.y, width: W + 2 * PAD, height: H + 2 * PAD };
        const at = `${W}x${H} card, pointer ${p.x},${p.y} (${r.side}, ${r.align})`;
        let last: any = null;
        for (const card of [{ width: 96, height: 46.5 }, { width: W, height: 120 }, { width: W, height: H }, { width: 187.3, height: 71.2 }]) {
          const c = cardWindow(win, r, card);
          ok(`${at}: whole pixels`, [c.x, c.y, c.width, c.height].every(Number.isInteger), c);
          ok(`${at}: the window is the card (${card.width}x${card.height})`, c.width === Math.ceil(card.width) && c.height === Math.ceil(card.height), c);
          ok(`${at}: inside the card's largest box, so on the screen`, c.x >= r.card.x && c.y >= r.card.y && c.x + c.width <= r.card.x + r.card.w && c.y + c.height <= r.card.y + r.card.h, [c, r.card]);
          // The corner by the pointer: the card's top (below the pointer) or bottom (above it), and its left or right.
          const cornerOf = (b: any) => [r.align === "right" ? b.x + b.width : b.x, r.side === "above" ? b.y + b.height : b.y];
          eqs(`${at}: the corner by the pointer is the wider window's, ${PAD} px in`, cornerOf(c), [r.align === "right" ? win.x + win.width - PAD : win.x + PAD, r.side === "above" ? win.y + win.height - PAD : win.y + PAD]);
          if (last) eqs(`${at}: and it doesn't move as the card grows`, cornerOf(c), cornerOf(last));
          last = c;
        }
        // A card it hasn't been told the size of yet, or a nonsense size: the smallest card; a size past the largest: the largest.
        for (const bad of [null, undefined, { width: 0, height: 0 }, { width: NaN, height: 10 }]) eqs(`${at}: no size (${JSON.stringify(bad)}) is the smallest card`, [cardWindow(win, r, bad).width, cardWindow(win, r, bad).height], [CARD_MIN.w, CARD_MIN.h]);
        eqs(`${at}: never bigger than the card can be`, [cardWindow(win, r, { width: 9000, height: 9000 }).width, cardWindow(win, r, { width: 9000, height: 9000 }).height], [W, H]);
      }
      // In the screen's corner (a card waiting in a chat you didn't ask from the bar).
      const k = corner(wa, size);
      const c = cardWindow({ x: k.x, y: k.y, width: W + 2 * PAD, height: H + 2 * PAD }, k, { width: W, height: 150 });
      ok(`${W}x${H} in the corner: on the screen`, c.x >= wa.x && c.y >= wa.y && c.x + c.width <= wa.x + wa.width && c.y + c.height <= wa.y + wa.height, c);
    }
  }
}

console.log(failed ? `${failed} FAILED of ${checks}` : `wash: ALL PASS (${checks} checks)`);
process.exit(failed ? 1 : 0);
