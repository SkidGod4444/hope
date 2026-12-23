import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Square } from "lucide-react";
import "./pill.css";
import "./mascot/mascot.css";
import { Mascot, MascotAvatar } from "./parts";
import { pillOf, stepOf, type Pill as PillView } from "./pill-state";
import { useStore } from "./store";
import { Level } from "./ui";

/**
 * Hope at the top of the screen: one pill, top centre under the menu bar, while Hope is doing
 * something, and nothing when he isn't (electron/pill.mjs keeps the window, out of every picture of
 * the screen an agent takes). Blue Hope's face (the only colour), what he's doing ("Listening…", the
 * step he's on, "Needs your OK"), what your other agents have for you ("2 need you", "1 done"), and a
 * round Stop while he works or listens. A step that can't be undone counts down here first
 * ("Sending email in 3… Esc to stop"); after Esc twice or Stop it says "Stopped · Undo" for 5 s.
 *
 * It only reports and stops. A card is answered on the card (in the cloud by the pointer, or in its
 * chat): nothing here can answer one. It shows states and counts, never a chat's name or anyone's words. A
 * click opens the chat it's about, or the list of agents.
 */
const bridge = window.hope.pill;
/** After there's nothing to show, the pill fades for this long before its window goes. */
const LEAVE_MS = 160;
/** A gap between two states (your words written down, then the task starting) doesn't make it blink
 * off: it stays as it was this long first (the user, 2026-12-17: it mustn't vanish midway). */
const HOLD_MS = 1500;

export function Pill() {
  const ready = useStore((s) => s.ready);
  const threads = useStore((s) => s.threads);
  const busy = useStore((s) => s.busy);
  const waiting = useStore((s) => s.waiting);
  const countdowns = useStore((s) => s.countdowns);
  const stopped = useStore((s) => s.stopped);
  const voice = useStore((s) => s.voice.state);
  const level = useStore((s) => s.voice.level);
  const mainId = useMemo(() => threads.find((t) => t.main)?.id ?? null, [threads]);
  const turn = useStore((s) => (mainId ? s.messages[mainId] : undefined));
  const step = useMemo(() => stepOf(turn, window.hope.platform), [turn]);
  // The time is read each time something changes; `tick` is for when only the time does (a "done" going).
  const [tick, setTick] = useState(0);
  const now = useMemo(() => pillOf(threads, busy, waiting, voice, Date.now(), step, { countdowns, stopped }), [threads, busy, waiting, voice, step, countdowns, stopped, tick]);
  useEffect(() => {
    if (now.until === null) return;
    const t = window.setTimeout(() => setTick((n) => n + 1), Math.max(0, now.until - Date.now()) + 20);
    return () => window.clearTimeout(t);
  }, [now.until, tick]);

  // What's drawn: the pill as it is, or as it last was while it fades out.
  const [shown, setShown] = useState<PillView | null>(null);
  const live = ready && now.visible;
  const [holding, setHolding] = useState(false);
  const wasLive = useRef(false);
  useEffect(() => {
    if (live) {
      wasLive.current = true;
      return setHolding(false);
    }
    if (!wasLive.current) return;
    wasLive.current = false;
    setHolding(true);
    const t = window.setTimeout(() => setHolding(false), HOLD_MS);
    return () => window.clearTimeout(t);
  }, [live]);
  const visible = live || holding;
  useEffect(() => {
    if (live) return setShown(now);
    if (holding) return; // as it was
    const t = window.setTimeout(() => setShown(null), LEAVE_MS);
    return () => window.clearTimeout(t);
  }, [live, holding, now]);

  // The window is shown while there's a pill, and told how wide it's drawn (Linux looks for the
  // pointer over it by that).
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!shown) return bridge?.show(false, 0);
    const say = () => bridge?.show(true, el.current?.offsetWidth ?? 0);
    say();
    if (!el.current || typeof ResizeObserver !== "function") return;
    const seen = new ResizeObserver(say);
    seen.observe(el.current);
    return () => seen.disconnect();
  }, [!!shown]);

  if (!shown) return null;
  const p = shown;
  const news = [
    p.needYou > 0 && { kind: "need", text: `${p.needYou} ${p.needYou === 1 ? "needs" : "need"} you` },
    p.done > 0 && { kind: "done", text: `${p.done} done` },
    p.failed > 0 && { kind: "failed", text: `${p.failed} didn't finish` },
  ].filter(Boolean) as { kind: string; text: string }[];
  const what = p.open === null ? "Open your agents" : p.open === p.mainId ? "Open Hope's chat" : "Open that chat";
  return (
    <div className="dm-pill-stage">
      <div
        ref={el}
        className="dm-pill"
        data-leaving={!visible || undefined}
        data-state={p.face}
        onPointerEnter={() => bridge?.mouse(true)}
        onPointerLeave={() => bridge?.mouse(false)}
      >
        <button className="dm-pill-main" title={what} aria-label={`${p.said} ${what}.`} onClick={() => bridge?.open(p.open)}>
          <span className="dm-pill-face" aria-hidden>
            {p.mainId ? <MascotAvatar id={p.mainId} fur="blue" main state={p.face} size={28} /> : <Mascot size={28} />}
          </span>
          {p.text === "Listening…" && <Level level={level} />}
          {p.text && <span className="dm-pill-text">{p.text}</span>}
          {news.map((n, i) => (
            <span key={n.kind} className="dm-pill-news" data-kind={n.kind} data-after={i > 0 || !!p.text || undefined}>
              {n.text}
            </span>
          ))}
        </button>
        {p.undo && p.resume && (
          <button className="dm-pill-undo" title="Undo: carry on where Hope stopped" aria-label="Undo the stop: Hope carries on" onClick={() => bridge?.resume?.(p.resume!)}>
            Undo
          </button>
        )}
        {p.canStop && (
          <button className="dm-pill-stop" title="Stop" aria-label="Stop Hope" onClick={() => bridge?.stop()}>
            <Square size={10} fill="currentColor" strokeWidth={0} />
          </button>
        )}
      </div>
      <span className="sr-only" role="status">
        {visible ? p.said : ""}
      </span>
    </div>
  );
}
