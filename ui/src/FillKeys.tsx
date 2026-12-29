import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { savePref, useStore } from "./store";
import { keysShown } from "./steps";
import { Segmented } from "./ui";

const PREF = "fill.keys";
const mac = window.hope?.platform === "darwin";
/** The managers' own fill shortcuts, as they come (core/src/tools/fill.rs usual_on). */
const MANAGERS: [string, string][] = mac
  ? [["cmd+\\", "1Password"], ["cmd+shift+l", "Bitwarden, Dashlane"], ["ctrl+shift+u", "KeePassXC"]]
  : [["ctrl+\\", "1Password"], ["ctrl+shift+l", "Bitwarden, Dashlane"], ["option+shift+u", "KeePassXC"]];
const SIGNS: Record<string, string> = {
  Backslash: "\\", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`",
};

/** A pressed shortcut as the core writes one ("cmd+shift+l"); null for one it wouldn't take: no ⌘, ⌃
 * or ⌥ (Ctrl, Alt or the Windows key) in it, or a key that isn't a letter, a number, a sign or F1 to F12. */
function pressed(e: KeyboardEvent): string | null {
  const mods = [e.ctrlKey && "ctrl", e.altKey && "option", e.shiftKey && "shift", e.metaKey && (mac ? "cmd" : "win")].filter(Boolean);
  if (!e.ctrlKey && !e.altKey && !e.metaKey) return null;
  // The letter as this keyboard has it; with ⌥ held it types a sign of its own ("∆"), so then its place.
  const typed = /^[a-z0-9]$/i.test(e.key) ? e.key.toLowerCase() : "";
  const key = typed || /^(?:Key|Digit)([A-Z0-9])$/.exec(e.code)?.[1].toLowerCase() || SIGNS[e.code] || (/^F([1-9]|1[0-2])$/.test(e.key) ? e.key.toLowerCase() : "");
  return key ? [...mods, key].join("+") : null;
}

/** Which password manager you use, so Hope presses its shortcut (Permissions). */
export function FillKeys() {
  const saved = useStore((s) => s.prefs[PREF]) || MANAGERS[0][0];
  const usual = MANAGERS.some(([k]) => k === saved);
  const [recording, setRecording] = useState(false);
  const [refused, setRefused] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (recording) button.current?.focus();
  }, [recording]);

  const pick = (k: string) => {
    setRefused(false);
    setRecording(k === "other");
    if (k !== "other") savePref(PREF, k);
  };
  const press = async (e: KeyboardEvent) => {
    if (e.key === "Tab" || ["Meta", "Control", "Alt", "Shift"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Escape") return pick(saved);
    const keys = pressed(e);
    if (keys && (await savePref(PREF, keys))) return pick(keys);
    setRefused(true);
  };

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <Segmented small label="Your password manager" value={recording || !usual ? "other" : saved} options={[...MANAGERS, ["other", "Other"]]} onChange={pick} />
      {recording ? (
        <button ref={button} type="button" data-fill-record onKeyDown={press} onBlur={() => setRecording(false)} className="h-7 rounded-full border border-line px-3 text-[12.5px] font-medium">
          {refused ? `Use ${mac ? "⌘, ⌃ or ⌥" : "Ctrl or Alt"} with a letter, number or sign` : "Press its fill shortcut now"}
        </button>
      ) : (
        <span data-fill-keys className="text-[13px] font-medium">{keysShown(saved, window.hope.platform)}</span>
      )}
    </div>
  );
}
