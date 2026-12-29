/** The keys that tap (open the bar) and hold (talk) on each system: pref `keys.chord`, the first one
 * unless another is picked. The core watches them (core/src/keys.rs); scripts/check_talk_keys.mjs
 * checks that the two agree. Linux has none: the bar's mic button is held there. */
const TALK_KEYS: Record<string, [string, string][]> = {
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
export const KEYS = TALK_KEYS[window.hope?.platform ?? "darwin"] ?? [];

/** What the keys are called on the keyboard ("" where there are none to hold). */
export function keysLabel(prefs: Record<string, string | null>) {
  return (KEYS.find(([k]) => k === prefs["keys.chord"]) ?? KEYS[0])?.[1] ?? "";
}
