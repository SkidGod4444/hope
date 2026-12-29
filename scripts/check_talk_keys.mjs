// The keys that tap (open the bar) and hold (talk), on each system: the core that watches them
// (core/src/keys.rs), the app (electron/talk-keys.mjs) and the pages (ui/src/keys.ts) must list the
// same ones, in the same order, with the same words.   node scripts/check_talk_keys.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TALK_KEYS, keysLabel, keysName } from "../electron/talk-keys.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");
let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};
const pairs = (text) => [...(text ?? "").matchAll(/[([]"([a-z-]+)", "([^"]+)"/g)].map((m) => [m[1], m[2]]);
const same = (a, b) => a.length > 0 && JSON.stringify(a) === JSON.stringify(b);

const rust = read("core", "src", "keys.rs");
const page = read("ui", "src", "keys.ts");
for (const [os, name] of [["darwin", "MAC_CHORDS"], ["win32", "WIN_CHORDS"]]) {
  const core = pairs(rust.match(new RegExp(`const ${name}: [^=]+= \\[([\\s\\S]*?)\\n\\];`))?.[1]);
  const ui = pairs(page.match(new RegExp(`${os}: \\[([\\s\\S]*?)\\n  \\],`))?.[1]);
  ok(same(core, TALK_KEYS[os]), `${os}: the app lists the core's keys (${core.map((k) => k[1]).join(", ")})`);
  ok(same(core, ui), `${os}: the pages list the core's keys (${ui.map((k) => k[1]).join(", ")})`);
}
ok(keysLabel("darwin", {}) === "⌥⌘" && keysLabel("win32", {}) === "Ctrl+Win", "nothing picked: ⌥⌘ on a Mac, Ctrl+Win on Windows");
ok(keysLabel("win32", { "keys.chord": "opt-cmd" }) === "Alt+Win", "picked in Settings");
ok(keysName("win32", { "keys.chord": "right-cmd" }) === "ctrl-cmd", "a Mac's choice Windows doesn't have: the usual keys");
ok(keysLabel("linux", {}) === "", "Linux has no keys to hold");
console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
