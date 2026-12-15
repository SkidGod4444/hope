import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AudioLines, Bell, Check, FolderOpen, Keyboard, Loader2, Mic, Monitor, TriangleAlert } from "lucide-react";
import { Mascot } from "./parts";
import { errorText } from "./errors";

export type SetupStatus = {
  platform: string;
  mic: "granted" | "denied" | "restricted" | "not-determined" | "unknown";
  notifications: "granted" | "denied" | "not-determined" | "unknown";
  folders: Record<string, "granted" | "denied" | "missing" | "not-asked">;
  screen: "granted" | "denied" | "restricted" | "not-determined" | "unknown";
  /** Which of these this system asks the user for at all (others need nothing). */
  asks: { mic: boolean; notifications: boolean; folders: boolean; screen: boolean };
  hotkey: string | null;
  /** The keys that tap and hold on macOS (⌥⌘ unless picked otherwise). */
  keys?: string;
  voice: { available?: boolean; ready?: boolean; downloading?: boolean; progress?: number };
  done: boolean;
  /** Linux on Wayland: the desktop that asks ("GNOME", "KDE", "Your desktop"); its box gives the
   * screen, keyboard and pointer in one OK. */
  wayland?: string | null;
  /** GNOME on Wayland: Hope's shortcuts in GNOME's settings (added only when the user says so). */
  gnomeKeys?: { added: boolean; bar: string | null; stop: string | null; dictate?: string | null } | null;
};

type Tone = "ok" | "todo" | "off" | "busy" | "warn";

const mac = window.hope.platform === "darwin";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One line: what it is, where it stands, and the one thing to do. `why` is the tooltip (and the row's
 * description to a screen reader); `does` names the button for one ("Allow microphone"). */
function Row(props: {
  icon: React.ReactNode;
  title: string;
  why: string;
  tone: Tone;
  label: string;
  action?: { text: string; does?: string; run: () => void };
  focus?: boolean;
}) {
  const { icon, title, why, tone, label, action, focus } = props;
  return (
    <div role="group" aria-label={title} aria-description={why} title={why} className={`flex h-10 items-center gap-2.5 px-3 ${focus ? "rounded-xl ring-2 ring-brand/70" : ""}`}>
      <span className="shrink-0 text-muted">{icon}</span>
      <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">
        {title}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`flex items-center gap-1 text-[12.5px] font-medium ${
            tone === "ok" ? "text-ink" : tone === "off" || tone === "warn" ? "text-ink underline decoration-ink/40 underline-offset-2" : "text-muted"
          }`}
        >
          {tone === "ok" && <Check size={14} />}
          {tone === "busy" && <Loader2 size={14} className="animate-spin" />}
          {(tone === "off" || tone === "warn") && <TriangleAlert size={13} />}
          {label}
        </span>
        {action && (
          <button onClick={action.run} aria-label={action.does} className="no-drag h-7 rounded-full bg-ink px-3 text-[12.5px] font-semibold text-white hover:bg-black">
            {action.text}
          </button>
        )}
      </div>
    </div>
  );
}

export function Setup() {
  const [st, setSt] = useState<SetupStatus | null>(null);
  const [step, setStep] = useState(location.hash.split(":")[1] ?? "");
  const [heard, setHeard] = useState<null | "checking" | "yes" | "no">(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const running = useRef(false);

  const refresh = async () => {
    const s = await window.hope.setup.status();
    setSt(s);
    return s;
  };

  // The first read failing would leave an empty window: say why, with a way on.
  const first = () => refresh().then(() => setProblem(""), (e) => setProblem(errorText(e)));
  useEffect(() => {
    first();
    const offNav = window.hope.onNav((v) => setStep(v));
    const offEvent = window.hope.onEvent((m) => {
      if (m.event !== "voice.state") return;
      if (m.state === "downloading") setProgress(m.progress ?? 0);
      if (m.state === "ready") {
        setProgress(null);
        refresh().catch(() => {});
      }
      if (m.state === "error" && m.message) {
        setProgress(null);
        setProblem(m.message);
      }
    });
    // Coming back from System Settings: show what changed there.
    const onFocus = () => refresh().catch(() => {});
    window.addEventListener("focus", onFocus);
    return () => {
      offNav();
      offEvent();
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => window.hope.setup.fit(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  async function ask(what: Parameters<typeof window.hope.setup.ask>[0]) {
    setAsking(what);
    setProblem("");
    try {
      if (what === "mic-test") {
        setHeard("checking");
        const r = await window.hope.setup.ask("mic-test");
        setHeard(r?.heard ? "yes" : "no");
        return;
      }
      const s: SetupStatus = await window.hope.setup.ask(what);
      setSt(s);
      if (what === "mic" && s.mic === "granted") await ask("mic-test");
      if (what === "notifications") {
        // The system's box is up; wait for the answer (up to a minute).
        for (let i = 0; i < 90; i++) {
          await wait(700);
          const now = await refresh();
          if (now.notifications !== "not-determined") break;
        }
      }
    } catch (e) {
      if (what === "mic-test") setHeard("no");
      setProblem(errorText(e));
    } finally {
      setAsking(null);
    }
  }

  // One button: each system box in turn.
  async function allowAll() {
    if (running.current || !st) return;
    running.current = true;
    try {
      let s = st;
      if (s.asks.mic && s.mic === "not-determined") await ask("mic");
      s = await refresh();
      if (s.asks.notifications && s.notifications === "not-determined") await ask("notifications");
      s = await refresh();
      if (s.asks.folders && Object.values(s.folders).some((v) => v === "not-asked")) await ask("folders");
      s = await refresh();
      if (s.voice.available !== false && !s.voice.ready && !s.voice.downloading) await ask("voice");
      s = await refresh();
      // Last: macOS answers this one in System Settings, which takes the user away.
      if (s.asks.screen && s.screen !== "granted") await ask("screen");
    } finally {
      running.current = false;
    }
  }

  // data-loading: snapshots wait until no part of the page is still loading (electron/main.mjs STILL).
  if (!st)
    return (
      <div ref={box} data-loading={problem ? undefined : true} className="flex h-80 flex-col items-center justify-center gap-3 px-8 text-center">
        {problem && (
          <>
            <p role="alert" className="text-[14px] text-ink">
              Couldn't read permissions. {problem}
            </p>
            <div className="flex gap-2">
              <button onClick={() => window.hope.setup.finish(false)} className="no-drag h-10 rounded-full px-4 text-[14px] font-medium text-muted hover:text-ink">
                Later
              </button>
              <button onClick={first} className="no-drag h-10 rounded-full bg-ink px-5 text-[14px] font-semibold text-white hover:bg-black">
                Try again
              </button>
            </div>
          </>
        )}
      </div>
    );
  const keys = st.keys ?? "⌥⌘";

  const folders = Object.entries(st.folders);
  const foldersAsked = folders.every(([, v]) => v !== "not-asked");
  const foldersOk = folders.every(([, v]) => v === "granted" || v === "missing");
  const voiceOk = !!st.voice.ready;
  const micOk = st.mic === "granted";
  const notesOk = st.notifications === "granted";
  const screenOk = st.screen === "granted";
  const { asks } = st;
  const allOk =
    (!asks.mic || micOk) &&
    (!asks.notifications || notesOk) &&
    (!asks.folders || foldersOk) &&
    (!asks.screen || screenOk) &&
    (voiceOk || st.voice.available === false);
  const anyToAsk =
    (asks.mic && st.mic === "not-determined") ||
    (asks.screen && !screenOk) ||
    (asks.notifications && st.notifications === "not-determined") ||
    (asks.folders && !foldersAsked) ||
    (!voiceOk && !st.voice.downloading && progress === null);
  // Same rows on every system; one that asks nothing says so.
  const nothing = { tone: "ok" as Tone, label: "Not needed" };
  const hotkey = st.hotkey?.replace("Control", "Ctrl");
  const wl = !!st.wayland;
  const desk = st.wayland ?? "GNOME";
  const allowIt =
    desk === "GNOME"
      ? "turn on “Allow Remote Interaction”, pick every screen if it asks, then Share"
      : "allow control of the keyboard and pointer, pick every screen if it asks, then share the screen";
  const gk = st.gnomeKeys;
  const ctrl = (k: string | null) => k?.replace("Control", "Ctrl") ?? "";
  const denied = folders.filter(([, v]) => v === "denied").map(([k]) => k);
  const settings = (what: Parameters<typeof window.hope.setup.openSettings>[0], name: string) => ({
    text: "Open Settings",
    does: `Open Settings for ${name}`,
    run: () => window.hope.setup.openSettings(what),
  });

  const micRow = (
      <Row
        icon={<Mic size={16} />}
        title="Microphone"
        why={mac ? `Used only while you hold ${keys} or the mic button.` : "Used only while you hold the mic button or dictate."}
        focus={step === "mic" && !micOk}
        {...(!asks.mic
          ? nothing
          : asking === "mic"
          ? { tone: "busy" as Tone, label: "Waiting…" }
          : micOk
            ? heard === "checking"
              ? { tone: "busy" as Tone, label: "Testing…" }
              : heard === "no"
                ? { tone: "warn" as Tone, label: "No sound detected", action: { text: "Test again", does: "Test microphone again", run: () => ask("mic-test") } }
                : { tone: "ok" as Tone, label: heard === "yes" ? "Working" : "Allowed" }
            : st.mic === "not-determined"
              ? { tone: "todo" as Tone, label: "", action: { text: "Allow", does: "Allow microphone", run: () => ask("mic") } }
              : { tone: "off" as Tone, label: "Off", action: settings("mic", "microphone") })}
      />
  );

  return (
    <div ref={box} className="flex flex-col px-5 pt-4 pb-4 font-sans text-ink select-none">
      <div className="drag flex items-center gap-2.5">
        <Mascot size={28} />
        <h1 className="text-[16px] font-semibold tracking-[-0.01em]">Set up Hope</h1>
        <p className="ml-auto text-[12.5px] text-muted">
          {mac ? `${keys}: tap to ask, hold to talk` : `${hotkey ? `${hotkey} to ask.` : "Open Hope again to ask."} Hold the mic button to talk.`}
        </p>
      </div>

      {step === "screen" && !screenOk && (
        <p className="mt-2.5 rounded-lg bg-brand/12 px-3 py-1.5 text-[12.5px] font-medium text-ink">
          {wl
            ? `Press Allow, then in ${desk === "Your desktop" ? "your desktop" : desk}'s box ${allowIt}.`
            : "Allow Screen Recording below. macOS will ask to quit and reopen Hope."}
        </p>
      )}

      {step === "mic" && !micOk && (
        <p className="mt-2.5 rounded-lg bg-brand/12 px-3 py-1.5 text-[12.5px] font-medium text-ink">Allow the microphone below, then hold {keys} again.</p>
      )}

      <div className="mt-3 flex flex-col divide-y divide-line rounded-xl bg-white">
        {micRow}
        <Row
          icon={<AudioLines size={16} />}
          title="Speech to text"
          why="On-device speech recognition (English). One-time 190 MB download."
          {...(st.voice.available === false
            ? { tone: "off" as Tone, label: "Unavailable" }
            : voiceOk
              ? { tone: "ok" as Tone, label: "Ready" }
              : progress !== null || st.voice.downloading
                ? { tone: "busy" as Tone, label: `${progress ?? st.voice.progress ?? 0}%` }
                : { tone: "todo" as Tone, label: "190 MB", action: { text: "Download", does: "Download speech model", run: () => ask("voice") } })}
        />
        <Row
          icon={<Bell size={16} />}
          title="Notifications"
          why="When an agent needs approval or finishes."
          {...(!asks.notifications
            ? nothing
            : asking === "notifications"
            ? { tone: "busy" as Tone, label: "Waiting…" }
            : notesOk
              ? { tone: "ok" as Tone, label: "Allowed" }
              : st.notifications === "not-determined" || st.notifications === "unknown"
                ? { tone: "todo" as Tone, label: "", action: { text: "Allow", does: "Allow notifications", run: () => ask("notifications") } }
                : { tone: "off" as Tone, label: "Off", action: settings("notifications", "notifications") })}
        />
        <Row
          icon={<FolderOpen size={16} />}
          title="Files and folders"
          why="Lets agents work in Desktop, Documents and Downloads when you ask."
          {...(!asks.folders
            ? nothing
            : asking === "folders"
            ? { tone: "busy" as Tone, label: "Waiting…" }
            : !foldersAsked
              ? { tone: "todo" as Tone, label: "", action: { text: "Allow", does: "Allow files and folders", run: () => ask("folders") } }
              : foldersOk
                ? { tone: "ok" as Tone, label: "Allowed" }
                : { tone: "off" as Tone, label: denied.length && denied.length < folders.length ? `Off: ${denied.join(", ")}` : "Off", action: settings("folders", "files and folders") })}
        />
        <Row
          icon={<Monitor size={16} />}
          title={wl ? "Screen, keyboard and pointer" : "Screen Recording"}
          why={
            wl
              ? `${desk} asks once: ${allowIt}. Agents look at your screen and click and type for you; ${desk === "GNOME" ? "GNOME's top bar shows a dot" : "the desktop shows it"} while they do.`
              : "Lets agents see the screen under your pointer without asking. Images go only to your agent; Hope keeps none."
          }
          focus={step === "screen" && !screenOk}
          {...(!asks.screen
            ? nothing
            : asking === "screen"
              ? { tone: "busy" as Tone, label: "Waiting…" }
              : screenOk
                ? { tone: "ok" as Tone, label: "Allowed" }
                : st.screen === "not-determined"
                  ? { tone: "todo" as Tone, label: "", action: { text: "Allow", does: "Allow Screen Recording", run: () => ask("screen") } }
                  : { tone: "off" as Tone, label: "Off", action: settings("screen", "Screen Recording") })}
        />
        {gk && (
          <Row
            icon={<Keyboard size={16} />}
            title="Keyboard shortcuts"
            why={
              gk.added
                ? `${ctrl(gk.bar)} asks Hope. ${ctrl(gk.stop)} stops every agent. Change them in GNOME's Settings › Keyboard.`
                : "Adds two shortcuts to GNOME's settings: one asks, one stops every agent."
            }
            {...(asking === "gnome-keys"
              ? { tone: "busy" as Tone, label: "Adding" }
              : gk.added
                ? { tone: "ok" as Tone, label: "Added" }
                : { tone: "todo" as Tone, label: "", action: { text: "Add", does: "Add keyboard shortcuts", run: () => ask("gnome-keys") } })}
          />
        )}
        {gk && (
          <Row
            icon={<Keyboard size={16} />}
            title="Dictation key"
            why={
              gk.dictate
                ? `Press ${ctrl(gk.dictate)} and talk; press it again to type what you said. Change it in GNOME's Settings › Keyboard.`
                : "Adds a dictation shortcut to GNOME's settings: press it and talk, press it again to type what you said."
            }
            {...(asking === "gnome-dictate-key"
              ? { tone: "busy" as Tone, label: "Adding" }
              : gk.dictate
                ? { tone: "ok" as Tone, label: "Added" }
                : { tone: "todo" as Tone, label: "", action: { text: "Add", does: "Add dictation key", run: () => ask("gnome-dictate-key") } })}
          />
        )}
      </div>

      {problem && (
        <p role="alert" className="mt-2 text-[12.5px] font-medium text-ink">
          {problem}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button onClick={() => window.hope.setup.finish(false)} className="no-drag h-9 rounded-full px-3.5 text-[13.5px] font-medium text-muted hover:text-ink">
          Later
        </button>
        <div className="ml-auto flex items-center gap-2">
          {anyToAsk && !allOk && (
            <button
              onClick={allowAll}
              disabled={!!asking}
              className="no-drag h-9 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white hover:bg-black disabled:opacity-50"
            >
              {asking ? "Waiting…" : "Allow all"}
            </button>
          )}
          <button
            onClick={() => window.hope.setup.finish(true)}
            className={`no-drag h-9 rounded-full px-4 text-[13.5px] font-semibold ${
              allOk || !anyToAsk ? "bg-ink text-white hover:bg-black" : "border border-line bg-white hover:border-muted/50"
            }`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
