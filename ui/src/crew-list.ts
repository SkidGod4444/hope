import { isOwnAgent, morePressing, shownState, type AgentState, type Thread } from "./store";
import { JOB_ORDER, JOBS, jobOf, type Job } from "./jobs";

/** One of a character's chats: its name and what it's doing, never its answers. */
export type Chat = { id: string; title: string; state: AgentState };
/** A character on the screen's edge: Hope (the main agent), or one of the two helpers standing for
 * every chat of its job that has something going on. */
export type Member = { key: "main" | Job; main: boolean; title: string; state: AgentState; chats: Chat[] };

export const CREW_MAX = 3; // electron/crew-place.mjs MAX: Hope and the two helpers

const PRESSING: AgentState[] = ["needs-you", "failed", "working", "done", "idle"];

/**
 * Who's on the screen's edge, three at most: Hope (the main agent) always; the Work helper while any
 * of its chats is working, waiting for you, or has news (done or didn't finish, until you look); the
 * same for Your day (jobs.ts names them). A helper shows the most pressing state among its chats, and
 * lists them, the most pressing first. What a chat handed to your bots shows in that chat's state; a
 * bot's chat or a scheduled run is never listed on its own. Always in this order, so nobody jumps
 * about as states change.
 */
export function crewOf(threads: Thread[], busy: Record<string, boolean>, waiting: Record<string, number>): { shown: Member[] } {
  const chat = (t: Thread): Chat => ({ id: t.id, title: t.title, state: shownState(t, !!busy[t.id], (waiting[t.id] ?? 0) > 0) });
  const own = threads.filter(isOwnAgent);
  const shown: Member[] = [];
  const main = own.find((t) => t.main);
  if (main) {
    const c = chat(main);
    shown.push({ key: "main", main: true, title: c.title, state: c.state, chats: [c] });
  }
  for (const job of JOB_ORDER) {
    const chats = own
      .filter((t) => !t.main && jobOf(t) === job)
      .map((t) => ({ c: chat(t), made: t.createdAt }))
      .filter((x) => x.c.state !== "idle")
      .sort((a, b) => PRESSING.indexOf(a.c.state) - PRESSING.indexOf(b.c.state) || a.made - b.made)
      .map((x) => x.c);
    if (!chats.length) continue;
    shown.push({ key: job, main: false, title: JOBS[job].label, state: chats.reduce<AgentState>((a, c) => morePressing(a, c.state), "idle"), chats });
  }
  return { shown };
}

/** The most pressing state on the edge: the window's own name for a screen reader. */
export function crewState(shown: Member[]): AgentState {
  return shown.reduce<AgentState>((a, m) => morePressing(a, m.state), "idle");
}
