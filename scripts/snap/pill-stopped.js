// Hope's pill at the top of the screen just after Esc twice or Stop stopped Hope: "Stopped · Undo"
// for 5 s (the user's choice, 2026-12-17: Esc twice can stop Hope by accident in Vim or a menu).
// Undo has the chat carry on. It is stopped again every 200 ms, so it stays for the picture. Measures what it
// says, that Undo is there and Stop isn't (nothing is running), where the pill sits, and that
// nothing anyone said and no chat's name is on the page.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // The page's own (empty) list of chats first: arriving later, it would wipe the ones made up here.
  for (let i = 0; i < 100 && !dm.get().ready; i++) await sleep(100);
  const t0 = Date.now();
  const t = (n, title, state, extra = {}) => ({
    id: `pill${n}`, title, agent: "claude", cwd: "~", createdAt: n, updatedAt: 0, preview: "SAID-SOMETHING-PRIVATE", state, overall: state, ...extra,
  });
  const asked = { id: "q1", threadId: "pill1", role: "user", text: "SAID-SOMETHING-PRIVATE", meta: {}, createdAt: 1 };
  dm.set({
    ready: true, busy: { pill1: false }, waiting: {}, voice: { state: "idle", level: 0 },
    messages: { pill1: [asked] },
    stopped: { threadId: "pill1", at: t0 - 1000 },
    threads: [t(1, "Main", "idle", { main: true })],
  });
  // Stopped again and again (the page's clock runs on: the snapshot's own waits use it).
  setInterval(() => dm.set({ stopped: { threadId: "pill1", at: Date.now() - 1000 } }), 200);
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
    undo: document.querySelector(".dm-pill-undo")?.textContent ?? null,
    said: document.querySelector('[role="status"]')?.textContent ?? "",
    level: !!document.querySelector(".dm-pill-main > span[aria-hidden]:not(.dm-pill-face)"),
    face: !!face && Math.round(face.width) === 28 && Math.round(face.height) === 28,
    state: pill?.dataset.state ?? null,
    box: r ? { top: Math.round(r.top), height: Math.round(r.height), width: Math.round(r.width), off: Math.round(Math.abs((r.left + r.right) / 2 - innerWidth / 2)) } : null,
    inside: !!r && r.left >= 12 && r.right <= innerWidth - 12 && r.bottom <= innerHeight - 16,
    private: /SAID-SOMETHING-PRIVATE|Trip planner|Inbox sweep|Weekly report|Photo cleanup/.test(page),
    buttons: [...document.querySelectorAll(".dm-pill button")].map((b) => b.getAttribute("aria-label")),
    window: { width: innerWidth, height: innerHeight },
  };
})();
