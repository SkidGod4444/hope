// Hope's notes on the screen: short notes an agent puts beside the things it's telling you about
// (the core's note_show and note_clear, sent as `input.do` kinds "note" and "unnote"; the user,
// 2026-12-17). Each is a small card in a window of its own (ui/src/Notes.tsx draws it), beside its
// thing where notes-place.mjs says, over every app. Up to five at once.
//
// - A note stays put: it never follows the pointer, and never moves once it's up (only when the size
//   of Hope's words is changed, which makes every note a new size).
// - Its window never takes the keyboard, and lets every click through to the app under it but on
//   its own close button, and while Hope itself clicks, scrolls or drags, through that too (main.mjs
//   counts a note as passing in its own-window check, as the highlight).
// - Never in a picture of the screen an agent takes: hidden meanwhile (whileHidden), so Hope's next
//   look doesn't read its own notes.
// - A note goes when the agent clears it, when you close it, when its time is up (the core says so;
//   a pinned note has none), when one more than five takes the oldest down, when its chat is
//   deleted, and when the screens change (it may no longer be beside anything).
// - How it looks (the size of its words, what it's written on) is the cloud's look
//   (cloud-style.mjs): the page is told the preferences and draws from them.
// - Wayland doesn't let an app put a window where it wants, so notes aren't available there and no
//   window is ever made.
//
// The page measures a note's words before it's placed (a note is as big as its words), so a note
// goes up in two steps: measured hidden, then placed and drawn, then shown.

import { admit, expire, placeNote, without } from "./notes-place.mjs";

/** Room round the note in its window, for its shadow and its tail. */
export const PAD = 14;
/** A note's window before its words are measured (hidden: the page measures without regard to it). */
const FIRST = { width: 360, height: 160 };
/** The close button, as the page draws it (ui/src/notes.css): a 22 px square 4 px in from the note's top right. */
const CLOSE = { size: 22, inset: 4 };
const MAX_TEXT = 200;

const WAYLAND =
  "Notes on the screen aren't available on this desktop: Wayland doesn't let apps put a window where they choose. Say it in your reply instead.";

/** A note's words as the page gets them: one run of plain text. */
export const tidyText = (raw) => String(raw ?? "").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);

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
 * @param {boolean} o.snapshot a hidden-window run: no window is ever shown
 * @param {{x:number,y:number,width:number,height:number} | null} [o.stage] a hidden-window run that
 *   draws every note in one window, this big, as if it were the screen (the snapshot suite)
 * @param {(...a: any[]) => void} o.log
 * @param {(method: string, params: object) => Promise<any>} o.call the core
 * @param {() => Record<string, string | null>} o.prefs the preferences the look is drawn from
 * @param {(w: Electron.BrowserWindow) => string} [o.glass] puts Apple's Liquid Glass under a note's page
 *   (macOS 26+), as the pill has; returns "glass", or "" when there is none to be had
 * @param {(material: string) => object} [o.look] what a note's page is told of its look
 * @param {number} [o.hideMs] after hiding for a picture, a moment for the screen to lose it
 * @param {number} [o.drawnMs] how long a page may take to measure or draw a note
 * @param {number} [o.pollMs] Linux (X11): how often the pointer is looked for over a close button
 */
export function createNotes({ BrowserWindow, screen, ipcMain, pageUrl, webPreferences, harden, passClicks, platform, wayland, snapshot, stage = null, log, call, prefs, glass, look, hideMs = 90, drawnMs = 4000, pollMs = 120 }) {
  const onGlass = new WeakSet(); // the windows with Apple's glass under their page: each is its note, no room round it
  /** The notes that are up, oldest first: { id, text, pinned, threadId, target, wa, size, rect, side, tail, win, shown, mouse }. */
  let notes = [];
  let stageWin = null;
  let holds = 0; // pictures being taken: every note is hidden meanwhile
  let busy = 0; // Hope is using the mouse for an agent: every note lets clicks through
  let poll = null;
  let watching = false;
  let again = null;
  const waits = new Map();
  // A click-through window hears no pointer on Linux (Electron forwards it on macOS and Windows only):
  // there, the pointer is looked for over each note's close button.
  const looksForPointer = platform === "linux" && !wayland && !stage;

  const alive = (n) => notes.includes(n);
  const find = (id) => notes.find((n) => n.id === id);
  const windows = () => (stage ? (stageWin ? [stageWin] : []) : notes.map((n) => n.win)).filter((w) => w && !w.isDestroyed());
  const style = () => {
    const p = prefs() ?? {};
    return { "cloud.size": p["cloud.size"] ?? null, "cloud.theme": p["cloud.theme"] ?? null };
  };
  /** Waits for the page to say `key` (a note measured or drawn); null if it doesn't in time. */
  const heard = (key) =>
    new Promise((resolve) => {
      const t = setTimeout(() => (waits.delete(key), resolve(null)), drawnMs);
      waits.set(key, (v) => (clearTimeout(t), waits.delete(key), resolve(v)));
    });
  /** The note a page's message is about, if that page is the one drawing it. */
  const from = (e, id) => {
    const n = find(String(id));
    return n && n.win && !n.win.isDestroyed() && e.sender === n.win.webContents ? n : null;
  };

  ipcMain.on("notes:size", (e, id, width, height) => {
    const n = from(e, id);
    const size = { width: Math.ceil(Number(width)), height: Math.ceil(Number(height)) };
    if (!n || !(size.width > 0 && size.height > 0 && size.width <= 2000 && size.height <= 2000)) return;
    const wait = waits.get(`${n.id}:size`);
    if (wait) return wait(size);
    // Up already and a new size: the size of Hope's words was changed. Every note is placed again.
    if (n.size && (n.size.width !== size.width || n.size.height !== size.height)) {
      n.size = size;
      clearTimeout(again);
      again = setTimeout(relayout, 40);
    }
  });
  ipcMain.on("notes:drawn", (e, id) => {
    const n = from(e, id);
    if (n) waits.get(`${n.id}:drawn`)?.(true);
  });
  ipcMain.on("notes:close", (e, id) => {
    const n = from(e, id);
    if (n) take([n], "you closed it");
  });
  ipcMain.on("notes:mouse", (e, id, on) => {
    const n = from(e, id);
    if (!n || looksForPointer) return;
    n.mouse = !!on;
    applyMouse(n);
  });

  /** The room round a note in its window: none on Apple's glass (the window is the note). */
  const pad = (n) => (n.win && onGlass.has(n.win) ? 0 : PAD);

  function makeWindow(size) {
    const mac = platform === "darwin";
    // Screens added, removed or rearranged: a note may no longer be beside anything.
    if (!watching && !stage) {
      watching = true;
      for (const ev of ["display-metrics-changed", "display-added", "display-removed"]) screen.on(ev, () => take(notes, "the screens changed"));
    }
    const w = new BrowserWindow({
      width: size.width,
      height: size.height,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false, // the page draws its own
      alwaysOnTop: true,
      focusable: false,
      acceptFirstMouse: true, // its close button works without first activating Hope
      ...(mac ? { type: "panel" } : {}),
      // It measures and draws while hidden (it's shown once the note is drawn).
      webPreferences: { ...webPreferences, backgroundThrottling: false },
    });
    if (mac) {
      // With the cloud and the pill: over other apps and on every Space, full-screen ones too.
      w.setAlwaysOnTop(true, "floating");
      w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    }
    passClicks(w, true, { forward: true }, { wayland });
    harden(w);
    // Once its page is there (the glass package wants it first): real glass under it if there is
    // any (then the window is the note itself, and macOS draws its shadow), and the page told which.
    w.webContents.on("did-finish-load", () => {
      if (w.isDestroyed()) return;
      const material = (!stage && glass?.(w)) || "";
      if (material === "glass") {
        onGlass.add(w);
        w.setHasShadow?.(true);
      }
      if (look) w.webContents.send("look", look(material));
    });
    w.loadURL(pageUrl("notes"));
    return w;
  }

  /** The one window a hidden-window run draws every note in. */
  function stageWindow() {
    if (!stageWin || stageWin.isDestroyed()) stageWin = makeWindow(stage);
    return stageWin;
  }

  /** What the page is told of a note: its words, and once it's placed, where in the window it is,
   * which side of its thing it's on and where its tail goes. */
  function view(n) {
    const origin = stage ? stage : n.rect ? { x: n.rect.x - pad(n), y: n.rect.y - pad(n) } : null;
    return { id: n.id, text: n.text, pinned: n.pinned, at: n.rect ? { x: n.rect.x - origin.x, y: n.rect.y - origin.y } : null, side: n.side, tail: n.tail };
  }
  function tell(n) {
    const w = n.win;
    if (!w || w.isDestroyed()) return;
    w.webContents.send("notes:set", { notes: (stage ? notes : [n]).map(view), style: style() });
  }

  function applyMouse(n) {
    if (!n.win || n.win.isDestroyed() || stage) return;
    passClicks(n.win, !(n.mouse && busy === 0), { forward: true }, { wayland });
  }

  /** Each note is shown exactly while it's drawn and no picture is being taken. Never in a test run. */
  function sync() {
    if (!snapshot)
      for (const n of notes) {
        if (!n.win || n.win.isDestroyed()) continue;
        const want = n.shown && holds === 0;
        if (want && !n.win.isVisible()) n.win.showInactive();
        else if (!want && n.win.isVisible()) n.win.hide();
      }
    watchPointer();
  }

  /** Linux (X11): while a note is up, where the pointer is, so its close button can take a click. */
  function watchPointer() {
    const want = looksForPointer && !snapshot && notes.some((n) => n.shown);
    if (want && !poll) {
      poll = setInterval(() => {
        const p = screen.getCursorScreenPoint();
        for (const n of notes) {
          if (!n.rect) continue;
          const x = n.rect.x + n.rect.width - CLOSE.inset - CLOSE.size;
          const y = n.rect.y + CLOSE.inset;
          const on = p.x >= x && p.x < x + CLOSE.size && p.y >= y && p.y < y + CLOSE.size;
          if (on !== n.mouse) {
            n.mouse = on;
            applyMouse(n);
          }
        }
      }, pollMs);
      poll.unref?.();
    } else if (!want && poll) {
      clearInterval(poll);
      poll = null;
    }
  }

  /** Where a note goes: beside its thing, clear of the notes placed before it on that screen. */
  function place(n) {
    const others = notes.filter((o) => o !== n && o.rect && o.wa.x === n.wa.x && o.wa.y === n.wa.y);
    const p = placeNote(n.target, n.size, n.wa, others.map((o) => o.rect), others.map((o) => o.target));
    n.rect = { x: p.x, y: p.y, width: p.width, height: p.height };
    n.side = p.side;
    n.tail = p.tail;
    const room = pad(n);
    if (!stage && n.win && !n.win.isDestroyed()) n.win.setBounds({ x: n.rect.x - room, y: n.rect.y - room, width: n.rect.width + 2 * room, height: n.rect.height + 2 * room });
  }

  /** Every note placed again, oldest first (the size of Hope's words changed, so every note's did). */
  function relayout() {
    const placed = notes.filter((n) => n.rect && n.size);
    for (const n of placed) n.rect = null;
    for (const n of placed) {
      place(n);
      tell(n);
    }
    if (placed.length) log(`notes: placed again at their new size (${placed.length})`);
  }

  /** Takes notes down: off the list, their windows closed, anything waiting on them let go. */
  function take(list, why) {
    const gone = list.filter(alive);
    if (!gone.length) return 0;
    notes = notes.filter((n) => !gone.includes(n));
    for (const n of gone) {
      for (const k of ["size", "drawn"]) waits.get(`${n.id}:${k}`)?.(null);
      if (!stage && n.win && !n.win.isDestroyed()) n.win.destroy();
      n.win = null;
    }
    if (stage && stageWin && !stageWin.isDestroyed()) stageWin.webContents.send("notes:set", { notes: notes.map(view), style: style() });
    sync();
    log(`notes: ${gone.map((n) => n.id).join(" ")} down (${why}), ${notes.length} up`);
    return gone.length;
  }

  /** A note goes up. Answers the ids of the notes that came down to make room for it. */
  async function show(m) {
    if (wayland) throw new Error(WAYLAND);
    const [x, y, width, height] = ["x", "y", "width", "height"].map((k) => Number(m[k]));
    if (![x, y, width, height].every(Number.isFinite) || width < 0 || height < 0) throw new Error("Hope couldn't put the note there: no place was given.");
    const id = String(m.id ?? "");
    const text = tidyText(m.text);
    if (!/^n\d{1,9}$/.test(id) || !text) throw new Error("Hope couldn't put the note up: it has no words.");
    const target = { x, y, width, height };
    // The screen that holds the middle of the thing.
    const wa = stage ?? screen.getDisplayNearestPoint({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) }).workArea;
    const n = { id, text, pinned: !!m.pinned, threadId: typeof m.threadId === "string" ? m.threadId : null, target, wa, size: null, rect: null, side: null, tail: null, win: null, shown: false, mouse: false };
    const r = admit(notes, n);
    take(notes.filter((o) => r.evicted.includes(o.id) || o.id === id), "one more than fit");
    notes = [...notes, n];
    const w = (n.win = stage ? stageWindow() : makeWindow(FIRST));
    if (w.webContents.isLoading()) await new Promise((done) => w.webContents.once("did-finish-load", done));
    const failed = () => {
      take([n], "it couldn't be drawn");
      return new Error("Hope couldn't draw the note. Say it in your reply instead.");
    };
    // Measured hidden, then placed, then drawn where it goes.
    let wait = heard(`${id}:size`);
    tell(n);
    const size = await wait;
    if (!alive(n)) return r.evicted.join(" "); // cleared meanwhile
    if (!size) throw failed();
    n.size = size;
    place(n);
    wait = heard(`${id}:drawn`);
    tell(n);
    const drawn = await wait;
    if (!alive(n)) return r.evicted.join(" ");
    if (!drawn) throw failed();
    n.shown = true;
    sync();
    // Numbers only: the words are the agent's, about the screen.
    const i = (v) => Math.round(v);
    log(`notes: ${id} up, ${n.side} of ${i(x)},${i(y)} ${i(width)}x${i(height)}, at ${n.rect.x},${n.rect.y} ${n.rect.width}x${n.rect.height}${n.pinned ? ", pinned" : ""}; ${notes.length} up`);
    return r.evicted.join(" ");
  }

  /** The core's note and unnote requests; anything else isn't ours. */
  function forCore(m) {
    if (m.kind !== "note" && m.kind !== "unnote") return false;
    const answer = (out) => call("input.result", { requestId: m.requestId, ...out }).catch(() => {});
    const run = m.kind === "note" ? show(m) : Promise.resolve(String(take(typeof m.id === "string" ? notes.filter((n) => n.id === m.id) : notes, "the agent took it down")));
    run.then(
      (note) => answer({ note }),
      (e) => {
        log(`notes: ${e.message}`);
        answer({ error: e.message });
      },
    );
    return true;
  }

  return {
    /** Whether `w` is a note's window (it lets Hope's own clicks through). */
    is: (w) => !!w && (w === stageWin || notes.some((n) => n.win === w)),
    /** How many notes are up. */
    count: () => notes.length,
    /** Core events: answers true for the ones that are only the notes'. */
    onCoreEvent(m) {
      switch (m.event) {
        case "input.do":
          return forCore(m);
        case "notes.expire": {
          const id = String(m.id ?? "");
          take(notes.filter((n) => !expire(notes, id).includes(n)), "its time was up");
          return true;
        }
        case "thread.deleted":
          take(notes.filter((n) => n.threadId === m.id), "its chat was deleted");
          return false;
        default:
          return false;
      }
    },
    /** The look changed (the size of Hope's words, what they're written on): every page is told. A
     * page whose note is a new size says so, and the notes are placed again. */
    restyle() {
      for (const w of windows()) w.webContents.send("notes:set", { notes: (stage ? notes : notes.filter((n) => n.win === w)).map(view), style: style() });
    },
    /** Takes a picture of the screen without the notes in it: hidden meanwhile, back after. */
    async whileHidden(takePicture) {
      if (!notes.length) return takePicture();
      holds++;
      const wasShown = notes.some((n) => n.win && !n.win.isDestroyed() && n.win.isVisible());
      sync();
      if (wasShown) await new Promise((r) => setTimeout(r, hideMs));
      log("notes: hidden while a picture of the screen is taken");
      try {
        return await takePicture();
      } finally {
        holds--;
        sync();
      }
    },
    /** Hope is using the mouse for an agent (or has finished): meanwhile no note takes a click. */
    pointerBusy(on) {
      busy = Math.max(0, busy + (on ? 1 : -1));
      for (const n of notes) applyMouse(n);
    },
    /** Every note down (signed out; the list as `without` leaves it). */
    clear: (why) => take(notes.filter((n) => !without(notes, null).includes(n)), why),
    /** The window a hidden-window run draws the notes in: the snapshot suite. */
    window: stageWindow,
  };
}
