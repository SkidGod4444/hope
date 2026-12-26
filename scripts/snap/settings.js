// Settings, at the bottom of the sidebar: ⌘, (Ctrl+, off the Mac) opens it; the sidebar's Permissions
// and Settings buttons each open their own page. Settings has the look, keys, voice and updates; Permissions
// keeps every safety control (actions, accounts, bots). Drawn on Settings, from the top.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const end = Date.now() + 5000;
  while (Date.now() < end && !dm.get().modes.length) await sleep(100);
  const title = () => document.querySelector("main h1")?.textContent ?? null;
  const sections = () => [...document.querySelectorAll("main h2")].map((h) => h.textContent);
  const side = (label) => [...document.querySelectorAll("button")].find((b) => b.textContent === label);
  const mac = window.hope.platform === "darwin";
  window.dispatchEvent(new KeyboardEvent("keydown", { key: ",", metaKey: mac, ctrlKey: !mac, bubbles: true }));
  await sleep(300);
  const byKey = title();
  side("Permissions")?.click();
  await sleep(300);
  // Permissions' parts are tabs, one shown at a time: the tabs, This computer's sections, and that
  // Connectors and Bots each open (no Theme on any of them).
  const tabs = () => [...document.querySelectorAll("main [role=tab]")];
  const hasTheme = () => [...document.querySelectorAll("main span")].some((s) => s.textContent === "Theme");
  const permissions = { title: title(), tabs: tabs().map((b) => b.textContent), sections: sections(), theme: hasTheme(), opens: {} };
  for (const [name, mark] of [["Connectors", "[data-connectors]"], ["Bots", "[data-bots]"]]) {
    tabs().find((b) => b.textContent === name)?.click();
    await sleep(300);
    permissions.opens[name] = !!document.querySelector(`main [role=tabpanel] ${mark}`);
    permissions.theme = permissions.theme || hasTheme();
  }
  tabs()[0]?.click();
  await sleep(200);
  side("Settings")?.click();
  await sleep(500);
  const settings = { title: title(), sections: sections(), active: side("Settings")?.getAttribute("aria-current") === "page" };
  document.querySelector("main .overflow-y-auto")?.scrollTo(0, 0);
  return { byKey, permissions, settings };
})();
