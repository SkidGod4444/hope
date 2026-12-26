// Which apps are web browsers (macOS), for a look at the screen: a page there can carry orders, so
// what follows it is guarded (core/src/policy.rs screen_taint). The user's default browser, and any
// app built on Chromium, known by the scripting description it carries, as the core knows it before
// it reads a tab (core/src/macapps/browser.rs is_chromium). Not every app that opens web addresses:
// terminals do too.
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
