import { useEffect, useState } from "react";
import { KEYS, agentName, agreeToVoice, errorText, hopeServerBuild, keysLabel, loadAgents, noVoicePlan, pickAi, savePref, useStore, voiceAsks, type Agent } from "./store";
import { AI_TOOLS, HOPE_AI, OWN_KEY_AIS, aiChoices, currentAi, offersOwnKeys } from "./ai";
import { useBots } from "./bots";
import { HopePlans } from "./HopeAccount";
import { lockedBy, lockNoun, Segmented, PageShell, SectionTitle, Card, Row, Disclosure } from "./ui";
import { DictationSetting } from "./dictation";
import { pillOn } from "./pill-state";

const THEMES = [
  ["dark", "Dark"],
  ["light", "Light"],
  ["system", "System"],
] as const;
const ON_OFF = [
  ["on", "On"],
  ["off", "Off"],
] as const;

/** Hope's colours in every window: dark unless you pick Light or Match the system. */
function ThemeSettings() {
  const saved = useStore((s) => s.prefs["look.theme"]);
  const now = THEMES.some(([k]) => k === saved) ? saved : "dark";
  return <Row title="Theme" note="Applies to every Hope window." control={<Segmented label="Theme" value={now} options={THEMES} onChange={(v: string) => savePref("look.theme", v)} />} />;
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
    <Row
      title="Bar position"
      note="Where the bar opens: the bottom or top of the screen, or next to the pointer."
      control={<Segmented label="Bar position" value={now} options={BAR_PLACES} onChange={(v: string) => savePref("bar.place", v)} />}
    />
  );
}

/** Setup again: the permissions checklist (moved here from the menu bar menu). */
function SetupAgain() {
  return (
    <Row
      title="Setup"
      note="Microphone, screen, notifications and folders."
      control={
        <button onClick={() => window.hope.setup.open()} className="h-8 shrink-0 rounded-full border border-line px-3.5 text-[13px] font-medium hover:bg-bubble">
          Open setup
        </button>
      }
    />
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
  const mac = window.hope.platform === "darwin";
  return (
    <Row
      title="Hope at the top of the screen"
      note={`A small pill under the menu bar while Hope listens or works, or when an agent needs you or has finished. It has a Stop button${
        mac ? ", and Esc twice within a second stops Hope too" : ""
      }. Hidden from agents' screenshots.${window.hope.platform === "linux" ? " Not available under Wayland." : ""}`}
      control={<Segmented label="Hope at the top of the screen" value={on} options={PILL} onChange={(value) => savePref("crew", value ? "right" : "off")} />}
    />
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
    <Card>
      <Row
        title="Check for new versions"
        note="Asks GitHub once a day. No personal data is sent, and nothing downloads on its own."
        control={<Segmented label="Check for new versions" value={on ? "on" : "off"} options={ON_OFF} onChange={(value) => savePref("updates.check", value)} />}
      >
        {latest && (
          <p className="mt-1.5 text-[13px] text-ink">
            Hope {latest} is available.{" "}
            <a href={RELEASES + latest} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              Download
            </a>
          </p>
        )}
      </Row>
      {on && <Row title="Tell me about betas" control={<Segmented label="Tell me about betas" value={betas ? "on" : "off"} options={ON_OFF} onChange={(value) => savePref("updates.beta", value)} />} />}
    </Card>
  );
}

/** Settings: Hope's own choices (the AI it runs on, voice, the look, keys, updates). Everything about
 *  what may be done (agents, connected accounts, bots) stays on Permissions, in one place. */
export function SettingsPage() {
  const noVoice = useStore(noVoicePlan);
  return (
    <PageShell title="Settings" intro="The AI Hope runs on, voice, appearance, shortcuts and updates.">
      <AccountSetting />
      <SectionTitle first>AI</SectionTitle>
      <AiChoice />
      <AiSettings />
      <SectionTitle>Voice</SectionTitle>
      <VoiceSettings />
      <SectionTitle>Appearance</SectionTitle>
      <Card>
        <ThemeSettings />
        <PillSettings />
        <BarPlaceSettings />
      </Card>
      <SectionTitle>Shortcuts</SectionTitle>
      <Card>
        {window.hope.platform === "darwin" && <KeySettings />}
        {!noVoice && <DictationSetting />}
        <SetupAgain />
      </Card>
      <SectionTitle>Updates</SectionTitle>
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
      <SectionTitle first>Account</SectionTitle>
      <div className="divide-y divide-line rounded-2xl border border-line">
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <span className="text-[15px] font-medium">Hope account</span>
            <p className="mt-0.5 text-[13px] text-muted">Email code or Google.</p>
          </div>
          <button onClick={() => window.hope.account?.open()} className="h-9 shrink-0 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white hover:bg-black">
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
  const noVoice = useStore(noVoicePlan);
  return (
    <Row
      title={noVoice ? "Tap to ask" : "Tap to ask, hold to talk"}
      note="Change these if another app uses the same keys."
      control={<Segmented label="Keys to ask and talk" value={KEYS.find(([, l]) => l === now)?.[0]} options={KEYS} onChange={(value: string) => savePref("keys.chord", value)} />}
    />
  );
}

/** One AI in the list: a radio with its name, "Default" on the one a person gets without picking, and
 * why it can't be picked when it can't. */
function AiRow({ a, on, isDefault, note, locked, onPick }: { a: Agent; on: boolean; isDefault: boolean; note?: string; locked: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={locked && !on}
      onClick={onPick}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left enabled:hover:bg-black/[.03]"
    >
      <span aria-hidden className={`grid size-[18px] shrink-0 place-items-center rounded-full border ${on ? "border-ink" : locked ? "border-line" : "border-muted/60"}`}>
        {on && <span className="size-2.5 rounded-full bg-ink" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2">
          <span className={`text-[14.5px] font-medium ${locked && !on ? "text-muted" : "text-ink"}`}>{a.name.replace(/\s*\(test, no AI\)/, "")}</span>
          {isDefault && <span className="rounded-full bg-black/[.06] px-1.5 py-px text-[10.5px] font-semibold tracking-wide text-ink/70 uppercase">Default</span>}
        </span>
        {note && <span className="block text-[12.5px] leading-snug text-muted">{note}</span>}
      </span>
    </button>
  );
}

/** Whether the user's own Anthropic and OpenAI keys are offered here (ai.ts offersOwnKeys). */
function useOwnKeys() {
  const bots = useBots();
  return useStore((s) =>
    offersOwnKeys(s.hopeKnown === undefined ? undefined : s.hopeKnown !== null, s.agents, [s.prefs.agent, ...s.threads.map((t) => t.agent), ...bots.map((b) => b.engine)]),
  );
}

/** Settings › AI: the AI Hope runs on, the only place to pick one. Hope's own comes first and is what
 * a person gets without picking (on Hope Basic: the AI on this computer); the ones on this computer
 * and the person's own keys, where they're offered, come after it. One that isn't ready says why and can't be picked. */
function AiChoice() {
  const agents = useStore((s) => s.agents);
  const picked = useStore((s) => s.prefs.agent);
  const basic = useStore(noVoicePlan); // Hope Basic: no Hope's AI either
  useEffect(() => {
    if (!agents) loadAgents().catch(() => {});
  }, []);
  const now = currentAi(agents, picked);
  // Hope Basic runs on AI tools only: a key saved earlier can be removed below, not picked.
  const ownKeys = useOwnKeys() && !basic;
  const list = aiChoices(agents, ownKeys);
  const hope = list.find((a) => a.id === HOPE_AI);
  const others = list.filter((a) => a.id !== HOPE_AI);
  // What a person gets without picking: Hope's own, or on Hope Basic the first one ready here.
  const usual = basic || !hope ? others.find((a) => a.installed && a.id !== "echo")?.id : HOPE_AI;
  const row = (a: Agent) => {
    const isHope = a.id === HOPE_AI;
    // Hope's own stays pickable while it isn't ready (asking then says what's missing), except on a plan without it.
    const locked = isHope ? basic && !a.installed : !a.installed;
    const note = isHope && basic ? "Needs Hope Plus" : a.id === "echo" ? "Test, no AI" : !a.installed ? (OWN_KEY_AIS.includes(a.id) ? "Add a key below" : (a.note ?? a.problem ?? "Not installed")) : undefined;
    return <AiRow key={a.id} a={a} on={now === a.id} isDefault={usual === a.id} note={note} locked={locked} onPick={() => now !== a.id && pickAi(a.id)} />;
  };
  // Hope's own leads and the rest fold away under it, open when one of them is the pick. On Hope Basic,
  // or in a build without Hope's server, they are the choice: all listed.
  const fold = !!hope && !basic && others.length > 0;
  return (
    <Card className="mb-2.5">
      <Row title="Hope runs on" note="Picking another AI starts the Main agent fresh on it. Its old messages stay above a line." />
      <div data-ai-choice role="radiogroup" aria-label="Hope runs on" className="py-1">
        {!agents && <p data-loading className="px-4 py-2.5 text-[13.5px] text-muted">Looking for AIs…</p>}
        {agents && !list.length && <p className="px-4 py-2.5 text-[13.5px] text-muted">No AI found on this computer.{ownKeys && " Add a key below."}</p>}
        {agents && now && !list.some((a) => a.id === now) && (
          <p data-ai-missing className="px-4 py-2 text-[13px] leading-snug text-ink">
            {basic && OWN_KEY_AIS.includes(now)
              ? `Hope is set to run on ${agentName(now)}. Hope Basic runs on an AI tool on this computer, not on an API key. Pick one.`
              : `Hope is set to run on ${agentName(now)}, which isn't on this computer. Pick another.`}
          </p>
        )}
        {/* Hope Basic runs on an AI tool here, and there's none ready. */}
        {agents && basic && !usual && (
          <p data-ai-none className="px-4 py-2 text-[13px] leading-snug text-ink">
            Hope Basic runs on an AI tool on this computer. Install one ({AI_TOOLS}), sign in to it, then{" "}
            <button type="button" className="underline underline-offset-2" onClick={loadAgents}>
              check again
            </button>
            .
          </p>
        )}
        {hope && row(hope)}
        {fold ? (
          <Disclosure
            startOpen={now !== HOPE_AI}
            buttonClass="w-full gap-2 px-4 py-2 text-[13px] font-medium text-muted hover:text-ink"
            summary={<span className="flex-1">{ownKeys ? "Use another AI: on this computer, or your own key" : "Use another AI on this computer"}</span>}
          >
            {others.map(row)}
          </Disclosure>
        ) : (
          others.map(row)
        )}
      </div>
    </Card>
  );
}

type KeyApi = { status: () => Promise<SarvamStatus>; save: (key: string) => Promise<SarvamStatus>; remove: () => Promise<SarvamStatus> };

/** Where speech goes (Settings › Voice). */
function VoiceSettings() {
  const server = useStore(hopeServerBuild);
  if (server) return <HopeVoiceSettings />;
  return <OwnVoiceSettings />;
}

/** Voice kept off for someone who had picked this computer's voice, which is gone: where speech would
 *  go now, and the one button that agrees to it. */
function VoiceAsks({ goes }: { goes: string }) {
  return (
    <Row
      title="Listening and reading aloud"
      control={
        <button onClick={() => void agreeToVoice()} className="h-8 shrink-0 rounded-full bg-ink px-3.5 text-[13px] font-semibold text-white hover:bg-black">
          Turn on
        </button>
      }
      note={`Off: this computer's own voice is gone from Hope. With the online one, ${goes} Hope keeps no recording.`}
    />
  );
}

/** With Hope's server: Hope's voices through it, paid from credits. Voice comes with Hope Plus. */
function HopeVoiceSettings() {
  const voice = useStore((s) => s.hopeKnown?.access?.voice === true);
  const asks = useStore(voiceAsks);
  if (voice && asks)
    return (
      <Card>
        <VoiceAsks goes="what you say goes through Hope's server to Sarvam AI, and answers go to Sarvam or Deepgram to be read aloud. It uses your credits." />
      </Card>
    );
  return (
    <Card>
      <Row
        title="Listening and reading aloud"
        control={<span className="text-[13px] font-medium text-ink">{voice ? "On" : "Needs Hope Plus"}</span>}
        note={
          voice
            ? "What you say goes through Hope's server to Sarvam AI; answers go to Sarvam or Deepgram to be read aloud. It uses your credits. Hope keeps no recording."
            : "Voice comes with Hope Plus (Settings › Account)."
        }
      />
    </Card>
  );
}

/** With no Hope server: Sarvam AI listens and reads aloud, Deepgram reads English in an American
 *  voice (the user's own keys). Without a Sarvam key there is no listening. */
function OwnVoiceSettings() {
  const [st, setSt] = useState<SarvamStatus | null>(null);
  const [dg, setDg] = useState<SarvamStatus | null>(null);
  const sarvam = !!st?.saved;
  const american = !!dg?.saved;
  const asks = useStore(voiceAsks);
  return (
    <Card>
      {asks ? (
        <VoiceAsks goes="what you say goes to Sarvam AI, and answers go to Sarvam or Deepgram to be read aloud, with your own keys." />
      ) : (
        <Row
          title="Listening and reading aloud"
          note={
            sarvam
              ? `What you say goes to Sarvam AI (English, Hindi and other Indian languages). ${
                  american ? "Deepgram reads English answers in an American voice." : "Add a Deepgram key below for an American English voice."
                } Hope keeps no recording.`
              : "Add a Sarvam key below to talk to Hope. Without one, Hope can't listen."
          }
        />
      )}
      <KeyRow title="Sarvam key" api={window.hope.sarvam} placeholder="Paste your key from dashboard.sarvam.ai" onStatus={setSt} />
      <KeyRow title="Deepgram key" hint="American English voice" api={window.hope.deepgram} placeholder="Paste your key from console.deepgram.com" onStatus={setDg} />
    </Card>
  );
}

/** Claude and OpenAI with the user's own API keys: Hope's own agent, no codemax needed
 *  (core/src/api_agent.rs). The keys stay in the app, locked by the keychain. Most people never need
 *  one with Hope's server: there it's hidden for now, or one line for someone still on a key (open when
 *  Hope runs on it). */
function AiSettings() {
  const server = useStore(hopeServerBuild);
  const onKey = useStore((s) => OWN_KEY_AIS.includes(s.prefs.agent ?? ""));
  const basic = useStore(noVoicePlan);
  const ownKeys = useOwnKeys();
  // The agent picker shows them ready once a key is saved.
  const saved = () => void loadAgents();
  if (!ownKeys) return null;
  return (
    <Card>
      <Disclosure
        startOpen={!server || onKey}
        name="Your own API keys"
        buttonClass="w-full gap-4 px-4 py-3.5"
        summary={
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">Your own API keys</span>
            <span className="mt-0.5 block text-[13px] text-muted">
              {basic ? "Hope Basic doesn't use these. You can remove a saved one here." : "Run Hope on your own Anthropic or OpenAI account."}
            </span>
          </span>
        }
      >
        <div className="divide-y divide-line border-t border-line">
          <p className="px-4 py-3 text-[13px] leading-snug text-muted">
            Your messages, screenshots and tool results then go to Anthropic or OpenAI, billed to your account. A model name applies to new chats; leave it empty for the default shown.
          </p>
          <KeyRow title="Anthropic key" api={window.hope.anthropic} placeholder="Paste your key from platform.claude.com (sk-ant-…)" onStatus={saved} />
          <ModelRow pref="agent.anthropicModel" title="Claude model" fallback="claude-opus-5-5" />
          <KeyRow title="OpenAI key" api={window.hope.openai} placeholder="Paste your key from platform.openai.com (sk-…)" onStatus={saved} />
          <ModelRow pref="agent.openaiModel" title="OpenAI model" fallback="gpt-6.2-astra" />
        </div>
      </Disclosure>
    </Card>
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
    <div data-setting className="px-4 py-3.5">
      <form
        className="flex flex-wrap items-center gap-x-4 gap-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor={pref} className="min-w-[7rem] flex-1 text-[15px] font-medium">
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
          className="h-9 w-56 max-w-full rounded-full border border-line bg-transparent px-3.5 text-[14px] outline-none placeholder:text-muted hover:border-muted/50 focus:border-muted/60"
        />
      </form>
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
    <div data-setting className="px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-[15px] font-medium">
          {title}
          {hint && <span className="block text-[12.5px] font-normal text-muted">{hint}</span>}
        </span>
        {st?.saved && (
          <>
            <span className="min-w-0 flex-1 text-right text-[13px] text-ink">Saved, locked by {lockedBy()}</span>
            <button onClick={() => run(api.remove)} disabled={saving} aria-label={`Remove ${title}`} className="h-8 rounded-full px-3 text-[13px] font-semibold text-ink hover:bg-black/[.05]">
              Remove
            </button>
          </>
        )}
        {st && !st.saved && st.canSave && (
          <form
            className="flex min-w-[15rem] flex-1 items-center gap-2"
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
              className="h-9 min-w-0 flex-1 rounded-full border border-line bg-transparent px-3.5 text-[14px] outline-none placeholder:text-muted hover:border-muted/50 focus:border-muted/60"
            />
            <button disabled={!key.trim() || saving} aria-label={`Save ${title}`} className="h-9 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white hover:bg-black disabled:bg-muted/40">
              Save
            </button>
          </form>
        )}
      </div>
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
