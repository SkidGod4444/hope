import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { call, errorText, openThread, toast, useStore, type Fix } from "./store";
import { DeleteButton, LoadProblem } from "./parts";
import { when } from "./format";
import { isSendKey, PageShell, Switch } from "./ui";

/** A fix's words, being changed: Return saves, Esc leaves them as they were. */
function EditFix({ fix, save, close }: { fix: Fix; save: (text: string) => Promise<boolean>; close: () => void }) {
  const [text, setText] = useState(fix.fix);
  const [saving, setSaving] = useState(false);
  async function go() {
    if (!text.trim() || saving) return;
    setSaving(true);
    if (text.trim() === fix.fix || (await save(text))) return close();
    setSaving(false);
  }
  return (
    <div>
      <textarea
        autoFocus
        rows={2}
        value={text}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (isSendKey(e)) {
            e.preventDefault();
            go();
          } else if (e.key === "Escape") close();
        }}
        aria-label="Change this fix"
        className="block w-full resize-none rounded-xl border border-line bg-white px-3 py-2 text-[14px] leading-snug outline-none focus:border-muted/60 select-text"
      />
      <div className="mt-2 flex justify-end gap-2">
        <button onClick={close} className="h-8 rounded-full px-3 text-[13px] text-muted hover:text-ink">
          Cancel
        </button>
        <button disabled={!text.trim() || saving} onClick={go} className="h-8 rounded-full bg-ink px-4 text-[13px] font-medium text-white hover:bg-black disabled:opacity-40">
          Save
        </button>
      </div>
    </div>
  );
}

/** Every failure with the user's fix for it. Switched-on fixes are notes agents read. */
export function Fixes() {
  const [rows, setRows] = useState<Fix[] | null>(null);
  const [text, setText] = useState("");
  const threads = useStore((s) => s.threads);
  const [failed, setFailed] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const load = () =>
    call<Fix[]>("fixes.list").then(
      (r) => (setRows(r), setFailed("")),
      (e) => setFailed(errorText(e)),
    );
  useEffect(() => {
    load();
  }, []);
  // True when it worked; a refusal is a toast and leaves what you typed.
  const act = (p: Promise<unknown>) =>
    p.then(
      () => (load(), true),
      (e) => (toast(errorText(e)), false),
    );
  async function add() {
    if (!text.trim() || adding) return;
    setAdding(true);
    if (await act(call("fixes.add", { fix: text }))) setText("");
    setAdding(false);
  }
  return (
    <PageShell
      title="Fixes"
      wide
      intro={
        <>
          When an agent gets something wrong, press "Teach a fix" under its answer. Every new chat reads the fixes that are on. Fixes don't change
          permissions.
        </>
      }
    >
      <div className="mt-6 flex items-end gap-2 rounded-2xl border border-line p-2 pl-4">
        <textarea
          rows={1}
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (isSendKey(e)) {
              e.preventDefault();
              add();
            }
          }}
          aria-label="Add a fix of your own"
          placeholder="Add a fix of your own, e.g. Use bun, never npm"
          className="min-h-9 flex-1 resize-none bg-transparent py-2 text-[14px] outline-none placeholder:text-muted select-text"
        />
        <button disabled={!text.trim() || adding} onClick={add} className="h-9 rounded-full bg-ink px-4 text-[13.5px] font-medium text-white hover:bg-black disabled:opacity-40">
          Add
        </button>
      </div>
      <div className="mt-4 divide-y divide-line rounded-2xl border border-line">
        {!rows && failed && <LoadProblem what="your fixes" why={failed} retry={load} />}
        {rows?.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-muted">No fixes yet.</p>}
        {rows?.map((f) => {
          const chat = f.threadId ? threads.find((t) => t.id === f.threadId) : undefined;
          if (editing === f.id)
            return (
              <div key={f.id} data-fix={f.enabled ? "on" : "off"} className="px-4 py-3">
                <EditFix fix={f} save={(text) => act(call("fixes.edit", { id: f.id, fix: text }))} close={() => setEditing(null)} />
              </div>
            );
          return (
            <div key={f.id} data-fix={f.enabled ? "on" : "off"} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className={`text-[14.5px] font-medium select-text ${f.enabled ? "text-ink" : "text-muted"}`}>{f.fix}</p>
                <p className="mt-0.5 truncate text-[12.5px] text-muted select-text" title={[f.failure, f.detail].filter(Boolean).join("\n")}>
                  {f.failure}
                  {f.detail && <span className="font-mono text-[11.5px]"> · {f.detail}</span>}
                </p>
                <p className="mt-1 text-[12px] tabular-nums text-muted">
                  {when(f.createdAt)}
                  {chat && (
                    <>
                      {" · "}
                      <button onClick={() => openThread(chat.id)} className="underline-offset-2 hover:text-ink hover:underline">
                        {chat.title}
                      </button>
                    </>
                  )}
                </p>
              </div>
              <Switch
                on={f.enabled}
                label="Agents read this fix"
                title={f.enabled ? "On: agents read it" : "Off: agents don't see it"}
                onClick={() => act(call("fixes.set", { id: f.id, enabled: !f.enabled }))}
              />
              <button
                title="Edit this fix"
                aria-label="Edit this fix"
                onClick={() => setEditing(f.id)}
                className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/5 hover:text-ink"
              >
                <Pencil size={14} />
              </button>
              <DeleteButton
                what="fix"
                body="Agents stop reading it. To keep it, switch it off instead."
                onDelete={() => act(call("fixes.delete", { id: f.id }))}
              />
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}
