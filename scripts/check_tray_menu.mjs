// The menu bar menu (electron/tray-menu.mjs): short, with what Hope is doing first. Everything else
// lives in Settings. Run: node scripts/check_tray_menu.mjs
import { trayItems } from "../electron/tray-menu.mjs";

let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};
const base = { mac: true, keys: "⌥⌘", plan: "hope_ai", topUp: "none", need: 0, busy: 0, newer: null, coreDown: false };
const labels = (s) => trayItems({ ...base, ...s }).filter((i) => i.type !== "separator").map((i) => i.label);
const item = (s, id) => trayItems({ ...base, ...s }).find((i) => i.id === id);

const idle = labels({});
ok(idle.length <= 6, `idle: at most 6 items (${idle.length}: ${idle.join(" | ")})`);
for (const id of ["status", "ask", "open", "settings", "quit"]) ok(!!item({}, id), `idle has "${id}"`);
ok(!trayItems(base).some((i) => i.submenu), "no submenus (theme, bar position, shortcuts and engine are in Settings)");
for (const gone of ["Theme", "Bar position", "Shortcuts", "Engine for new agents", "Permissions…", "Set up Hope…", "Show last answer"])
  ok(!idle.some((l) => l.startsWith(gone)), `"${gone}" is not in the menu`);

ok(item({}, "status").enabled === false, "the status line is a line, not a button");
ok(item({}, "status").label === "Hope Plus", `status: the plan when idle ("${item({}, "status").label}")`);
ok(item({ plan: "own_agent" }, "status").label === "Hope Basic", "status: own-agent plan");
ok(item({ plan: null }, "status").label === "No plan", "status: no plan");
ok(item({ busy: 2 }, "status").label === "Working on 2 tasks", "status: working beats the plan");
ok(item({ busy: 1 }, "status").label === "Working on a task", "status: one task");
ok(item({ need: 3, busy: 1 }, "status").label === "Needs approval", "status: approval beats working");
ok(item({ topUp: "card_failed" }, "status").label === "Card declined: credits paused", "status: a declined card says so");

ok(item({}, "ask").sublabel === "Tap ⌥⌘ to ask, hold to talk", `ask: the keys in its sublabel (${item({}, "ask").sublabel})`);
ok(item({ plan: "own_agent" }, "ask").sublabel === "Tap ⌥⌘ to ask", `ask: Hope Basic has no voice, so no talking (${item({ plan: "own_agent" }, "ask").sublabel})`);
// Windows has no second line in a menu: the keys are in the item's own words.
const win = { mac: false, keys: "Ctrl+Win" };
ok(item(win, "ask").label === "Ask Hope (tap Ctrl+Win, hold to talk)", `Windows: the keys are in the words (${item(win, "ask").label})`);
ok(item({ ...win, plan: "own_agent" }, "ask").label === "Ask Hope (tap Ctrl+Win)", "Windows, Hope Basic: no talking");
ok(item({ mac: false, keys: "" }, "ask").label === "Ask Hope", "no keys to hold: just Ask Hope");
ok(!item({}, "approvals") && !item({}, "stop"), "idle: no approvals or stop line");
ok(item({ need: 2 }, "approvals")?.label === "2 awaiting approval", "approvals line when some wait");
ok(item({ busy: 1 }, "stop")?.label === "Stop agent" && item({ busy: 3 }, "stop")?.label === "Stop all 3 agents", "stop line while working");
ok(item({ newer: "0.4.0" }, "update")?.label === "Hope 0.4.0 is available…", "an update line only when there is one");
ok(!item({}, "update"), "no update line otherwise");
ok(item({}, "settings").accelerator === "Command+," && item({}, "quit").accelerator === "Command+Q", "⌘, and ⌘Q");

const down = trayItems({ ...base, coreDown: true });
ok(down[0].id === "restart", "Hope stopped: Restart comes first");

const seps = trayItems({ ...base, need: 1, busy: 1, newer: "0.4.0" });
ok(seps[0].type !== "separator" && seps.at(-1).type !== "separator", "no separator at either end");
ok(!seps.some((s, i) => s.type === "separator" && seps[i + 1]?.type === "separator"), "no two separators in a row");

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
