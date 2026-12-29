// Send and Buy count down on Windows, and Esc twice stops them: for real, on CI's Windows machine only
// (it opens windows, moves the pointer, clicks and presses Esc; never on a person's computer). Two
// kinds of window of other programs, with made-up words: a desktop one (WinForms), and a page in Edge,
// Chrome and Firefox (GitHub's machine has all three). The real core runs the click, the built addon reads the button's name
// and clicks, and electron/input.mjs and electron/esc-stop.mjs are the app's own, wired as in main.mjs.
//   - in a desktop window a click on Send counts down, says "Sending", and clicks only once the 3 seconds are over;
//   - in a browser it asks first, since Hope just looked at a web page (as on a Mac), and clicks only
//     after a yes; that holds for the first look ever at its window (a browser names its parts only
//     once something asks);
//   - Esc once doesn't stop it, twice does, and nothing is clicked; the window in front gets every Esc;
//   - Esc held is one press; Esc isn't looked at when there's nothing to stop;
//   - Cancel is clicked at once; a password's or a message's words never come back as a name.
//   node scripts/native.mjs && cargo build --manifest-path core/Cargo.toml && node scripts/check_countdown_live.mjs [core binary]
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createEscStop } from "../electron/esc-stop.mjs";
import { createInput } from "../electron/input.mjs";

if (process.platform !== "win32" || process.env.CI !== "true") {
  console.log("check_countdown_live: runs on CI's Windows machine only (it moves the real pointer, clicks and presses keys)");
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
const until = async (f, ms) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v || Date.now() > end) return v;
    await sleep(20);
  }
};
const TYPED = "made-up words typed in a message";
const SECRET = "made-up-password-7";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hope-countdown-live-"));

// ---------- the windows ----------

const programs = (...rest) => [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].map((d) => path.join(d ?? "C:\\", ...rest)).find((f) => fs.existsSync(f));
/** The browsers, each in a new profile: its program, and how it's told to open `url` with `profile`. */
const chromium = (url, profile) => [`--app=${url}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-position=60,60", "--window-size=420,460"];
const BROWSERS = {
  Edge: { exe: () => programs("Microsoft", "Edge", "Application", "msedge.exe"), args: chromium },
  Chrome: { exe: () => programs("Google", "Chrome", "Application", "chrome.exe"), args: chromium },
  Firefox: {
    exe: () => programs("Mozilla Firefox", "firefox.exe"),
    args: (url, profile) => {
      // No welcome, no terms, no "make me the default": the page alone.
      const off = ["browser.aboutwelcome.enabled", "browser.preonboarding.enabled", "browser.shell.checkDefaultBrowser", "datareporting.policy.dataSubmissionEnabled"];
      fs.mkdirSync(profile, { recursive: true });
      fs.writeFileSync(path.join(profile, "user.js"), off.map((k) => `user_pref("${k}", false);`).join("\n") + '\nuser_pref("browser.startup.homepage_override.mstone", "ignore");\n');
      return ["-wait-for-browser", "-no-remote", "-profile", profile, "-width", "500", "-height", "600", url];
    },
  },
};

/** A browser showing a page of the check's own; the page says where its parts are and what happened to them. */
async function browserWindow(name, retry) {
  const did = [];
  let at = null;
  const page = `<!doctype html><meta charset=utf-8><title>Made-up page</title><body style="margin:0;font:16px sans-serif">
<style>button,div,input{position:absolute;left:30px;width:200px;height:50px;box-sizing:border-box}</style>
<button id=send style="top:20px">Send</button>
<button id=buy style="top:90px" aria-label="Buy now"><svg width=30 height=30><rect width=30 height=30 /></svg></button>
<button id=cancel style="top:160px">Cancel</button>
<div id=message style="top:230px;border:1px solid" contenteditable role=textbox aria-label=Message>${TYPED}</div>
<input id=password style="top:300px" type=password aria-label=Password value="${SECRET}">
<style>.side{left:250px!important;width:120px!important;position:absolute;height:50px;border:1px solid;box-sizing:border-box}</style>
<iframe id=frame class=side style="top:20px" srcdoc="<p>words"></iframe>
<div id=dialog class=side style="top:90px" role=dialog></div>
<div id=panel class=side style="top:300px" role=tabpanel></div>
<script>
const tell = (where, what) => fetch(where, { method: "POST", body: JSON.stringify(what) });
for (const b of document.querySelectorAll("button")) b.onclick = () => tell("/did", "click " + b.id);
setTimeout(() => {
  const side = (outerWidth - innerWidth) / 2, at = {};
  const top = window.mozInnerScreenY === undefined ? outerHeight - innerHeight - side : mozInnerScreenY - screenY;
  for (const e of document.querySelectorAll("[id]")) { const r = e.getBoundingClientRect(); at[e.id] = [screenX + side + r.left + r.width / 2, screenY + top + r.top + r.height / 2]; }
  at.blank = [screenX + side + 320, screenY + top + 200];
  at.bar = [screenX + 200, screenY + 8];
  tell("/at", at);
}, 800);
</script>`;
  const server = http.createServer((q, s) => {
    let body = "";
    q.on("data", (d) => (body += d));
    q.on("end", () => {
      if (q.url === "/did") did.push({ what: JSON.parse(body), at: Date.now() });
      if (q.url === "/at") at = JSON.parse(body);
      s.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      s.end(q.method === "GET" && q.url === "/" ? page : "");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const exe = BROWSERS[name].exe();
  if (!exe) throw new Error(`${name} isn't on this machine`);
  const p = spawn(exe, BROWSERS[name].args(`http://127.0.0.1:${server.address().port}/`, path.join(tmp, retry ? name : `${name}-again`)), { stdio: "ignore" });
  const close = () => {
    spawnSync("taskkill", ["/T", "/F", "/PID", String(p.pid)], { stdio: "ignore" });
    server.close();
  };
  if (!(await until(() => at, 60_000))) {
    close();
    throw new Error(`${name}'s page didn't open within 60 s`);
  }
  return { name, at, retry, did: () => did, close };
}

/** A desktop window (WinForms), whose buttons and Esc presses are noted in a file. */
async function desktopWindow() {
  const [ps1, ready, log] = ["window.ps1", "ready.json", "did.txt"].map((f) => path.join(tmp, f));
  fs.writeFileSync(log, "");
  fs.writeFileSync(
    ps1,
    `param([string]$Ready, [string]$Log)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Fg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
}
"@
$f = New-Object System.Windows.Forms.Form
$f.Text = 'Made-up window'; $f.TopMost = $true; $f.KeyPreview = $true
$f.StartPosition = 'Manual'; $f.Left = 60; $f.Top = 60; $f.Width = 420; $f.Height = 480
$parts = [ordered]@{}
$y = 20
foreach ($n in 'send', 'cancel', 'hang') {
  $b = New-Object System.Windows.Forms.Button
  $b.Name = $n; $b.Text = '&' + $n.Substring(0, 1).ToUpper() + $n.Substring(1)
  $b.Add_Click({ Add-Content -LiteralPath $Log -Value ('click ' + $this.Name); if ($this.Name -eq 'hang') { [Threading.Thread]::Sleep(8000) } })
  $parts[$n] = $b
}
$t = New-Object System.Windows.Forms.TextBox; $t.Multiline = $true; $t.Text = '${TYPED}'; $parts['message'] = $t
$p = New-Object System.Windows.Forms.TextBox; $p.Multiline = $false; $p.UseSystemPasswordChar = $true; $p.Text = '${SECRET}'; $parts['password'] = $p
foreach ($n in $parts.Keys) { $c = $parts[$n]; $c.Left = 30; $c.Top = $y; $c.Width = 200; $c.Height = 50; $f.Controls.Add($c); $y += 70 }
$f.Add_KeyDown({ if ($_.KeyCode -eq 'Escape') { Add-Content -LiteralPath $Log -Value 'esc' } })
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 500
$timer.Add_Tick({
  $timer.Stop()
  [Fg]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [Fg]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][Fg]::SetForegroundWindow($f.Handle); $f.Activate(); [void]$parts['cancel'].Focus()
  $at = @{}
  foreach ($n in $parts.Keys) { $c = $parts[$n]; $q = $c.PointToScreen((New-Object System.Drawing.Point ([int]($c.Width / 2)), ([int]($c.Height / 2)))); $at[$n] = @($q.X, $q.Y) }
  Set-Content -LiteralPath $Ready -Value ($at | ConvertTo-Json -Compress)
})
$f.Add_Shown({ $timer.Start() })
[System.Windows.Forms.Application]::Run($f)
`,
  );
  const p = spawn("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", ps1, ready, log], { stdio: "inherit" });
  // The first window on a fresh machine compiles the C# above, which once took over 40 s (check_selection_live).
  await until(() => p.exitCode !== null || (fs.existsSync(ready) && fs.statSync(ready).size > 2), 120_000);
  if (!fs.existsSync(ready)) {
    p.kill();
    throw new Error("the desktop window didn't open within 120 s");
  }
  await sleep(500);
  const did = () => fs.readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean).map((what) => ({ what }));
  return { name: "a desktop window", at: JSON.parse(fs.readFileSync(ready, "utf8").replace(/^\uFEFF/, "")), did, close: () => p.kill() };
}

// ---------- the app's side, as main.mjs has it ----------

const core = spawn(bin, [], { env: { ...process.env, HOPE_DATA_DIR: path.join(tmp, "data"), HOPE_CHORD: "1", HOPE_APPROVAL_MIN_MS: "0" }, stdio: ["pipe", "pipe", "pipe"] });
let stderr = "";
core.stderr.on("data", (d) => (stderr += d));
const events = [];
const answers = new Map();
let nextId = 1;
const call = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    answers.set(id, (m) => (m.error ? reject(new Error(`${method}: ${JSON.stringify(m.error)}`)) : resolve(m.result)));
    core.stdin.write(JSON.stringify({ id, method, params }) + "\n");
  });
const same = (p) => p; // CI's screen is at 100%: points are pixels (check_input_live has 150%)
const input = createInput({
  addon: () => addon,
  screen: { dipToScreenPoint: same, getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
  refuseOwn: () => {},
  refuseKeyboard: () => {},
  needAccess: () => {},
  cancelled: () => false,
  stub: () => false,
});
const busy = new Set();
const escStop = createEscStop({
  arm: (on) => call("keys.escWatch", { on }).catch(() => {}),
  stop: () => {
    call("countdowns.stop", {}).catch(() => {});
    for (const id of busy) call("threads.cancel", { id }).catch(() => {});
  },
});
const working = () => escStop.update({ working: busy.size > 0, voice: "idle", speaking: false });
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const SCREEN = { width: 1920, height: 1080 };
const looks = [];
const looked = { ms: 0 };
async function onEvent(m) {
  if (m.event === "key.esc") escStop.pressed();
  if (m.event === "turn.started") busy.add(m.threadId), working();
  if (m.event === "turn.ended") busy.delete(m.threadId), working();
  if (m.event === "screen.capture") call("screen.result", { requestId: m.requestId, data: PNG, mime: "image/png", ...SCREEN, display: { x: 0, y: 0, ...SCREEN } });
  if (m.event === "input.do") {
    const began = Date.now();
    try {
      const r = await { click: input.clickAt, element: input.elementOf, front: input.frontApp }[m.kind](m);
      if (m.kind === "element") looks.push(`${JSON.stringify(r.note)} in ${(looked.ms = Date.now() - began)} ms`);
      await call("input.result", { requestId: m.requestId, note: r?.note ?? "" });
    } catch (e) {
      call("input.result", { requestId: m.requestId, error: e.message }).catch(() => {});
    }
  }
}
createInterface({ input: core.stdout }).on("line", (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (m.event) {
    m.at = Date.now();
    events.push(m);
    onEvent(m);
  } else if (answers.has(m.id)) answers.get(m.id)(m), answers.delete(m.id);
});
/** The first event called `name` since `from`, if it comes within `ms`. */
const since = (from, name, ms = 0) => until(() => events.slice(from).find((m) => m.event === name), ms);
/** An agent's click at a part of the window, after its look at the screen. */
async function agentClicks(w, part) {
  const { id } = await call("threads.create", { agent: "echo", cwd: os.tmpdir() });
  const from = events.length;
  const [x, y] = w.at[part].map(Math.round);
  await call("threads.send", { id, text: `steps look ;; click ${x} ${y} ${part}` });
  return { id, from };
}
const clicks = (w, part) => w.did().filter((d) => d.what === `click ${part}`);
const esc = async (ms = 60) => {
  addon.keyCode(0x1b, 0, true);
  await sleep(ms);
  addon.keyCode(0x1b, 0, false);
};
const pressesSince = (from) => events.slice(from).filter((m) => m.event === "key.esc").length;

const BARE = { blank: "an empty part of the page", bar: "the browser's own bar", frame: "a frame", dialog: "a dialog", panel: "a panel" };
const ASKS = "Hope just looked at a web page";
/** Send counts down (on a web page: asks), then is clicked; Cancel is clicked at once; no field's words come back. */
async function names(w) {
  const web = w.name in BROWSERS;
  const send = await agentClicks(w, "send");
  const started = await until(() => events.slice(send.from).find((m) => m.event === "countdown.started" || m.event === "approval.request"), 10_000);
  // A browser that used up the whole wait may only be on a machine that paused (CI's has, for 8 s):
  // that's tried once more, in a new window. Any other miss is a failure at once.
  if (!started && w.retry && looked.ms >= 2900) {
    console.log(`     ${w.name}: the first look took all of its time (${looks.at(-1)}); once more, in a new window`);
    return "again";
  }
  const look = `the look at it: ${looks.at(-1) ?? "none"}`;
  if (web) {
    const card = started?.event === "approval.request" && (await call("threads.get", { id: send.id })).messages.filter((m) => m.role === "approval").at(-1)?.meta;
    ok(card?.why === ASKS, `${w.name}: a click on Send asks first and says why (${card ? `"${card.why}"` : started ? "it counted down instead" : "no card"}; ${look})`);
  } else ok(started?.label === "Sending" && started?.ms === 3000, `${w.name}: a click on Send counts down 3 s, as "Sending" (${started ? `${started.label}, ${started.ms} ms` : "no countdown"}; ${look})`);
  await sleep(1500);
  ok(clicks(w, "send").length === 0, `${w.name}: nothing is clicked while it ${web ? "asks" : "counts"} (${clicks(w, "send").length})`);
  if (started?.approvalId) await call("approvals.respond", { id: started.approvalId, decision: "once" });
  await since(send.from, "turn.ended", 15_000);
  await until(() => clicks(w, "send").length, 3000);
  ok(clicks(w, "send").length === 1, `${w.name}: then it is, once (${clicks(w, "send").length})`);

  const cancel = await agentClicks(w, "cancel");
  await since(cancel.from, "turn.ended", 15_000);
  await until(() => clicks(w, "cancel").length, 3000);
  ok(clicks(w, "cancel").length === 1 && !(await since(cancel.from, "countdown.started")) && !(await since(cancel.from, "approval.request")), `${w.name}: Cancel is clicked at once (${clicks(w, "cancel").length} click; the look at it: ${looks.at(-1)})`);

  for (const part of Object.keys(w.at)) {
    const began = Date.now();
    const said = await addon.elementAt(...w.at[part].map(Math.round), 3000);
    const took = Date.now() - began;
    const wanted = { send: "“Send”", cancel: "“Cancel”", buy: "“Buy now”", password: "password field" }[part];
    const clean = !said.includes(TYPED) && !said.includes(SECRET);
    ok((!wanted || said.includes(wanted)) && clean, `${w.name}: ${part} is ${JSON.stringify(said)}${clean ? "" : ": a field's words came back"} (${took} ms)`);
    // The wait for a browser that's waking up is for that alone: not for a bare part of the page, nor
    // of the browser's own window, once it's awake.
    if (BARE[part]) ok(took < 1000, `${w.name}: ${BARE[part]} isn't waited for long (${took} ms)`);
  }
}

/** Esc twice stops a countdown, once doesn't; the window in front gets each one. */
async function escapes(w) {
  const before = clicks(w, "send").length;
  const saw = () => w.did().filter((d) => d.what === "esc").length;
  const send = await agentClicks(w, "send");
  const started = await since(send.from, "countdown.started", 8000);
  ok(!!started, "Esc: something is counting down to stop");
  await sleep(700); // Hope's own steps (the look at the button) don't count as the user's keys for a moment
  await esc();
  await sleep(150);
  ok(pressesSince(send.from) === 1 && !(await since(send.from, "countdown.ended")), `Esc once is seen, and doesn't stop it (${pressesSince(send.from)} seen)`);
  await esc();
  const ended = await since(send.from, "countdown.ended", 2000);
  ok(ended?.status === "stopped", `Esc twice stops it (${ended?.status ?? "still counting"}; ${pressesSince(send.from)} seen)`);
  await since(send.from, "turn.ended", 10_000);
  await sleep(500);
  ok(clicks(w, "send").length === before, `and nothing is clicked (${clicks(w, "send").length - before})`);
  ok((await until(() => saw() >= 2, 2000)) && saw() === 2, `the window in front got both presses (${saw()})`);

  const idle = events.length;
  await esc();
  await sleep(100);
  await esc();
  await sleep(300);
  ok(pressesSince(idle) === 0 && saw() === 4, `nothing to stop: Esc isn't looked at, and the window still gets it (${pressesSince(idle)} seen, window ${saw()})`);

  await call("keys.escWatch", { on: true });
  await sleep(100);
  const held = events.length;
  await esc(600);
  await sleep(200);
  ok(pressesSince(held) === 1, `Esc held is one press (${pressesSince(held)})`);
  await call("keys.escWatch", { on: false });
}

const stop = setTimeout(() => {
  console.log(`FAIL timed out; last events: ${JSON.stringify(events.slice(-5))}\n${stderr.slice(-1500)}`);
  process.exit(1);
}, 240_000);
const ready = await since(0, "ready", 20_000);
ok(!!ready, "the core is ready");
/** An app that's hung doesn't hold a click up for long. Last: the window is no use after it. */
async function hung(w) {
  await agentClicks(w, "hang");
  await until(() => clicks(w, "hang").length, 10_000);
  await sleep(300);
  const began = Date.now();
  const said = await addon.elementAt(...w.at.send.map(Math.round), 3000);
  const took = Date.now() - began;
  ok(clicks(w, "hang").length === 1, `${w.name}: it hangs (${clicks(w, "hang").length} click)`);
  ok(took < 1500, `${w.name}, hung: the look gives up soon (${JSON.stringify(said)}, ${took} ms)`);
}
for (const [what, open, run] of [...Object.keys(BROWSERS).map((b) => [b, (retry) => browserWindow(b, retry), [names]]), ["a desktop window", desktopWindow, [names, escapes, hung]]]) {
  for (const retry of [true, false]) {
    let w, again;
    try {
      w = await open(retry);
      for (const f of run) again = (await f(w)) === "again" || again;
    } catch (e) {
      ok(false, `${what}: the run broke: ${e.stack}`);
    } finally {
      w?.close();
    }
    if (!again) break;
  }
}
if (failed) console.log(`looks: ${looks.join(" | ")}\nlast events: ${JSON.stringify(events.slice(-6))}\ncore: ${stderr.slice(-1200)}`);
console.log(failed ? `${failed} FAILED` : "ALL PASS");
clearTimeout(stop);
core.stdin.end();
process.exit(failed ? 1 : 0);
