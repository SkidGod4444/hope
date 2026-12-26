import { useEffect, useState } from "react";
import { savePref, useStore } from "./store";
import { Row, Segmented } from "./ui";

/**
 * Dictation (core/src/dictation.rs): hold Right ⌥ (macOS) or Right Ctrl (Windows, Linux on X11) on its
 * own and talk; let go, and what you said is typed where your text cursor is, in any app. Never sent
 * to an agent, never read aloud. A keyboard without that key picks "Ctrl twice": tap Ctrl, then hold
 * it (pref dictation.key). Wayland shows no held keys to apps: there it's a GNOME shortcut, pressed
 * to start and again to type (added in setup).
 */

/** The keys to pick (core/src/dictation.rs CHOICES; the first is the default). */
export function dictationKeys(mac: boolean) {
  return mac
    ? [
        { name: "right-opt", label: "Right ⌥", how: "Hold Right ⌥" },
        { name: "ctrl-twice", label: "⌃ twice", how: "Tap ⌃, then hold it" },
      ]
    : [
        { name: "right-ctrl", label: "Right Ctrl", how: "Hold Right Ctrl" },
        { name: "ctrl-twice", label: "Ctrl twice", how: "Tap Ctrl, then hold it" },
      ];
}

/** For the card beside the pointer: whether what you said is being typed now. `onNote` gets the one
 * sentence the core sends when nothing was typed (nothing heard, or the typing was refused). */
export function useDictation(onNote: (sentence: string) => void): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(
    () =>
      window.hope.onEvent((m) => {
        if (m.event === "dictation.state") {
          setTyping(m.state === "typing");
          if (m.message) onNote(String(m.message));
        } else if ((m.event === "voice.state" && m.state === "listening") || m.event === "core.exit") setTyping(false);
      }),
    [],
  );
  return typing;
}

/** Settings › Keys: the switch (on unless turned off), or why there's none on this system. */
export function DictationSetting() {
  const on = useStore((s) => s.prefs.dictation) !== "off";
  const picked = useStore((s) => s.prefs["dictation.key"]);
  const platform = window.hope.platform;
  const mac = platform === "darwin";
  const wayland = platform === "linux" && !!window.hope.wayland;
  const choices = dictationKeys(mac);
  const chosen = choices.find((c) => c.name === picked) ?? choices[0];
  const twice = chosen.name === "ctrl-twice";
  // macOS: Apple's own Dictation on, whose shortcut may be Control twice too (looked at again on each pick).
  const [apple, setApple] = useState(false);
  useEffect(() => {
    if (!mac || !twice) return setApple(false);
    let live = true;
    window.hope.appleDictation?.().then((yes) => live && setApple(yes)).catch(() => {});
    return () => {
      live = false;
    };
  }, [mac, twice]);
  const save = (key: string, value: string) => savePref(key, value);
  const pick = (value: "on" | "off") => save("dictation", value);
  return (
    <Row
      title={wayland ? "Press a key to type what you say" : `${chosen.how} to type what you say`}
      control={<Segmented label="Dictation" value={on ? "on" : "off"} options={[["on", "On"], ["off", "Off"]] as const} onChange={pick} />}
      note={
        wayland
          ? "Wayland doesn't let apps see which keys are held, so dictation uses a shortcut of GNOME's: press it and talk, press it again, and what you said is typed where your text cursor is, in English. Add it in Set up Hope › Dictation key (GNOME; not yet on other Wayland desktops)."
          : `Release to type what you said at the cursor, in English. Your words go where your other speech goes (Settings › Voice), never to an agent. Any other key or click cancels.${mac ? " Requires Accessibility the first time." : platform === "win32" ? " It never types into an app run as administrator." : ""}`
      }
    >
      {!wayland && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="min-w-[9rem] flex-1 text-[14px] font-medium">
            Dictation key
            <span className="block text-[13px] font-normal text-muted">{`No ${choices[0].label} key? Pick ${choices[1].label}.`}</span>
          </span>
          <Segmented small className="shrink-0" label="Dictation key" value={chosen.name} options={choices.map((c) => [c.name, c.label] as const)} onChange={(k) => save("dictation.key", k)} />
        </div>
      )}
      {apple && (
        <p data-apple-dictation className="mt-3 rounded-xl border border-line px-3 py-2.5 text-[13px] leading-snug">
          Apple's Dictation is also turned on. If its shortcut is Control twice (System Settings › Keyboard › Dictation › Shortcut), ⌃ twice
          starts both: pick another shortcut there, or Right ⌥ here.
        </p>
      )}
    </Row>
  );
}
