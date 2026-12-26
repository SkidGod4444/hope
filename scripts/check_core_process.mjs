// The core's process ending however it does (it crashed, or never started: not executable, gone),
// and a write after it's gone (EPIPE), reach the app as one "the core stopped" (electron/core-process.mjs)
// instead of an uncaught 'error': Electron's "JavaScript error in the main process" box, with ⌥⌘
// dead behind it (the core watches the keys).
//   node scripts/check_core_process.mjs
import { EventEmitter } from "node:events";
import * as coreProcess from "../electron/core-process.mjs";
const { watchCore } = coreProcess;

let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};
const fakeChild = () => Object.assign(new EventEmitter(), { stdin: new EventEmitter() });
const quietly = (f) => {
  try {
    f();
    return null;
  } catch (e) {
    return e;
  }
};

{
  // Not executable (EACCES): Node says 'error', and no 'exit' follows.
  const c = fakeChild();
  const gone = [];
  watchCore(c, (why) => gone.push(why), () => {});
  const thrown = quietly(() => c.emit("error", Object.assign(new Error("spawn EACCES"), { code: "EACCES" })));
  ok(!thrown && gone.length === 1 && /EACCES/.test(gone[0]), `a core that can't start: told once, nothing thrown (${thrown?.message ?? gone})`);
}
{
  // Crashed mid-reply: a call writes to its input before 'exit' arrives (EPIPE), then it exits.
  const c = fakeChild();
  const gone = [];
  watchCore(c, (why) => gone.push(why), () => {});
  const thrown = quietly(() => c.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" })));
  c.emit("exit", null, "SIGSEGV");
  c.emit("close", null, "SIGSEGV");
  ok(!thrown && gone.length === 1 && gone[0] === "SIGSEGV", `crashed: the write after it is no error box, and it's told once (${thrown?.message ?? JSON.stringify(gone)})`);
}
{
  const c = fakeChild();
  const gone = [];
  watchCore(c, (why) => gone.push(why), () => {});
  c.emit("exit", 0, null);
  ok(gone.length === 1 && gone[0] === 0, "a normal exit: told once, with its code");
}

{
  // What the core asks of the app alone never reaches a window: typed and dictated text, a new
  // event's title, what's selected (#79). What pages draw from still does.
  const goes = (event) => coreProcess.forWindows?.({ event, text: "my password" });
  for (const e of ["input.do", "input.cancel", "calendar.request", "selection.request", "location.request", "screen.capture"]) ok(goes(e) === false, `${e} stays in the app, never sent to a window`);
  for (const e of ["message.delta", "turn.ended", "approval.request", "voice.state", "prefs.updated"]) ok(goes(e) === true, `${e} still reaches the windows`);
}

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
