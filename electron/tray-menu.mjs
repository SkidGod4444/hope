// The menu bar menu: what Hope is doing first, then the few things people come here for. Everything
// else (theme, bar position, shortcuts, engines, permissions, setup) lives in Settings.
// Pure: main.mjs adds the clicks by id. Checked by scripts/check_tray_menu.mjs.

/**
 * @param {{mac: boolean, keys: string, plan: "hope_ai"|"own_agent"|null|undefined, topUp?: string,
 *   need: number, busy: number, newer: string|null, coreDown: boolean}} s
 *   `plan`: the account's selected plan (undefined in a build without Hope's server).
 *   `need`: approvals waiting. `busy`: agents working. `newer`: a newer version, if known.
 * @returns {Array<{id?: string, label?: string, sublabel?: string, enabled?: boolean,
 *   accelerator?: string, type?: "separator"}>}
 */
export function trayItems(s) {
  const sep = { type: "separator" };
  const items = [];
  if (s.coreDown) items.push({ id: "restart", label: "Hope stopped working. Restart Hope" }, sep);
  items.push({ id: "status", label: statusLine(s), enabled: false });
  // The keys: under it on a Mac; in its words on Windows, whose menus have no second line.
  const talk = s.plan === "own_agent" ? "" : ", hold to talk";
  items.push({
    id: "ask",
    label: s.keys && !s.mac ? `Ask Hope (tap ${s.keys}${talk})` : "Ask Hope",
    ...(s.keys && s.mac ? { sublabel: `Tap ${s.keys} to ask${talk}` } : {}),
  });
  if (s.need > 0) items.push({ id: "approvals", label: `${s.need} awaiting approval` });
  if (s.busy > 0) items.push({ id: "stop", label: s.busy > 1 ? `Stop all ${s.busy} agents` : "Stop agent" });
  items.push(sep, { id: "open", label: "Open Hope…" }, { id: "settings", label: "Settings…", accelerator: s.mac ? "Command+," : undefined });
  items.push(sep);
  if (s.newer) items.push({ id: "update", label: `Hope ${s.newer} is available…` });
  items.push({ id: "quit", label: "Quit Hope", accelerator: s.mac ? "Command+Q" : undefined });
  return items;
}

/** The top line: what needs the user, else what's happening, else the plan. */
function statusLine(s) {
  if (s.need > 0) return "Needs approval";
  if (s.busy > 1) return `Working on ${s.busy} tasks`;
  if (s.busy === 1) return "Working on a task";
  if (s.topUp === "card_failed") return "Card declined: credits paused";
  if (s.plan === undefined) return "Ready";
  if (s.plan === "hope_ai") return "Hope Plus";
  if (s.plan === "own_agent") return "Hope Basic";
  return "No plan";
}
