// The two helpers a chat can belong to, and the Hope each is drawn as (ui/src/mascot/hope.ts). The
// main agent is neither: it is Hope himself, in blue. Which job a chat has comes from the core with
// the chat (core/src/job.rs: Hope picks from what the chat does, the user can move it).
import type { Fur } from "./mascot/hope";

export type Job = "work" | "day";

/** The one place the helpers are named: what the app calls each, and what it's for. */
export const JOBS: Record<Job, { label: string; about: string; fur: Fur }> = {
  work: { label: "Work", about: "Files, apps, code and commands on your computer", fur: "red" },
  day: { label: "Your day", about: "Calendar, reminders, mail, messages and notes", fur: "cream" },
};
export const JOB_ORDER: Job[] = ["work", "day"];

/** A chat's job (one from before jobs, or a core that doesn't say: work). */
export const jobOf = (t: { job?: string }): Job => (t.job === "day" ? "day" : "work");
export const otherJob = (job: Job): Job => (job === "work" ? "day" : "work");

/** Which Hope a chat is drawn as: the main agent blue, the others their job's. */
export const furOf = (t: { job?: string; main?: boolean }): Fur => (t.main ? "blue" : JOBS[jobOf(t)].fur);
