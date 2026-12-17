// The pill's window (electron/pill.mjs), with a stand-in Electron: shown only while it's on and the
// page has something to show, at the top centre of the screen the pointer is on (and it stays there
// while shown), hidden for every picture an agent takes, click-through but on the pill (and
// everywhere while Hope uses the mouse for an agent), never on Wayland, and only its own page may
// show, hide or open anything. `node scripts/check_pill_window.mjs`
import { createPill } from "../electron/pill.mjs";
import { placePill, PILL_TOP, PILL_H } from "../electron/pill-place.mjs";

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  if (!ok) failed++;
};

function rig({ wayland = false, platform = "darwin", snapshot = false, glass = "" } = {}) {
  const handlers = new Map();
  const ipcMain = { on: (ch, fn) => handlers.set(ch, fn) };
  const wa = { x: 0, y: 25, width: 1440, height: 875 };
  const wa2 = { x: 1440, y: 0, width: 1920, height: 1080 }; // a second screen, to the right
  const pointer = { x: 10, y: 100 };
  const screenOn = new Map();
  const screen = {
    getPrimaryDisplay: () => ({ workArea: wa }),
    getDisplayNearestPoint: (p) => ({ workArea: p.x >= wa2.x ? wa2 : wa }),
    getCursorScreenPoint: () => pointer,
    on: (ev, fn) => screenOn.set(ev, fn),
  };
  const made = [];
  class BrowserWindow {
    constructor(o) {
      this.o = o;
      this.visible = false;
      this.bounds = { x: o.x, y: o.y, width: o.width, height: o.height };
      this.sent = [];
      this.loaded = null;
      this.webContents = { send: (ch, v) => this.sent.push([ch, v]), on: (ev, fn) => ev === "did-finish-load" && (this.loaded = fn) };
      made.push(this);
    }
    isDestroyed() { return false; }
    isVisible() { return this.visible; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    setBounds(b) { this.bounds = b; }
    getBounds() { return this.bounds; }
    setAlwaysOnTop(...a) { this.top = a; }
    setHasShadow(on) { this.shadow = on; }
    setVisibleOnAllWorkspaces(on, o) { this.spaces = [on, o]; }
    loadURL(u) { this.url = u; }
  }
  const passes = [];
  const opened = [];
  const stopped = [];
  const resumed = [];
  const logged = [];
  const pill = createPill({
    BrowserWindow, screen, ipcMain, pageUrl: (h) => `page#${h}`, webPreferences: {}, harden() {},
    passClicks: (w, pass) => passes.push(pass), platform, wayland, snapshot, log: (l) => logged.push(l),
    open: (id) => opened.push(id), stop: () => stopped.push("stop"), resume: (id) => resumed.push(id), look: (material) => ({ material: material || "none", frost: "clear" }), glass: () => glass, shadow: platform === "darwin" && !snapshot, hideMs: 1, pollMs: 60_000,
  });
  const win = () => made.at(-1);
  const fromPage = (ch, ...a) => handlers.get(ch)({ sender: win().webContents }, ...a);
  const fromElsewhere = (ch, ...a) => handlers.get(ch)({ sender: {} }, ...a);
  return { pill, win, made, passes, opened, stopped, resumed, logged, fromPage, fromElsewhere, wa, wa2, pointer, screenOn };
}

{
  const r = rig();
  r.pill.setOn(true);
  check("on: a window, made hidden, nothing to show yet", [r.made.length, r.win().isVisible(), r.win().o.focusable, r.win().url], [1, false, false, "page#pill"]);
  check("see-through, no frame, never in the Dock's list", [r.win().o.transparent, r.win().o.frame, r.win().o.skipTaskbar, r.win().o.alwaysOnTop], [true, false, true, true]);
  r.win().loaded();
  check("its page is told the look (glass on a Mac)", r.win().sent.at(-1), ["look", { material: "none", frost: "clear" }]);
  r.fromPage("pill:show", true, 200);
  check("something to show: shown, at the top centre of the pointer's screen", [r.win().isVisible(), r.win().bounds], [true, placePill(r.wa)]);
  r.fromElsewhere("pill:show", false, 0);
  check("another page can't hide it", r.win().isVisible(), true);
  check("click-through to start with", r.passes.at(-1), true);
  r.fromPage("pill:mouse", true);
  check("the pointer on the pill: takes clicks", r.passes.at(-1), false);
  r.pill.pointerBusy(true);
  check("Hope clicking for an agent: click-through", r.passes.at(-1), true);
  r.pill.pointerBusy(false);
  check("and back after", r.passes.at(-1), false);
  r.fromPage("pill:mouse", false);
  r.fromElsewhere("pill:mouse", true);
  check("another page can't make it take clicks", r.passes.at(-1), true);
  r.fromPage("pill:open", "abc");
  r.fromPage("pill:open", 42);
  r.fromElsewhere("pill:open", "xyz");
  check("a click opens that chat (anything else: the list); only its own page's", r.opened, ["abc", null]);

  r.fromElsewhere("pill:stop");
  check("another page can't press Stop", r.stopped, []);
  r.fromPage("pill:stop");
  check("Stop on the pill stops Hope", r.stopped, ["stop"]);
  r.fromPage("pill:show", false, 0);
  r.fromPage("pill:stop");
  check("Stop from a pill that isn't showing: nothing (a late click)", r.stopped, ["stop"]);
  r.fromPage("pill:show", true, 200);

  // Undo after a stop (the pill's "Stopped · Undo"): that chat carries on; only its own page may ask.
  r.fromElsewhere("pill:resume", "main");
  r.fromPage("pill:resume", 42);
  r.fromPage("pill:resume", "main");
  check("Undo resumes that chat; only its own page's, with a chat's id", r.resumed, ["main"]);
  r.fromPage("pill:show", false, 0);
  r.fromPage("pill:resume", "main");
  check("Undo from a pill that isn't showing: nothing (a late click)", r.resumed, ["main"]);
  r.fromPage("pill:show", true, 200);

  let during = null;
  const shot = await r.pill.whileHidden(async () => {
    during = r.win().isVisible();
    return "picture";
  });
  check("hidden while a picture is taken, back after", [during, shot, r.win().isVisible()], [false, "picture", true]);
  let both = [];
  await Promise.all([r.pill.whileHidden(async () => both.push(r.win().isVisible())), r.pill.whileHidden(async () => both.push(r.win().isVisible()))]);
  check("two pictures at once: hidden for both, back after both", [both, r.win().isVisible()], [[false, false], true]);
  // A second picture begun while the first has it hidden, and still being taken when the first is done.
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  let late = null;
  const first = r.pill.whileHidden(async () => "one");
  const second = r.pill.whileHidden(async () => (await sleep(30), (late = r.win().isVisible())));
  await Promise.all([first, second]);
  check("a second picture outlasting the first: still hidden for it, back after", [late, r.win().isVisible()], [false, true]);

  // It stays on its screen while shown; the next time it shows, it's on the pointer's screen then.
  Object.assign(r.pointer, { x: 2000, y: 300 });
  r.fromPage("pill:show", true, 260);
  check("the pointer moves to another screen while it's shown: it stays put", r.win().bounds, placePill(r.wa));
  r.fromPage("pill:mouse", true); // the pointer is on it as it goes: no leave is heard from a hidden window
  r.fromPage("pill:show", false, 0);
  check("nothing to show: hidden", r.win().isVisible(), false);
  check("hidden: click-through", r.passes.at(-1), true);
  r.fromPage("pill:show", true, 200);
  check("shown again: on the screen the pointer is on now", [r.win().isVisible(), r.win().bounds], [true, placePill(r.wa2)]);
  check("shown again: click-through until the pointer comes to it", r.passes.at(-1), true);
  Object.assign(r.pointer, { x: 10, y: 100 });
  r.screenOn.get("display-removed")();
  check("screens changed (that one unplugged): placed again, on the pointer's screen", r.win().bounds, placePill(r.wa));

  r.pill.setOn(false);
  check("off: hidden", r.win().isVisible(), false);
  r.fromPage("pill:show", true, 200);
  check("off: the page can't bring it back", r.win().isVisible(), false);
  let shown = null;
  await r.pill.whileHidden(async () => (shown = r.win().isVisible()));
  check("off: a picture doesn't bring it back", [shown, r.win().isVisible()], [false, false]);
  r.pill.setOn(true);
  check("on again, with something still to show: shown", r.win().isVisible(), true);
  check("it says in the log when it's switched", r.logged.filter((l) => /^pill: /.test(l)), ["pill: on", "pill: off", "pill: on"]);
}
{
  // Apple's glass (macOS 26+): real glass fills a window, so the window becomes the pill.
  const r = rig({ glass: "glass" });
  r.pill.setOn(true);
  check("macOS draws the shadow, from the glass's shape", r.win().o.hasShadow, true);
  r.win().loaded();
  check("glass under the page: the page is told so", r.win().sent.at(-1), ["look", { material: "glass", frost: "clear" }]);
  r.fromPage("pill:show", true, 236);
  check("on glass: the window is the pill, as wide as it's drawn", [r.win().isVisible(), r.win().bounds], [true, placePill(r.wa, 236)]);
  r.fromPage("pill:show", true, 301);
  check("the words grew: the window with them, still centred", r.win().bounds, placePill(r.wa, 301));
  r.pill.relook();
  check("the system's look changed: told again, still glass", r.win().sent.at(-1), ["look", { material: "glass", frost: "clear" }]);
  let during = null;
  await r.pill.whileHidden(async () => (during = r.win().isVisible()));
  check("on glass: hidden for a picture all the same", [during, r.win().isVisible()], [false, true]);
  // No glass to be had (an older macOS): the wider see-through window, the pill drawn in it.
  const old = rig();
  old.pill.setOn(true);
  old.win().loaded();
  old.fromPage("pill:show", true, 236);
  check("no glass: the wider window, the page draws the pill and its shadow", [old.win().bounds, old.win().shadow, old.win().sent.at(-1)], [placePill(old.wa), false, ["look", { material: "none", frost: "clear" }]]);
  const lin = rig({ platform: "linux" });
  lin.pill.setOn(true);
  check("other systems: no shadow from the system", lin.win().o.hasShadow, false);
}
{
  const r = rig();
  check("never on: no window made", [r.made.length, await r.pill.whileHidden(async () => "picture")], [0, "picture"]);
  r.pill.setOn(false);
  check("off from the start: no window made", r.made.length, 0);
  check("no window: not anyone's", r.pill.is({}), false);
}
{
  const r = rig({ wayland: true });
  r.pill.setOn(true);
  check("Wayland: never made (a window can't place itself there)", r.made.length, 0);
  check("Wayland: a picture is taken as usual", await r.pill.whileHidden(async () => "picture"), "picture");
}
{
  // Linux on X11: no pointer reaches a click-through window, so main looks where it is.
  const r = rig({ platform: "linux" });
  r.pill.setOn(true);
  r.fromPage("pill:show", true, 200);
  const b = r.win().bounds;
  const mid = { x: b.x + b.width / 2, y: b.y + PILL_TOP + PILL_H / 2 };
  Object.assign(r.pointer, mid);
  r.pill.lookForPointer();
  check("X11: the pointer on the pill, the window takes clicks", r.passes.at(-1), false);
  r.fromPage("pill:mouse", false); // the page's word doesn't outlast the pointer there
  check("X11: and keeps them while the pointer is there", r.passes.at(-1), false);
  Object.assign(r.pointer, { x: mid.x + 101 });
  r.pill.lookForPointer();
  check("X11: beside the pill (the window is wider than it): click-through", r.passes.at(-1), true);
  r.fromPage("pill:show", true, 300); // the words grew
  r.pill.lookForPointer();
  check("X11: a wider pill reaches there", r.passes.at(-1), false);
  r.pill.setOn(false); // stops looking (no timer left behind)
}
{
  // macOS: on every desktop, and over full-screen apps too, as the bar and the cloud are: it only
  // shows while Hope is doing something, and Stop has to be reachable there.
  const r = rig();
  r.pill.setOn(true);
  check("macOS: every desktop, full-screen apps' too", r.win().spaces, [true, { visibleOnFullScreen: true, skipTransformProcessType: true }]);
  check("macOS: a panel floating over other apps", [r.win().o.type, r.win().top], ["panel", [true, "floating"]]);
}
{
  // A test draws it without showing it.
  const r = rig({ snapshot: true });
  const w = r.pill.window();
  r.fromPage("pill:show", true, 200);
  check("a snapshot: the window is made and placed, never shown", [w === r.win(), w.isVisible(), w.bounds], [true, false, placePill(r.wa)]);
}

// Settings › Look off: a countdown still shows (a step that can't be undone must never run unseen).
{
  const r = rig();
  r.pill.setOn(false);
  check("off: no window", r.made.length, 0);
  r.pill.counting(true);
  check("a countdown while off: the window is made", r.made.length, 1);
  r.win().loaded();
  r.fromPage("pill:show", true, 240);
  check("…and shown", r.win().isVisible(), true);
  r.pill.counting(false);
  check("the countdown over, still off: hidden", r.win().isVisible(), false);
  r.pill.counting(true);
  r.fromPage("pill:show", true, 240);
  r.pill.counting(true);
  r.pill.counting(false);
  check("two countdowns at once: shown until both are over", r.win().isVisible(), true);
  r.pill.counting(false);
  check("…then hidden", r.win().isVisible(), false);
  const w = rig({ wayland: true });
  w.pill.counting(true);
  check("Wayland: still no pill (a window can't place itself there)", w.made.length, 0);
}

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
