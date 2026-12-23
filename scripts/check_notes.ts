// Hope's notes on the screen and the cloud's look (the user, 2026-12-17). Three pure parts:
//
// 1. Where a note goes (electron/notes-place.mjs `placeNote`): beside the thing it's about, never on
//    it, always on the screen, never on another note.
// 2. Which notes are up (`admit`, `expire`, `without`): five at most, the oldest unpinned makes room,
//    a pinned one outlives its time.
// 3. The look (electron/cloud-style.mjs): what "cloud.size" and "cloud.theme" mean as a font size,
//    a card size and colours, with a contrast floor; anything unknown or out of range is the default.
//
// Usage: bun scripts/check_notes.ts
import fs from "node:fs";
import path from "node:path";
import { NOTE_CAP, admit, expire, inside, overlaps, placeNote, without, type Rect } from "../electron/notes-place.mjs";
import { CARD, FLOOR, INK_FLOOR, SIZES, SIZE_MAX, SIZE_MIN, THEMES, cloudStyle, colours, contrast, fitCard, sizeOf, solidWash, themeOf } from "../electron/cloud-style.mjs";
import { PAD, corner, covers, inside as cardInside, place } from "../electron/caption-place.mjs";
// @ts-expect-error no types: the app's own module, driven here with stand-in windows
import { PAD as NOTE_PAD, createNotes, tidyText } from "../electron/notes.mjs";

let failed = 0;
let checks = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  checks++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    if (failed < 30) console.error(`FAIL ${what}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  }
};
const ok = (what: string, yes: boolean, got?: unknown) => {
  checks++;
  if (!yes) {
    failed++;
    if (failed < 30) console.error(`FAIL ${what}${got === undefined ? "" : `\n  got:  ${JSON.stringify(got)}`}`);
  }
};

const screens: { name: string; wa: Rect }[] = [
  { name: "MacBook 1440x900 (menu bar)", wa: { x: 0, y: 25, width: 1440, height: 875 } },
  { name: "second display to the right", wa: { x: 1440, y: -200, width: 1920, height: 1080 } },
  { name: "display to the left", wa: { x: -1280, y: 0, width: 1280, height: 1024 } },
  { name: "small 1024x768", wa: { x: 0, y: 0, width: 1024, height: 740 } },
];
// A note as drawn at each text size: a line, a few lines, the largest.
const sizes = [
  { width: 120, height: 38 },
  { width: 260, height: 92 },
  { width: 480, height: 230 },
];
// What a note is about: a point, a button, a row of a list, a small window.
const targets = [
  { width: 0, height: 0 },
  { width: 90, height: 28 },
  { width: 420, height: 56 },
  { width: 520, height: 300 },
];

// ---------- 1. where one note goes ----------
for (const { name, wa } of screens)
  for (const size of sizes)
    for (const t of targets)
      for (let x = wa.x - 40; x < wa.x + wa.width + 40; x += 53)
        for (let y = wa.y - 40; y < wa.y + wa.height + 40; y += 47) {
          const target = { x, y, ...t };
          const r = placeNote(target, size, wa);
          const at = `${name}: a ${size.width}x${size.height} note for ${t.width}x${t.height} at ${x},${y}`;
          ok(`${at}: on the screen`, inside(r, wa), r);
          ok(`${at}: its own size`, r.width === size.width && r.height === size.height, r);
          // Is there room on any side of it? (A note 10 px from it, 8 px from the screen's edge.)
          const right = Math.max(x + t.width + 10, wa.x + 8) + size.width <= wa.x + wa.width - 8;
          const left = Math.min(x - 10, wa.x + wa.width - 8) - size.width >= wa.x + 8;
          const below = Math.max(y + t.height + 10, wa.y + 8) + size.height <= wa.y + wa.height - 8;
          const above = Math.min(y - 10, wa.y + wa.height - 8) - size.height >= wa.y + 8;
          if (right || left || below || above) {
            ok(`${at}: not on what it's about`, !overlaps(r, target), r);
            ok(`${at}: says which side it's on`, ["right", "left", "below", "above"].includes(r.side), r.side);
            eq(`${at}: the first side with room, right before left before below before above`, r.side, right ? "right" : left ? "left" : below ? "below" : "above");
            // Beside it: 10 px away when the thing is on the screen, never across the screen from it.
            const onScreen = x >= wa.x && y >= wa.y && x + t.width <= wa.x + wa.width && y + t.height <= wa.y + wa.height;
            const dx = Math.max(target.x - (r.x + r.width), r.x - (target.x + target.width), 0);
            const dy = Math.max(target.y - (r.y + r.height), r.y - (target.y + target.height), 0);
            // (A thing within 8 px of the screen's edge can be that far past the note's end.)
            if (onScreen) ok(`${at}: 10 px from it`, Math.max(dx, dy) === 10 && Math.min(dx, dy) <= 8, [dx, dy]);
            // The tail is on the note's own edge, clear of its round corners.
            const len = r.side === "right" || r.side === "left" ? r.height : r.width;
            ok(`${at}: the tail is on the note's edge`, r.tail !== null && r.tail >= 12 && r.tail <= len - 12, r);
          } else {
            // No room on any side (it fills the screen): the note sits on it, with no tail.
            ok(`${at}: no room beside it, so on it, with no tail`, r.side === "over" && r.tail === null, r);
          }
        }

{
  const wa = screens[0].wa;
  // Room on the right: it goes there, level with the thing, the tail at its middle.
  const r = placeNote({ x: 300, y: 400, width: 200, height: 40 }, { width: 240, height: 60 }, wa);
  eq("with room, the note is on the right, level with it", r, { x: 510, y: 390, width: 240, height: 60, side: "right", tail: 30 });
  // No room on the right: the left.
  eq("at the right edge it goes to the left", placeNote({ x: 1300, y: 400, width: 120, height: 40 }, { width: 240, height: 60 }, wa).side, "left");
  // Something as wide as the screen: under it (or over it at the bottom).
  eq("under something as wide as the screen", placeNote({ x: 0, y: 100, width: 1440, height: 60 }, { width: 240, height: 60 }, wa).side, "below");
  eq("over it at the bottom", placeNote({ x: 0, y: 820, width: 1440, height: 60 }, { width: 240, height: 60 }, wa).side, "above");
  // Something that fills the screen leaves no room beside it: the note sits on its top right corner.
  const over = placeNote({ x: 0, y: 25, width: 1440, height: 875 }, { width: 240, height: 60 }, wa);
  ok("nothing beside a thing that fills the screen: on its corner, still on the screen", over.side === "over" && inside(over, wa) && over.tail === null, over);
}

// ---------- several notes: never on each other, each beside its own thing ----------
for (const { name, wa } of screens)
  for (const size of sizes.slice(0, 2)) {
    // Five rows of a list (emails), one under the other.
    const rows = [0, 1, 2, 3, 4].map((i) => ({ x: wa.x + 60, y: wa.y + 120 + i * 58, width: 420, height: 56 }));
    const up: (Rect & { target: Rect })[] = [];
    for (const target of rows) {
      const r = placeNote(target, size, wa, up, up.map((n) => n.target));
      up.push({ ...r, target });
    }
    for (let i = 0; i < up.length; i++) {
      ok(`${name} ${size.height}: row ${i}'s note is on the screen`, inside(up[i], wa), up[i]);
      for (let j = 0; j < up.length; j++) {
        if (i !== j) ok(`${name} ${size.height}: notes ${i} and ${j} don't overlap`, !overlaps(up[i], up[j]), [up[i], up[j]]);
        ok(`${name} ${size.height}: note ${i} isn't on row ${j}`, !overlaps(up[i], rows[j]), [up[i], rows[j]]);
      }
    }
    // They keep the rows' order down the screen, so each reads as its row's.
    ok(`${name} ${size.height}: the notes keep the rows' order`, up.every((n, i) => i === 0 || n.y > up[i - 1].y), up.map((n) => n.y));
    // Five notes about the same spot: still apart, still on the screen.
    const same: Rect[] = [];
    for (let i = 0; i < NOTE_CAP; i++) same.push(placeNote({ x: wa.x + 700, y: wa.y + 400, width: 80, height: 30 }, size, wa, same));
    for (let i = 0; i < same.length; i++) {
      ok(`${name} ${size.height}: note ${i} about one spot is on the screen`, inside(same[i], wa), same[i]);
      ok(`${name} ${size.height}: note ${i} about one spot isn't on it`, !overlaps(same[i], { x: wa.x + 700, y: wa.y + 400, width: 80, height: 30 }), same[i]);
      for (let j = 0; j < i; j++) ok(`${name} ${size.height}: notes ${i} and ${j} about one spot don't overlap`, !overlaps(same[i], same[j]), [same[i], same[j]]);
    }
  }
// The largest notes, five of them, in the corner of the smallest screen: all on it, none on another.
{
  const wa = screens[3].wa;
  const big: Rect[] = [];
  for (let i = 0; i < NOTE_CAP; i++) big.push(placeNote({ x: 900 + i * 10, y: 650 + i * 5, width: 60, height: 24 }, { width: 420, height: 170 }, wa, big));
  for (let i = 0; i < big.length; i++) {
    ok(`the largest note ${i} in a corner is on the screen`, inside(big[i], wa), big[i]);
    for (let j = 0; j < i; j++) ok(`the largest notes ${i} and ${j} don't overlap`, !overlaps(big[i], big[j]), [big[i], big[j]]);
  }
}

// ---------- 2. which notes are up ----------
{
  const n = (id: string, pinned = false) => ({ id, pinned });
  eq("the cap is five", NOTE_CAP, 5);
  let list: { id: string; pinned: boolean }[] = [];
  for (const id of ["n1", "n2", "n3", "n4", "n5"]) {
    const r = admit(list, n(id));
    eq(`${id} goes up with nothing taken down`, r.evicted, []);
    list = r.list;
  }
  const sixth = admit(list, n("n6"));
  eq("a sixth takes the oldest down", [sixth.evicted, sixth.list.map((x) => x.id)], [["n1"], ["n2", "n3", "n4", "n5", "n6"]]);
  // A pinned note is the last to go.
  const pinned = [n("p1", true), n("n2"), n("p3", true), n("n4"), n("n5")];
  const made = admit(pinned, n("n6"));
  eq("the oldest that isn't pinned makes room", [made.evicted, made.list.map((x) => x.id)], [["n2"], ["p1", "p3", "n4", "n5", "n6"]]);
  const allPinned = ["p1", "p2", "p3", "p4", "p5"].map((id) => n(id, true));
  eq("all pinned: the oldest pinned makes room", admit(allPinned, n("n6")).evicted, ["p1"]);
  // The same id again replaces that note (its place in the order is kept for the others).
  eq("a note shown again under its id takes its own place", admit(list, n("n3", true)).list.map((x) => [x.id, x.pinned]), [["n1", false], ["n2", false], ["n4", false], ["n5", false], ["n3", true]]);
  // Time's up: an unpinned note goes, a pinned one stays, an unknown one changes nothing.
  eq("its time is up: it goes", expire(list, "n2").map((x) => x.id), ["n1", "n3", "n4", "n5"]);
  eq("a pinned note outlives its time", expire(pinned, "p1").map((x) => x.id), ["p1", "n2", "p3", "n4", "n5"]);
  eq("an unknown note's time changes nothing", expire(list, "zz").length, 5);
  // Dismissed or cleared: pinned or not, that one goes; no id clears them all.
  eq("cleared by id, pinned or not", without(pinned, "p3").map((x) => x.id), ["p1", "n2", "n4", "n5"]);
  eq("cleared with no id: all of them", without(pinned, null), []);
}

// ---------- 3. the look ----------
// Sizes: the four names, or a number of pixels in the safe range; anything else is the default.
eq("the named sizes", SIZES, { small: 13, normal: 15, large: 18, "x-large": 21 });
eq("the safe range", [SIZE_MIN, SIZE_MAX], [12, 24]);
for (const [value, want] of [["small", 13], ["normal", 15], ["large", 18], ["x-large", 21], ["12", 12], ["24", 24], ["16", 16], [18, 18]] as const)
  eq(`size ${JSON.stringify(value)}`, sizeOf(value), want);
for (const bad of [null, undefined, "", "huge", "11", "25", "400", "0", "-3", "15.5px", "1e9", "NaN", "16.4", 9, 999, {}, "Large "])
  eq(`size ${JSON.stringify(bad)} falls back to normal`, sizeOf(bad as never), 15);
eq("the named looks", THEMES, ["auto", "light", "dark", "blue", "warm"]);
for (const t of THEMES) eq(`theme ${t}`, themeOf(t), t);
for (const bad of [null, undefined, "", "pink", "#000", "transparent", "Dark", 7, "rgba(0,0,0,0)"]) eq(`theme ${JSON.stringify(bad)} falls back to auto`, themeOf(bad as never), "auto");

// The contrast measure itself (WCAG): black on white is 21, the same colour is 1.
eq("black on white", Math.round(contrast("#000000", "#ffffff") * 10) / 10, 21);
eq("a colour on itself", contrast("#777777", "#777777"), 1);
eq("the floors", [FLOOR, INK_FLOOR], [4.5, 7]);
// Every look, in the light and the dark: solid paper (nothing behind shows through, so the numbers
// hold over any app), the words well over the floor on it, the quiet words at the floor or more.
// ("auto" and "blue" have none of their own: they're Hope's wash, the pill's, written once in
// ui/src/wash.css and held to 4.5:1 over the worst behind glass by scripts/check_wash.ts.)
for (const theme of THEMES)
  for (const dark of [false, true]) {
    const c = colours(theme, dark);
    if (theme === "auto" || theme === "blue") {
      eq(`${theme} ${dark ? "dark" : "light"}: the wash's colours, none of its own`, c, null);
      continue;
    }
    if (!c) {
      ok(`${theme}: has colours`, false);
      continue;
    }
    const at = `${theme} ${dark ? "dark" : "light"}`;
    for (const k of ["paper", "ink", "muted"] as const) ok(`${at}: ${k} is a solid colour`, /^#[0-9a-f]{6}$/.test(c[k]), c[k]);
    ok(`${at}: words on paper ${contrast(c.ink, c.paper).toFixed(2)} >= ${INK_FLOOR}`, contrast(c.ink, c.paper) >= INK_FLOOR, c);
    ok(`${at}: quiet words on paper ${contrast(c.muted, c.paper).toFixed(2)} >= ${FLOOR}`, contrast(c.muted, c.paper) >= FLOOR, c);
  }
eq("an unknown look's colours are auto's", colours("pink" as never, true), colours("auto", true));
ok("dark is dark whatever the system", contrast(colours("dark", false)!.paper, "#000000") < 1.5, colours("dark", false));
ok("light is light whatever the system", contrast(colours("light", true)!.paper, "#ffffff") < 1.5, colours("light", true));
eq("blue is the wash drawn solid; auto and the papers aren't", THEMES.map((t) => solidWash(t)), [false, false, false, true, false]);
eq("only a paper is a look of the cloud's own", THEMES.map((t) => cloudStyle({ "cloud.theme": t }).own), [false, true, true, false, true]);

// The style: normal is exactly today's cloud (360 x 320, 15 px, no colours of its own).
const normal = cloudStyle({});
eq("nothing chosen: today's cloud", { size: normal.size, scale: normal.scale, theme: normal.theme, card: normal.card, own: normal.own }, { size: 15, scale: 1, theme: "auto", card: { w: 360, h: 320 }, own: false });
eq("the card's size is the cloud's own", CARD, { w: 360, h: 320 });
eq("'normal' and 'auto' said out loud are the same", cloudStyle({ "cloud.size": "normal", "cloud.theme": "auto" }), normal);
eq("unknown values are the default", cloudStyle({ "cloud.size": "gigantic", "cloud.theme": "invisible" }), normal);
const large = cloudStyle({ "cloud.size": "large", "cloud.theme": "dark" });
eq("large and dark", { size: large.size, theme: large.theme, card: large.card, own: large.own }, { size: 18, theme: "dark", card: { w: 432, h: 384 }, own: true });
// Bigger words get a bigger card and a bigger note, in step; a note's words are never under 12 px.
let before = cloudStyle({ "cloud.size": String(SIZE_MIN) });
ok("the smallest note's words are 12 px or more", before.note.font >= 12, before.note);
for (let px = SIZE_MIN + 1; px <= SIZE_MAX; px++) {
  const s = cloudStyle({ "cloud.size": String(px) });
  ok(`${px} px: the card grows with the words`, s.card.w >= before.card.w && s.card.h >= before.card.h && s.scale > before.scale, s);
  ok(`${px} px: a note grows with the words`, s.note.font >= before.note.font && s.note.maxW >= before.note.maxW && s.note.font >= 12, s.note);
  before = s;
}
// A cloud of any size goes beside the pointer on any screen, everywhere on it: never on the pointer,
// never off the screen. On a short screen a big cloud is made less tall to manage it (`fitCard`: its
// words stay as big, it scrolls sooner); the cloud as it always was is never made smaller.
for (const { name, wa } of screens) eq(`${name}: today's cloud is left as it is`, fitCard(CARD, wa), CARD);
eq("a tall cloud on a short screen is made less tall, not less wide", fitCard({ w: 576, h: 512 }, screens[3].wa), { w: 576, h: 342 });
eq("a cloud wider than the screen is made to fit", fitCard({ w: 576, h: 300 }, { x: 0, y: 0, width: 500, height: 900 }), { w: 484, h: 300 });
for (const px of [SIZE_MIN, 15, 21, SIZE_MAX]) {
  for (const { name, wa } of screens) {
    const card = fitCard(cloudStyle({ "cloud.size": String(px) }).card, wa);
    for (let x = wa.x; x < wa.x + wa.width; x += 31)
      for (let y = wa.y; y < wa.y + wa.height; y += 29) {
        const r = place({ x, y }, wa, null, card);
        ok(`${name}: a ${px} px cloud at ${x},${y} is on the screen`, cardInside(r.card, wa), r.card);
        ok(`${name}: a ${px} px cloud at ${x},${y} isn't on the pointer`, !covers(r.card, { x, y }), r.card);
        ok(`${name}: a ${px} px cloud's window is its card and the shadow's room`, r.card.w === card.w && r.card.h === card.h && r.x === r.card.x - PAD && r.y === r.card.y - PAD, r);
      }
    ok(`${name}: a ${px} px cloud in the corner is on the screen`, cardInside(corner(wa, card).card, wa), corner(wa, card));
  }
}
// With no size given, the cloud goes exactly where it always has.
eq("no size given: where it always went", place({ x: 700, y: 400 }, screens[0].wa, null), place({ x: 700, y: 400 }, screens[0].wa, null, CARD));
eq("no size given: the corner it always had", corner(screens[0].wa), corner(screens[0].wa, CARD));

// The core checks what an agent asks for against the same names and range (core/src/tools/notes.rs).
{
  const file = path.join(import.meta.dir, "..", "core", "src", "tools", "notes.rs");
  const rs = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const list = (name: string) => [...(rs.match(new RegExp(`const ${name}: [^=]*= &?\\[([^\\]]*)\\]`))?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const num = (name: string) => Number(rs.match(new RegExp(`const ${name}: [a-z0-9]+ = (\\d+)`))?.[1]);
  eq("the core's size names are these", list("SIZE_NAMES"), Object.keys(SIZES));
  eq("the core's looks are these", list("THEME_NAMES"), THEMES);
  eq("the core's range is this one", [num("SIZE_MIN"), num("SIZE_MAX")], [SIZE_MIN, SIZE_MAX]);
  eq("the core's cap is this one", num("NOTE_CAP"), NOTE_CAP);
  eq("the core's sizes in px are these", (rs.match(/const SIZE_PX: [^=]*= \[([^\]]*)\]/)?.[1] ?? "").split(",").map((v) => Number(v.trim())), Object.values(SIZES));
}

// ---------- 4. the notes' windows, with stand-in windows (electron/notes.mjs) ----------
// What the app does with a note: a window of its own, placed by `placeNote`, shown only once drawn,
// letting every click through but on its close button, out of pictures of the screen, five at most.
{
  const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
  const wa = { x: 0, y: 25, width: 1440, height: 875 };
  function rig({ wayland = false, answers = true, draws = true, glass = false } = {}) {
    const made: any[] = [];
    const handlers: Record<string, (...a: any[]) => void> = {};
    const calls: [string, any][] = [];
    const logs: string[] = [];
    const passes: [any, boolean][] = [];
    class FakeWindow {
      opts: any; sizes = new Map<string, string>(); visible = false; destroyed = false; bounds: any = null; sent: [string, any][] = []; webContents: any; level = ""; url = "";
      constructor(opts: any) {
        this.opts = opts;
        const self = this;
        this.webContents = {
          isLoading: () => false,
          once: () => {},
          // (The page is there at once.)
          on: (ev: string, fn: () => void) => void (ev === "did-finish-load" && fn()),
          send: (ch: string, msg: any) => {
            self.sent.push([ch, msg]);
            if (ch !== "notes:set" || !answers) return;
            // The page: says a note's size when it's new (first, and when the look changes it), and
            // "drawn" for a note that has a place.
            for (const n of msg.notes) {
              const size = msg.style["cloud.size"] === "x-large" ? [360, 80] : [240, 54];
              const isNew = self.sizes.get(n.id) !== size.join("x");
              self.sizes.set(n.id, size.join("x"));
              setImmediate(() => {
                if (isNew) handlers["notes:size"]({ sender: self.webContents }, n.id, ...size);
                if (n.at && draws) handlers["notes:drawn"]({ sender: self.webContents }, n.id);
              });
            }
          },
        };
        made.push(this);
      }
      setAlwaysOnTop(_on: boolean, level: string) { this.level = level; }
      setVisibleOnAllWorkspaces() {}
      loadURL(u: string) { this.url = u; }
      isDestroyed() { return this.destroyed; }
      destroy() { this.destroyed = true; this.visible = false; }
      isVisible() { return this.visible; }
      showInactive() { this.visible = true; }
      hide() { this.visible = false; }
      setBounds(b: any) { this.bounds = b; }
      setHasShadow(on: boolean) { this.shadow = on; }
      shadow = false;
    }
    let prefs: Record<string, string | null> = {};
    const notes = createNotes({
      BrowserWindow: FakeWindow, screen: { getDisplayNearestPoint: () => ({ workArea: wa }), on: () => {} }, ipcMain: { on: (ch: string, fn: any) => (handlers[ch] = fn) },
      pageUrl: (h: string) => `page#${h}`, webPreferences: { sandbox: true }, harden: () => {}, passClicks: (w: any, on: boolean) => passes.push([w, on]),
      platform: "darwin", wayland, snapshot: false, log: (...a: any[]) => logs.push(a.join(" ")), call: async (method: string, params: any) => void calls.push([method, params]),
      prefs: () => prefs, hideMs: 1, drawnMs: 60,
      // Apple's glass under a note's page (macOS 26+), and what its page is told of its look.
      glass: () => (glass ? "glass" : ""), look: (material: string) => ({ material: material || "none", frost: "clear", standin: false }),
    });
    let n = 0;
    /** The core asks (`input.do`) and waits for the answer (`input.result`). */
    const ask = async (m: any) => {
      const requestId = `r${++n}`;
      const took = notes.onCoreEvent({ event: "input.do", requestId, ...m });
      for (let i = 0; i < 100 && !calls.some(([, q]) => q.requestId === requestId); i++) await tick();
      return { took, answer: calls.find(([, q]) => q.requestId === requestId)?.[1] };
    };
    const show = (id: string, o: any = {}) => ask({ kind: "note", id, text: `Note ${id}`, x: 60, y: 120 + 58 * Number(id.slice(1)), width: 420, height: 56, pinned: false, threadId: "chatA", ...o });
    const live = () => made.filter((w) => !w.destroyed);
    const lastPass = (w: any) => passes.filter(([x]) => x === w).at(-1)?.[1];
    return { notes, made, handlers, calls, logs, ask, show, live, lastPass, setPrefs: (p: Record<string, string | null>) => (prefs = p) };
  }

  eq("a note's words reach the page as one run of plain text", tidyText("  Reply\u0007 by\n\tFriday  "), "Reply by Friday");
  ok("and no longer than a note is", tidyText("x".repeat(900)).length === 200);

  // One note: a window of its own, never focusable, placed beside the thing, shown once drawn.
  {
    const r = rig();
    const up = await r.show("n1");
    ok("the note's request is the notes' own, answered with no error", up.took === true && !up.answer.error && up.answer.note === "", up);
    const w = r.made[0];
    eq("one window, the notes page", [r.made.length, w.url], [1, "page#notes"]);
    ok("it never takes the keyboard, floats over other apps, and its first click counts", w.opts.focusable === false && w.opts.alwaysOnTop === true && w.opts.acceptFirstMouse === true && w.opts.transparent === true && w.opts.show === false && w.level === "floating", w.opts);
    const want = placeNote({ x: 60, y: 178, width: 420, height: 56 }, { width: 240, height: 54 }, wa);
    eq("its window is the note where placeNote puts it, and the shadow's room", w.bounds, { x: want.x - NOTE_PAD, y: want.y - NOTE_PAD, width: 240 + 2 * NOTE_PAD, height: 54 + 2 * NOTE_PAD });
    const sets = w.sent.filter(([ch]: [string]) => ch === "notes:set").map(([, m]: [string, any]) => m.notes[0]);
    eq("the page measured it hidden first, then drew it in place with its side and tail", [sets[0].at, sets.at(-1).at, sets.at(-1).side, sets.at(-1).tail], [null, { x: NOTE_PAD, y: NOTE_PAD }, "right", want.tail]);
    eq("the page gets the words and nothing of where on the screen the thing is", Object.keys(sets.at(-1)).sort(), ["at", "id", "pinned", "side", "tail", "text"]);
    ok("shown, without taking focus", w.visible);
    ok("every click goes through it", r.lastPass(w) === true && r.notes.is(w));
    ok("the log has numbers, never the words", r.logs.some((l) => /notes: n1 up, right of 60,178 420x56/.test(l)) && !r.logs.some((l) => l.includes("Note n1")), r.logs);
    // The pointer on its close button: the window takes that click; off it, clicks go through again.
    r.handlers["notes:mouse"]({ sender: w.webContents }, "n1", true);
    ok("the pointer on its close button: the window takes the click", r.lastPass(w) === false);
    // While Hope itself clicks for an agent, not even that.
    r.notes.pointerBusy(true);
    ok("while Hope uses the mouse, the note lets that through too", r.lastPass(w) === true);
    r.notes.pointerBusy(false);
    ok("and takes it again after", r.lastPass(w) === false);
    r.handlers["notes:mouse"]({ sender: w.webContents }, "n1", false);
    ok("the pointer off the button: clicks go through", r.lastPass(w) === true);
    // Another page can't speak for this note.
    r.handlers["notes:close"]({ sender: {} }, "n1");
    ok("a close from some other page is ignored", r.notes.count() === 1 && !w.destroyed);
    // A picture of the screen: hidden meanwhile, back after.
    let seenWhile: boolean | null = null;
    await r.notes.whileHidden(async () => void (seenWhile = w.visible));
    ok("hidden while a picture of the screen is taken, back after", seenWhile === false && w.visible, seenWhile);
    // Closed by its own button: gone, its window with it.
    r.handlers["notes:close"]({ sender: w.webContents }, "n1");
    ok("its close button takes it down", r.notes.count() === 0 && w.destroyed && r.logs.some((l) => /n1 down \(you closed it\)/.test(l)), r.logs);
  }
  // On Apple's glass (macOS 26+) the window is the note itself, as the pill's window is the pill: the
  // glass fills a window. No room round it, macOS draws its shadow, and its page is told it's on glass.
  {
    const r = rig({ glass: true });
    await r.show("n1");
    const w = r.made[0];
    const want = placeNote({ x: 60, y: 178, width: 420, height: 56 }, { width: 240, height: 54 }, wa);
    eq("on glass: the window is the note, where placeNote puts it", w.bounds, { x: want.x, y: want.y, width: 240, height: 54 });
    eq("on glass: the page draws it at its window's corner", w.sent.filter(([ch]: [string]) => ch === "notes:set").at(-1)[1].notes[0].at, { x: 0, y: 0 });
    eq("on glass: its page is told so", w.sent.find(([ch]: [string]) => ch === "look")?.[1], { material: "glass", frost: "clear", standin: false });
    ok("on glass: macOS draws its shadow, and it's shown", w.shadow === true && w.visible);
    await r.show("n2");
    const b = r.made[1].bounds;
    ok("on glass: a second note is clear of the first", !overlaps(b, w.bounds) && inside(b, wa), [w.bounds, b]);
    // And without it: the page is told it draws the note itself.
    const plain = rig();
    await plain.show("n1");
    eq("no glass: its page is told it draws the note", plain.made[0].sent.find(([ch]: [string]) => ch === "look")?.[1], { material: "none", frost: "clear", standin: false });
    ok("no glass: the page draws the shadow", plain.made[0].shadow === false);
  }
  // Several: each its own window, none on another; a sixth takes the oldest unpinned down.
  {
    const r = rig();
    await r.show("n1", { pinned: true });
    for (const id of ["n2", "n3", "n4", "n5"]) await r.show(id);
    const boxes = r.live().map((w) => ({ x: w.bounds.x + NOTE_PAD, y: w.bounds.y + NOTE_PAD, width: w.bounds.width - 2 * NOTE_PAD, height: w.bounds.height - 2 * NOTE_PAD }));
    ok("five notes, five windows, none on another, all on the screen", r.live().length === 5 && boxes.every((b, i) => inside(b, wa) && boxes.every((c, j) => i === j || !overlaps(b, c))), boxes);
    const sixth = await r.show("n6");
    eq("a sixth says which note came down for it: the oldest that isn't pinned", [sixth.answer.note, r.notes.count(), r.made[1].destroyed, r.made[0].destroyed], ["n2", 5, true, false]);
    // Time's up for a pinned note and for an unpinned one.
    ok("a note's time is the notes' own event", r.notes.onCoreEvent({ event: "notes.expire", id: "n1" }) === true);
    eq("a pinned note outlives its time", r.notes.count(), 5);
    r.notes.onCoreEvent({ event: "notes.expire", id: "n3" });
    eq("an unpinned one goes when its time is up", [r.notes.count(), r.made[2].destroyed], [4, true]);
    // Cleared by id, then all.
    const one = await r.ask({ kind: "unnote", id: "n4" });
    eq("cleared by id: that one, and the count is answered", [one.answer.note, r.notes.count()], ["1", 3]);
    eq("an id that isn't up clears nothing", (await r.ask({ kind: "unnote", id: "n99" })).answer.note, "0");
    const all = await r.ask({ kind: "unnote" });
    eq("cleared with no id: all of them, pinned too, every window closed", [all.answer.note, r.notes.count(), r.live().length], ["3", 0, 0]);
    ok("other requests aren't the notes'", r.notes.onCoreEvent({ event: "input.do", kind: "click", requestId: "x" }) === false && r.notes.onCoreEvent({ event: "turn.ended", threadId: "chatA" }) === false);
  }
  // A chat deleted takes its notes; another chat's stay. Notes outlive a turn's end.
  {
    const r = rig();
    await r.show("n1", { threadId: "chatA" });
    await r.show("n2", { threadId: "chatB" });
    r.notes.onCoreEvent({ event: "turn.ended", threadId: "chatA", status: "done" });
    r.notes.onCoreEvent({ event: "turn.started", threadId: "chatB" });
    eq("notes stay when a turn ends or another chat starts", r.notes.count(), 2);
    ok("a deleted chat's notes go (the event is still everyone's)", r.notes.onCoreEvent({ event: "thread.deleted", id: "chatA" }) === false && r.notes.count() === 1 && r.made[0].destroyed && !r.made[1].destroyed);
    eq("signed out: every note down", [r.notes.clear("signed out"), r.notes.count()], [1, 0]);
  }
  // The size of Hope's words changes: every page is told, and notes at a new size are placed again.
  {
    const r = rig();
    await r.show("n1");
    await r.show("n2");
    const before = r.live().map((w) => w.bounds);
    r.setPrefs({ "cloud.size": "x-large", "cloud.theme": "dark" });
    r.notes.restyle();
    await tick(120);
    const after = r.live().map((w) => w.bounds);
    eq("each page is told the new look", r.live().map((w) => w.sent.at(-1)[1].style), [{ "cloud.size": "x-large", "cloud.theme": "dark" }, { "cloud.size": "x-large", "cloud.theme": "dark" }]);
    ok("each window is the note's new size", after.every((b) => b.width === 360 + 2 * NOTE_PAD && b.height === 80 + 2 * NOTE_PAD) && before.every((b) => b.width === 240 + 2 * NOTE_PAD), [before, after]);
    const boxes = after.map((b) => ({ x: b.x + NOTE_PAD, y: b.y + NOTE_PAD, width: 360, height: 80 }));
    ok("and they're still apart, each still right of its thing", !overlaps(boxes[0], boxes[1]) && boxes.every((b) => b.x === 490), boxes);
  }
  // What can't be drawn says so, and leaves nothing behind.
  {
    const r = rig({ answers: false });
    const up = await r.show("n1");
    ok("a page that never measures the note: an error for the agent, no note, no window", /couldn't draw the note/.test(up.answer.error ?? "") && r.notes.count() === 0 && r.live().length === 0, up.answer);
    const slow = rig({ draws: false });
    const never = await slow.show("n1");
    ok("a page that measures the note but never draws it: an error, nothing shown, nothing left", /couldn't draw the note/.test(never.answer.error ?? "") && slow.notes.count() === 0 && !slow.made.some((x) => x.visible), never.answer);
    const w = rig({ wayland: true });
    const no = await w.show("n1");
    ok("Wayland: refused in words, and no window is ever made", /Wayland/.test(no.answer.error ?? "") && w.made.length === 0, no.answer);
    const bad = rig();
    ok("no words: refused", /no words/.test((await bad.show("n1", { text: " \u0007 " })).answer.error ?? ""));
    ok("no place: refused", /no place/.test((await bad.show("n1", { x: "left" })).answer.error ?? ""));
    ok("an id that isn't a note's: refused", /no words/.test((await bad.show("../x", { y: 100 })).answer.error ?? "") && bad.made.length === 0);
  }
}

console.log(failed ? `${failed} FAILED of ${checks}` : `ALL PASS (${checks} checks)`);
process.exit(failed ? 1 : 0);
