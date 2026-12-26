// Activity's words (ui/src/activity-words.ts): every action and decision the core can write to its
// ledger reads as plain words, never a code name; paths say where in a few characters.
// `bun scripts/check_activity.ts`
import fs from "node:fs";
import path from "node:path";
import { decided, place, what } from "../ui/src/activity-words";

const core = path.join(import.meta.dir, "..", "core", "src");
const read = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? read(path.join(dir, e.name)) : e.name.endsWith(".rs") && e.name !== "tests.rs" ? [fs.readFileSync(path.join(dir, e.name), "utf8").split(/#\[cfg\(test\)\]\s*mod \w+ \{/)[0]] : []));
const source = read(core);

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(got)} (want ${JSON.stringify(want)})`}`);
};

const keys = [...fs.readFileSync(path.join(core, "policy.rs"), "utf8").matchAll(/Action::\w+ => "([a-z-]+)",/g)].map((m) => m[1]);
const others = source.flatMap((s) => [...s.matchAll(/ledger_add\(\s*[^,]+(?:\([^)]*\))?,\s*"([a-z-]+)"/g)].map((m) => m[1]));
const actions = [...new Set([...keys, ...others])];
eq("the core's actions were found", keys.length >= 35 && ["bot", "schedule", "fix", "undo", "backup"].every((a) => actions.includes(a)), true);
eq("every action has a name of its own", actions.filter((a) => what(a) === a || /-/.test(what(a))), []);
eq("and it fits its column", actions.filter((a) => what(a).length > 18), []);

const decisions = [...new Set(source.flatMap((s) => [...s.matchAll(/"((?:allowed|approved|blocked|declined|stopped by|not done|no answer)[^"\\{]*)"/g)].map((m) => m[1])))].filter((d) => !/[.;]|, /.test(d));
eq("the core's decisions were found", decisions.length >= 15, true);
eq("every decision is a few plain words", decisions.filter((d) => !/^[A-Z]/.test(decided(d)) || /[()_]/.test(decided(d)) || decided(d).length > 26), []);

eq("a file in the chat's own folder", place("/Users/me/Library/Application Support/Hope/workspaces/0123456789abcdef0123456789abcdef/dunes.md", "write-file"), "dunes.md");
eq("the chat's own folder itself", place("/Users/me/Library/Application Support/Hope/workspaces/0123456789abcdef0123456789abcdef", "list-folder"), "its own folder");
eq("a file at home", place("/Users/me/Documents/plan.md", "read-file"), "~/Documents/plan.md");
eq("a deep one keeps its name and its folder", place("/Users/me/Documents/work/2026/clients/acme/contracts/final/plan.md", "read-file"), "~/Documents/…/final/plan.md");
eq("a command is as it was run", place("ls /Users/me/Documents", "run-command"), "ls /Users/me/Documents");
eq("a setting names what it's about", place("read-file", "settings"), what("read-file"));

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
