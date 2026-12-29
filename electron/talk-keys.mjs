// The keys that tap (open the bar) and hold (talk). The core watches them (core/src/keys.rs); this is
// how the app names them. Other apps may want ⌥⌘ too (HeyClicky, Grok Bot), so there's a choice.
// scripts/check_talk_keys.mjs checks that the core, this and the pages (ui/src/keys.ts) agree.
export const TALK_KEYS = {
  darwin: [
    ["opt-cmd", "⌥⌘"],
    ["ctrl-opt", "⌃⌥"],
    ["ctrl-cmd", "⌃⌘"],
    ["right-cmd", "Right ⌘"],
  ],
  win32: [
    ["ctrl-cmd", "Ctrl+Win"],
    ["opt-cmd", "Alt+Win"],
    ["shift-cmd", "Shift+Win"],
  ],
};

const picked = (os, prefs) => {
  const keys = TALK_KEYS[os] ?? [];
  return keys.find(([name]) => name === prefs?.["keys.chord"]) ?? keys[0] ?? ["", ""];
};
/** The pref value in force ("" where there are no keys to hold: Linux). */
export const keysName = (os, prefs) => picked(os, prefs)[0];
/** What they're called on the keyboard. */
export const keysLabel = (os, prefs) => picked(os, prefs)[1];
