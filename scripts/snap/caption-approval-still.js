// The card beside the pointer holds still under it: the pointer arriving (the row of buttons under
// the words shows) and a refused click (its hint shows) never move "Allow once". In the cloud
// (2026-12-16) both shifted the card ~30 px, so the next click missed. Silent (the default), the
// card chimes once when it appears, not again on hover or a click.
(async () => {
  const dm = window.__dm;
  await window.hope.call("settings.set", { action: "run-command", mode: "ask" }); // cards show only on Ask (2026-12-17); Auto counts rm down
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = await window.hope.call("threads.create", { agent: "echo", cwd: "~" });
  dm.caption({ threadId: t.id, side: "below", align: "left", speak: false });
  const files = Array.from({ length: 6 }, (_, i) => `~/Documents/old-notes/draft-${2001 + i}-final.txt`).join(" ");
  await dm.send(t.id, `run rm ${files}`, true); // on Ask: a card
  const end = Date.now() + 10000;
  while (Date.now() < end && !(dm.get().waiting[t.id] > 0)) await sleep(100);
  await dm.typed();
  await sleep(800);
  const box = document.querySelector(".dm-caption");
  const yes = () => [...(box?.querySelectorAll("[data-approval-card] button") ?? [])].find((b) => b.textContent.trim() === "Allow once");
  if (!yes()) return { found: false };
  const at = () => Math.round(yes().getBoundingClientRect().top * 2) / 2;
  const before = at();
  box.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: null }));
  await sleep(400);
  const hovered = at();
  yes().click(); // before the whole command was seen: refused, with a hint
  await sleep(300);
  const hinted = at();
  const hint = document.querySelector("[role=status]")?.textContent ?? "";
  return { found: true, before, hovered, hinted, hint, stillWaiting: dm.get().waiting[t.id] > 0, chimes: dm.chimes() };
})();
