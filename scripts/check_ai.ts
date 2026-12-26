// Which AI Hope runs on: picked in Settings only, Hope's own unless another is picked there, and
// the same answer for a new agent, a schedule, a new bot and the bar. `bun scripts/check_ai.ts`
const asked: { method: string; params?: any }[] = [];
let refuse = "";
(globalThis as any).window = {
  setTimeout: () => 0,
  hope: {
    platform: "darwin",
    onEvent() {},
    call: async (method: string, params?: any) => {
      asked.push({ method, params });
      if (method === refuse) throw new Error("Error invoking remote method 'core:call': Error: still working");
      if (method === "prefs.set") return { prefs: { [params.key]: params.value } };
      return {};
    },
  },
};
const { aiChoices, currentAi, offersOwnKeys, toolsHere } = await import("../ui/src/ai");
const { get, pickAi, pickMainEngine, set } = await import("../ui/src/store");

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${ok ? "" : `: ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};
const row = (id: string, installed = true) => ({ id, name: id, installed }) as any;
const local = [row("claude"), row("codex")];
const echo = row("echo");

// Hope's own AI, whatever else is on this Mac, and whether or not the account can use it yet.
eq("nothing picked: Hope's AI", currentAi([...local, row("hope-ai"), echo], undefined), "hope-ai");
eq("nothing picked, no plan yet: still Hope's AI", currentAi([...local, row("hope-ai", false), echo], null), "hope-ai");
eq("picked in Settings: that one", currentAi([...local, row("hope-ai"), echo], "codex"), "codex");
eq("picked, and since removed from this Mac: still that one (the page says it isn't ready)", currentAi([row("hope-ai")], "codex"), "codex");
eq("a bot was the bar's pick: not an AI", currentAi([...local, row("hope-ai")], "bot-1"), "hope-ai");
// A build with no Hope server: the first one here, the test engine last.
eq("no Hope server: the first AI on this Mac", currentAi([row("cursor", false), ...local, echo], ""), "claude");
eq("no Hope server and nothing here: the test engine", currentAi([row("claude", false), echo], undefined), "echo");
eq("nothing at all", currentAi([row("claude", false)], undefined), null);
eq("not looked yet", currentAi(null, undefined), null);
eq("Settings lists Hope's AI first, what isn't ready last, the test engine after that", aiChoices([row("grok", false), ...local, row("hope-ai", false), echo]).map((a: any) => a.id), ["hope-ai", "claude", "codex", "grok", "echo"]);

// The user's own Anthropic and OpenAI keys: hidden for now in a build with Hope's server, but never
// from someone still on one, who has to be able to change or remove it.
const keyed = (saved: boolean) => [...local, row("hope-ai"), row("anthropic-api", saved), row("openai-api", false)];
eq("own keys, Hope's server: hidden", offersOwnKeys(true, keyed(false), ["hope-ai", "claude", null, undefined]), false);
eq("own keys, Hope's server, a key saved: shown", offersOwnKeys(true, keyed(true), []), true);
eq("own keys, Hope's server, something still runs on one: shown", offersOwnKeys(true, keyed(false), ["claude", "openai-api"]), true);
eq("own keys, not known yet whether there's a server: hidden (no flash)", offersOwnKeys(undefined, null, []), false);
eq("own keys, no Hope server: shown", offersOwnKeys(false, keyed(false), []), true);
eq("hidden: Settings' list leaves them out", aiChoices([...keyed(false), echo], false).map((a: any) => a.id), ["hope-ai", "claude", "codex", "echo"]);
eq("shown: they're in it", aiChoices([...keyed(false), echo], true).map((a: any) => a.id), ["hope-ai", "claude", "codex", "anthropic-api", "openai-api", "echo"]);

// Hope Basic runs on an AI tool on this computer, any of them: a saved API key, Hope's own AI and the
// test engine don't count (the user, 2026-12-26).
const ids = (l: any) => l?.map((a: any) => a.id) ?? null;
eq("tools here: the ones ready, whichever they are", ids(toolsHere([row("claude", false), row("grok"), row("a-tool-added-later"), row("hope-ai"), row("anthropic-api"), row("openai-api"), echo])), ["grok", "a-tool-added-later"]);
eq("tools here: none", ids(toolsHere([row("claude", false), row("hope-ai"), row("anthropic-api"), echo])), []);
eq("tools here: not looked yet", toolsHere(null), null);
eq("tools here: the look failed, so not known", toolsHere([row("hope-ai"), echo], "codemax isn't installed"), null);

// Picking one in Settings moves the main agent too, so the bar never stays on the old one.
set({ threads: [{ id: "m1", title: "Main", agent: "hope-ai", main: true } as any, { id: "w", title: "Work", agent: "codex" } as any], prefs: {} });
eq("a pick in Settings is taken", await pickAi("claude"), true);
eq("the main agent moves, then it's saved", asked.map((a) => [a.method, a.params.engine ?? a.params.value]), [["threads.engine", "claude"], ["prefs.set", "claude"]]);
asked.length = 0;
refuse = "threads.engine";
eq("the main agent still working: not taken", await pickAi("codex"), false);
eq("and nothing saved", asked.some((a) => a.method === "prefs.set"), false);
eq("the reason is shown", get().toast, "still working");
refuse = "";
// The main agent already a bot of yours (the bar's pick): it stays that bot.
asked.length = 0;
set({ threads: [{ id: "m1", title: "Main", agent: "bot-1", main: true } as any] });
await pickAi("codex");
eq("the main agent is one of your bots: it stays", asked.map((a) => a.method), ["prefs.set"]);
// The bar picks a bot (or no bot) for the main agent only: the AI in Settings isn't touched.
asked.length = 0;
await pickMainEngine("bot-2");
eq("the bar's pick changes the main agent only", asked.map((a) => a.method), ["threads.engine"]);

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
