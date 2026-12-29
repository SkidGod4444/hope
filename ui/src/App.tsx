import { useEffect, useState } from "react";
import { CalendarClock, History, Search, Settings, ShieldCheck, Square, SquarePen, Wrench } from "lucide-react";
import { keysLabel } from "./keys";
import { agentName, call, errorText, get, isOwnAgent, markSeen, openThread, set, shownState, STATE_TEXT, toast, useStore, type AgentState, type Thread } from "./store";
import { RefusalCard } from "./HopeAccount";
import { DOT_LOOK, MascotAvatar, type Dot } from "./parts";
import { furOf } from "./jobs";
import { plainPreview } from "./reply";
import { Activity } from "./Activity";
import { Fixes } from "./Fixes";
import { Permissions } from "./Permissions";
import { Schedules } from "./Schedules";
import { SettingsPage } from "./Settings";
import { NewChat, ThreadView } from "./chat";
import { ago, when } from "./format";
import { Logo } from "./logo";

export function App() {
  const view = useStore((s) => s.view);
  const coreDown = useStore((s) => s.coreDown);
  const toastText = useStore((s) => s.toast);
  // ⌘, (Ctrl+, off the Mac) opens Settings, as in other apps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "," && (window.hope.platform === "darwin" ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        set({ view: "settings" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // The agent open in front of you: what it finishes is seen (not news in Agents or on Hope's pill), and so
  // is what it finished while you were away, once you're back.
  useEffect(() => {
    const looking = (id?: string) => {
      const s = get();
      return document.hasFocus() && s.view === "chat" && !!s.activeId && (!id || s.activeId === id);
    };
    const back = () => looking() && markSeen(get().activeId!);
    const off = window.hope.onEvent((m) => {
      if (m.event === "turn.ended" && looking(String(m.threadId))) call("threads.seen", { id: m.threadId }).catch(() => {});
    });
    window.addEventListener("focus", back);
    return () => {
      off();
      window.removeEventListener("focus", back);
    };
  }, []);
  return (
    <div className="flex h-full overflow-hidden font-sans text-ink select-none">
      <Sidebar />
      <main className="relative flex min-w-0 flex-1 flex-col bg-white">
        {coreDown && (
          <div role="alert" className="bg-ink/10 px-4 py-2 text-center text-[13px] font-medium text-ink">
            Hope stopped working. Restart Hope to continue.
          </div>
        )}
        {/* Refused by the Hope account: why, and the way to the account page. In the page's own
            flow, above it, so it covers nothing (it used to sit over the task box and Start). */}
        <RefusalCard className="mx-auto mt-3 w-[min(640px,calc(100%-48px))] shrink-0" />
        {view === "chat" && <ThreadView />}
        {view === "new" && <NewChat />}
        {view === "permissions" && <Permissions />}
        {view === "settings" && <SettingsPage />}
        {view === "activity" && <Activity />}
        {view === "fixes" && <Fixes />}
        {view === "schedules" && <Schedules />}
        {/* Always there, so a screen reader hears each toast as it comes. */}
        <div role="status" aria-live="polite">
          {toastText && (
            // A long message wraps in a box (a pill grew into a tall oval).
            <div className="pointer-events-none absolute bottom-28 left-1/2 w-max max-w-[min(520px,calc(100%-48px))] -translate-x-1/2 rounded-2xl bg-ink px-4 py-2 text-center text-[13px] leading-snug text-white shadow-lg">
              {toastText}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/** Now, read again every half minute and when the window comes back (the sidebar's "4m", "2h"). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const read = () => setNow(Date.now());
    const timer = setInterval(read, 30e3);
    window.addEventListener("focus", read);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", read);
    };
  }, []);
  return now;
}

/** Your agents as cards (the user's pick, 2026-12-26): the main one wide on top, the rest in two
 * columns, newest first; Stop and the pages under them. */
function Sidebar() {
  const threads = useStore((s) => s.threads);
  const activeId = useStore((s) => s.activeId);
  const view = useStore((s) => s.view);
  const busy = useStore((s) => s.busy);
  const waiting = useStore((s) => s.waiting);
  const query = useStore((s) => s.query);
  const mac = useStore((s) => s.platform) === "darwin";
  const ready = useStore((s) => s.ready);
  const now = useNow();
  const q = query.trim().toLowerCase();
  const own = threads.filter(isOwnAgent);
  const main = own.find((t) => t.main); // the one ⌥⌘ talks to
  const rest = own.filter((t) => t !== main);
  // A search looks through every chat, those filed under an agent or a schedule too.
  const found = q ? threads.filter((t) => (t.title + " " + t.preview).toLowerCase().includes(q)) : null;
  const stateOf = (t: Thread, overall = true) => shownState(t, !!busy[t.id], (waiting[t.id] ?? 0) > 0, overall);
  const runsNeedYou = threads.some((t) => t.schedule != null && stateOf(t) !== "idle" && stateOf(t) !== "working");
  const isOpen = (t: Thread) => view === "chat" && t.id === activeId;
  // What it handed to its bots shows under it while that's open, still going or news.
  const kidsOf = (t: Thread) => threads.filter((c) => c.parent === t.id && (c.id === activeId || t.id === activeId || stateOf(c, false) !== "idle"));
  const card = (t: Thread, { wide = false, overall = true } = {}) => {
    const kids = overall ? kidsOf(t) : [];
    const Card = wide ? MainCard : AgentCard;
    return (
      <div key={t.id} className="min-w-0">
        <Card t={t} now={now} active={isOpen(t)} state={stateOf(t, overall)} />
        {kids.length > 0 && (
          <div role="group" aria-label={`Asked by ${t.title}`} className={wide ? "ml-[29px] border-l border-line pl-2" : "mt-0.5"}>
            {kids.map((c) => (
              <FiledRow key={c.id} t={c} now={now} narrow={!wide} active={isOpen(c)} state={stateOf(c, false)} />
            ))}
          </div>
        )}
      </div>
    );
  };
  const page = (id: "activity" | "fixes" | "schedules" | "permissions" | "settings", label: string, icon: React.ReactNode, note?: string) => (
    <SideButton icon={icon} label={label} note={note} active={view === id} onClick={() => set({ view: id })} />
  );
  const logo = <Logo className="h-[19px] w-[33px] shrink-0 text-ink" />;
  return (
    <aside className="dm-sidebar flex w-[268px] shrink-0 flex-col border-r border-line bg-white">
      {/* A Mac's window buttons have the left of this row (electron/main.mjs), so the logo starts the next. */}
      <div className="drag flex h-[52px] shrink-0 items-center pt-1 pr-2 pl-[18px]">
        {!mac && logo}
        <button
          onClick={() => set({ view: "new", activeId: null })}
          title="New agent"
          aria-label="New agent"
          className="ml-auto grid size-8 place-items-center rounded-lg text-ink/70 hover:bg-black/5 hover:text-ink"
        >
          <SquarePen size={16} />
        </button>
      </div>
      <div className={`flex items-center gap-2.5 pr-2 pb-2 ${mac ? "pl-[18px]" : "pl-2"}`}>
        {mac && logo}
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl bg-black/[.045] px-2.5 text-muted focus-within:bg-white focus-within:outline-1 focus-within:-outline-offset-1 focus-within:outline-ink/50">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => set({ query: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && query && set({ query: "" })}
            aria-label="Search agents"
            placeholder="Search agents"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none"
          />
        </label>
      </div>
      <nav aria-label="Agents" className="flex-1 overflow-y-auto px-2 pb-3">
        {!found && main && card(main, { wide: true })}
        <div className={`grid grid-cols-2 gap-2 ${!found && main ? "mt-2" : ""}`}>{found ? found.map((t) => card(t, { overall: false })) : rest.map((t) => card(t))}</div>
        {/* Not before the agents are read: no "No agents yet." flash on start. */}
        {ready && !own.length && !found && <p className="px-2.5 pt-6 text-center text-[13px] text-muted">No agents yet.</p>}
        {found && !found.length && (
          <p role="status" className="px-2.5 pt-6 text-center text-[13px] text-muted">
            No agents match “{query.trim()}”.
          </p>
        )}
      </nav>
      <div className="border-t border-line p-2">
        <StopAll count={Object.values(busy).filter(Boolean).length} />
        <nav aria-label="Pages" className="grid grid-cols-2 gap-x-2 gap-y-0.5">
          {page("activity", "Activity", <History size={16} />)}
          {page("fixes", "Fixes", <Wrench size={16} />)}
          {page("schedules", "Schedules", <CalendarClock size={16} />, runsNeedYou ? "a run has news" : undefined)}
          {page("permissions", "Permissions", <ShieldCheck size={16} />)}
          {page("settings", "Settings", <Settings size={16} />)}
        </nav>
      </div>
    </aside>
  );
}

/** While any agent is working: how many, and one button that stops them all. */
function StopAll({ count }: { count: number }) {
  if (!count) return null;
  return (
    <div className="mb-2 flex h-9 items-center gap-2 rounded-xl bg-black/[.045] pr-1 pl-2.5 text-[13px]">
      <span className="grid w-4 place-items-center">
        <span className={`size-2 rounded-full ${DOT_LOOK.busy}`} />
      </span>
      <span className="text-ink">{count === 1 ? "1 agent working" : `${count} agents working`}</span>
      <button
        onClick={() => call("agents.stopAll").catch((e) => toast(errorText(e)))}
        className="ml-auto flex h-7 items-center gap-1.5 rounded-lg px-2 font-medium text-ink hover:bg-black/5"
      >
        <Square size={10} fill="currentColor" />
        {count === 1 ? "Stop" : "Stop all"}
      </button>
    </div>
  );
}

/** `note`: something there wants a look (a dot, and said to a screen reader). */
function SideButton({ icon, label, note, active, onClick }: { icon: React.ReactNode; label: string; note?: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-current={active ? "page" : undefined} className={`flex h-8 w-full items-center gap-2 rounded-xl px-2.5 text-[13px] font-medium ${active ? PICKED : "text-ink/70 hover:bg-black/[.04] hover:text-ink"}`}>
      {icon}
      {label}
      {note && (
        <span className="ml-auto size-[7px] rounded-full bg-ink">
          <span className="sr-only">: {note}</span>
        </span>
      )}
    </button>
  );
}

const DOT: Partial<Record<AgentState, Dot>> = { "needs-you": "waiting", working: "busy", failed: "failed", done: "done" };
// What you've picked is on the sidebar's own background, so an outline marks it (the keyboard's focus ring takes its place).
const PICKED = "bg-white text-ink not-focus-visible:outline-1 not-focus-visible:-outline-offset-1 not-focus-visible:outline-ink/50";
const cardLook = (active: boolean) => `w-full rounded-xl p-2.5 text-left ${active ? PICKED : "bg-black/[.045] hover:bg-black/[.07]"}`;
const open = (t: Thread) => openThread(t.id).catch((e) => toast(errorText(e)));
type CardProps = { t: Thread; now: number; active: boolean; state: AgentState };

/** What it's doing, or what it last said. Done: its last words, in bold (the dot says done). */
function Said({ t, state, className }: { t: Thread; state: AgentState; className: string }) {
  const news = state !== "idle" && state !== "working";
  return (
    <span className={`block truncate ${className} ${news ? "font-medium text-ink" : "text-muted"}`}>
      {state === "done" ? plainPreview(t.preview) || STATE_TEXT.done : STATE_TEXT[state] || plainPreview(t.preview) || agentName(t.agent)}
    </span>
  );
}

/** How long ago, short; pointing at it says when. */
function Ago({ ms, now, className = "" }: { ms: number; now: number; className?: string }) {
  return (
    <span title={when(ms)} className={`shrink-0 text-[12px] text-muted ${className}`}>
      {ago(ms, now)}
    </span>
  );
}

/** The main agent's wide card, with the keys that ask it (⌥⌘; Ctrl+Win on Windows). */
function MainCard({ t, now, active, state }: CardProps) {
  const keys = useStore((s) => keysLabel(s.prefs));
  return (
    <button onClick={() => open(t)} aria-current={active ? "page" : undefined} className={`flex items-center gap-2.5 ${cardLook(active)}`}>
      <MascotAvatar id={t.id} fur={furOf(t)} state={state} main size={40} dot={DOT[state]} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className="truncate text-[14.5px] font-semibold">{t.title}</span>
          <span title={keys ? `Main agent: ${keys} asks this one` : undefined} className="shrink-0 text-[12px] leading-none tracking-wider text-muted">
            {keys && <span aria-hidden>{keys}</span>}
            <span className="sr-only">, main agent</span>
          </span>
          <Ago ms={t.updatedAt} now={now} className="ml-auto" />
        </span>
        <Said t={t} state={state} className="text-[12.5px]" />
      </span>
    </button>
  );
}

/** An agent's card: its Hope with what it's doing, its name on up to two lines, then its state or last
 * words. The time is drawn in the corner but comes last, so the name is what's read out first. */
function AgentCard({ t, now, active, state }: CardProps) {
  return (
    <button onClick={() => open(t)} aria-current={active ? "page" : undefined} className={`relative flex flex-col ${cardLook(active)}`}>
      <MascotAvatar id={t.id} fur={furOf(t)} state={state} main={t.main} size={36} dot={DOT[state]} />
      <span className="mt-2 line-clamp-2 h-[34px] w-full break-words text-[13px] leading-[17px] font-semibold">{t.title}</span>
      <Said t={t} state={state} className="mt-1 w-full text-[12px]" />
      <Ago ms={t.updatedAt} now={now} className="absolute top-2.5 right-2.5 leading-none" />
    </button>
  );
}

/** A chat filed under an agent (what it asked one of your bots): its name and what it's doing.
 * `narrow`, under a card in a column: the dot alone, its words for a screen reader and on pointing. */
function FiledRow({ t, now, narrow, active, state }: { t: Thread; now: number; narrow: boolean; active: boolean; state: AgentState }) {
  const text = STATE_TEXT[state];
  return (
    <button onClick={() => open(t)} aria-current={active ? "page" : undefined} className={`flex h-8 w-full items-center rounded-xl text-left text-[13px] ${narrow ? "gap-1.5 px-1.5" : "gap-2 px-2"} ${active ? PICKED : "hover:bg-black/[.04]"}`}>
      <MascotAvatar id={t.agent} fur={furOf(t)} state={state} size={20} />
      <span className="truncate font-medium">{agentName(t.agent)}</span>
      {text ? (
        <span title={narrow ? text : undefined} className={`ml-auto flex shrink-0 items-center gap-1.5 text-[12px] ${state === "working" ? "text-muted" : "font-medium text-ink"}`}>
          <span className={`size-[7px] rounded-full ${DOT_LOOK[DOT[state]!]}`} />
          <span className={narrow ? "sr-only" : undefined}>{text}</span>
        </span>
      ) : (
        <Ago ms={t.updatedAt} now={now} className="ml-auto" />
      )}
    </button>
  );
}
