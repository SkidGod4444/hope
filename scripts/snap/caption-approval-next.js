// A question said while a command waits for your OK: it waits under the card (talking never answers one).
(async () => {
  const dm = window.__dm;
  await window.hope.call("settings.set", { action: "run-command", mode: "ask" }); // cards show only on Ask (2026-12-17); Auto counts rm down
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = await window.hope.call("threads.create", { agent: "echo", cwd: "~" });
  dm.caption({ threadId: t.id, side: "below", align: "left", speak: false });
  await dm.send(t.id, "run rm old-notes.txt", true); // on Ask: a card
  const end = Date.now() + 10000;
  while (Date.now() < end && !(dm.get().waiting[t.id] > 0)) await sleep(100);
  dm.next("and how big is it?");
  await dm.typed(); // the cloud types its words out (ui/src/cloud.ts)
  await sleep(600);
  return { label: document.body.textContent.includes("Next, once you answer this:") };
})();
