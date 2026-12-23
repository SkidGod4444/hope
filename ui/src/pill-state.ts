import { isOwnAgent, shownState, type AgentState, type Message, type Thread } from "./store";
import { stepLine } from "./steps";

/**
 * Hope at the top of the screen (Pill.tsx draws it, electron/pill.mjs keeps its window): one pill for
 * everything going on, hidden when nothing is. It only reports, and stops: a card is answered on the
 * card (by the pointer, or in the chat), never here. A step that can't be undone counts down here
 * ("Sending email in 3… Esc to stop"), and after Esc twice or Stop it says "Stopped" with Undo.
 */
export type Pill = {
  /** Something to show. False: nothing is on screen. */
  visible: boolean;
  /** Blue Hope's face (the main agent's). */
  face: AgentState;
  /** What Hope is doing: a countdown, "Listening…", the step he's on or "Working…", "Needs your OK",
   * "Stopped". "" when only other agents have news. */
  text: string;
  /** Other agents' chats waiting for an OK. They stay until answered. */
  needYou: number;
  /** Other agents' chats that finished, or didn't, less than DONE_MS ago. */
  done: number;
  failed: number;
  /** A round Stop, while Hope listens or works. It always stops all of it (his turn, the listening,
   * reading aloud: electron/main.mjs stopHope); `stop` only says why it's there ("voice": he's
   * listening; "turn": he's working). */
  canStop: boolean;
  stop: "voice" | "turn" | null;
  /** The main agent's chat (what "turn" stops). */
  mainId: string | null;
  /** What a click opens: the one chat this is about, or the list of agents (null). */
  open: string | null;
  /** When this next changes with nothing else happening (a "done" going, a countdown's next second,
   * "Stopped" going), for the page's timer. */
  until: number | null;
  /** "Stopped · Undo": Hope's turn was just stopped (Esc twice, Stop); Undo has `resume` carry on. */
  undo: boolean;
  /** The chat Undo carries on. */
  resume: string | null;
  /** For a screen reader. */
  said: string;
};

/** How long "1 done" (or "1 didn't finish") stays. The main window keeps showing it after. */
export const DONE_MS = 20_000;
/** How long "Stopped · Undo" stays after Esc twice or Stop. */
export const STOPPED_MS = 5_000;

/** A step counting down before it runs (the core's `countdown.started`): generic words only. */
export type Countdown = { id: string; threadId: string; label: string; ms: number; at: number };
/** Hope's turn stopped by the user (the core's `turn.ended`, "cancelled"), and when. */
export type Stopped = { threadId: string; at: number };
/** A step longer than this is cut short: the pill is one short line. */
const STEP_MAX = 44;

const short = (s: string) => (s.length <= STEP_MAX ? s : `${s.slice(0, STEP_MAX - 1).trimEnd()}…`);

/**
 * @param voice the microphone's state (store.ts `voice.state`)
 * @param now the time (ms)
 * @param step the step the main agent is on, in plain words (stepOf), if any
 * @param more steps counting down, by chat; the last turn stopped by the user
 */
export function pillOf(
  threads: Thread[],
  busy: Record<string, boolean>,
  waiting: Record<string, number>,
  voice: string,
  now: number,
  step?: string | null,
  more: { countdowns?: Record<string, Countdown>; stopped?: Stopped | null } = {},
): Pill {
  const own = threads.filter(isOwnAgent);
  const state = (t: Thread) => shownState(t, !!busy[t.id], (waiting[t.id] ?? 0) > 0);
  const main = own.find((t) => t.main) ?? null;
  const mainState = main ? state(main) : "idle";
  const asking = mainState === "needs-you";
  // Only what he's doing now: his own last answer is in the cloud by the pointer, not here.
  const working = mainState === "working";
  const hearing = voice === "listening" || voice === "transcribing";

  const about: string[] = []; // the other agents' chats this is about
  let needYou = 0, done = 0, failed = 0;
  let until: number | null = null;
  for (const t of own) {
    if (t.main) continue;
    const s = state(t);
    if (s === "needs-you") {
      needYou++;
      about.push(t.id);
    } else if (s === "done" || s === "failed") {
      const goes = (t.finishedAt ?? 0) + DONE_MS;
      if (goes <= now) continue; // (no time said, an older core: long gone)
      if (s === "done") done++;
      else failed++;
      about.push(t.id);
      until = until === null ? goes : Math.min(until, goes);
    }
  }

  // A step that can't be undone, counting down: the main agent's first, else a helper's. Over
  // everything else, so it's never missed. Whole seconds left, 1 at least; never cut short.
  const counting = (main && more.countdowns?.[main.id]) || own.map((t) => more.countdowns?.[t.id]).find(Boolean) || null;
  let countdown = "";
  if (counting) {
    const end = counting.at + counting.ms;
    const left = Math.max(1, Math.ceil((end - now) / 1000));
    countdown = `${counting.label} in ${left}… Esc to stop`;
    const next = end - (left - 1) * 1000;
    if (next > now) until = until === null ? next : Math.min(until, next);
  }
  // Stopped (Esc twice, Stop): "Stopped · Undo" for a while, unless he's at work again.
  const s = more.stopped;
  const undo = !counting && !!main && !!s && s.threadId === main.id && !working && !asking && !busy[main.id] && now - s.at < STOPPED_MS && now >= s.at;
  if (undo) until = until === null ? s!.at + STOPPED_MS : Math.min(until, s!.at + STOPPED_MS);

  const text = countdown
    ? countdown
    : voice === "listening" ? "Listening…" : asking ? "Needs your OK" : voice === "transcribing" ? "Working…" : working ? short(step?.trim() || "Working…") : undo ? "Stopped" : "";
  const stop = counting ? "turn" : hearing ? "voice" : asking || working ? "turn" : null;
  const face: AgentState = counting || hearing ? "working" : asking ? "needs-you" : working ? "working" : needYou ? "needs-you" : failed ? "failed" : done ? "done" : "idle";
  const opens = counting ? counting.threadId : about.length === 1 ? about[0] : about.length === 0 && (asking || working || undo) ? (main?.id ?? null) : null;
  const counts = [needYou && `${needYou} ${needYou === 1 ? "needs" : "need"} you`, done && `${done} done`, failed && `${failed} didn't finish`].filter(Boolean) as string[];
  return {
    visible: !!text || needYou + done + failed > 0,
    face,
    text,
    needYou,
    done,
    failed,
    canStop: stop !== null,
    stop,
    mainId: main?.id ?? null,
    open: opens,
    until,
    undo,
    resume: undo ? s!.threadId : null,
    said: `Hope: ${[text, ...counts].filter(Boolean).join(". ")}.`,
  };
}

/** The step the main agent is on (ui/src/steps.ts: plain words, never what was typed): the newest one
 * since its last words or your last question. */
export function stepOf(list: Message[] | undefined, platform: string): string | null {
  if (!list) return null;
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.role === "assistant" || m.role === "user") return null;
    if (m.role === "tool") return stepLine(m, platform);
  }
  return null;
}

/** Settings › Look, pref "crew": on unless "off". "right" and "left" are from when your agents stood
 * on the screen's edge: they count as on. */
export const pillOn = (pref: string | null | undefined) => pref !== "off";
