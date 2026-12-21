// The text cloud beside the pointer with large words (the agent's cloud_style): the whole card is
// enlarged and its window with it, so nothing is cut off. A Markdown reply, fully shown.
// (cloud-style-dark.js runs this with the dark look instead.)
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const want = window.__cloudLook ?? { key: "cloud.size", value: "large" };
  const before = { width: innerWidth, height: innerHeight };
  // As a window saves it: main hears, and makes the cloud's window the new size.
  await window.hope.call("prefs.set", want);
  await sleep(400);
  const t = await window.hope.call("threads.create", { agent: "echo", cwd: "~" });
  dm.caption({ threadId: t.id, side: "below", align: "left", speak: false });
  await dm.send(t.id, "markdown", true);
  const done = () => (dm.get().messages[t.id] ?? []).some((m) => m.role === "assistant" && m.meta.status === "done");
  const end = Date.now() + 15000;
  while (Date.now() < end && !done()) await sleep(100);
  await dm.typed();
  await sleep(1500);
  const card = document.querySelector(".dm-caption");
  const r = card?.getBoundingClientRect();
  const p = card?.querySelector(".md p");
  // Every coloured word of the code (the spans with words of their own).
  const code = [...(card?.querySelectorAll('.md [data-streamdown="code-block"] span') ?? [])].filter((el) => !el.children.length && el.textContent.trim());
  const css = (el, k) => (el ? getComputedStyle(el)[k] : null);
  // The size the words are drawn at: their own size times the card's enlargement.
  const zoom = Number(css(card, "zoom")) || 1;
  return {
    found: !!card,
    before,
    window: { width: innerWidth, height: innerHeight },
    // The screen's room (its work area): a card is never taller than half of it, less 56 px.
    screen: { width: screen.availWidth, height: screen.availHeight },
    card: r ? { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } : null,
    inside: !!r && r.left >= 15 && r.top >= 15 && r.right <= innerWidth - 15 && r.bottom <= innerHeight - 15,
    zoom,
    words: p ? Math.round(parseFloat(css(p, "fontSize")) * zoom * 100) / 100 : null,
    paper: css(card, "backgroundColor"),
    ink: css(p, "color"),
    code: code.map((el) => getComputedStyle(el).color),
    look: document.documentElement.dataset.cloud ?? null,
    prefs: { size: dm.get().prefs["cloud.size"] ?? null, theme: dm.get().prefs["cloud.theme"] ?? null },
  };
})();
