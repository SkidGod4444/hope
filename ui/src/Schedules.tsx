import { useEffect, useState } from "react";
import { FolderOpen, Pencil, Play } from "lucide-react";
import { agentName, call, errorText, openThread, shownState, STATE_TEXT, toast, useStore, type Schedule } from "./store";
import { DeleteButton, LoadProblem } from "./parts";
import { when } from "./format";
import { PageShell, Switch } from "./ui";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const clock = (at: number) => new Date(2000, 0, 1, Math.floor(at / 60), at % 60).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function repeatText(s: Pick<Schedule, "every" | "at" | "weekday">) {
  if (s.every === "hourly") return `Every hour at :${String(s.at % 60).padStart(2, "0")}`;
  if (s.every === "weekly") return `Every ${DAYS[s.weekday]} at ${clock(s.at)}`;
  return `${s.every === "weekdays" ? "Weekdays" : "Every day"} at ${clock(s.at)}`;
}
const folderName = (p?: string) => (p ? p.split(/[\\/]/).filter(Boolean).pop() : "its own folder");

type What = Pick<Schedule, "prompt" | "every" | "at" | "weekday" | "cwd">;

/** What to do, when and where: for a new schedule (it empties once added), or one being changed. Which
 * AI runs it is Settings' choice (the core asks at each run). */
function ScheduleForm({ was, save, done, close }: { was?: Schedule; save: (what: What) => Promise<boolean>; done: string; close?: () => void }) {
  const [prompt, setPrompt] = useState(was?.prompt ?? "");
  const [every, setEvery] = useState<Schedule["every"]>(was?.every ?? "weekdays");
  const [time, setTime] = useState(was ? `${String(Math.floor(was.at / 60)).padStart(2, "0")}:${String(was.at % 60).padStart(2, "0")}` : "09:00");
  const [weekday, setWeekday] = useState(was?.weekday ?? 1);
  const [cwd, setCwd] = useState<string | undefined>(was?.cwd);
  const [saving, setSaving] = useState(false);
  const [h, m] = time.split(":").map(Number);
  const at = every === "hourly" ? m || 0 : (h || 0) * 60 + (m || 0);
  async function go() {
    if (!prompt.trim() || saving) return;
    setSaving(true);
    const ok = await save({ prompt, every, at, weekday, cwd });
    setSaving(false);
    if (!ok) return;
    if (close) close();
    else setPrompt("");
  }
  // No outline-none: the keyboard's outline (styles.css :focus-visible) shows on these pickers.
  const field = "h-9 rounded-full border border-line bg-white px-3 text-[13.5px] hover:border-muted/50";
  return (
    <>
      <textarea
        rows={2}
        value={prompt}
        maxLength={4000}
        onChange={(e) => setPrompt(e.target.value)}
        aria-label="What should the agent do?"
        placeholder="What should the agent do? e.g. List what changed in ~/notes since yesterday"
        className="w-full resize-none bg-transparent px-1 py-1 text-[14.5px] outline-none placeholder:text-muted select-text"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select aria-label="How often" value={every} onChange={(e) => setEvery(e.target.value as Schedule["every"])} className={`${field} w-34`}>
          <option value="daily">Every day</option>
          <option value="weekdays">Weekdays</option>
          <option value="weekly">Every week</option>
          <option value="hourly">Every hour</option>
        </select>
        {every === "weekly" && (
          <select aria-label="Day" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className={`${field} w-34`}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        )}
        {every === "hourly" ? (
          <select aria-label="Minute past the hour" value={String(m || 0)} onChange={(e) => setTime(`00:${e.target.value.padStart(2, "0")}`)} className={`${field} w-32`}>
            {[0, 15, 30, 45].map((x) => (
              <option key={x} value={x}>
                at :{String(x).padStart(2, "0")}
              </option>
            ))}
          </select>
        ) : (
          <input aria-label="Time" type="time" value={time} onChange={(e) => setTime(e.target.value || "09:00")} className={`${field} w-32`} />
        )}
        <button
          title={cwd ?? "Runs in a new folder each time"}
          onClick={async () => setCwd((await window.hope.pickFolder()) ?? undefined)}
          className={`${field} flex w-40 items-center gap-1.5`}
        >
          <FolderOpen size={14} className="shrink-0 text-muted" />
          <span className="truncate">{cwd ? folderName(cwd) : "Its own folder"}</span>
        </button>
        <div className="ml-auto flex items-center gap-2">
          {close && (
            <button onClick={close} className="h-9 rounded-full px-3 text-[13.5px] text-muted hover:text-ink">
              Cancel
            </button>
          )}
          <button disabled={!prompt.trim() || saving} onClick={go} className="h-9 rounded-full bg-ink px-4 text-[13.5px] font-medium text-white hover:bg-black disabled:opacity-40">
            {done}
          </button>
        </div>
      </div>
    </>
  );
}

/** Prompts that start a new chat at set times. Runs ask like any chat; nothing is approved for them. */
export function Schedules() {
  const [rows, setRows] = useState<Schedule[] | null>(null);
  const chats = useStore((s) => s.threads.length); // a run makes a chat: reload then
  // Each schedule's runs as the user sees them: the newest one's state shows on the schedule.
  const threads = useStore((s) => s.threads);
  const runs = threads.filter((t) => t.schedule != null); // (filtered here: a new list from the store's pick re-renders forever)
  const busy = useStore((s) => s.busy);
  const waiting = useStore((s) => s.waiting);
  // The run that most needs a look (an older one waiting for an OK too), else the newest.
  const lastRun = (id: number) => {
    const all = runs
      .filter((r) => r.schedule === id)
      .map((t) => ({ t, state: shownState(t, !!busy[t.id], (waiting[t.id] ?? 0) > 0, false) }))
      .sort((a, b) => b.t.createdAt - a.t.createdAt);
    return all.find((r) => r.state === "needs-you") ?? all.find((r) => r.state === "failed") ?? all.find((r) => r.state !== "idle") ?? all[0];
  };
  const [failed, setFailed] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const load = () =>
    call<Schedule[]>("schedules.list").then(
      (r) => (setRows(r), setFailed("")),
      (e) => setFailed(errorText(e)),
    );
  useEffect(() => {
    load();
  }, [chats]);
  // True when it worked; a refusal is a toast and leaves what you typed.
  const act = (p: Promise<unknown>) =>
    p.then(
      () => (load(), true),
      (e) => (toast(errorText(e)), false),
    );
  return (
    <PageShell
      title="Schedules"
      wide
      intro={
        <>
          Each run starts a new chat and asks before every command and file change. A run is skipped while an earlier request is still waiting. Hope must
          be open.
        </>
      }
    >
      <div className="mt-6 rounded-2xl border border-line p-3">
        <ScheduleForm save={(what) => act(call("schedules.add", what))} done="Add schedule" />
      </div>
      <div className="mt-4 divide-y divide-line rounded-2xl border border-line">
        {!rows && failed && <LoadProblem what="your schedules" why={failed} retry={load} />}
        {rows?.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-muted">No schedules yet.</p>}
        {rows?.map((s) =>
          editing === s.id ? (
            <div key={s.id} data-schedule={s.enabled ? "on" : "off"} className="p-3">
              <ScheduleForm was={s} save={(what) => act(call("schedules.edit", { id: s.id, ...what }))} done="Save" close={() => setEditing(null)} />
            </div>
          ) : (
          <div key={s.id} data-schedule={s.enabled ? "on" : "off"} className="flex items-start gap-3 px-4 py-3">
            {/* Off: its title turns grey (readable, not faded); its buttons stay as they are. */}
            <div className="min-w-0 flex-1">
              <p className={`truncate text-[14.5px] font-medium select-text ${s.enabled ? "text-ink" : "text-muted"}`} title={s.prompt}>
                {s.title}
              </p>
              <p className="mt-0.5 truncate text-[12.5px] text-muted" title={s.cwd}>
                {[repeatText(s), s.agent && agentName(s.agent), folderName(s.cwd)].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-1 text-[12px] tabular-nums text-muted">
                {s.enabled ? `Next: ${new Date(s.nextRun).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : "Off"}
                {s.lastRun && s.lastThread && (
                  <>
                    {" · "}
                    <button onClick={() => openThread(s.lastThread!)} className="underline-offset-2 hover:text-ink hover:underline">
                      last run {when(s.lastRun)}
                    </button>
                  </>
                )}
                {(() => {
                  const r = lastRun(s.id);
                  return r && STATE_TEXT[r.state] ? (
                    <>
                      {" · "}
                      <button onClick={() => openThread(r.t.id)} className="font-medium text-ink underline-offset-2 hover:underline">
                        {STATE_TEXT[r.state]}
                      </button>
                    </>
                  ) : null;
                })()}
              </p>
            </div>
            <button
              title="Run it now"
              onClick={() => act(call<{ threadId: string }>("schedules.run", { id: s.id }).then((r) => openThread(r.threadId)))}
              className="flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-muted hover:bg-black/5 hover:text-ink"
            >
              <Play size={12} fill="currentColor" /> Run now
            </button>
            <Switch
              on={s.enabled}
              label={`Run “${s.title}” on its schedule`}
              title={s.enabled ? "On" : "Off"}
              onClick={() => act(call("schedules.set", { id: s.id, enabled: !s.enabled }))}
            />
            <button
              title="Edit this schedule"
              aria-label={`Edit “${s.title}”`}
              onClick={() => setEditing(s.id)}
              className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/5 hover:text-ink"
            >
              <Pencil size={14} />
            </button>
            <DeleteButton
              what="schedule"
              body={`“${s.title}” won't run again. Past chats are kept.`}
              onDelete={() => act(call("schedules.delete", { id: s.id }))}
            />
          </div>
          ),
        )}
      </div>
    </PageShell>
  );
}
