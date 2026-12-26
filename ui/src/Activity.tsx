import { useEffect, useState } from "react";
import { decided, place, what } from "./activity-words";
import { call, errorText, openThread, useStore, type LedgerRow } from "./store";
import { LoadProblem } from "./parts";
import { when } from "./format";
import { PageShell } from "./ui";

export function Activity() {
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  const [failed, setFailed] = useState("");
  const load = () =>
    call<LedgerRow[]>("ledger.list").then(
      (r) => (setRows(r), setFailed("")),
      (e) => setFailed(errorText(e)),
    );
  const threads = useStore((s) => s.threads);
  // Steps come in while the page is open: read again soon after each one, once for a burst.
  useEffect(() => {
    load();
    let soon: number | undefined;
    const off = window.hope.onEvent((m) => {
      if (soon || !/^(message|thread|approval|turn|bots|schedule|connectors)\b/.test(m.event ?? "")) return;
      soon = window.setTimeout(() => ((soon = undefined), load()), 400);
    });
    return () => {
      off();
      window.clearTimeout(soon);
    };
  }, []);
  const tone = (d: string) =>
    /^(declined|blocked|stopped|not done|no answer)/.test(d) ? "bg-ink text-white" : d.startsWith("approved") || d.startsWith("allowed") ? "bg-ink/10 text-ink" : "bg-black/[.05] text-ink/70";
  return (
    <PageShell title="Activity" wide intro="Everything agents did or tried, newest first.">
      <div className="mt-6 divide-y divide-line rounded-2xl border border-line">
        {!rows && failed && <LoadProblem what="the activity" why={failed} retry={load} />}
        {rows?.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-muted">Nothing yet.</p>}
        {rows?.map((r) => {
          const chat = r.threadId ? threads.find((t) => t.id === r.threadId) : undefined;
          return (
            <div key={r.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-16 shrink-0 text-[12px] text-muted">{when(r.at)}</span>
              <span className="w-28 shrink-0 truncate text-[13px] font-medium" title={r.action}>
                {what(r.action)}
              </span>
              <div className="min-w-0 flex-1">
                <code className="block truncate font-mono text-[12px] text-ink/70 select-text" title={r.target}>
                  {place(r.target, r.action)}
                </code>
                {chat && (
                  <button onClick={() => openThread(chat.id)} title="Open this chat" className="block max-w-full truncate text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">
                    {chat.title}
                  </button>
                )}
              </div>
              <span title={r.decision} className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${tone(r.decision)}`}>
                {decided(r.decision)}
              </span>
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}
