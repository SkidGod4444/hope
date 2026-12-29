//! Signing in with the user's password manager: `fill_login` presses the manager's own fill shortcut
//! (1Password's ⌘\ or Ctrl+\, Bitwarden's ⌘⇧L or Ctrl+Shift+L…) on the sign-in page in front, and the manager matches the
//! site and fills it. Hope never holds, sees or asks for a password, and never uses a manager's
//! command line (`op`). macOS and Windows.
//!
//! A card before every fill (the user's choice, 2026-12-01; `Action::PasswordFill` has no "Always"
//! and no "for this chat"): an unlocked manager may fill without asking for Touch ID. The card names
//! the app in front as the app says it, never in the agent's words, and the shortcut is pressed only
//! while that browser is still in front. Only in the user's own chats, never a schedule's or a bot's.
//! press_keys refuses the shortcuts in `usual_on` and the user's own choice ([`refused`]).
//!
//! That isn't every way to a manager: a click on its menu, its quick search or its pop-up in the
//! browser (⌥⌘\, ⇧⌘X, Keeper's ⌘⇧K) and a command that presses keys are not caught here.

use serde_json::{json, Value};

use super::{forget_shot, front_app_and_id, keys_shown, parse_keys};
use crate::{app::App, policy::Action, store::Thread};

pub const NAME: &str = "fill_login";
/// The shortcut to press, as press_keys writes one.
pub const PREF: &str = "fill.keys";
/// 1Password's (support.1password.com/keyboard-shortcuts).
const DEFAULT: &str = "cmd+\\";
/// The managers' fill shortcuts as they come, on macOS (`mac`) or elsewhere ("cmd" is Ctrl there):
/// 1Password; Bitwarden and Dashlane; KeePassXC's login and password (their own help pages and
/// KeePassXC's manifest, read 2026-12-25 and 28; its password one was I for a while).
fn usual_on(mac: bool) -> &'static [&'static str] {
    if mac {
        &[DEFAULT, "cmd+shift+l", "ctrl+shift+u", "ctrl+shift+p"]
    } else {
        &[DEFAULT, "cmd+shift+l", "option+shift+u", "option+shift+p", "option+shift+i"]
    }
}

pub fn list() -> Vec<Value> {
    if !Action::PasswordFill.offered() {
        return Vec::new();
    }
    vec![json!({
        "name": NAME,
        "description": "Fill in the login on the sign-in page in front, with the user's own password manager (1Password, Bitwarden and others): it presses the manager's fill shortcut, and the manager finds the login for that site. Use it when the user asks to sign in somewhere. First open the page in their browser and click its username or password field. It asks the user before every fill, so call it once per sign-in, only on the page they asked for. It never works in a schedule's or a bot's chat. Afterwards look at the screen: Hope can't tell what was filled. If the manager is locked or offers a choice of logins, ask the user to do that part. Never type or ask for a password, never pick a login for them, and never make a page show a password it hides.",
        "inputSchema": { "type": "object", "properties": {} }
    })]
}

type Keys = (Vec<&'static str>, String);

/// The shortcut `value` names, if it can be a fill shortcut: one with cmd, ctrl or option, and never a
/// key that sends, moves or closes something (press_keys refuses whatever this is).
fn fill_keys(value: &str) -> Result<Keys, String> {
    let (mods, key) = parse_keys(value)?;
    if !mods.iter().any(|m| *m != "shift") {
        return Err("A fill shortcut has cmd, ctrl or option in it, like \"cmd+shift+l\".".into());
    }
    let is_f = key.len() > 1 && key.starts_with('f') && key[1..].parse::<u8>().is_ok();
    if key.len() != 1 && !is_f {
        return Err(format!("\"{key}\" can't be part of a fill shortcut: use a letter, a number, a sign or f1-f12."));
    }
    Ok((mods, key))
}

/// Settings' check on a new shortcut.
pub fn check_keys(value: &str) -> anyhow::Result<()> {
    fill_keys(value).map(|_| ()).map_err(|why| anyhow::anyhow!(why))
}

/// The user's shortcut: the one they chose, or 1Password's.
fn chosen(app: &App) -> Keys {
    let saved = app.db(|d| d.get_setting(&format!("pref.{PREF}"))).ok().flatten();
    saved.and_then(|v| fill_keys(&v).ok()).unwrap_or_else(|| fill_keys(DEFAULT).expect("the default is a shortcut"))
}

/// Why press_keys won't press this: it fills from a password manager, which only `fill_login` does,
/// after asking. The refusal goes in the activity log.
pub fn refused(app: &App, thread: &Thread, mods: &[&'static str], key: &str) -> Option<String> {
    if !Action::PasswordFill.offered() {
        return None;
    }
    let same = |k: &Keys| k.0 == mods && k.1 == key;
    if !same(&chosen(app)) && !usual_on(cfg!(target_os = "macos")).iter().filter_map(|u| fill_keys(u).ok()).any(|k| same(&k)) {
        return None;
    }
    let shown = keys_shown(mods, key);
    app.ledger(&thread.id, Action::PasswordFill, &shown, "blocked (only fill_login may)", "press_keys");
    Some(format!(
        "{shown} fills a login from the user's password manager, so press_keys never presses it. To sign in, use fill_login, which asks the user first. If they want {shown} for something else, ask them to press it."
    ))
}

/// The browser in front, as the app says it (name, bundle id).
async fn browser_in_front(app: &App) -> Option<(String, String)> {
    let (name, id, web) = front_app_and_id(app).await;
    let known = web || crate::policy::screen_taint(&name, &id) == Some(crate::policy::Taint::ScreenWeb);
    (known && !name.is_empty()).then_some((name, id))
}

pub async fn call(app: &App, thread: &Thread) -> Result<String, String> {
    let (mods, key) = chosen(app);
    let shown = keys_shown(&mods, &key);
    if let Some(why) = app.not_own_chat(thread) {
        app.ledger(&thread.id, Action::PasswordFill, &shown, "blocked (not your chat)", "");
        return Err(format!(
            "Hope fills a login only in the user's own chats, never one {why}: a web page or an email read there mustn't be able to sign in as them. If they want it, they ask in a chat of their own."
        ));
    }
    if app.mode(Action::PasswordFill) == crate::policy::Mode::Never {
        // The gate's own refusal, before anything is asked of the app.
        return app.gate(&thread.id, Action::PasswordFill, &shown, "").await.map(|()| String::new());
    }
    let Some(front) = browser_in_front(app).await else {
        return Err("No web browser is in front (or Hope can't tell what is), so there's no sign-in page to fill. Open the page in the user's browser, click its username field, then try again.".into());
    };
    let target = format!("{} in {}", shown, front.0);
    // Short, so the small card beside the pointer shows it whole ("Allow once" waits for "Show all").
    let card = "Your password manager fills it in. Hope never sees it.";
    app.gate_shown(&thread.id, Action::PasswordFill, &target, "", card).await?;
    if browser_in_front(app).await.as_ref() != Some(&front) {
        app.ledger(&thread.id, Action::PasswordFill, &target, "not done (another app came in front)", "");
        return Err(format!(
            "{} was no longer in front once the user said yes, so nothing was pressed. Bring the sign-in page back in front (click it), then call fill_login again: it asks again.",
            front.0
        ));
    }
    forget_shot(app, thread);
    app.input(json!({ "kind": "keys", "key": key, "mods": mods, "times": 1 }), 15).await?;
    Ok(format!(
        "Pressed {shown}, the password manager's fill shortcut. Hope can't tell whether it filled anything: look at the screen. If the manager is locked or offers a choice, ask the user to do that. If nothing happened, their manager may use another shortcut (Permissions › Fill logins from your password manager)."
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_usual_shortcut_is_one_the_user_could_choose() {
        for u in usual_on(true).iter().chain(usual_on(false)) {
            assert!(check_keys(u).is_ok(), "{u}");
        }
    }

    #[test]
    fn each_system_refuses_the_managers_own_shortcuts_there() {
        // KeePassXC's differ: its manifest names Control for the Mac and Alt for the rest.
        let has = |mac: bool, k: &str| usual_on(mac).contains(&k);
        assert!(has(true, "ctrl+shift+u") && !has(true, "option+shift+u"));
        assert!(has(false, "option+shift+u") && has(false, "option+shift+p") && !has(false, "ctrl+shift+u"));
        for mac in [true, false] {
            assert!(has(mac, DEFAULT) && has(mac, "cmd+shift+l"), "1Password's and Bitwarden's");
        }
    }
}
