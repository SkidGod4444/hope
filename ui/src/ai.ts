import type { Agent } from "./store";

/** Hope's own AI, through Hope's server (core/src/api_agent.rs HOPE_ENGINE). Listed only in a build
 * that has the server. */
export const HOPE_AI = "hope-ai";
/** Hope's own agent on the user's own keys (the same file's ENGINES). */
export const OWN_KEY_AIS = ["anthropic-api", "openai-api"];
/** The test engine (no AI). */
const ECHO = "echo";

/** The AI Hope runs on: the one picked in Settings › AI (the only place to pick one), else Hope's
 * own, whether or not the account can use it yet (asking then says what's missing). A build with no
 * Hope server: the first one on this computer. Null while they're being looked for, or with none.
 * The core's own answer is App::ai (core/src/app.rs). */
export function currentAi(agents: Agent[] | null, picked: string | null | undefined): string | null {
  // (An older app's bar saved a bot here: a bot runs on an AI, it isn't one.)
  if (picked && !picked.startsWith("bot-")) return picked;
  if (!agents) return null;
  if (agents.some((a) => a.id === HOPE_AI)) return HOPE_AI;
  const ready = agents.filter((a) => a.installed);
  return (ready.find((a) => a.id !== ECHO) ?? ready[0])?.id ?? null;
}

/** Settings' list: Hope's own first, then what's ready here, then what isn't, the test engine last. */
export function aiChoices(agents: Agent[] | null): Agent[] {
  const rank = (a: Agent) => (a.id === HOPE_AI ? 0 : a.id === ECHO ? 3 : a.installed ? 1 : 2);
  return [...(agents ?? [])].sort((a, b) => rank(a) - rank(b));
}
