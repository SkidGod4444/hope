// Esc twice within a second stops Hope: the main agent's turn, and listening or reading aloud.
// Pure (no Electron): scripts/check_pill.ts.
//
// Hope never takes Esc from the app in front. A global shortcut would (Electron's globalShortcut
// swallows the key, so a single Esc would never reach your app while Hope works). Instead the core
// looks at whether the key is down (core/src/keys.rs; macOS, Windows), and only while there is something to
// stop (escArmed): every press still goes where it was going.

export const ESC_MS = 1000;

/** What Undo says to a chat Hope was stopped in ("Stopped · Undo" in the pill): carry on. Not the
 * stopped message again: a step that already ran (an email sent) would run twice. */
export const RESUME_TEXT = "Continue where you left off.";

/**
 * Undo after a stop: the chat carries on, as a message of the user's.
 * @param {(method: string, params: object) => Promise<any>} call the core
 * @param {string} id the chat
 */
export function resumeTurn(call, id) {
  return call("threads.send", { id, text: RESUME_TEXT });
}

/**
 * One press of Esc at `now` (ms), after one at `last` (null: none that counts).
 * @returns {{stop: boolean, last: number | null}} whether Hope stops, and the press to remember
 */
export function escPress(last, now, windowMs = ESC_MS) {
  if (last !== null && now >= last && now - last < windowMs) return { stop: true, last: null };
  return { stop: false, last: now };
}

/** Whether Esc is looked for at all: only while Hope works, listens (or writes down what it heard) or reads aloud. */
export function escArmed({ working, voice, speaking }) {
  return !!working || voice === "listening" || voice === "transcribing" || !!speaking;
}

/**
 * The two together, for main.mjs.
 * @param {object} o
 * @param {(on: boolean) => void} o.arm asks the core to look at Esc, or to stop looking
 * @param {() => void} o.stop stops Hope
 * @param {() => number} [o.now]
 */
export function createEscStop({ arm, stop, now = Date.now }) {
  let armed = false;
  let last = null;
  return {
    /** What Hope is doing changed. */
    update(state) {
      const next = escArmed(state);
      if (next === armed) return;
      armed = next;
      last = null; // a press from before never counts toward stopping something new
      arm(armed);
    },
    /** The core saw Esc go down. */
    pressed() {
      if (!armed) return;
      const r = escPress(last, now());
      last = r.last;
      if (r.stop) stop();
    },
  };
}
