// Hope's app offers nobody their own Anthropic or OpenAI key for now: no box to paste one in, no such
// AI to pick, and no words sending anyone to look for either, on both plans. Someone with a key saved
// still sees it, to change or remove it; Hope Basic doesn't run on one. The plan comes the way it does for real
// (window.hope.server.known); the AIs on this computer are made up.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dm = window.__dm;
  const find = async (f) => {
    for (let i = 0; i < 100; i++) {
      const el = f();
      if (el) return el;
      await sleep(50);
    }
    return null;
  };
  await find(() => dm.get().modes.length && dm.get().agents);
  const app = (id, name, installed) => ({ id, name, installed });
  const list = (own, here) => [
    app("claude", "Claude Code", here), app("codex", "Codex", false), app("hope-ai", "Hope's AI", dm.get().hopeKnown?.access?.hopeAI === true),
    { ...app("anthropic-api", "Claude (your API key)", own), api: true, ...(own ? {} : { note: "Add a key in Settings › AI" }) },
    { ...app("openai-api", "OpenAI (your API key)", false), api: true, note: "Add a key in Settings › AI" },
  ];
  const show = async (own, here) => {
    dm.set({ agents: list(own, here), agentsProblem: undefined });
    await sleep(300);
    // Every fold opened: nothing hides in one.
    for (const b of document.querySelectorAll("main button[aria-expanded=false]")) b.click();
    await sleep(300);
    // A key's box looks for the AIs again as it opens: the made-up ones once more.
    dm.set({ agents: list(own, here), agentsProblem: undefined });
    await sleep(200);
    const text = document.querySelector("main").innerText;
    return {
      ais: [...document.querySelectorAll("[data-ai-choice] [role=radio]")].map((r) => r.innerText.trim().split("\n")[0]),
      keys: text.split("\n").filter((l) => /api keys?\b|own keys?\b|add a key|(anthropic|openai) key/i.test(l)),
      boxes: document.querySelectorAll("main input[placeholder*='Paste your key']").length,
      none: document.querySelector("[data-ai-none]")?.innerText ?? null,
    };
  };
  (await find(() => [...document.querySelectorAll("aside button")].find((b) => b.innerText.trim() === "Settings"))).click();
  await find(() => document.querySelector("[data-ai-choice]"));
  await sleep(500);
  const saved = await show(true, true);
  const basic = dm.get().hopeKnown?.access?.selected === "own_agent";
  let onKey = null;
  let bot = null;
  if (basic) {
    // Still set to a key from before: it says that doesn't run here. And a bot can't be put on one.
    const was = dm.get().prefs;
    dm.set({ prefs: { ...was, agent: "anthropic-api" } });
    await sleep(200);
    onKey = { missing: document.querySelector("[data-ai-missing]")?.innerText ?? null };
    dm.set({ prefs: was, view: "permissions" });
    (await find(() => [...document.querySelectorAll("main [role=tab]")].find((b) => b.innerText.trim() === "Bots"))).click();
    await sleep(300);
    dm.set({ agents: list(true, true), agentsProblem: undefined });
    (await find(() => [...document.querySelectorAll("main button")].find((b) => /new bot|add a bot/i.test(b.innerText))))?.click();
    const pick = await find(() => document.querySelector("main select"));
    bot = pick ? [...pick.options].map((o) => o.textContent) : null;
    dm.set({ view: "settings" });
    await find(() => document.querySelector("[data-ai-choice]"));
  }
  // The last one is the picture: on Hope Basic, no AI tool here.
  let usual = await show(false, true);
  const bare = await show(false, false);
  if (!basic) usual = await show(false, true);
  document.querySelector("main .overflow-y-auto")?.scrollTo(0, 0);
  await sleep(300);
  return { plan: dm.get().hopeKnown?.access?.selected ?? null, usual, bare, saved, onKey, bot };
})();
