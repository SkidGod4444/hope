// Hope's pill: one small pill at the top centre of the screen, under the menu bar, while Hope is
// doing something (ui/src/Pill.tsx draws it and says when there is something to show;
// pill-place.mjs says where). It took the place of the agents on the screen's edge. This keeps
// the window:
//
// - Hidden when there's nothing to show: the page says so, and nothing is on screen.
// - On the screen the pointer is on when it appears, and it stays there while it's shown.
// - Real Liquid Glass on macOS 26+, as the bar has (main.mjs applyGlass): Apple's glass fills a
//   window, so there the window is the pill itself, sized to its words. Elsewhere the window is wider
//   than the pill and the page draws it.
// - Click-through except on the pill: clicks beside it go to the app underneath. While Hope clicks, scrolls or drags for an agent it's click-through
//   everywhere (main.mjs counts it as passing in its own-window check, as the card).
// - Never in a picture of the screen an agent takes: hidden meanwhile (whileHidden), on every system.
//   (Content protection would hide it from the user's own recordings too, and macOS ignores it.)
// - Off on Wayland (a window can't place itself there), in test runs unless the test draws it, and
//   when Settings › Look says so (pref "crew": "off").
// - Over full-screen apps too on macOS, as the bar and the cloud are: it only shows while Hope is
//   doing something, and its Stop has to be reachable there. (The agents on the edge stood there
//   all day, so they kept off full-screen apps; nothing here does that any more.)
//
// It only reports. A card is answered on the card: nothing here can answer one.

import { placePill, pillAt } from "./pill-place.mjs";

/**
 * @param {object} o
 * @param {typeof import("electron").BrowserWindow} o.BrowserWindow
 * @param {Electron.Screen} o.screen
 * @param {Electron.IpcMain} o.ipcMain
 * @param {(hash: string) => string} o.pageUrl
 * @param {object} o.webPreferences
 * @param {(w: Electron.BrowserWindow) => void} o.harden
 * @param {(w: Electron.BrowserWindow, pass: boolean, opts: object, env: object) => void} o.passClicks
 * @param {string} o.platform
 * @param {boolean} o.wayland
 * @param {boolean} o.snapshot a hidden-window run: the window is never shown
 * @param {(...a: any[]) => void} o.log
 * @param {(id: string | null) => void} o.open opens a chat in Agents (null: the list)
 * @param {() => void} o.stop the pill's Stop: Hope stops (his turn, listening, reading aloud)
 * @param {(id: string) => void} [o.resume] the pill's Undo after a stop: that chat carries on
 * @param {(material: string) => object} o.look what the page is told of its look: "glass" under it, or
 *   "" (then a small card over other apps: drawn as glass on a Mac, plain elsewhere)
 * @param {(w: Electron.BrowserWindow) => string} [o.glass] puts Apple's Liquid Glass under the page
 *   (macOS 26+), as the bar has; returns "glass", or "" when there is none to be had
 * @param {boolean} [o.shadow] macOS draws the window's shadow, from the glass's shape
 * @param {number} [o.hideMs] after hiding for a picture, a moment for the screen to lose it
 * @param {number} [o.pollMs] Linux (X11): how often the pointer is looked for over the pill
 */
export function createPill({ BrowserWindow, screen, ipcMain, pageUrl, webPreferences, harden, passClicks, platform, wayland, snapshot, log, open, stop, resume, look, glass, shadow = false, hideMs = 90, pollMs = 120 }) {
  let win = null;
  let on = false; // Settings › Look
  let counts = 0; // steps counting down: shown for them even when Settings › Look says off
  let has = false; // the page has something to show
  let width = 0; // the pill as drawn (the window is wider, or on glass exactly this)
  let material = ""; // "glass": Apple's glass is under the page, and the window is the pill
  let area = null; // the work area it's on while shown
  let wantsMouse = false; // the pointer is on the pill (the page says so)
  let busy = 0; // Hope is using the mouse for an agent
  let holds = 0; // pictures being taken
  let over = false; // Linux (X11): the pointer is on the pill (main looked)
  let poll = null;
  // A click-through window hears no pointer on Linux (Electron forwards it on macOS and Windows only):
  // there, main looks where the pointer is and lets the window take clicks over the pill.
  const looksForPointer = platform === "linux" && !wayland;
  const mine = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents;
  /** The work area of the screen the pointer is on. */
  const pointerArea = () => (screen.getDisplayNearestPoint ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) : screen.getPrimaryDisplay()).workArea;

  let watching = false;
  function ensure() {
    if (win && !win.isDestroyed()) return win;
    // Screens added, removed or rearranged: placed again, on the pointer's screen. (Electron's screen
    // can't be used before the app is ready; the window is only made after.)
    if (!watching) {
      watching = true;
      for (const ev of ["display-metrics-changed", "display-added", "display-removed"])
        screen.on(ev, () => {
          area = null;
          sync();
        });
    }
    const mac = platform === "darwin";
    win = new BrowserWindow({
      ...placePill(pointerArea()),
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: shadow, // macOS, from the glass's shape; else the pill draws its own
      alwaysOnTop: true,
      focusable: false,
      acceptFirstMouse: true, // a click on the pill works without first activating Hope
      ...(mac ? { type: "panel" } : {}),
      webPreferences: { ...webPreferences, backgroundThrottling: false },
    });
    if (mac) {
      win.setAlwaysOnTop(true, "floating");
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    }
    applyMouse();
    harden(win);
    // Once its page is there (the glass package wants it first): real glass under it if there is
    // any, and the page told which.
    win.webContents.on("did-finish-load", () => {
      if (!win || win.isDestroyed()) return;
      material = glass?.(win) || "";
      if (!material && shadow) win.setHasShadow?.(false); // no glass: the page draws the pill, shadow and all
      win.webContents.send("look", look(material));
      sync();
    });
    win.loadURL(pageUrl("pill"));
    return win;
  }

  /** Shown while it's on, the page has something to show and no picture is being taken. */
  function sync() {
    if (!win || win.isDestroyed()) return;
    const wanted = (on || counts > 0) && has;
    // Where it appears is where it stays: it never hops to another screen while it's shown.
    if (!wanted) area = null;
    else if (!area) area = pointerArea();
    if (area || snapshot) win.setBounds(placePill(area ?? pointerArea(), material === "glass" ? width : 0));
    if (snapshot) return; // a test draws it hidden
    const show = wanted && !holds;
    if (show && !win.isVisible()) win.showInactive();
    if (!show && win.isVisible()) win.hide();
    if (looksForPointer && show && !poll) poll = setInterval(lookForPointer, pollMs);
    if (poll && !show) {
      clearInterval(poll);
      poll = null;
      over = false;
    }
    applyMouse();
  }

  /** Linux (X11): whether the pointer is on the pill now; the window takes clicks while it is. */
  function lookForPointer() {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    const now = pillAt(win.getBounds(), screen.getCursorScreenPoint(), width);
    if (now === over) return;
    over = now;
    applyMouse();
  }

  function applyMouse() {
    if (!win || win.isDestroyed()) return;
    // (Linux: only where main saw the pointer; the page's own word could outlast the pointer there.)
    const taking = looksForPointer ? over : wantsMouse;
    passClicks(win, !(taking && !busy), { forward: true }, { wayland });
  }

  ipcMain.on("pill:show", (e, visible, w) => {
    if (!mine(e)) return;
    has = !!visible;
    width = has ? Math.max(0, Number(w) || 0) : 0;
    if (!has) wantsMouse = false; // gone from under the pointer: no leave was heard
    sync();
  });
  ipcMain.on("pill:mouse", (e, taking) => {
    if (!mine(e)) return;
    wantsMouse = !!taking;
    applyMouse();
  });
  ipcMain.on("pill:open", (e, id) => {
    if (!mine(e)) return;
    open(typeof id === "string" && id ? id : null);
  });

  ipcMain.on("pill:stop", (e) => {
    if (!mine(e) || !(on || counts > 0) || !has) return;
    stop();
  });
  ipcMain.on("pill:resume", (e, id) => {
    if (!mine(e) || !on || !has || typeof id !== "string" || !id) return;
    resume?.(id);
  });

  return {
    /** Settings › Look: on or off (Wayland: always off). */
    setOn(value) {
      const next = !wayland && !!value;
      if (next === on) return;
      on = next;
      log(`pill: ${on ? "on" : "off"}`);
      if (on) ensure();
      sync();
    },
    /** A step that can't be undone started (true) or ended (false) counting down: the pill shows for
     * it even when Settings › Look has it off (never on Wayland), so nothing runs unseen. */
    counting(started) {
      if (wayland) return;
      counts = Math.max(0, counts + (started ? 1 : -1));
      if (counts > 0) ensure();
      sync();
    },
    /** Hope is using the mouse for an agent (`using`), or done: click-through meanwhile. */
    pointerBusy(using) {
      busy = Math.max(0, busy + (using ? 1 : -1));
      applyMouse();
    },
    /** Where the pill is on screen while it's shown (a picture covers it there: cover.mjs), else null. */
    shownBounds() {
      return win && !win.isDestroyed() && win.isVisible() ? win.getBounds() : null;
    },
    /** Takes a picture of the screen without the pill in it: hidden meanwhile, back after. */
    async whileHidden(take) {
      const wasShown = !!win && !win.isDestroyed() && win.isVisible();
      if (!wasShown && !holds) return take();
      holds++;
      sync();
      await new Promise((r) => setTimeout(r, hideMs));
      try {
        return await take();
      } finally {
        holds--;
        sync();
      }
    },
    /** The system's look changed (Reduce transparency): the page is told again. */
    relook() {
      if (win && !win.isDestroyed()) win.webContents.send("look", look(material));
    },
    /** Linux (X11): one look for the pointer (it's done every `pollMs` while shown). */
    lookForPointer,
    /** Whether `w` is the pill's window. */
    is: (w) => !!win && w === win,
    /** The window (made, hidden, if there's none yet): the snapshot suite draws it. */
    window() {
      on = !wayland;
      return ensure();
    },
  };
}
