// Checks electron/input.mjs for each system with a fake addon (nothing reaches a real mouse or
// keyboard): the points it posts, the key codes it sends, the order modifiers go down and up, and
// that a stopped or taken run stops. `node scripts/check_input.mjs`
import { createInput } from "../electron/input.mjs";

let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

function rig(platform, { cursor = { x: 0, y: 0 }, cancelled = () => false, admin = () => 0, adminFront = () => 0, glide = () => 0, refuseOwn = () => {}, keyCodeFor } = {}) {
  const calls = [];
  const addon = {
    postEventAccess: () => true,
    // macOS's and Windows' glides don't take the cancel callback: it's ignored here as there.
    pointerGlide: async (x, y, held) => (calls.push(["glide", x, y, held]), glide(x, y, held)),
    pointerPress: async (x, y, right, count) => (calls.push(["press", x, y, right, count]), 0),
    pointerButton: (x, y, down) => (calls.push(["button", x, y, down]), true),
    scrollAt: async (x, y, dx, dy, n) => (calls.push(["scroll", x, y, dx, dy, n]), 0),
    keyText: (t, down) => (calls.push(["text", t, down]), true),
    keyCode: (code, flags, down) => (calls.push(["key", code, flags, down]), true),
    adminAt: (x, y) => admin(x, y),
    adminFront: () => adminFront(),
    ...(keyCodeFor ? { keyCodeFor } : {}),
  };
  const screen = {
    getCursorScreenPoint: () => cursor,
    dipToScreenPoint: (p) => ({ x: Math.round(p.x * 1.5), y: Math.round(p.y * 1.5) }),
    getDisplayNearestPoint: () => ({ scaleFactor: 2 }),
  };
  const input = createInput({
    addon: () => addon,
    screen,
    platform,
    refuseOwn,
    refuseKeyboard: () => {},
    needAccess: () => {},
    cancelled,
    stub: () => false,
  });
  return { input, calls };
}
const keys = (calls) => calls.filter((c) => c[0] === "key").map(([, code, flags, down]) => `${down ? "↓" : "↑"}${code.toString(16)}${flags ? `/${flags.toString(16)}` : ""}`).join(" ");

// Points: macOS as given, Windows through the display's scale, Linux × its scale factor.
for (const [platform, want] of [["darwin", [100, 50]], ["win32", [150, 75]], ["linux", [200, 100]]]) {
  const { input, calls } = rig(platform);
  await input.clickAt({ x: 100, y: 50 });
  const g = calls.find((c) => c[0] === "glide");
  const p = calls.find((c) => c[0] === "press");
  ok(g[1] === want[0] && g[2] === want[1] && p[1] === want[0] && p[2] === want[1], `${platform}: a click lands at ${want} (${JSON.stringify(calls)})`);
}

// Windows: an app run as administrator (Windows would drop the input and say nothing) is refused
// before the pointer moves; "can't tell" (-1) goes ahead; other systems never ask.
{
  const { input, calls } = rig("win32", { admin: (x) => (x >= 300 ? 1 : 0) });
  const err = await input.clickAt({ x: 250, y: 50 }).then(() => null, (e) => e.message);
  ok(/administrator/.test(err ?? "") && !calls.length, `win32: a click on an admin window is refused, nothing moved (${err}; ${calls.length} calls)`);
  const drop = await input.dragFrom({ x1: 10, y1: 10, x2: 250, y2: 10 }).then(() => null, (e) => e.message);
  ok(/administrator/.test(drop ?? "") && !calls.length, `win32: a drag onto an admin window is refused (${drop})`);
  await input.clickAt({ x: 100, y: 50 });
  ok(calls.some((c) => c[0] === "press"), "win32: an ordinary window is clicked");
}
{
  const { input, calls } = rig("win32", { admin: () => -1, adminFront: () => -1 });
  await input.clickAt({ x: 100, y: 50 });
  await input.typeText({ text: "ok" });
  ok(calls.some((c) => c[0] === "press") && calls.some((c) => c[0] === "text"), "win32: can't tell goes ahead");
}
{
  const { input, calls } = rig("win32", { adminFront: () => 1 });
  const err = await input.typeText({ text: "secret" }).then(() => null, (e) => e.message);
  const keyErr = await input.pressKeys({ key: "t", mods: ["ctrl"], times: 1 }).then(() => null, (e) => e.message);
  ok(/administrator/.test(err ?? "") && /administrator/.test(keyErr ?? "") && !calls.length, `win32: typing and keys into an admin app are refused (${err})`);
}
{
  const { input, calls } = rig("darwin", { admin: () => 1, adminFront: () => 1 });
  await input.clickAt({ x: 100, y: 50 });
  await input.typeText({ text: "ok" });
  ok(calls.some((c) => c[0] === "press") && calls.some((c) => c[0] === "text"), "darwin: the Windows check never runs");
}

// Shortcuts.
{
  const { input, calls } = rig("darwin");
  await input.pressKeys({ key: "t", mods: ["shift", "cmd"], times: 1 });
  ok(keys(calls) === "↓11/120000 ↑11/120000", `darwin: ⇧⌘T is one key with flags (${keys(calls)})`);
}
{
  const { input, calls } = rig("win32");
  await input.pressKeys({ key: "t", mods: ["ctrl", "shift"], times: 1 });
  ok(keys(calls) === "↓11 ↓10 ↓54 ↑54 ↑10 ↑11", `win32: Ctrl+Shift+T presses the modifiers around the key (${keys(calls)})`);
}
{
  const { input, calls } = rig("win32");
  await input.pressKeys({ key: "down", mods: [], times: 2 });
  ok(keys(calls) === "↓28/1 ↑28/1 ↓28/1 ↑28/1", `win32: the arrow is an extended key, twice (${keys(calls)})`);
}
{
  const { input, calls } = rig("win32");
  await input.pressKeys({ key: "r", mods: ["win"], times: 1 });
  ok(keys(calls) === "↓5b/1 ↓52 ↑52 ↑5b/1", `win32: Win+R (${keys(calls)})`);
}
{
  const { input, calls } = rig("linux");
  await input.pressKeys({ key: "f5", mods: ["ctrl", "option"], times: 1 });
  ok(keys(calls) === "↓ffe3 ↓ffe9 ↓ffc2 ↑ffc2 ↑ffe9 ↑ffe3", `linux: Ctrl+Alt+F5 as key symbols (${keys(calls)})`);
}
{
  const { input, calls } = rig("linux");
  await input.pressKeys({ key: "enter", mods: [], times: 1 });
  ok(keys(calls) === "↓ff0d ↑ff0d", `linux: Return (${keys(calls)})`);
}

// Typing: characters as text, a new line as Return.
for (const [platform, enter] of [["darwin", "24"], ["win32", "d"], ["linux", "ff0d"]]) {
  const { input, calls } = rig(platform);
  await input.typeText({ text: "hé\nx", requestId: "r" });
  const text = calls.filter((c) => c[0] === "text" && c[2]).map((c) => c[1]).join("");
  ok(text === "héx" && keys(calls) === `↓${enter} ↑${enter}`, `${platform}: typing sends "héx" and Return between (${text}; ${keys(calls)})`);
}

// A modifier that went down always comes up, even when the key itself fails.
{
  const calls = [];
  const broken = createInput({
    addon: () => ({ keyCode: (code, flags, down) => (calls.push(["key", code, flags, down]), code !== 0x54) }),
    screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
    platform: "win32",
    refuseOwn: () => {},
    refuseKeyboard: () => {},
    needAccess: () => {},
    cancelled: () => false,
    stub: () => false,
  });
  let threw = false;
  try {
    await broken.pressKeys({ key: "t", mods: ["ctrl"], times: 1 });
  } catch {
    threw = true;
  }
  ok(threw && keys(calls) === "↓11 ↓54 ↑11", `win32: a failed key still lets Ctrl go (${keys(calls)})`);
}

// Stopped and taken.
{
  const { input, calls } = rig("linux", { cancelled: () => true });
  let msg = "";
  try {
    await input.typeText({ text: "abc", requestId: "r" });
  } catch (e) {
    msg = e.message;
  }
  ok(/Stopped/.test(msg) && calls.length === 0, `a cancelled request types nothing (${msg})`);
}
{
  let cursor = { x: 0, y: 0 };
  const r = rig("win32");
  const moving = createInput({
    addon: () => ({ keyText: (t, d) => (r.calls.push(["text", t, d]), (cursor = { x: 100, y: 0 }), true) }),
    screen: { getCursorScreenPoint: () => cursor },
    platform: "win32",
    refuseOwn: () => {},
    refuseKeyboard: () => {},
    needAccess: () => {},
    cancelled: () => false,
    stub: () => false,
  });
  let msg = "";
  try {
    await moving.typeText({ text: "abc", requestId: "r" });
  } catch (e) {
    msg = e.message;
  }
  ok(/moved the mouse/.test(msg) && r.calls.filter((c) => c[2]).length === 1, `typing stops when the user moves the mouse (${msg})`);
}

// macOS: a shortcut's letter is found on the keyboard layout in use (the addon's keyCodeFor). On a
// French (AZERTY) Mac the US place for A (code 0) types Q: "⌘A" sent there was ⌘Q, quitting the app.
{
  const AZERTY = { a: 12, q: 0, z: 13, w: 6 };
  const fr = rig("darwin", { keyCodeFor: (ch) => AZERTY[ch] ?? -1 });
  await fr.input.pressKeys({ key: "a", mods: ["cmd"], times: 1 });
  await fr.input.pressKeys({ key: "z", mods: ["cmd"], times: 1 });
  ok(keys(fr.calls) === "↓c/100000 ↑c/100000 ↓d/100000 ↑d/100000", `darwin AZERTY: ⌘A and ⌘Z on the keys that type them (${keys(fr.calls)})`);
  // A key the layout has no place for, and the named keys, keep their places.
  const none = rig("darwin", { keyCodeFor: () => -1 });
  await none.input.pressKeys({ key: "t", mods: ["cmd"], times: 1 });
  await none.input.pressKeys({ key: "enter", mods: [], times: 1 });
  ok(keys(none.calls) === "↓11/100000 ↑11/100000 ↓24 ↑24", `darwin: no place found: the US place; Enter as always (${keys(none.calls)})`);
}

// A drag called off with the button down never drops where the pointer happens to be: it goes back
// to where it began and lets go there (the drag undone). A drag that goes through drops at its end.
{
  const lastUp = (calls) => calls.filter((c) => c[0] === "button" && c[3] === false).map((c) => `${c[1]},${c[2]}`).pop();
  const fine = rig("darwin");
  await fine.input.dragFrom({ x1: 10, y1: 10, x2: 250, y2: 40 });
  ok(lastUp(fine.calls) === "250,40", `darwin: a drag drops at its end (${lastUp(fine.calls)})`);
  // A Hope window came up at the drop point while the pointer was on its way.
  let looks = 0;
  const own = rig("darwin", { cursor: { x: 250, y: 40 }, refuseOwn: (x, y, verb) => {
    if (++looks === 4) throw new Error(`Hope's own window is there: it never ${verb} it.`);
  } });
  const ownErr = await own.input.dragFrom({ x1: 10, y1: 10, x2: 250, y2: 40 }).then(() => null, (e) => e.message);
  ok(/own window/.test(ownErr ?? "") && lastUp(own.calls) === "10,10", `darwin: Hope's window at the drop: let go where it began (${lastUp(own.calls)}; ${ownErr})`);
  // The user took the mouse mid-drag (the glide answers 2) and moved it to 600,500.
  const taken = rig("darwin", { cursor: { x: 600, y: 500 }, glide: (x, y, held) => (held && x === 250 ? 2 : 0) });
  const takenErr = await taken.input.dragFrom({ x1: 10, y1: 10, x2: 250, y2: 40 }).then(() => null, (e) => e.message);
  ok(/moved the mouse/.test(takenErr ?? "") && lastUp(taken.calls) === "10,10", `darwin: taken mid-drag: not dropped where the hand went (${lastUp(taken.calls)})`);
  // The chat stopped while the pointer was on its way: macOS's glide can't hear it, so it's looked at
  // after the glide, before anything is dropped.
  let gaveUp = false;
  const stopped = rig("darwin", { cursor: { x: 250, y: 40 }, cancelled: () => gaveUp, glide: (x, y, held) => ((gaveUp ||= held), 0) });
  const stopErr = await stopped.input.dragFrom({ x1: 10, y1: 10, x2: 250, y2: 40, requestId: "r1" }).then(() => null, (e) => e.message);
  ok(/^Stopped/.test(stopErr ?? "") && lastUp(stopped.calls) === "10,10", `darwin: stopped mid-drag: not dropped (${lastUp(stopped.calls)}; ${stopErr})`);
}

// Wayland: electron/wayland.mjs stands in for the addon. Its answers are promises (a refusal is a
// rejected one), points stay as given (logical), keys are X keysyms, and the whole text is checked
// against the layout in use before the first key.
function waylandRig({ missing = "", caps = false, glide = async () => 0, cancelled = () => false } = {}) {
  const calls = [];
  const addon = {
    pointerGlide: async (x, y, held, isCancelled) => (calls.push(["glide", x, y, held]), glide(isCancelled)),
    pointerPress: async (x, y, right, count) => (calls.push(["press", x, y, right, count]), 0),
    pointerButton: async (x, y, down) => (calls.push(["button", down]), true),
    scrollAt: async (x, y, dx, dy, n) => (calls.push(["scroll", x, y, dx, dy, n]), 0),
    keyText: async (t, down) => {
      if (t === "✗") throw new Error("helper refused");
      calls.push(["text", t, down]);
      return true;
    },
    keyCode: async (code, flags, down) => (calls.push(["key", code, flags, down]), true),
    missingChars: async (text) => (calls.push(["check", text]), { missing, layout: "German", state: { from: "settings", caps: caps ? null : false } }),
  };
  const screen = { getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => ({ scaleFactor: 2 }) };
  const input = createInput({ addon: () => addon, screen, platform: "wayland", refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled, stub: () => false });
  return { input, calls };
}
{
  const { input, calls } = waylandRig();
  await input.clickAt({ x: 100, y: 50 });
  const p = calls.find((c) => c[0] === "press");
  ok(p[1] === 100 && p[2] === 50, `wayland: a click lands at 100,50 (logical, not × the scale) (${JSON.stringify(p)})`);
}
{
  const { input, calls } = waylandRig();
  const r = await input.typeText({ text: "hé\n" });
  ok(calls[0][0] === "check" && calls[0][1] === "hé" && calls.filter((c) => c[0] === "text").length === 4, `wayland: the text is checked first, then typed (${JSON.stringify(calls.slice(0, 2))})`);
  ok(keys(calls) === "↓ff0d ↑ff0d" && typeof r === "string", `wayland: a new line is Return's keysym (${keys(calls)})`);
}
{
  const { input, calls } = waylandRig({ missing: "ж" });
  const err = await input.typeText({ text: "ok ж" }).then(() => null, (e) => e.message);
  ok(/Nothing was typed/.test(err ?? "") && /German/.test(err) && /"ж"/.test(err) && !calls.some((c) => c[0] === "text"), `wayland: a character the layout lacks: nothing typed, the layout named (${err})`);
}
{
  const { input } = waylandRig({ caps: true });
  const r = await input.typeText({ text: "ab" });
  ok(typeof r === "object" && /Caps Lock/.test(r.note), `wayland: Caps Lock unknowable: the agent is told to look (${JSON.stringify(r)})`);
}
{
  const { input, calls } = waylandRig();
  const err = await input.typeText({ text: "a✗b" }).then(() => null, (e) => e.message);
  ok(err === "helper refused" && calls.filter((c) => c[0] === "text").length === 2, `wayland: a refused character stops the typing with its reason (${err})`);
}
{
  const { input, calls } = waylandRig();
  await input.pressKeys({ key: "a", mods: ["ctrl"], times: 1 });
  ok(keys(calls) === "↓ffe3 ↓61 ↑61 ↑ffe3", `wayland: Ctrl+A as X keysyms, awaited in order (${keys(calls)})`);
}
{
  // Stopped mid-glide: the glide answers 3, the click never happens.
  const { input, calls } = waylandRig({ glide: async () => 3 });
  const err = await input.clickAt({ x: 10, y: 10 }).then(() => null, (e) => e.message);
  ok(/^Stopped/.test(err ?? "") && !calls.some((c) => c[0] === "press"), `wayland: a stop during the glide: no click (${err})`);
}
{
  // The chat gave up while the pointer was on its way: the glide sees it through its callback.
  let gaveUp = false;
  const { input, calls } = waylandRig({ cancelled: () => gaveUp, glide: async (isCancelled) => ((gaveUp = true), isCancelled() ? 3 : 0) });
  const err = await input.clickAt({ x: 10, y: 10, requestId: "r1" }).then(() => null, (e) => e.message);
  ok(/^Stopped/.test(err ?? "") && !calls.some((c) => c[0] === "press"), `wayland: a cancel reaches the glide: no click (${err})`);
}
{
  // A drag lets the button go even when the glide is stopped.
  let n = 0;
  const { input, calls } = waylandRig({ glide: async () => (++n === 2 ? 3 : 0) });
  await input.dragFrom({ x1: 1, y1: 1, x2: 50, y2: 50 }).catch(() => {});
  const b = calls.filter((c) => c[0] === "button").map((c) => c[1]);
  ok(b.join() === "true,false", `wayland: a stopped drag still lets the button go (${b})`);
}

// Before a click the core asks what's there (Buy, Send: those count down, 2026-12-17), and before
// Return what app is in front (Messages, Mail: macOS only). Both only look: nothing moves, nothing is pressed.
{
  const { input, calls } = rig("darwin");
  const addonWithLabel = { elementAt: async (x, y) => (x === 100 && y === 50 ? "button “Buy now”" : ""), frontmostPid: () => 42 };
  const looked = createInput({
    addon: () => ({ ...addonWithLabel }), screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) }, platform: "darwin",
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
    appOfPid: async (pid) => (pid === 42 ? "/System/Applications/Messages.app/Contents/MacOS/Messages" : ""),
  });
  const what = await looked.elementOf?.({ x: 100, y: 50 });
  ok(what?.note === "button “Buy now”" && !calls.length, `what's under a point, nothing moved (${JSON.stringify(what)})`);
  const front = await looked.frontApp?.({});
  ok(front?.note === "Messages|", `the app in front by name, no bundle id known (${JSON.stringify(front)})`);
  void input;
}
// Windows: a browser names a page's parts only once something asks, so the first look at one may take
// a second. The look before a click waits for it (that's the one a countdown hangs on); the one as it
// clicks doesn't ask for that again.
{
  const patience = [];
  const looked = createInput({
    addon: () => ({
      elementAt: async (_x, _y, wait) => (patience.push(wait ?? 0), await new Promise((r) => setTimeout(r, wait ? 900 : 0)), "button “Send”"),
      pointerGlide: async () => 0, pointerPress: async () => 0, adminAt: () => 0,
    }),
    platform: "win32", screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), dipToScreenPoint: (p) => p },
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
  });
  const what = await looked.elementOf({ x: 1, y: 1 });
  await looked.clickAt({ x: 1, y: 1 });
  ok(what.note === "button “Send”" && patience[0] >= 1000 && patience[1] === 0, `windows: the look before a click waits for a browser that's just waking up (${JSON.stringify(what.note)}, may take ${patience.join(" then ")} ms)`);
}
// Windows too, in the display's own pixels (here 150%): Send and Buy count down there as on a Mac.
{
  const asked = [];
  const looked = createInput({
    addon: () => ({ elementAt: async (x, y) => (asked.push([x, y]), "button “Send”") }), platform: "win32",
    screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), dipToScreenPoint: ({ x, y }) => ({ x: x * 1.5, y: y * 1.5 }) },
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
  });
  const what = await looked.elementOf({ x: 100, y: 50 });
  ok(what.note === "button “Send”" && asked.join() === "150,75", `windows: what's under a point, asked in the display's pixels (${JSON.stringify(what)}, asked at ${asked.join()})`);
}
{
  const none = createInput({
    addon: () => ({}), screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), dipToScreenPoint: (p) => p }, platform: "win32",
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
  });
  const what = await none.elementOf?.({ x: 1, y: 1 });
  const front = await none.frontApp?.({});
  ok(what?.note === "" && front?.note === "", `elsewhere: nothing known, never an error (${JSON.stringify([what, front])})`);
}
{
  // Windows: the program in front, by its file, and whether it's a browser (Windows' own list, or the default).
  const rigged = (said, extra = {}) => createInput({
    addon: () => ({ frontProgram: async () => said }), screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), dipToScreenPoint: (p) => p }, platform: "win32",
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false, hopePid: 55,
    browserName: async (file) => (/chrome\.exe$/i.test(file) ? "Google Chrome" : ""), ...extra,
  });
  const at = (pid, path) => JSON.stringify({ pid, path });
  const front = async (r) => (await r.frontApp({})).note;
  const said = {
    chrome: await front(rigged(at(9, "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"))),
    outlook: await front(rigged(at(9, "C:\\Program Files\\WindowsApps\\Microsoft.OutlookForWindows_1.2_x64__8wekyb3d8bbwe\\olk.exe"))),
    spaced: await front(rigged(at(9, "D:\\Apps\\Signal Beta.exe"))),
    hope: await front(rigged(at(55, "C:\\Users\\me\\AppData\\Local\\Hope\\Hope.exe"))),
    nothing: await front(rigged("")),
    odd: await front(rigged(at(9, "C:\\x\\a|web.exe"))),
    noList: await front(rigged(at(9, "C:\\x\\chrome.exe"), { browserName: async () => { throw new Error("made up"); } })),
  };
  const want = { chrome: "Google Chrome|chrome.exe|web", outlook: "olk|olk.exe", spaced: "Signal Beta|Signal Beta.exe", hope: "", nothing: "", odd: "", noList: "chrome|chrome.exe" };
  ok(JSON.stringify(said) === JSON.stringify(want), `windows: the program in front, and whether it's a browser (${JSON.stringify(said)})`);
}
{
  // Windows: which programs are browsers. Its own list of them (the registry), and the user's default.
  const { browserProgram } = await import("../electron/browsers.mjs").catch(() => ({}));
  const listed = [
    { name: "Google Chrome", command: '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"' },
    { name: "Brave", command: '"C:\\Program Files\\BraveSoftware\\brave.exe" --single-argument %1' },
    { name: "Internet Explorer", command: "C:\\Program Files\\Internet Explorer\\iexplore.exe" },
  ];
  const usual = async () => ({ path: "C:\\Program Files\\WindowsApps\\Arc_1\\Arc.exe", name: "Arc" });
  const is = async (file) => (await browserProgram?.(file, usual, () => listed)) ?? "missing";
  const said = [];
  for (const f of ["c:\\program files\\google\\chrome\\application\\CHROME.EXE", "C:\\Program Files\\BraveSoftware\\brave.exe", "C:\\Program Files\\Internet Explorer\\iexplore.exe",
    "C:\\Program Files\\WindowsApps\\Arc_1\\Arc.exe", "C:\\Users\\me\\AppData\\Local\\slack\\slack.exe", "C:\\evil\\chrome.exe", ""]) said.push(await is(f));
  ok(JSON.stringify(said) === JSON.stringify(["Google Chrome", "Brave", "Internet Explorer", "Arc", "", "", ""]), `windows: its list, the default one, and nothing that's only named like one (${JSON.stringify(said)})`);
  const alone = (await browserProgram?.("C:\\a\\b.exe", async () => { throw new Error("made up"); }, () => { throw new Error("made up"); })) ?? "missing";
  ok(alone === "", "windows: when neither can be read, none is a browser");
}
{
  // Windows: the browsers there are, for the core to pick one to read a tab from, and that tab.
  const { browsersNow } = await import("../electron/browsers.mjs").catch(() => ({}));
  const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const addon = {
    browserPrograms: () => JSON.stringify([{ name: "Google Chrome", command: `"${chrome}"` }, { name: "Firefox", command: '"C:\\Firefox\\firefox.exe" -osint' }, { name: "Microsoft Edge", command: '"C:\\Edge\\msedge.exe"' }]),
    openBrowsers: () => JSON.stringify([{ path: "C:\\Slack\\slack.exe", chromium: true }, { path: chrome, chromium: true }, { path: "C:\\Firefox\\firefox.exe", chromium: false }, { path: chrome, chromium: true }]),
    frontProgram: () => JSON.stringify({ pid: 9, path: "C:\\Firefox\\Firefox.exe" }),
    frontTab: async (program, patience) => (program === chrome.toLowerCase() && patience > 0 ? '{"title":"Made-up","url":"https://example.com/?code=SECRET-9"}' : ""),
  };
  const now = (usual) => browsersNow?.(addon, usual);
  const list = await now(async () => ({ path: "C:\\Edge\\msedge.exe", name: "Microsoft Edge" }));
  const short = (l) => l?.map((b) => `${b.name}:${["open", "chromium", "front", "default"].filter((k) => b[k]).join("+")}`).join(" ");
  ok(short(list) === "Google Chrome:open+chromium Firefox:open+front Microsoft Edge:default", `windows: each browser, open or not, in front, the default (${short(list)}); Slack isn't one`);
  const arc = await now(async () => ({ path: "C:\\Arc\\Arc.exe", name: "" }));
  ok(short(arc)?.endsWith(" Arc:default"), `windows: a default browser that isn't on Windows' list counts (${short(arc)})`);
  const on = (platform, more = {}) => createInput({ addon: () => addon, screen: {}, platform, refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false, webBrowsers: async () => list, ...more });
  const tried = async (f) => { try { return await f(); } catch (e) { return { error: e.message }; } };
  const seen = await tried(() => on("win32").browsersHere());
  ok(JSON.parse(seen.note ?? "{}").apps?.length === 3 && !/chrome/i.test(seen.log), "windows: the core gets the list");
  const tab = await tried(() => on("win32").frontTab({ program: list?.[0].id }));
  ok(JSON.parse(tab.note ?? "{}").url === "https://example.com/?code=SECRET-9" && !/SECRET|Made-up/.test(tab.log), `windows: the core gets the tab, and the log neither its address nor its title (${tab.log ?? tab.error})`);
  for (const [what, r] of [["one that doesn't answer", await tried(() => on("win32").frontTab({ program: "c:\\x.exe" }))], ["another system", await tried(() => on("linux").frontTab({ program: list?.[0].id }))], ["no list", await tried(() => on("win32", { webBrowsers: async () => { throw new Error("made up"); } }).browsersHere())]])
    ok(/Ask the user to paste the address/.test(r.error ?? ""), `windows: a tab that can't be read says so: ${what} (${r.error ?? JSON.stringify(r)})`);
}
{
  // The bundle id too (a look at a browser, Mail or Messages makes risky steps ask: policy::screen_taint);
  // Hope itself in front (its bar has the keyboard): the app the user came from.
  let frontPid = 77;
  const paths = { 77: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", 88: "/System/Applications/Mail.app/Contents/MacOS/Mail" };
  const ids = { "/Applications/Google Chrome.app": "com.google.Chrome", "/System/Applications/Mail.app": "com.apple.mail" };
  const looked = createInput({
    addon: () => ({ frontmostPid: () => frontPid }), screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) }, platform: "darwin",
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
    appOfPid: async (pid) => paths[pid] ?? "/Applications/Hope.app/Contents/MacOS/Hope",
    bundleOf: async (dir) => ids[dir] ?? "",
    hopePid: 55,
    cameFrom: () => 88,
  });
  const chrome = await looked.frontApp?.({});
  ok(chrome?.note === "Google Chrome|com.google.Chrome", `the app in front and its bundle id (${JSON.stringify(chrome)})`);
  frontPid = 55;
  const mail = await looked.frontApp?.({});
  ok(mail?.note === "Mail|com.apple.mail", `Hope in front: the app the user came from (${JSON.stringify(mail)})`);
}
{
  // A browser with no name in the core's list is still said to be one ("|web").
  const rigged = (isBrowser) => createInput({
    addon: () => ({ frontmostPid: () => 9 }), screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) }, platform: "darwin",
    refuseOwn: () => {}, refuseKeyboard: () => {}, needAccess: () => {}, cancelled: () => false, stub: () => false,
    appOfPid: async () => "/Applications/Nova.app/Contents/MacOS/Nova", bundleOf: async () => "example.nova", isBrowser,
  });
  const web = await rigged(async (dir) => dir === "/Applications/Nova.app").frontApp({});
  ok(web.note === "Nova|example.nova|web", `an app that is a browser says so (${JSON.stringify(web)})`);
  const not = await rigged(async () => false).frontApp({});
  ok(not.note === "Nova|example.nova", `one that isn't doesn't (${JSON.stringify(not)})`);
  const broken = await rigged(async () => { throw new Error("made up"); }).frontApp({});
  ok(broken.note === "Nova|example.nova", `a check that fails leaves the name and id (${JSON.stringify(broken)})`);
}
{
  // Which apps are browsers: the user's default, or one carrying Chromium's scripting description.
  const { isBrowser } = await import("../electron/browsers.mjs").catch(() => ({}));
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hope-browsers-"));
  const app = (name, sdef) => {
    const at = path.join(dir, `${name}.app`);
    fs.mkdirSync(path.join(at, "Contents", "Resources"), { recursive: true });
    if (sdef) fs.writeFileSync(path.join(at, "Contents", "Resources", "scripting.sdef"), sdef);
    return at;
  };
  const chromium = '<suite code="CrSu"><class code="cwin"><property name="mode"/><property name="active tab"/></class><class code="CrTb"/></suite>';
  const [nova, terminal, usual] = [app("Nova", chromium), app("Terminal", '<suite code="Itrm"/>'), app("Foxlike")];
  const is = async (at) => (await isBrowser?.(at, async () => usual)) ?? "missing";
  const said = [await is(nova), await is(terminal), await is(usual), await is(path.join(dir, "Gone.app"))];
  ok(JSON.stringify(said) === "[true,false,true,false]", `a Chromium one, a terminal, the default one, none (${JSON.stringify(said)})`);
  fs.rmSync(dir, { recursive: true, force: true });
}
{
  // Safari's windows before its tab is read (macapps/browser.rs): only a count goes back.
  const asked = [];
  const rigged = (answer, allowed = true) => createInput({
    addon: () => (answer === undefined ? {} : { safariNormalWindows: async (t) => (asked.push(t), answer) }), screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) }, platform: "darwin",
    refuseOwn: () => {}, refuseKeyboard: () => {}, cancelled: () => false, stub: () => false,
    needAccess: () => { if (!allowed) throw new Error("Turn on Accessibility"); },
  });
  const said = await rigged(2).safariWindows?.({ title: "My bank" });
  ok(said?.note === "2" && asked[0] === "My bank" && !/bank/i.test(said.log), `how many normal windows have the name; the log doesn't say the name (${JSON.stringify(said)})`);
  const fails = async (r) => { try { return `answered ${JSON.stringify(await r.safariWindows({ title: "x" }))}`; } catch (e) { return e.message; } };
  const [none, off, old] = [await fails(rigged(-1)), await fails(rigged(1, false)), await fails(rigged(undefined))];
  ok(/can't tell/.test(none), `an answer that isn't a count: refused (${none})`);
  ok(/Turn on Accessibility/.test(off), `no permission to look: says so (${off})`);
  ok(/can't tell/.test(old), `an add-on without it: refused (${old})`);
}
{
  const { appName } = await import("../electron/input.mjs");
  const cases = [
    ["/System/Applications/Messages.app/Contents/MacOS/Messages", "Messages"],
    ["/System/Applications/Mail.app/Contents/MacOS/Mail", "Mail"],
    ["/Applications/Safari.app/Contents/MacOS/Safari", "Safari"],
    ["/Applications/Foo.app/Contents/Frameworks/Bar.app/Contents/MacOS/Bar", "Foo"],
    ["/usr/bin/ssh", ""],
    ["", ""],
  ];
  ok(typeof appName === "function" && cases.every(([p, want]) => appName(p) === want), "an app's name from its program's path");
}

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
