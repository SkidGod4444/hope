// Hope's pill at the top of the screen: a step that can't be undone counting down before it runs
// ("Sending email in 3… Esc to stop"; the user's choice, 2026-12-17). It is started again every
// 200 ms, so the number in the picture is always 3. Measures what it says, that Stop is there, where the pill
// sits, and that nothing anyone said and no chat's name is on the page (the core sends generic words).
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // The page's own (empty) list of chats first: arriving later, it would wipe the ones made up here.
  for (let i = 0; i < 100 && !dm.get().ready; i++) await sleep(100);
  const t0 = Date.now();
  const t = (n, title, state, extra = {}) => ({
    id: `pill${n}`, title, agent: "claude", cwd: "~", createdAt: n, updatedAt: 0, preview: "SAID-SOMETHING-PRIVATE", state, overall: state, ...extra,
  });
  const step = (tool, args) => ({ id: "s1", threadId: "pill1", role: "tool", text: "", meta: { tool, status: "running", args }, createdAt: 2 });
  const asked = { id: "q1", threadId: "pill1", role: "user", text: "SAID-SOMETHING-PRIVATE", meta: {}, createdAt: 1 };
  dm.set({
    ready: true, busy: { pill1: true }, waiting: {}, voice: { state: "idle", level: 0 },
    messages: { pill1: [asked, step("gmail_send_message", { to: "SAID-SOMETHING-PRIVATE" })] },
    countdowns: { pill1: { id: "c1", threadId: "pill1", label: "Sending email", ms: 3000, at: t0 } },
    threads: [t(1, "Main", "working", { main: true })],
  });
  // Started again and again (the page's clock runs on: the snapshot's own waits use it).
  setInterval(() => dm.set({ countdowns: { pill1: { id: "c1", threadId: "pill1", label: "Sending email", ms: 3000, at: Date.now() } } }), 200);
  await sleep(900);
  const pill = document.querySelector(".dm-pill");
  const r = pill?.getBoundingClientRect();
  const face = document.querySelector(".dm-pill-face svg")?.getBoundingClientRect();
  const page = document.body.innerText + document.body.innerHTML;
  return {
    found: !!pill,
    text: document.querySelector(".dm-pill-text")?.textContent ?? "",
    news: [...document.querySelectorAll(".dm-pill-news")].map((n) => n.textContent),
    stop: document.querySelector(".dm-pill-stop")?.getAttribute("aria-label") ?? null,
    said: document.querySelector('[role="status"]')?.textContent ?? "",
    level: !!document.querySelector(".dm-pill-main > span[aria-hidden]:not(.dm-pill-face)"),
    face: !!face && Math.round(face.width) === 28 && Math.round(face.height) === 28,
    state: pill?.dataset.state ?? null,
    box: r ? { top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width), off: Math.round(Math.abs((r.left + r.right) / 2 - innerWidth / 2)) } : null,
    inside: !!r && r.left >= 12 && r.right <= innerWidth - 12 && r.bottom <= innerHeight - 16,
    whole: (() => { const e = document.querySelector(".dm-pill-text"); return !!e && e.scrollWidth <= e.clientWidth; })(),
    private: /SAID-SOMETHING-PRIVATE|Trip planner|Inbox sweep|Weekly report|Photo cleanup/.test(page),
    buttons: [...document.querySelectorAll(".dm-pill button")].map((b) => b.getAttribute("aria-label")),
    window: { width: innerWidth, height: innerHeight },
  };
})();
