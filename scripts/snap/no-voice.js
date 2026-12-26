// Hope Basic (the own-agent plan) has no voice: the bar and Settings offer nothing to talk or dictate
// with. The plan comes the way it does for real (window.hope.server.known), not set by hand.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const find = async (f) => {
    for (let i = 0; i < 100; i++) {
      const el = f();
      if (el) return el;
      await sleep(50);
    }
    return null;
  };
  const bar = !document.querySelector("aside");
  if (!bar) {
    (await find(() => [...document.querySelectorAll("aside button")].find((b) => b.innerText.trim() === "Settings"))).click();
    await find(() => [...document.querySelectorAll("h1")].find((h) => h.innerText.trim() === "Settings"));
  }
  await sleep(500);
  // Every word on the page, and every button's name (the mic button has no words).
  const text = [document.body.innerText, ...[...document.querySelectorAll("button")].flatMap((b) => [b.title, b.getAttribute("aria-label") ?? ""])].join("\n");
  return {
    bar,
    offers: text.split("\n").filter((l) => /to talk|to type what you say/i.test(l)),
    send: !!document.querySelector('button[aria-label="Send"]'),
    needsPlus: /Needs Hope Plus/.test(text),
  };
})();
