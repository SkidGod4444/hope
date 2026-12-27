//! The front tab of the user's browser: its address and title, never the page itself.
//! Only once the user says "this page", "this tab", "this site" or names the browser in the chat
//! (asked.rs; the user's choice, 2026-12-02).
//!
//! Safari, and any browser built on Chromium (the user's choice, 2026-12-25: "so it will support most
//! of the new browsers incoming"). There is no list of names: macOS says which apps open web
//! addresses, and a Chromium one is known by the scripting description it carries (`is_chromium`).
//!
//! Through each browser's own scripting (osascript, JavaScript for Automation), so macOS asks once
//! per browser ("Hope wants to control Safari"). Page text would need "Allow JavaScript from
//! Apple Events" in Chromium browsers, which Hope never turns on, and Safari's text wasn't tried
//! (the user skipped that check), so none of them gives text.
//!
//! Which browser (`pick`): the one named, else the one in front (asking from the bar gives the
//! keyboard back to the app the user was in, so their browser is in front), else the user's default,
//! else the only one open. Otherwise the agent asks. A browser that isn't open is never started.
//!
//! Private windows are never read. A Chromium window says what it is, and only "normal" is read:
//! incognito, a guest's, or no answer is refused here, not in the script. Safari's scripting doesn't
//! say (measured 2026-12-25), but its windows on the screen differ: a normal one has a tab group
//! button (or a new tab group one, with the sidebar open) and is titled exactly as scripting names
//! it; a private one has none of these. So the app counts
//! the normal windows with the front window's name (`input.do` "safari"), and the tab is asked for
//! only when that's every window scripting has of that name: whichever of them is in front, it's normal.
//!
//! Windows has no scripting for this, so the app reads the browser's window as a screen reader would
//! (native/src/tab.rs): browsers built on Chromium only, whose own window part says when it's private.
//! Firefox's says it only in a way other apps can't rely on, so Firefox isn't read there.
//!
//! The address can carry a sign-in token, so it reaches only the agent: never the activity log,
//! the core's log.

use std::path::Path;

use serde_json::{json, Value};

use super::{fenced, jxa_as, notes::one_line};
use crate::{app::App, asked, asked::MacApp, policy::Action, store::Thread};

pub const TAB: &str = "read_browser_tab";

/// On Windows the app looks instead of a script.
const BY_LOOKING: bool = cfg!(windows);
/// What Hope can read here, and what "here" is called.
const READS: &str = if BY_LOOKING { "browsers built on Chromium, such as Chrome and Edge" } else { "Safari and browsers built on Chromium, such as Chrome" };
const HERE: &str = if BY_LOOKING { "on this computer" } else { "on this Mac" };

const SAFARI: &str = "com.apple.Safari";
const MAX_URL: usize = 2_000;
const MAX_TITLE: usize = 300;
/// A scripting description bigger than this isn't read (Chrome's is 20 KB).
const MAX_SDEF: u64 = 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Kind {
    Safari,
    Chromium,
    /// It opens web addresses, but doesn't say which of its windows are private.
    Unreadable,
}

/// An app that opens web addresses, as macOS lists it.
#[derive(Clone, Debug, PartialEq)]
struct Browser {
    id: String,
    name: String,
    kind: Kind,
    open: bool,
    front: bool,
    default: bool,
}

pub fn owns(name: &str) -> bool {
    name == TAB
}

pub fn tools() -> Vec<Value> {
    let which = if BY_LOOKING { "any browser built on Chromium: Edge, Chrome, Brave and newer ones" } else { "Safari, or any browser built on Chromium: Chrome, Brave, Edge and newer ones" };
    let named = if BY_LOOKING { "(\"Chrome\", \"Edge\")" } else { "(\"Safari\", \"Edge\")" };
    vec![json!({
        "name": TAB,
        "description": format!("The address and title of the front tab in the user's web browser {HERE} ({which}), never the page's text. Only when the user asked about \"this page\", \"this tab\", \"this site\" or named the browser in this conversation; otherwise it's refused and you say how to ask. Leave `browser` out unless the user named one: it reads the browser in front, else their default browser, else the only one open; if it still can't tell, ask the user which. Never reads a private or incognito window. Never opens a browser. To know what the page says, ask the user to paste it, or fetch the address yourself if it's a public page."),
        "inputSchema": {
            "type": "object",
            "properties": {
                "browser": { "type": "string", "description": format!("The browser the user named, as they said it {named}, or \"default\" for their default one (optional)") }
            }
        }
    })]
}

pub async fn call(app: &App, thread: &Thread, name: &str, args: &Value) -> Result<String, String> {
    match name {
        TAB => tab(app, thread, args).await,
        _ => Err(format!("Hope has no tool named \"{name}\".")),
    }
}

/// Whether an app's scripting description is the one Chromium gives every browser built on it: its
/// suite and tab codes, and windows that say their mode and active tab.
fn is_chromium(sdef: &str) -> bool {
    ["code=\"CrSu\"", "code=\"CrTb\"", "name=\"mode\"", "name=\"active tab\""].iter().all(|w| sdef.contains(w))
}

/// The scripting description an app names in its Info.plist, read from its own Resources.
fn sdef_of(app: &str, file: &str) -> Option<String> {
    if app.is_empty() || file.is_empty() || file.contains('/') || file.starts_with('.') {
        return None;
    }
    let path = Path::new(app).join("Contents/Resources").join(file);
    if std::fs::metadata(&path).ok().filter(|m| m.is_file())?.len() > MAX_SDEF {
        return None;
    }
    std::fs::read(&path).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
}

/// The apps that open web addresses, from the script's answer.
fn browsers(which: &Value) -> Vec<Browser> {
    let list = which.get("apps").and_then(Value::as_array).cloned().unwrap_or_default();
    let mut all: Vec<Browser> = Vec::new();
    for a in &list {
        let s = |k: &str| a.get(k).and_then(Value::as_str).unwrap_or("");
        let is = |k: &str| a.get(k).and_then(Value::as_bool) == Some(true);
        let (id, name) = (s("id").to_string(), one_line(s("name"), 60));
        if id.is_empty() || name.is_empty() || all.iter().any(|b| b.id == id) {
            continue;
        }
        let kind = match id.as_str() {
            SAFARI => Kind::Safari,
            _ if is("chromium") => Kind::Chromium,
            _ if sdef_of(s("path"), s("sdef")).is_some_and(|d| is_chromium(&d)) => Kind::Chromium,
            _ => Kind::Unreadable,
        };
        all.push(Browser { id, name, kind, open: is("open"), front: is("front"), default: is("default") });
    }
    all
}

/// A browser's name as people say it: "Google Chrome" → "chrome", "Brave Browser" → "brave".
fn said_as(name: &str) -> String {
    let n = name.trim().to_lowercase();
    let n = ["google ", "microsoft ", "apple ", "mozilla "].iter().find_map(|m| n.strip_prefix(m)).unwrap_or(&n);
    n.strip_suffix(" browser").unwrap_or(n).trim().to_string()
}

fn readable(b: &Browser) -> Result<&Browser, String> {
    if b.kind == Kind::Unreadable {
        return Err(format!(
            "{} can't tell Hope which windows are private, so Hope doesn't read it (it reads {READS}). Ask the user to paste the address; if they meant another browser, pass browser.",
            b.name
        ));
    }
    Ok(b)
}

/// Which browser to read: the one named (it must be open), else the one in front, else the user's
/// default, else the only one open. A default that can't be read is said, never swapped for another.
/// Refusals name only browsers, never a page.
fn pick<'a>(named: &str, all: &'a [Browser]) -> Result<&'a Browser, String> {
    let default = all.iter().find(|b| b.default);
    let as_said = named;
    let named = said_as(named);
    if !named.is_empty() {
        let found = if named == "default" { default } else { all.iter().find(|b| said_as(&b.name) == named) };
        let Some(b) = found else {
            return Err(format!("There's no browser called \"{}\" {HERE}. Leave browser out, or ask the user which they mean.", one_line(as_said, 40)));
        };
        if !b.open {
            return Err(format!("{} isn't open, and Hope doesn't open it. Ask the user to.", b.name));
        }
        return readable(b);
    }
    // (An app in front that opens web addresses but can't be read may be no browser at all, such as
    // a terminal: only the user's default is surely one.)
    if let Some(b) = all.iter().find(|b| b.open && b.front && (b.default || b.kind != Kind::Unreadable)) {
        return readable(b);
    }
    if let Some(b) = default.filter(|b| b.open) {
        return readable(b);
    }
    let open: Vec<&Browser> = all.iter().filter(|b| b.open && b.kind != Kind::Unreadable).collect();
    match open.as_slice() {
        [] => Err(format!("No browser Hope can read is open ({READS}). Ask the user to open the page there.")),
        [one] => Ok(one),
        many => Err(format!(
            "{} are open and none is in front, so Hope can't tell which the user means. Ask them, then pass browser.",
            many.iter().map(|b| b.name.as_str()).collect::<Vec<_>>().join(" and ")
        )),
    }
}

/// Whether the front Safari window is a normal one: the app counted `normal` windows on the screen
/// with its name, and scripting has `same` of that name. Equal, and every one of them is normal.
fn safari_is_normal(same: u64, normal: &str) -> bool {
    same > 0 && normal.trim().parse::<u64>() == Ok(same)
}

async fn which(app: &App) -> Result<Vec<Browser>, String> {
    if BY_LOOKING {
        let said = app.input(json!({ "kind": "browsers" }), 6).await?;
        return Ok(browsers(&serde_json::from_str(&said).unwrap_or(Value::Null)));
    }
    Ok(browsers(&jxa_as("your browser", SCRIPT, &json!({ "op": "browser-which" })).await?))
}

async fn tab(app: &App, thread: &Thread, args: &Value) -> Result<String, String> {
    let named = args.get("browser").and_then(Value::as_str).unwrap_or("");
    let target = "Browser: the front tab";
    let mut all = None;
    if let Err(why) = asked::may_read_app(&thread.id, MacApp::Browser) {
        // "in Aside", "my Vivaldi tab": a name asked.rs doesn't know counts when it's a browser on
        // this Mac that Hope can read. Other apps open web addresses too, a terminal for one: "in
        // Terminal" is no word about the page open in Chrome. (Listing them asks no browser anything.)
        let said = asked::maybe_browsers(&thread.id);
        let list = if said.is_empty() { vec![] } else { which(app).await.unwrap_or_default() };
        if !list.iter().any(|b| b.kind != Kind::Unreadable && said_as(&b.name).split(' ').next().is_some_and(|w| said.iter().any(|s| s == w))) {
            app.ledger(&thread.id, Action::BrowserRead, target, "blocked (not asked)", &why);
            return Err(why);
        }
        all = Some(list);
    }
    app.gate(&thread.id, Action::BrowserRead, target, "its address and title").await?;
    let all = match all {
        Some(list) => list,
        None => which(app).await?,
    };
    let b = pick(named, &all)?;
    let name = b.name.as_str();
    if BY_LOOKING {
        let said = app.input(json!({ "kind": "tab", "program": b.id }), 12).await?;
        return page_said(name, &serde_json::from_str(&said).unwrap_or(Value::Null));
    }
    let none = |v: &Value| v.get("none").and_then(Value::as_bool) == Some(true);
    let mut ask = json!({ "op": "browser-page", "id": b.id, "kind": if b.kind == Kind::Safari { "safari" } else { "chromium" } });
    if b.kind == Kind::Safari {
        let front = jxa_as(name, SCRIPT, &json!({ "op": "browser-front", "id": b.id })).await?;
        if none(&front) {
            return Err(format!("{name} has no window open."));
        }
        let title = front.get("name").and_then(Value::as_str).unwrap_or("");
        let normal = app.input(json!({ "kind": "safari", "title": title }), 5).await?;
        if !safari_is_normal(front.get("same").and_then(Value::as_u64).unwrap_or(0), &normal) {
            return Err(format!(
                "The front {name} window is private, or Hope can't tell that it isn't: Hope never reads those. If it's a normal window, ask the user to bring it to the front (not minimised or on another desktop), or to paste the address."
            ));
        }
        ask["window"] = front.get("window").cloned().unwrap_or(Value::Null);
    }
    let got = jxa_as(name, SCRIPT, &ask).await?;
    if none(&got) {
        return Err(format!("{name} has no window open."));
    }
    if b.kind == Kind::Chromium && got.get("mode").and_then(Value::as_str) != Some("normal") {
        return Err(format!("The front {name} window is private (incognito or a guest's), or doesn't say: Hope never reads those."));
    }
    Ok(answer(name, &got))
}

/// What the app saw of a browser's front tab on Windows. Only a title and an address together are a
/// page: anything else is a window that's private, or may be.
fn page_said(name: &str, got: &Value) -> Result<String, String> {
    if got.get("none").and_then(Value::as_bool) == Some(true) {
        return Err(format!("{name} has no window open on the screen."));
    }
    let said = |k: &str| got.get(k).and_then(Value::as_str);
    if got.get("private").is_some() || said("url").is_none_or(str::is_empty) || said("title").is_none() {
        return Err(format!(
            "The front {name} window is private (InPrivate, incognito or a guest's), or Hope can't tell that it isn't: Hope never reads those. If it's a normal window, ask the user to paste the address."
        ));
    }
    Ok(answer(name, got))
}

fn answer(name: &str, got: &Value) -> String {
    let s = |k: &str| got.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let (title, url) = (one_line(&s("title"), MAX_TITLE), s("url").chars().filter(|c| !c.is_control()).take(MAX_URL).collect::<String>());
    let body = format!("{name}, the front tab:\nTitle: {}\nAddress: {}", if title.is_empty() { "(none)" } else { &title }, if url.is_empty() { "(none)" } else { &url });
    format!("{}\nHope reads only a tab's address and title, never the page.", fenced(MacApp::Browser, &body))
}

/// The script osascript runs. Which apps open web addresses, which are open and which is in front
/// come from AppKit (no Apple events, so nothing is started and nothing is asked); then only the
/// browser picked is asked. It decides nothing about private windows: a Chromium window's mode goes
/// back as the browser says it (its tab is asked for only when that's "normal"), and Safari's tab is
/// asked for by the window that was checked. Errors start "HOPE: " (mod.rs `why_as`).
const SCRIPT: &str = r#"
function run(argv) {
  const input = JSON.parse(argv[0]);
  ObjC.import("AppKit");
  const isOpen = (id) => $.NSRunningApplication.runningApplicationsWithBundleIdentifier(id).count > 0;
  if (input.op === "browser-which") {
    const ws = $.NSWorkspace.sharedWorkspace;
    const web = $.NSURL.URLWithString("https://example.com");
    const text = (v) => { try { return ObjC.unwrap(v) || ""; } catch (e) { return ""; } };
    let front = "", usual = "";
    try { front = text(ws.frontmostApplication.bundleIdentifier); } catch (e) {}
    try { usual = text($.NSBundle.bundleWithURL(ws.URLForApplicationToOpenURL(web)).bundleIdentifier); } catch (e) {}
    const urls = ws.URLsForApplicationsToOpenURL(web);
    const apps = [];
    for (let i = 0; i < urls.count; i++) {
      const path = text(urls.objectAtIndex(i).path);
      const b = $.NSBundle.bundleWithPath(path);
      const id = text(b.bundleIdentifier);
      if (!id) continue;
      const name = text($.NSFileManager.defaultManager.displayNameAtPath(path)).replace(/\.app$/, "");
      apps.push({ id, name, path, sdef: String(text(b.objectForInfoDictionaryKey("OSAScriptingDefinition"))), open: isOpen(id), front: id === front, default: id === usual });
    }
    return JSON.stringify({ apps });
  }
  if (!isOpen(input.id)) throw new Error("HOPE: That browser isn't open, and Hope doesn't open it.");
  const b = Application(input.id);
  const wins = b.windows;
  if (input.op === "browser-front") {
    const names = [];
    let front = null;
    for (let i = 0; i < wins.length; i++) {
      try { if (!wins[i].currentTab()) continue; } catch (e) { continue; }
      const name = wins[i].name() || "";
      names.push(name);
      if (!front) front = { name, window: wins[i].id() };
    }
    if (!front) return JSON.stringify({ none: true });
    return JSON.stringify({ name: front.name, window: front.window, same: names.filter((n) => n === front.name).length });
  }
  if (input.op === "browser-page" && input.kind === "safari") {
    const t = wins.byId(input.window).currentTab();
    return JSON.stringify({ title: t.name() || "", url: t.url() || "" });
  }
  if (input.op === "browser-page") {
    if (!wins.length) return JSON.stringify({ none: true });
    const w = wins.byId(wins[0].id());
    const mode = w.mode();
    if (mode !== "normal") return JSON.stringify({ mode });
    const t = w.activeTab();
    return JSON.stringify({ mode, title: t.title() || "", url: t.url() || "" });
  }
  throw new Error("HOPE: unknown request");
}
"#;

#[cfg(test)]
mod tests {
    use super::*;

    fn b(name: &str, kind: Kind, state: &str) -> Browser {
        Browser { id: name.into(), name: name.into(), kind, open: state.contains('o'), front: state.contains('f'), default: state.contains('d') }
    }
    fn got(named: &str, all: &[Browser]) -> Result<String, String> {
        pick(named, all).map(|b| b.name.clone())
    }

    #[test]
    fn named_then_front_then_default_then_the_only_one() {
        use Kind::*;
        let (safari, chrome) = (b("Safari", Safari, "o"), b("Google Chrome", Chromium, "of"));
        let new = b("Something New", Chromium, "od");
        assert_eq!(got("safari", &[safari.clone(), chrome.clone(), new.clone()]), Ok("Safari".into()));
        assert_eq!(got("", &[safari.clone(), chrome, new.clone()]), Ok("Google Chrome".into()));
        assert_eq!(got("", &[safari.clone(), b("Google Chrome", Chromium, "o"), new]), Ok("Something New".into()));
        assert_eq!(got("", &[safari.clone(), b("Google Chrome", Chromium, "d")]), Ok("Safari".into()));
        let two = got("", &[safari, b("Google Chrome", Chromium, "o")]).unwrap_err();
        assert!(two.contains("Safari and Google Chrome are open") && two.contains("Ask them"), "{two}");
        assert!(got("", &[]).unwrap_err().contains("No browser"));
    }

    #[test]
    fn an_app_in_front_that_cant_be_read_counts_only_as_the_default() {
        use Kind::*;
        // A terminal opens web addresses too: in front, it's not the browser the user means.
        assert_eq!(got("", &[b("Terminal", Unreadable, "of"), b("Safari", Safari, "o")]), Ok("Safari".into()));
        assert!(got("", &[b("Foxlike", Unreadable, "ofd"), b("Safari", Safari, "o")]).unwrap_err().contains("Foxlike can't tell"));
    }

    #[test]
    fn on_windows_a_tab_is_read_only_when_its_window_is_surely_normal() {
        let got = page_said("Google Chrome", &json!({ "title": "Trip\nideas", "url": "https://example.com/a" })).unwrap();
        assert!(got.contains("Google Chrome, the front tab:\nTitle: Trip ideas\nAddress: https://example.com/a"), "{got}");
        for v in [json!({ "private": true }), json!({ "private": true, "title": "x", "url": "https://example.com" }), json!({ "title": "x" }), json!({ "url": "https://example.com" }), json!({ "title": "x", "url": "" }), Value::Null] {
            let why = page_said("Microsoft Edge", &v).unwrap_err();
            assert!(why.contains("The front Microsoft Edge window is private") && !why.contains("example.com"), "{v}: {why}");
        }
        assert!(page_said("Google Chrome", &json!({ "none": true })).unwrap_err().contains("no window open"));
    }

    #[test]
    fn windows_browsers_are_known_by_what_the_app_saw() {
        let all = browsers(&json!({ "apps": [
            { "id": r"c:\chrome.exe", "name": "Google Chrome", "chromium": true, "open": true, "front": true, "default": false },
            { "id": r"c:\firefox.exe", "name": "Mozilla Firefox", "chromium": false, "open": true, "front": false, "default": true },
        ] }));
        assert_eq!(got("", &all), Ok("Google Chrome".into()));
        assert!(got("firefox", &all).unwrap_err().contains("Firefox can't tell Hope which windows are private"));
        assert!(got("vivaldi", &all).unwrap_err().contains("no browser called \"vivaldi\""));
    }

    #[test]
    fn names_as_people_say_them() {
        for (name, said) in [("Google Chrome", "chrome"), ("Brave Browser", "brave"), ("Microsoft Edge", "edge"), ("Mozilla Firefox", "firefox"), ("Aside", "aside"), ("Google Chrome for Testing", "chrome for testing")] {
            assert_eq!(said_as(name), said);
        }
    }

    #[test]
    fn chromium_is_known_by_its_own_description() {
        let sdef = |mode: &str| format!("<suite code=\"CrSu\"><class code=\"cwin\"><property {mode}/><property name=\"active tab\"/></class><class code=\"CrTb\"/></suite>");
        assert!(is_chromium(&sdef("name=\"mode\"")));
        assert!(!is_chromium(&sdef("name=\"kind\"")), "windows that don't say their mode");
        assert!(!is_chromium("<suite code=\"core\"/>"));
        // Only a file in the app's own Resources is read.
        for file in ["../../../../etc/hosts", "/etc/hosts", ".hidden", ""] {
            assert!(sdef_of("/Applications/Safari.app", file).is_none(), "{file}");
        }
    }

    #[test]
    fn a_safari_window_is_normal_only_when_every_one_of_its_name_is() {
        assert!(safari_is_normal(1, "1") && safari_is_normal(2, "2"));
        for (same, normal) in [(1, "0"), (2, "1"), (1, "2"), (0, "0"), (1, ""), (1, "yes"), (1, "-1")] {
            assert!(!safari_is_normal(same, normal), "{same} {normal}");
        }
    }

    /// The script against this Mac's own apps: AppKit's list only, so no browser is asked or started.
    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn this_macs_browsers_are_listed() {
        let out = std::process::Command::new("/usr/bin/osascript").args(["-l", "JavaScript", "-e", SCRIPT, "{\"op\":\"browser-which\"}"]).output().unwrap();
        let all = browsers(&serde_json::from_slice(&out.stdout).unwrap_or_else(|e| panic!("{e}: {}", String::from_utf8_lossy(&out.stderr))));
        let safari = all.iter().find(|b| b.id == SAFARI).expect("Safari is on every Mac");
        assert!(safari.kind == Kind::Safari && safari.name == "Safari", "{safari:?}");
        assert_eq!(all.iter().filter(|b| b.default).count(), 1, "one default: {all:?}");
    }
}
