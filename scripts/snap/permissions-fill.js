// Permissions › "Fill logins from your password manager" (macOS): Ask and Never only, and the
// manager's shortcut picked as a person would: by the manager's name, or pressed ("Other").
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (pred, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await sleep(50); } return false; };
  await waitFor(() => dm.get().modes.length);
  dm.set({ view: "permissions" });
  // The Mac's own apps are on the Apps part.
  await waitFor(() => [...document.querySelectorAll("main [role=tab]")].some((b) => b.textContent === "Apps"));
  [...document.querySelectorAll("main [role=tab]")].find((b) => b.textContent === "Apps")?.click();
  const label = "Fill logins from your password manager";
  await waitFor(() => document.querySelector(`[role=radiogroup][aria-label="${label}"]`));
  const modes = document.querySelector(`[role=radiogroup][aria-label="${label}"]`);
  if (!modes) return { found: false };
  const row = modes.closest(".px-4");
  const picker = () => row.querySelector('[role=radiogroup][aria-label="Your password manager"]');
  const radio = (group, text) => [...group.querySelectorAll("[role=radio]")].find((b) => b.textContent === text);
  const picked = () => [...(picker()?.querySelectorAll("[role=radio]") ?? [])].find((b) => b.getAttribute("aria-checked") === "true")?.textContent ?? null;
  const pref = () => dm.get().prefs["fill.keys"] ?? null;
  const keys = () => row.querySelector("[data-fill-keys]")?.textContent ?? null;
  const out = { found: true, choices: [...modes.querySelectorAll("[role=radio]")].map((b) => b.textContent), text: row.textContent, managers: picker() ? [...picker().querySelectorAll("[role=radio]")].map((b) => b.textContent) : null };
  if (!picker()) return out;
  out.first = [picked(), keys()];
  radio(picker(), "Bitwarden, Dashlane").click();
  await waitFor(() => pref() === "cmd+shift+l");
  out.second = [picked(), keys(), pref()];
  radio(picker(), "Other").click();
  await waitFor(() => row.querySelector("[data-fill-record]"));
  const rec = () => row.querySelector("[data-fill-record]");
  const press = (o) => rec().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...o }));
  out.focused = document.activeElement === rec();
  press({ key: "Meta", code: "MetaLeft", metaKey: true });
  press({ key: "l", code: "KeyL" }); // no ⌘, ⌃ or ⌥: not a shortcut, so nothing is saved
  await sleep(300);
  out.plain = [pref(), rec()?.textContent ?? null];
  press({ key: "∆", code: "KeyJ", metaKey: true, altKey: true });
  await waitFor(() => pref() === "option+cmd+j");
  await sleep(200);
  out.other = [picked(), keys(), pref()];
  radio(modes, "Never").click();
  await waitFor(() => !picker());
  out.never = !picker();
  radio(modes, "Ask").click();
  await waitFor(() => picker());
  row.scrollIntoView({ block: "center" });
  await sleep(200);
  return out;
})();
