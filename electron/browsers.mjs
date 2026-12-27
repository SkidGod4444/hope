// Which apps are web browsers, for a look at the screen: a page there can carry orders, so
// what follows it is guarded (core/src/policy.rs screen_taint). The user's default browser, and any
// app built on Chromium, known by the scripting description it carries, as the core knows it before
// it reads a tab (core/src/macapps/browser.rs is_chromium). Not every app that opens web addresses:
// terminals do too. On Windows: the default one, and those on Windows' own list of browsers.
import { readFile } from "node:fs/promises";
import path from "node:path";

const CHROMIUM = ['code="CrSu"', 'code="CrTb"', 'name="mode"', 'name="active tab"'];

/** Whether the app at `dir` ("/Applications/Aside.app") is a browser. `usual()`: the path of the
 * user's default one. */
export async function isBrowser(dir, usual) {
  if (!dir) return false;
  if ((await usual().catch(() => "")) === dir) return true;
  const sdef = await readFile(path.join(dir, "Contents", "Resources", "scripting.sdef"), "utf8").catch(() => "");
  return CHROMIUM.every((w) => sdef.includes(w));
}

/** The program a Windows command starts ('"C:\\…\\chrome.exe" --arg', or one without quotes). */
const programIn = (command) => (/^\s*"([^"]+)"/.exec(command)?.[1] ?? /^\s*(.+?\.exe)(?:\s|$)/i.exec(command)?.[1] ?? "").toLowerCase();

/** The browser the Windows program at `file` is, by name ("Google Chrome"); "" when it isn't one.
 * `usual()`: the user's default, {path, name}. `listed()`: Windows' list, [{name, command}]
 * (the add-on's `browserPrograms`). By the program's whole path: another chrome.exe isn't Chrome. */
export async function browserProgram(file, usual, listed) {
  if (!file) return "";
  const at = file.toLowerCase();
  let list = [];
  try {
    list = listed() ?? [];
  } catch {}
  const known = list.find((b) => programIn(String(b?.command ?? "")) === at);
  if (known) return String(known.name ?? "");
  const d = await usual().catch(() => null);
  return d?.path && String(d.path).toLowerCase() === at ? String(d.name || path.win32.basename(file, path.win32.extname(file))) : "";
}
