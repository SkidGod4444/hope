// The card before a password manager's fill (tools/fill.rs), with a stand-in for the browser in front
// (HOPE_INPUT_STUB=front:…, which also means nothing could be pressed): in the chat, or beside the
// pointer (the caption's window). Nothing is allowed: the card is only drawn.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (pred, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await sleep(100); } return false; };
  let id;
  if (location.hash === "#caption") {
    id = (await window.hope.call("threads.create", { agent: "echo", cwd: "~" })).id;
    dm.caption({ threadId: id, side: "below", align: "left", speak: false });
    await dm.send(id, "fillpw", true);
  } else {
    await dm.startChat("echo", null, "sign me in to the shop");
    id = dm.get().activeId;
    await waitFor(() => (dm.get().messages[id] ?? []).some((m) => m.role === "assistant") && !dm.get().busy[id]);
    await dm.send(id, "fillpw");
  }
  await waitFor(() => dm.get().waiting[id] > 0);
  await dm.typed?.();
  await sleep(600);
  const card = document.querySelector("[data-approval-card]");
  if (!card) return { found: false, text: document.body.innerText.slice(-300) };
  // A line cut with "…" doesn't show what it says.
  const cut = [...card.querySelectorAll("*")].filter((e) => getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth).map((e) => e.textContent);
  return { found: true, cut, label: card.getAttribute("aria-label"), text: card.innerText, buttons: [...card.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean) };
})();
