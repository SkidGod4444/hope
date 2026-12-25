import { useEffect, useState } from "react";
import { KEYS, errorText, hopeServerBuild, keysLabel, loadAgents, savePref, useStore } from "./store";
import { HopePlans } from "./HopeAccount";
import { lockedBy, lockNoun, Segmented, PageShell } from "./ui";
import { DictationSetting } from "./dictation";
import { pillOn } from "./pill-state";

const THEMES = [
  ["dark", "Dark"],
  ["light", "Light"],
  ["system", "System"],
] as const;

/** Hope's colours in every window: dark unless you pick Light or Match the system. */
function ThemeSettings() {
  const saved = useStore((s) => s.prefs["look.theme"]);
  const now = THEMES.some(([k]) => k === saved) ? saved : "dark";
  const pick = (value: string) => savePref("look.theme", value);
  return (
    <div className="rounded-2xl border border-line px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="flex-1 text-[15px] font-medium">Theme</span>
        <Segmented label="Theme" value={now} options={THEMES} onChange={pick} />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        Applies to every Hope window.
      </p>
    </div>
  );
}

const BAR_PLACES = [
  ["bottom", "Bottom"],
  ["top", "Top"],
  ["pointer", "Pointer"],
] as const;

/** Where the bar opens (moved here from the menu bar menu). */
function BarPlaceSettings() {
  const saved = useStore((s) => s.prefs["bar.place"]);
  const now = BAR_PLACES.some(([k]) => k === saved) ? saved : "bottom";
  return (
    <div className="rounded-2xl border border-line px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="flex-1 text-[15px] font-medium">Bar position</span>
        <Segmented label="Bar position" value={now} options={BAR_PLACES} onChange={(v: string) => savePref("bar.place", v)} />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">Where the bar opens: the bottom or top of the screen, or next to the pointer.</p>
    </div>
  );
}

/** Setup again: the permissions checklist (moved here from the menu bar menu). */
function SetupAgain() {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line px-4 py-3.5">
      <div className="flex-1">
        <span className="text-[15px] font-medium">Setup</span>
        <p className="mt-0.5 text-[13px] text-muted">Microphone, screen, notifications and folders.</p>
      </div>
      <button onClick={() => window.hope.setup.open()} className="h-8 rounded-full border border-line px-3.5 text-[13px] font-medium hover:bg-bubble">
        Open setup
      </button>
    </div>
  );
}

const PILL = [
  [true, "On"],
  [false, "Off"],
] as const;

/** Hope's pill at the top of the screen (electron/pill.mjs): on or off. The pref is still "crew",
 * from when your agents stood on the screen's edge: "off" is off, anything else on (pill-state.ts pillOn).
 * On is saved as "right", a value every version of the core takes. */
function PillSettings() {
  const on = pillOn(useStore((s) => s.prefs.crew));
  return (
    <div className="mt-2.5 rounded-2xl border border-line px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="flex-1 text-[15px] font-medium">Hope at the top of the screen</span>
        <Segmented label="Hope at the top of the screen" value={on} options={PILL} onChange={(value) => savePref("crew", value ? "right" : "off")} />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        A small pill under the menu bar while Hope is listening or working, or when another agent needs you or has finished. It has a Stop button
        {window.hope.platform === "darwin" ? ", and pressing Esc twice within a second stops Hope too" : ""}. Nothing shows when nothing is happening. Hidden from agents' screenshots.
        {window.hope.platform === "linux" ? " Not available under Wayland." : ""}
      </p>
    </div>
  );
}

/** Each version's own page, where it's downloaded (the app never installs one itself). The "latest"
 *  page never shows a beta. */
const RELEASES = "https://github.com/SkidGod4444/hope/releases/tag/v";

/** Whether Hope asks GitHub once a day for a newer version (electron/updates.mjs). Off sends nothing. */
function UpdateSettings() {
  const prefs = useStore((s) => s.prefs);
  const on = prefs["updates.check"] !== "off";
  const betas = prefs["updates.beta"] === "on";
  const latest = prefs["updates.latest"];
  return (
    <div className="rounded-2xl border border-line px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="flex-1 text-[15px] font-medium">Check for new versions</span>
        <Segmented
          label="Check for new versions"
          value={on ? "on" : "off"}
          options={[
            ["on", "On"],
            ["off", "Off"],
          ] as const}
          onChange={(value) => savePref("updates.check", value)}
        />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        Checks GitHub once a day. No personal data is sent, and nothing downloads automatically.
      </p>
      {on && (
        <div className="mt-3 flex items-center gap-4">
          <span className="flex-1 text-[15px] font-medium">Tell me about betas</span>
          <Segmented
            label="Tell me about betas"
            value={betas ? "on" : "off"}
            options={[
              ["on", "On"],
              ["off", "Off"],
            ] as const}
            onChange={(value) => savePref("updates.beta", value)}
          />
        </div>
      )}
      {latest && (
        <p className="mt-1.5 text-[13px] text-ink">
          Hope {latest} is available.{" "}
          <a href={RELEASES + latest} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            Download
          </a>
        </p>
      )}
    </div>
  );
}

/** Settings: Hope's own choices (the look, keys, voice, updates). Everything about what may be done
 *  (agents, connected accounts, bots) stays on Permissions, in one place. */
export function SettingsPage() {
  return (
    <PageShell title="Settings" intro="Appearance, shortcuts, AI keys, voice and updates.">
      <AccountSetting />
      <h2 className="mt-6 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Appearance</h2>
      <ThemeSettings />
      <PillSettings />
      <BarPlaceSettings />
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Shortcuts</h2>
      {window.hope.platform === "darwin" && <KeySettings />}
      <DictationSetting />
      <SetupAgain />
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">AI</h2>
      <AiSettings />
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Voice</h2>
      <VoiceSettings />
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Updates</h2>
      <UpdateSettings />
    </PageShell>
  );
}

/** The Hope account: sign-in opens in its own window (Clerk's screen, kept apart from Hope's
 *  pages). Shown only in builds that have it. */
function AccountSetting() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    window.hope.account
      ?.available()
      .then((yes) => live && setAvailable(yes))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!available) return null;
  return (
    <>
      <h2 className="mt-6 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Account</h2>
      <div className="divide-y divide-line rounded-2xl border border-line">
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="flex-1">
            <span className="text-[15px] font-medium">Hope account</span>
            <p className="mt-0.5 text-[13px] text-muted">Email code or Google.</p>
          </div>
          <button onClick={() => window.hope.account?.open()} className="h-9 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white hover:bg-black">
            Sign in or out
          </button>
        </div>
        {/* A build with Hope's server: the plans (null without one). */}
        <HopePlans />
      </div>
    </>
  );
}

/** The keys that tap (open the bar) and hold (talk) on macOS. */
function KeySettings() {
  const prefs = useStore((s) => s.prefs);
  const now = keysLabel(prefs);
  const pick = (value: string) => savePref("keys.chord", value);
  return (
    <div className="rounded-2xl border border-line px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="flex-1 text-[15px] font-medium">Tap to ask, hold to talk</span>
        <Segmented label="Keys to ask and talk" value={KEYS.find(([, l]) => l === now)?.[0]} options={KEYS} onChange={pick} />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        Change these if another app uses the same keys.
      </p>
    </div>
  );
}

type KeyApi = { status: () => Promise<SarvamStatus>; save: (key: string) => Promise<SarvamStatus>; remove: () => Promise<SarvamStatus> };

/** Who listens and reads aloud (Settings › Voice). */
function VoiceSettings() {
  const server = useStore(hopeServerBuild);
  if (server) return <HopeVoiceSettings />;
  return <OwnVoiceSettings />;
}

/** With Hope's server: Hope's voices through it, paid from credits (the user's own voice keys
 *  aren't used, and stay saved), or this computer. Either way, voice comes with Hope's AI. */
function HopeVoiceSettings() {
  const engine = useStore((s) => s.prefs["voice.engine"]) === "local" ? "local" : "sarvam";
  const voice = useStore((s) => s.hopeKnown?.access?.voice === true);
  const pick = (value: "sarvam" | "local") => savePref("voice.engine", value);
  return (
    <div className="rounded-2xl border border-line px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="flex-1 text-[15px] font-medium">Listening and reading aloud</span>
        <Segmented
          label="Listening and reading aloud"
          value={engine}
          options={[
            ["sarvam", "Hope's voice"],
            ["local", "This computer"],
          ] as const}
          onChange={pick}
        />
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        {!voice
          ? "Voice requires Hope Plus (Settings › Account)."
          : engine === "sarvam"
            ? "What you say goes through Hope's server to Sarvam AI; answers go to Sarvam or Deepgram to be read aloud. It uses your credits. Hope keeps no recording. If they're unavailable, this computer takes over."
            : "English only. Nothing leaves this computer, and no credits are used."}
      </p>
    </div>
  );
}

/** Who listens and reads aloud with no Hope server: Sarvam AI and Deepgram (the user's own keys)
 *  or this computer. */
function OwnVoiceSettings() {
  const engine = useStore((s) => s.prefs["voice.engine"]) === "local" ? "local" : "sarvam";
  const [st, setSt] = useState<SarvamStatus | null>(null);
  const [dg, setDg] = useState<SarvamStatus | null>(null);
  const pick = (value: "sarvam" | "local") => savePref("voice.engine", value);
  const sarvam = engine === "sarvam" && !!st?.saved;
  const american = engine === "sarvam" && !!dg?.saved;
  return (
    <div className="divide-y divide-line rounded-2xl border border-line">
      <div className="px-4 py-3.5">
        <div className="flex items-center gap-4">
          <span className="flex-1 text-[15px] font-medium">Listening and reading aloud</span>
          <Segmented
            label="Listening and reading aloud"
            value={engine}
            options={[
              ["sarvam", "Sarvam AI"],
              ["local", "This computer"],
            ] as const}
            onChange={pick}
          />
        </div>
        <p className="mt-1.5 text-[13px] text-muted">
          {sarvam
            ? `What you say goes to Sarvam AI (English, Hindi and other Indian languages). ${
                american ? "Deepgram reads English answers in an American voice." : "Add a Deepgram key below for an American English voice."
              } Hope keeps no recording. If they're unavailable, this computer takes over.`
            : engine === "sarvam"
              ? `Add a Sarvam key below. Until then, this computer listens (English)${american ? " and Deepgram reads English answers." : " and reads aloud."}`
              : "English only. Nothing leaves this computer."}
        </p>
      </div>
      <KeyRow title="Sarvam key" api={window.hope.sarvam} placeholder="Paste your key from dashboard.sarvam.ai" onStatus={setSt} />
      <KeyRow title="Deepgram key" hint="American English voice" api={window.hope.deepgram} placeholder="Paste your key from console.deepgram.com" onStatus={setDg} />
    </div>
  );
}

/** Claude and OpenAI with the user's own API keys: Hope's own agent, no codemax needed
 *  (core/src/api_agent.rs). The keys stay in the app, locked by the keychain. */
function AiSettings() {
  const [claude, setClaude] = useState<SarvamStatus | null>(null);
  const [openai, setOpenai] = useState<SarvamStatus | null>(null);
  // The agent picker shows them ready once a key is saved.
  const saved = (set: (s: SarvamStatus) => void) => (s: SarvamStatus) => {
    set(s);
    loadAgents();
  };
  return (
    <div className="divide-y divide-line rounded-2xl border border-line">
      <div className="px-4 py-3.5">
        <span className="text-[15px] font-medium">Your own API keys</span>
        <p className="mt-1.5 text-[13px] text-muted">
          Use "Claude (your API key)" or "OpenAI (your API key)" as an engine. Your messages, screenshots and tool results go to Anthropic or OpenAI, billed to
          your account.
        </p>
      </div>
      <KeyRow title="Anthropic key" api={window.hope.anthropic} placeholder="Paste your key from platform.claude.com (sk-ant-…)" onStatus={saved(setClaude)} />
      <ModelRow pref="agent.anthropicModel" title="Claude model" fallback="claude-opus-5-5" />
      <KeyRow title="OpenAI key" api={window.hope.openai} placeholder="Paste your key from platform.openai.com (sk-…)" onStatus={saved(setOpenai)} />
      <ModelRow pref="agent.openaiModel" title="OpenAI model" fallback="gpt-6.2-astra" />
    </div>
  );
}

/** A provider's model name, as it writes it. Empty: the default. Each chat (bots' aside) uses it from its next message. */
function ModelRow({ pref, title, fallback }: { pref: string; title: string; fallback: string }) {
  const saved = useStore((s) => s.prefs[pref]) ?? "";
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  // A name the core refuses says why (a toast) and goes back to the saved one.
  const save = async () => {
    const v = value.trim();
    if (v !== saved && !(await savePref(pref, v))) setValue(saved);
  };
  return (
    <div className="px-4 py-3.5">
      <form
        className="flex items-center gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor={pref} className="flex-1 text-[15px] font-medium">
          {title}
        </label>
        <input
          id={pref}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          autoComplete="off"
          spellCheck={false}
          placeholder={fallback}
          className="h-9 w-56 rounded-full border border-line bg-transparent px-3.5 text-[14px] outline-none placeholder:text-muted hover:border-muted/50 focus:border-muted/60"
        />
      </form>
      <p className="mt-1.5 text-[13px] text-muted">Default: {fallback}. Applies to new chats.</p>
    </div>
  );
}

/** One service's key: saved (locked by the keychain) with Remove, or a box to paste it into. */
function KeyRow({ title, hint, api, placeholder, onStatus }: { title: string; hint?: string; api: KeyApi; placeholder: string; onStatus: (s: SarvamStatus) => void }) {
  const [st, setSt] = useState<SarvamStatus | null>(null);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const show = (s: SarvamStatus) => {
    setSt(s);
    onStatus(s);
  };
  const check = () => api.status().then(show, (e) => setProblem(`Couldn't check this key: ${errorText(e)}`));
  useEffect(() => {
    check();
  }, []);
  const run = async (f: () => Promise<SarvamStatus>) => {
    setSaving(true);
    setProblem("");
    try {
      show(await f());
      setKey("");
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center gap-4">
        <span className="min-w-0 flex-1 text-[15px] font-medium">
          {title}
          {hint && <span className="ml-2 text-[13px] font-normal text-muted">{hint}</span>}
        </span>
        {st?.saved && (
          <>
            <span className="text-[13px] text-ink">Saved, locked by {lockedBy()}</span>
            <button onClick={() => run(api.remove)} disabled={saving} className="h-8 rounded-full px-3 text-[13px] font-semibold text-ink hover:bg-black/[.05]">
              Remove
            </button>
          </>
        )}
      </div>
      {st && !st.saved && st.canSave && (
        <form
          className="mt-2.5 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim()) run(() => api.save(key));
          }}
        >
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-label={title}
            placeholder={placeholder}
            className="h-9 min-w-0 flex-1 rounded-full border border-line bg-transparent px-3.5 text-[14px] outline-none placeholder:text-muted"
          />
          <button disabled={!key.trim() || saving} className="h-9 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white hover:bg-black disabled:bg-muted/40">
            Save
          </button>
        </form>
      )}
      {st && !st.saved && !st.canSave && (
        <p className="mt-1.5 text-[13px] text-ink">No {lockNoun()} available, so keys can't be saved.</p>
      )}
      {problem && (
        <p role="alert" className="mt-1.5 text-[13px] font-medium text-ink">
          {problem}
          {!st && (
            <button onClick={check} className="ml-2 font-semibold underline underline-offset-2">
              Try again
            </button>
          )}
        </p>
      )}
    </div>
  );
}
