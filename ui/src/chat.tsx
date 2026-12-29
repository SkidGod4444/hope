import { composerButton } from "./composer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, FolderOpen, FolderPlus, RotateCcw, Square, Star, Trash2, Undo2 } from "lucide-react";
import { keysLabel } from "./keys";
import { agentName, call, errorText, get, isOwnAgent, loadAgents, openThread, send, set, startChat, startFresh, toast, useStore, type Message, type Thread } from "./store";
import { when } from "./format";
import { ApprovalCard, MascotAvatar, AssistantBubble, Confirm, Mascot, TeachFix, ThinkingBubble, UserBubble, failureOf } from "./parts";
import { useStickToBottom } from "./stick";
import { furOf, jobOf, JOBS, otherJob, type Job } from "./jobs";
import { isSendKey } from "./ui";
import { HOPE_AI, currentAi } from "./ai";

function shortPath(p: string) {
  const m = p.match(/(?:^|[\\/])workspaces[\\/][0-9a-f]{32}$/);
  if (m) return "its own folder";
  return p.replace(/^\/Users\/[^/]+|^\/home\/[^/]+|^[A-Z]:\\Users\\[^\\]+/, "~");
}

type UndoResult = { restored: number; removed: number; skipped: { path: string; why: string }[] };

/** Puts back every file this chat's agent wrote (asks first; commands it ran aren't undone). */
function UndoChanges({ id, busy }: { id: string; busy: boolean }) {
  const [count, setCount] = useState(0);
  const [asking, setAsking] = useState(false);
  const refresh = () => call<unknown[]>("threads.changes", { id }).then((c) => setCount(c.length)).catch(() => setCount(0));
  useEffect(() => {
    setAsking(false);
    refresh();
  }, [id, busy]);
  if (!count) return null;
  const files = count === 1 ? "1 file change" : `${count} file changes`;
  async function undo() {
    setAsking(false);
    try {
      const r = await call<UndoResult>("threads.undo", { id });
      const done = [
        r.restored && `put back ${r.restored} file${r.restored > 1 ? "s" : ""}`,
        r.removed && `moved ${r.removed} new file${r.removed > 1 ? "s" : ""} to Hope's undo folder`,
      ].filter(Boolean);
      const left = r.skipped.map((s) => `${s.path.split(/[\\/]/).pop()}: ${s.why}`);
      toast(
        (done.length ? `Undone: ${done.join(", ")}.` : "Nothing to undo.") +
          (left.length ? ` Left alone: ${left.slice(0, 2).join("; ")}${left.length > 2 ? ` and ${left.length - 2} more` : ""}.` : ""),
      );
    } catch (e) {
      toast(errorText(e));
    }
    refresh();
  }
  return (
    <div className="relative">
      <button
        title={`Undo this chat's ${files}`}
        aria-label={`Undo this chat's ${files}`}
        aria-expanded={asking}
        disabled={busy}
        onClick={() => setAsking((a) => !a)}
        className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:bg-black/5 hover:text-ink disabled:opacity-40"
      >
        <Undo2 size={16} />
        {count}
      </button>
      {asking && (
        <Confirm title={`Undo this chat's ${files}?`} confirm="Undo" onConfirm={undo} onClose={() => setAsking(false)}>
          Each file goes back to how it was; files the agent created move to Hope's undo folder, so nothing is lost. A
          file you changed since is left alone. Commands it ran aren't undone.
        </Confirm>
      )}
    </div>
  );
}

/** Deletes the agent, after asking: there's no undo for it. */
function DeleteChat({ id, title, main }: { id: string; title: string; main?: boolean }) {
  const [asking, setAsking] = useState(false);
  const filed = useStore((s) => s.threads.filter((t) => t.parent === id).length);
  useEffect(() => setAsking(false), [id]);
  async function remove() {
    setAsking(false);
    try {
      await call("threads.delete", { id });
    } catch (e) {
      toast(errorText(e));
    }
  }
  return (
    <div className="relative">
      <button
        title="Delete agent"
        aria-label="Delete agent"
        aria-expanded={asking}
        onClick={() => setAsking((a) => !a)}
        className="grid size-8 place-items-center rounded-lg text-muted hover:bg-black/5 hover:text-ink"
      >
        <Trash2 size={17} />
      </button>
      {asking && (
        <Confirm title="Delete this agent?" confirm="Delete" onConfirm={remove} onClose={() => setAsking(false)}>
          Removes “{title}” and its conversation{filed ? ` and ${filed === 1 ? "1 bot chat" : `${filed} bot chats`}` : ""}. Files it changed are kept.
          {main && ` ${keysLabel(get().prefs) || "The bar"} will start a new main agent.`}
        </Confirm>
      )}
    </div>
  );
}

/** The agent's name; click it to rename it. */
function AgentName({ t }: { t: Thread }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(t.title);
  useEffect(() => setEditing(false), [t.id]);
  async function save() {
    setEditing(false);
    if (!name.trim() || name.trim() === t.title) return;
    await call("threads.rename", { id: t.id, title: name }).catch((e) => toast(errorText(e)));
  }
  if (editing)
    return (
      <input
        autoFocus
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") (setName(t.title), setEditing(false));
        }}
        aria-label="Agent name"
        className="no-drag w-[min(320px,100%)] rounded-md bg-black/[.045] px-1.5 text-[15px] font-semibold leading-tight outline-none select-text"
      />
    );
  return (
    <button
      onClick={() => (setName(t.title), setEditing(true))}
      title="Rename"
      className="no-drag block max-w-full truncate rounded-md text-left text-[15px] font-semibold leading-tight hover:bg-black/[.045]"
    >
      {t.title}
    </button>
  );
}

/** For a chat Hope started on its own: what it's filed under. */
function Filed({ t }: { t: Thread }) {
  const parent = useStore((s) => (t.parent ? s.threads.find((x) => x.id === t.parent) : undefined));
  if (parent)
    return (
      <>
        Asked by{" "}
        <button onClick={() => openThread(parent.id)} className="no-drag underline-offset-2 hover:text-ink hover:underline">
          {parent.title}
        </button>
        {" · "}
      </>
    );
  if (t.schedule != null) return <>A scheduled run · </>;
  return null;
}

/** The agent's next message begins a new conversation; what was said stays above a line. */
function FreshButton({ id, busy }: { id: string; busy: boolean }) {
  return (
    <button
      title={busy ? "Start fresh (stop the agent first)" : "Start fresh: begin a new conversation"}
      aria-label="Start fresh"
      disabled={busy}
      onClick={() => startFresh(id)}
      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-black/5 hover:text-ink disabled:opacity-40"
    >
      <RotateCcw size={17} />
    </button>
  );
}

/** Makes this the agent ⌥⌘ talks to. */
function MakeMain({ id }: { id: string }) {
  const keys = useStore((s) => keysLabel(s.prefs));
  return (
    <button
      title={`Make this the main agent${keys ? ` (${keys})` : ""}. Its approvals then apply one step at a time.`}
      aria-label="Make this the main agent"
      onClick={() => call("threads.main", { id }).catch((e) => toast(errorText(e)))}
      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-black/5 hover:text-ink"
    >
      <Star size={17} />
    </button>
  );
}

/** Which helper the chat belongs to, and its menu: move it to the other one, or (once moved) let Hope
 * pick again. Hope picks from what the chat does (core/src/job.rs); your move wins until you hand it back. */
export function JobMenu({ id, job, moved }: { id: string; job: Job; moved: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => setOpen(false), [id]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", esc));
  }, [open]);
  const move = (to: Job | null) => {
    setOpen(false);
    call("threads.job", { id, job: to }).catch((e) => toast(errorText(e)));
  };
  const other = otherJob(job);
  const item = "block w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-black/5";
  return (
    <span ref={box} className="no-drag relative mr-1.5 shrink-0">
      <button
        aria-haspopup="menu"
        aria-expanded={open}
        title={`${JOBS[job].about}. ${moved ? "You moved it here." : "Chosen automatically."}`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-0.5 rounded-md bg-black/[.06] py-px pr-1 pl-1.5 text-[11.5px] font-medium text-ink/75 hover:bg-black/10 hover:text-ink"
      >
        {JOBS[job].label}
        <ChevronDown size={12} aria-hidden />
      </button>
      {open && (
        <span role="menu" aria-label="Move this chat" className="absolute top-full left-0 z-20 mt-1 block w-max min-w-[168px] rounded-xl border border-line bg-white p-1 shadow-[0_8px_24px_rgba(0,0,0,.14)]">
          <button role="menuitem" className={item} onClick={() => move(other)}>
            Move to {JOBS[other].label}
          </button>
          {moved && (
            <button role="menuitem" className={item} onClick={() => move(null)}>
              Choose automatically
            </button>
          )}
        </span>
      )}
    </span>
  );
}

function FreshNote({ m }: { m: Message }) {
  return (
    <div role="separator" aria-label={m.text} className="my-2 flex items-center gap-3 text-[12px] text-muted">
      <span className="h-px flex-1 bg-line" />
      {m.text} · {when(m.createdAt)}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function ThreadView() {
  const id = useStore((s) => s.activeId);
  const thread = useStore((s) => s.threads.find((t) => t.id === s.activeId));
  const msgs = useStore((s) => (s.activeId ? s.messages[s.activeId] : undefined));
  const busy = useStore((s) => (s.activeId ? !!s.busy[s.activeId] : false));
  const waiting = useStore((s) => (s.activeId ? (s.waiting[s.activeId] ?? 0) > 0 : false));
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useStickToBottom(scroller, [id, !!thread]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, busy]);
  useEffect(() => {
    stick.current = true;
  }, [id]);

  if (!thread || !id) return <NewChat />;
  const last = msgs?.[msgs.length - 1];
  const showTyping = busy && !waiting && !(last?.role === "assistant" && last.meta.status === "streaming");
  return (
    <>
      <header className="dm-top drag flex h-[56px] shrink-0 items-center gap-3 border-b border-line px-5">
        <MascotAvatar id={thread.id} fur={furOf(thread)} main={thread.main} size={30} />
        <div className="min-w-0">
          <AgentName t={thread} />
          {/* (the job's menu sits outside the line that cuts long text short, or it would be cut too) */}
          <div className="flex min-w-0 items-center text-[12px] text-muted">
            {isOwnAgent(thread) && !thread.main && <JobMenu id={id} job={jobOf(thread)} moved={!!thread.jobMoved} />}
            <span className="truncate">
              <Filed t={thread} />
              {agentName(thread.agent)} · <span title={`Works in ${thread.cwd}`}>{shortPath(thread.cwd)}</span>
            </span>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <UndoChanges id={id} busy={busy} />
          {isOwnAgent(thread) && !thread.main && <MakeMain id={id} />}
          {isOwnAgent(thread) && <FreshButton id={id} busy={busy} />}
          <DeleteChat id={id} title={thread.title} main={thread.main} />
        </div>
      </header>
      {/* aria-busy while an answer streams: a screen reader reads it once it's whole, not each piece. */}
      <div ref={scroller} role="log" aria-label="Messages" aria-busy={busy} className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[780px] flex-col gap-3 px-6 py-6">
          {chatItems(msgs ?? [], busy).map((it) =>
            it.teach ? (
              <TeachFix key={`fix-${it.m.id}`} threadId={id} {...failureOf(it.m)} />
            ) : it.m.role === "user" ? (
              <UserBubble key={it.m.id} m={it.m} />
            ) : it.m.role === "assistant" ? (
              <AssistantBubble key={it.m.id} m={it.m} />
            ) : it.m.role === "note" ? (
              <FreshNote key={it.m.id} m={it.m} />
            ) : (
              <ApprovalCard key={it.m.id} m={it.m} agent={thread.agent} />
            ),
          )}
          {showTyping && (
            <ThinkingBubble />
          )}
        </div>
      </div>
      {/* key: a draft belongs to its chat; it doesn't follow you into another one. */}
      <Composer key={id} threadId={id} agent={thread.agent} busy={busy} />
    </>
  );
}

/** The chat as a person sees it (2026-11-17, "our user dont need to care what the agent is
 * calling"): what you said, the answers and the cards that need you. The agent's steps (tool calls)
 * aren't shown; Activity lists every one. A turn where a step failed still offers "Teach a fix",
 * after its answer, once the turn is over. */
function chatItems(msgs: Message[], busy: boolean): { m: Message; teach?: true }[] {
  const out: { m: Message; teach?: true }[] = [];
  let failed: Message | null = null;
  for (const m of msgs) {
    if (m.role === "tool") {
      if (m.meta.status === "failed") failed ??= m;
      continue;
    }
    if (m.role === "user" && failed) {
      out.push({ m: failed, teach: true });
      failed = null;
    }
    out.push({ m });
  }
  if (failed && !busy) out.push({ m: failed, teach: true });
  return out;
}

function useAutosize(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
  }, [value]);
  return ref;
}

/** What's typed and not sent yet, per chat: it stays with its chat when you open another one and is
 * there again when you come back (until the app quits). */
const drafts = new Map<string, string>();

function Composer({ threadId, agent, busy }: { threadId: string; agent: string; busy: boolean }) {
  const [text, setTextState] = useState(() => drafts.get(threadId) ?? "");
  const setText = (t: string) => {
    setTextState(t);
    if (t) drafts.set(threadId, t);
    else drafts.delete(threadId);
  };
  const ref = useAutosize(text);
  useEffect(() => ref.current?.focus(), [threadId]);
  // A card waiting: a typed "yes" or "no" answers it (composer.ts).
  const cardsWaiting = useStore((s) => s.waiting[threadId] ?? 0);
  const button = composerButton(busy, cardsWaiting, text);
  const go = () => {
    if (!text.trim() || button === "stop") return;
    send(threadId, text);
    setText("");
  };
  return (
    <div className="shrink-0 px-6 pt-1 pb-4">
      <div className="mx-auto max-w-[780px]">
        <div className="flex items-end gap-2 rounded-[26px] border border-line bg-white p-2 shadow-[0_1px_4px_rgba(0,0,0,.05)] focus-within:border-muted/50">
          <textarea
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (isSendKey(e)) {
                e.preventDefault();
                go();
              }
            }}
            aria-label={`Message ${agentName(agent)}`}
            placeholder={`Message ${agentName(agent)}`}
            className="max-h-[200px] min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-[1.45] outline-none select-text"
          />
          {button === "stop" ? (
            <button onClick={() => call("threads.cancel", { id: threadId }).catch((e) => toast(errorText(e)))} title="Stop" aria-label="Stop" className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white hover:bg-black">
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button onClick={go} disabled={!text.trim()} title="Send" aria-label="Send" className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white hover:bg-black disabled:bg-muted/40">
              <ArrowUp size={19} strokeWidth={2.4} />
            </button>
          )}
        </div>
        <p className="mt-2 text-center text-[11.5px] text-muted">Approval rules are in Permissions.</p>
      </div>
    </div>
  );
}

const SUGGESTIONS = [
  "What's taking the most space in my Downloads folder?",
  "List the apps I installed this month",
  "Make a notes.md here with today's date as the title",
  "Which programs are using the most memory right now?",
];

export function NewChat() {
  const agents = useStore((s) => s.agents);
  const problem = useStore((s) => s.agentsProblem);
  const pref = useStore((s) => s.prefs.agent);
  const [folder, setFolder] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [starting, setStarting] = useState(false);
  const ref = useAutosize(text);
  // The AI from Settings › AI, the only place to pick one. Hope's own, ready: nothing to say about it.
  const picked = currentAi(agents, pref);
  const row = agents?.find((a) => a.id === picked);
  const quiet = picked === HOPE_AI && !!row?.installed;
  const why = row?.note ?? row?.problem ?? (row ? "" : problem) ?? "";
  const toSettings = (label: string) => (
    <button type="button" className="font-medium text-ink underline underline-offset-2" onClick={() => set({ view: "settings" })}>
      {label}
    </button>
  );

  const start = async () => {
    if (!picked || starting || !text.trim()) return;
    setStarting(true);
    try {
      await startChat(picked, folder, text);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setStarting(false);
    }
  };
  const works = (on: boolean) => `flex h-9 max-w-full items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium ${on ? "border-ink text-ink ring-1 ring-ink" : "border-line text-ink/75 hover:border-muted/50 hover:text-ink"}`;

  return (
    <>
      <div className="drag h-[56px] shrink-0" />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[680px] px-6 pt-4 pb-12">
          <Mascot size={52} />
          <h1 className="mt-5 font-pixel text-[34px] leading-[1.1]">New agent</h1>
          <p className="mt-1.5 text-[15px] text-muted">Tell it what to do and where it works. Approval rules are in Permissions.</p>

          <div className="mt-6 rounded-[24px] border border-line bg-white p-2 shadow-[0_1px_4px_rgba(0,0,0,.05)] focus-within:border-muted/50">
            <textarea
              ref={ref}
              rows={3}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (isSendKey(e)) {
                  e.preventDefault();
                  start();
                }
              }}
              aria-label="Tell it what to do"
              placeholder="Tell it what to do…"
              className="block max-h-[200px] w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-[1.45] outline-none select-text"
            />
            <div className="flex flex-wrap items-center gap-2 px-1 pb-0.5">
              <div role="group" aria-label="Works in" className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span className="pl-2 text-[12.5px] text-muted">Works in</span>
                <button type="button" onClick={() => setFolder(null)} aria-pressed={!folder} className={works(!folder)}>
                  <FolderPlus size={15} className="shrink-0" /> Its own folder
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const f = await window.hope.pickFolder();
                    if (f) setFolder(f);
                  }}
                  aria-pressed={!!folder}
                  title={folder ?? undefined}
                  className={works(!!folder)}
                >
                  <FolderOpen size={15} className="shrink-0" />
                  <span className="truncate">{folder ? shortPath(folder) : "Choose a folder…"}</span>
                </button>
              </div>
              <button onClick={start} disabled={!picked || starting || !text.trim()} className="ml-auto h-10 shrink-0 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-white hover:bg-black disabled:bg-muted/40">
                {starting ? "Starting…" : "Start agent"}
              </button>
            </div>
          </div>

          {/* Which AI, only when it isn't Hope's own, ready: Settings is where it's picked. */}
          {!agents ? (
            <p data-loading data-runs-on className="mt-3 px-3 text-[13px] text-muted">Getting ready…</p>
          ) : !picked ? (
            <p data-runs-on className="mt-3 px-3 text-[13px] text-ink">
              No AI is set up yet. {toSettings("Set one up in Settings")}
              {problem && (
                <>
                  {" "}
                  <button type="button" className="underline underline-offset-2" onClick={loadAgents}>
                    Check again
                  </button>
                </>
              )}
            </p>
          ) : quiet ? null : !row?.installed ? (
            // Not ready, or picked and no longer on this computer: why, when that's known.
            <p data-runs-on className="mt-3 px-3 text-[13px] text-ink">
              {agentName(picked)} isn't ready{why ? `: ${why.trim().replace(/[.!?]$/, "")}` : ""}. {toSettings("Open Settings")}{" "}
              <button type="button" className="underline underline-offset-2" onClick={loadAgents}>
                Check again
              </button>
            </p>
          ) : (
            <p data-runs-on className="mt-3 px-3 text-[13px] text-muted">
              Runs on {agentName(picked)}. {toSettings("Change it in Settings")}
            </p>
          )}

          <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Try</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => (setText(s), ref.current?.focus())} className="rounded-2xl border border-line bg-white px-4 py-3 text-left text-[14px] leading-snug text-ink/85 hover:border-muted/50 hover:bg-side">
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
