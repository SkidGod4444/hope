// Settings › Account, no plan yet: Hope Basic runs on an AI tool on this computer, so it can be started
// only where there is one. The plans come from a made-up answer (HOPE_SNAPSHOT_ACCOUNT); the AIs on
// this computer are made up too: none, a saved API key only, not known, then Grok. Nothing is opened.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const find = async (f) => {
    for (let i = 0; i < 200; i++) {
      const el = f();
      if (el) return el;
      await sleep(50);
    }
    return null;
  };
  await find(() => dm.get().modes.length && dm.get().agents);
  dm.set({ view: "settings" });
  const title = await find(() => [...document.querySelectorAll("main span")].find((s) => s.textContent === "Hope Basic"));
  const plan = title.closest(".px-4");
  const app = (id, name, installed) => ({ id, name, installed });
  const show = async (agents, agentsProblem) => {
    dm.set({ agents: [...agents, app("hope-ai", "Hope's AI", true), app("echo", "Echo (test, no AI)", true)], agentsProblem });
    await sleep(250);
    return { text: plan.innerText, button: plan.querySelector("button")?.textContent.trim() ?? null };
  };
  await sleep(500);
  const off = [app("claude", "Claude Code", false), app("codex", "Codex", false)];
  const grok = await show([...off, app("grok", "Grok", true)]);
  const unknown = await show([], "codemax isn't installed");
  const keyOnly = await show([...off, app("anthropic-api", "Claude (your API key)", true)]);
  const none = await show(off); // the picture
  title.scrollIntoView({ block: "center" });
  await sleep(300);
  return { none, keyOnly, grok, unknown };
})();
