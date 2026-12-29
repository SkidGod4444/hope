// The browser's front tab on Windows, for real, on CI's Windows machine only (it opens windows): Chrome,
// Edge and Firefox, with pages of the check's own. The real core asks, the built addon reads, and
// electron/browsers.mjs and electron/input.mjs are the app's own, wired as in main.mjs.
//   - nothing open: said so, and no browser is started;
//   - a normal window: its title and whole address, whatever the page calls itself;
//   - a private or guest window: refused, with nothing of the page said, also with a normal one behind it;
//   - Firefox: refused, saying why; a browser named that isn't open: not started;
//   - neither the title nor the address in the core's log or the activity log.
//   node scripts/native.mjs && cargo build --manifest-path core/Cargo.toml && node scripts/check_tab_live.mjs [core binary]
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { browsersNow } from "../electron/browsers.mjs";
import { createInput } from "../electron/input.mjs";

if (process.platform !== "win32" || process.env.CI !== "true") {
  console.log("check_tab_live: runs on CI's Windows machine only (it opens and closes browsers)");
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
    await sleep(50);
  }
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hope-tab-live-"));

// ---------- the pages and the browsers ----------
const asked = [];
const server = http.createServer((q, s) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname !== "/favicon.ico") asked.push(q.url);
  s.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  s.end(`<!doctype html><meta charset=utf-8><title>${u.searchParams.get("title") ?? ""}</title><h1>words of the page</h1><p>more words`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const page = (title, code) => `http://127.0.0.1:${server.address().port}/made-up?title=${encodeURIComponent(title)}&code=${code}#part`;
const find = (...rest) => [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].map((d) => path.join(d ?? "C:\\", ...rest)).find((f) => fs.existsSync(f));
const EXE = {
  Chrome: find("Google", "Chrome", "Application", "chrome.exe"),
  Edge: find("Microsoft", "Edge", "Application", "msedge.exe"),
  Firefox: find("Mozilla Firefox", "firefox.exe"),
};
const started = [];
/** Opens `url` in a browser (`how`: --incognito…) and waits for the page to be asked for and drawn. */
async function open(name, profile, url, ...how) {
  const dir = path.join(tmp, profile);
  let args = [`--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", ...how, url];
  if (name === "Firefox") {
    fs.mkdirSync(dir, { recursive: true });
    const off = ["browser.aboutwelcome.enabled", "browser.preonboarding.enabled", "browser.shell.checkDefaultBrowser", "datareporting.policy.dataSubmissionEnabled"];
    fs.writeFileSync(path.join(dir, "user.js"), off.map((k) => `user_pref("${k}", false);`).join("\n") + '\nuser_pref("browser.startup.homepage_override.mstone", "ignore");\n');
    args = ["-no-remote", "-profile", dir, url];
  }
  const p = spawn(EXE[name], args, { stdio: "ignore" });
  started.push(p);
  const code = /code=([^#]+)/.exec(url)[1];
  if (!(await until(() => asked.some((a) => a.includes(code)), 60_000))) throw new Error(`${name} didn't open the page within 60 s`);
  await sleep(1500);
}
async function closeAll() {
  for (const p of started.splice(0)) spawnSync("taskkill", ["/T", "/F", "/PID", String(p.pid)], { stdio: "ignore" });
  await until(() => JSON.parse(addon.openBrowsers()).length === 0, 10_000);
}

// ---------- the app's side, as main.mjs has it ----------
const core = spawn(bin, [], { env: { ...process.env, HOPE_DATA_DIR: path.join(tmp, "data"), HOPE_APPROVAL_MIN_MS: "0" }, stdio: ["pipe", "pipe", "pipe"] });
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
const usual = async () => ({ path: EXE.Edge, name: "Microsoft Edge" });
const input = createInput({
  addon: () => addon, screen: {}, refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
  webBrowsers: () => browsersNow(addon, usual),
});
const LOOKS = { browsers: input.browsersHere, tab: input.frontTab };
createInterface({ input: core.stdout }).on("line", async (line) => {
  const m = JSON.parse(line);
  if (!m.event) return answers.get(m.id)?.(m), answers.delete(m.id);
  events.push(m);
  if (m.event !== "input.do") return;
  try {
    const r = await LOOKS[m.kind](m);
    await call("input.result", { requestId: m.requestId, data: r.data });
  } catch (e) {
    call("input.result", { requestId: m.requestId, error: e.message }).catch(() => {});
  }
});
let chat;
/** What the agent gets when it reads the front tab (of `browser`, when named), and how long that took. */
async function read(browser) {
  const from = events.length;
  const began = Date.now();
  await call("threads.send", { id: chat, text: `ftab ${JSON.stringify(browser ? { browser } : {})}` });
  await until(() => events.slice(from).some((m) => m.event === "turn.ended"), 30_000);
  const said = (await call("threads.get", { id: chat })).messages.filter((m) => m.role === "tool").at(-1)?.meta ?? {};
  return { status: said.status, out: said.output ?? "", ms: Date.now() - began };
}
const short = (r) => `${r.status}, ${r.ms} ms: ${JSON.stringify(r.out.slice(0, 260))}`;

try {
  if (!(await until(() => events.some((m) => m.event === "ready"), 15_000))) throw new Error(`the core didn't start: ${stderr.slice(-500)}`);
  chat = (await call("threads.create", { agent: "echo", cwd: os.tmpdir() })).id;
  await call("threads.send", { id: chat, text: "what's this page about?" });
  await until(() => events.some((m) => m.event === "turn.ended"), 15_000);

  let r = await read();
  ok(r.status === "failed" && /No browser Hope can read is open/.test(r.out) && !JSON.parse(addon.openBrowsers()).length, `nothing open: said so, and nothing started (${short(r)})`);
  r = await read("Chrome");
  ok(r.status === "failed" && /Google Chrome isn't open/.test(r.out), `a browser that isn't open isn't started (${short(r)})`);

  const WAYS = { Chrome: ["--incognito", "--guest"], Edge: ["--inprivate", "--guest"] };
  for (const [name, [hidden, guest]] of Object.entries(WAYS)) {
    const title = "Plans (Incognito) [InPrivate] – नमस्ते";
    const url = page(title, `${name}-NORMAL-1`);
    await open(name, name, url, "--new-window");
    r = await read();
    ok(r.status === "done" && r.out.includes(`Title: ${title}`) && r.out.includes(`Address: ${url}`), `${name}: a normal window's title and whole address (${short(r)})`);
    r = await read(name);
    ok(r.status === "done" && r.out.includes(url), `${name}: by its name too (${short(r)})`);

    const secret = `${name}-PRIVATE-2`;
    await open(name, name, page("Hidden page", secret), hidden);
    r = await read();
    ok(r.status === "failed" && /is private/.test(r.out) && !/Hidden|PRIVATE-2|NORMAL-1/.test(r.out), `${name}: a private window, a normal one behind it: refused, nothing of either said (${short(r)})`);
    await closeAll();
    await open(name, `${name}-guest`, page("Guest page", `${name}-GUEST-3`), guest);
    r = await read(name);
    ok(r.status === "failed" && /is private/.test(r.out) && !/Guest page|GUEST-3/.test(r.out), `${name}: a guest's window: refused (${short(r)})`);
    await closeAll();
  }
  await open("Firefox", "Firefox", page("Fox page", "Fox-4"));
  r = await read("Firefox");
  ok(r.status === "failed" && /Firefox can't tell Hope which windows are private/.test(r.out) && !/Fox page|Fox-4/.test(r.out), `Firefox: refused, saying why (${short(r)})`);

  const kept = JSON.stringify(await call("ledger.list")) + stderr;
  ok(!/made-up\?|NORMAL-1|PRIVATE-2|GUEST-3|Hidden page|Plans/.test(kept), "no address or title in the activity log or the core's log");
} catch (e) {
  ok(false, e.message);
} finally {
  await closeAll();
  core.kill();
  server.close();
}
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
