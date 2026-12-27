// Tap Ctrl+Win to open Hope, hold it to talk (Windows), for real: the core watches the keys the way the
// app runs it (HOPE_CHORD=1), and this presses real ones from outside it. On CI's Windows machine only.
//   - held, listening starts, and ends when it's let go; a tap is a tap;
//   - whichever key goes up first, the Start menu stays shut, and the window in front keeps the keyboard;
//   - with another key, or after a change to other keys in Settings, nothing starts;
//   - Right Ctrl alone still dictates, never talks; Esc is still looked for.
//   node scripts/native.mjs && cargo build --manifest-path core/Cargo.toml && node scripts/check_talk_keys_live.mjs [core binary]
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32" || process.env.CI !== "true") {
  console.log("check_talk_keys_live: runs on CI's Windows machine only (it presses real keys)");
  process.exit(0);
}
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const bin = process.argv[2] ?? path.join(root, "core", "target", "debug", "hope-core.exe");
const addon = createRequire(import.meta.url)(path.join(root, "native", "hope_native.node"));
let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Virtual keys; the Windows keys and the right-hand Ctrl are extended ones. F15: nothing acts on it.
const K = { ctrl: [0xa2, 0], rctrl: [0xa3, 1], win: [0x5b, 1], alt: [0xa4, 0], shift: [0xa0, 0], f15: [0x7e, 0], esc: [0x1b, 0] };
const down = new Set();
const press = (k, on) => {
  addon.keyCode(K[k][0], K[k][1], on);
  if (on) down.add(k);
  else down.delete(k);
};
process.on("exit", () => [...down].forEach((k) => press(k, false)));

const data = fs.mkdtempSync(path.join(os.tmpdir(), "hope-talk-keys-"));
const core = spawn(bin, [], { env: { ...process.env, HOPE_DATA_DIR: data, HOPE_CHORD: "1" }, stdio: ["pipe", "pipe", "inherit"] });
const events = [];
createInterface({ input: core.stdout }).on("line", (line) => {
  try {
    const m = JSON.parse(line);
    if (m.event) events.push(m);
  } catch {}
});
const waitFor = async (pred, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) {
    const m = events.find(pred);
    if (m) return m;
  }
  throw new Error(`timed out; events: ${JSON.stringify(events.slice(-5))}`);
};
const said = (from, event) => events.slice(from).filter((m) => m.event === event).map((m) => m.kind);
/** Keys pressed in order, held, and let go in `up` order; then what the core said. */
async function keys(order, { hold, up = [...order].reverse(), then = null }) {
  const from = events.length;
  for (const k of order) {
    press(k, true);
    await sleep(40);
  }
  if (then) {
    press(then, true);
    await sleep(60);
    press(then, false);
  }
  await sleep(hold);
  const held = said(from, "chord");
  for (const k of up) {
    press(k, false);
    await sleep(40);
  }
  await sleep(700);
  return { held, all: said(from, "chord"), dictation: said(from, "dictation") };
}
const front = () => path.win32.basename(JSON.parse(addon.frontProgram() || '{"path":""}').path).toLowerCase();
const is = (a, ...b) => JSON.stringify(a) === JSON.stringify(b);

const note = spawn("notepad.exe", [], { stdio: "ignore" });
try {
  const ready = await waitFor((m) => m.event === "chord.ready");
  ok(ready.available === true && ready.keys === "Ctrl+Win", `the core listens for Ctrl+Win (${JSON.stringify(ready)})`);
  for (const end = Date.now() + 15_000; front() !== "notepad.exe" && Date.now() < end; ) await sleep(100);
  ok(front() === "notepad.exe", `Notepad is in front (${front()})`);
  // The check itself: the Windows key alone does open Start here, so "it stayed shut" means something.
  await keys(["win"], { hold: 60 });
  await sleep(800);
  const start = front();
  ok(start !== "notepad.exe", `the Windows key alone opens Start (${start} came in front)`);
  press("esc", true);
  press("esc", false);
  await sleep(1000);
  ok(front() === "notepad.exe", `and Esc closes it (${front()})`);

  for (const [order, up] of [[["ctrl", "win"], ["win", "ctrl"]], [["ctrl", "win"], ["ctrl", "win"]], [["win", "ctrl"], ["win", "ctrl"]], [["win", "ctrl"], ["ctrl", "win"]]]) {
    const r = await keys(order, { hold: 700, up });
    const how = `${order.join("+")}, ${up[0]} up first`;
    ok(is(r.held, "hold-start") && is(r.all, "hold-start", "hold-end"), `held 0.7 s (${how}): it listens while held (${r.all})`);
    ok(r.dictation.length === 0 && front() === "notepad.exe", `Start stays shut, nothing is dictated (${front()} in front, ${r.dictation})`);
    const t = await keys(order, { hold: 60, up });
    ok(is(t.all, "tap") && front() === "notepad.exe", `tapped (${how}): a tap (${t.all}; ${front()} in front)`);
  }
  const quick = await keys(["ctrl", "win"], { hold: 500, then: "f15" });
  ok(quick.all.length === 0, `with another key: nothing (${quick.all})`);
  for (const k of [["ctrl", "alt"], ["ctrl"], ["ctrl", "shift", "win"]]) {
    const r = await keys(k, { hold: 600 });
    ok(r.all.length === 0, `${k.join("+")}: nothing (${r.all})`);
  }
  const right = await keys(["rctrl"], { hold: 700 });
  ok(right.all.length === 0 && is(right.dictation, "hold-start", "hold-end"), `Right Ctrl alone dictates, as before (${right.all} / ${right.dictation})`);

  core.stdin.write(JSON.stringify({ id: 1, method: "prefs.set", params: { key: "keys.chord", value: "opt-cmd" } }) + "\n");
  await waitFor((m) => m.event === "chord.keys" && m.keys === "Alt+Win");
  await sleep(100);
  const [old, now] = [await keys(["ctrl", "win"], { hold: 600 }), await keys(["alt", "win"], { hold: 600 })];
  ok(old.all.length === 0 && is(now.all, "hold-start", "hold-end"), `Alt+Win picked: Ctrl+Win no longer, Alt+Win does (${old.all} / ${now.all})`);
  ok(front() === "notepad.exe", `and Start stays shut (${front()})`);

  core.stdin.write(JSON.stringify({ id: 2, method: "keys.escWatch", params: { on: true } }) + "\n");
  await sleep(200);
  const from = events.length;
  press("esc", true);
  await sleep(60);
  press("esc", false);
  await sleep(200);
  ok(events.slice(from).filter((m) => m.event === "key.esc").length === 1, "Esc is still looked for");
} catch (e) {
  ok(false, e.message);
} finally {
  core.stdin.end();
  note.kill();
  spawn("taskkill", ["/F", "/IM", "notepad.exe"], { stdio: "ignore" });
}
console.log(failed ? `${failed} FAILED` : "ALL PASS");
setTimeout(() => process.exit(failed ? 1 : 0), 300);
