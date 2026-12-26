// Is there a newer Hope? Once a day, and a minute after launch, the app asks GitHub for the
// latest release's version number: one request to api.github.com that carries nothing about the
// user beyond the address any request comes from. A newer version shows in the menu bar / tray
// ("Hope 0.2.0 is out…", opening the releases page) and once as a notification. Nothing is
// downloaded or installed: the user gets it from the page (user's choice, 2026-11-30: "notify only,
// all systems"). Settings › Updates off (pref `updates.check` = "off") sends no request at all.
// "Tell me about betas" (pref `updates.beta` = "on") asks for the list of releases instead, where
// GitHub includes pre-releases.
export const RELEASES = "https://github.com/SkidGod4444/hope/releases";
const LATEST = "https://api.github.com/repos/SkidGod4444/hope/releases/latest";
const LIST = "https://api.github.com/repos/SkidGod4444/hope/releases?per_page=20";

/** "v0.2.0" or "0.2.0" → [0, 2, 0]; anything else (a pre-release's "0.2.0-beta" too) → null. */
export function parseVersion(text) {
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(text ?? "").trim());
  return m ? m.slice(1).map(Number) : null;
}

/** Whether version `a` comes after `b` (both from parseVersion). */
export function isNewer(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** The page a version is downloaded from: its own, since /releases/latest never shows a beta. */
export function releasePage(version) {
  const v = parseVersion(version);
  return v ? `${RELEASES}/tag/v${v.join(".")}` : `${RELEASES}/latest`;
}

/**
 * Asks GitHub for the newest release. → its version ("0.2.0") when it's newer than `current`, else
 * null (the same, older, a draft, or a tag that isn't a version). A pre-release counts only with
 * `betas`. Throws when GitHub can't be reached or answers with an error. `fetchFn` is Electron's
 * net.fetch (a stand-in in checks).
 */
export async function newerRelease(fetchFn, current, { betas = false } = {}) {
  // The same request from everyone: no cookies, and a fixed language (Electron's net.fetch would
  // otherwise send the session's cookies and the system's language).
  const r = await fetchFn(betas ? LIST : LATEST, {
    credentials: "omit",
    headers: { accept: "application/vnd.github+json", "accept-language": "en", "user-agent": "Hope-update-check" },
  });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const said = await r.json();
  const now = parseVersion(current);
  let best = now;
  for (const release of betas ? (Array.isArray(said) ? said : []) : [said]) {
    if (!release || release.draft || (release.prerelease && !betas)) continue;
    const v = parseVersion(release.tag_name);
    if (v && best && isNewer(v, best)) best = v;
  }
  return best && best !== now ? best.join(".") : null;
}
