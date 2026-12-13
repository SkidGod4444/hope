// Every request a window makes to the core (call("…") in ui/src) is one main lets the windows make
// (ALLOWED in electron/main.mjs). A request missing there fails in the app with
// "… isn't available to the window" while every page test passes, as Move to Work did at first.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const main = fs.readFileSync(path.join(root, "electron", "main.mjs"), "utf8");
const from = main.indexOf("const ALLOWED = new Set([");
const allowed = new Set([...main.slice(from, main.indexOf("]);", from)).matchAll(/"([a-zA-Z.]+)"/g)].map((m) => m[1]));

const made = new Map(); // request -> the files that make it
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) {
      for (const m of fs.readFileSync(p, "utf8").matchAll(/\bcall(?:<[^>()]*>)?\(\s*"([a-zA-Z.]+)"/g)) {
        made.set(m[1], [...(made.get(m[1]) ?? []), path.relative(root, p)]);
      }
    }
  }
};
walk(path.join(root, "ui", "src"));

let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failed++;
};
check(allowed.size > 20, `main lets the windows make ${allowed.size} requests`);
check(made.size > 20, `the windows make ${made.size} requests`);
check(made.has("threads.job"), "Move to … (threads.job) is one of them");
for (const [method, files] of [...made].sort()) check(allowed.has(method), `${method} is allowed (${[...new Set(files)].join(", ")})`);
if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log("ALL PASS");
