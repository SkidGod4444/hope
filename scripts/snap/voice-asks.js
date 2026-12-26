// Settings › Voice for someone who had picked "This computer" in an older Hope: voice is off, it says
// where speech would go, and only "Turn on" changes that (the core's voice.agree). The core that keeps
// it off is tested in core/src/voice.rs; here the page is told what that core says.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dm = window.__dm;
  for (let i = 0; i < 50 && !dm.get().modes.length; i++) await sleep(100);
  dm.set({ view: "settings" });
  await sleep(500);
  const row = () => [...document.querySelectorAll("[data-setting]")].find((r) => /^Listening and reading aloud/.test(r.innerText.trim()));
  const seen = () => ({ text: row()?.innerText ?? null, turnOn: [...(row()?.querySelectorAll("button") ?? [])].some((b) => b.innerText.trim() === "Turn on") });
  const ask = async () => {
    dm.set((s) => ({ prefs: { ...s.prefs, "voice.asks": "1" } }));
    await sleep(300);
  };
  const usual = seen();
  await ask();
  const asked = seen();
  [...(row()?.querySelectorAll("button") ?? [])].find((b) => b.innerText.trim() === "Turn on")?.click();
  await sleep(800);
  const agreed = seen();
  await ask(); // for the picture
  // The list of AIs above it arrives in its own time and moves everything below: it's in first.
  for (let i = 0; i < 100 && document.querySelector("[data-loading]"); i++) await sleep(100);
  row()?.scrollIntoView({ block: "center" });
  await sleep(300);
  return { usual, asked, agreed };
})();
