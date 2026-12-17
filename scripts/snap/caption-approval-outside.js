// The card beside the pointer after outside text (the user's choice, 2026-12-17): in one turn the
// agent fetched a page (here an address nothing answers at, which is enough: what a fetch prints is
// outside text), then wants to delete a file. On Auto that would count down; after outside text it
// asks, and says why. Nothing is allowed: the card is only drawn.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = await window.hope.call("threads.create", { agent: "echo", cwd: "~" });
  dm.caption({ threadId: t.id, side: "below", align: "left", speak: false });
  await dm.send(t.id, "steps run curl -s http://127.0.0.1:9/news ;; run rm old-notes.txt", true);
  const end = Date.now() + 10000;
  while (Date.now() < end && !(dm.get().waiting[t.id] > 0)) await sleep(100);
  await dm.typed(); // the cloud types its words out (ui/src/cloud.ts)
  await sleep(600);
  const why = [...document.querySelectorAll("p")].map((p) => p.textContent).find((s) => s.startsWith("Asking because")) ?? "";
  const counted = !!dm.get().countdowns?.[t.id];
  const buttons = [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean);
  return { why, counted, buttons, waiting: dm.get().waiting[t.id] ?? 0 };
})();
