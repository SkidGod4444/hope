//! Windows: running one of the user's Power Automate flows, as a shortcut is run on a Mac
//! (macapps/shortcuts.rs). Through the link Microsoft gives for it
//! (`ms-powerautomate:/console/flow/run?workflowName=…`), which holds the flow's name and nothing else.
//!
//! Windows has no way to ask which flows there are, nor what became of one. So a flow runs only by a
//! name the user said themselves in this chat ("flow" alone isn't enough), after a countdown like a
//! shortcut's, and the answer never claims it ran. Power Automate asks the user too, unless they
//! turned that off, and asks for whatever the flow needs to be told.
//!
//! HOPE_FLOWS: a program given the link in place of Power Automate (tests; on every system).

use serde_json::{json, Value};

use crate::{app::App, policy::{Action, Kind}, store::Thread};

pub const NAME: &str = "run_flow";
#[cfg(windows)]
const SCHEME: &str = "ms-powerautomate";
const MAX_NAME: usize = 200;

fn stand_in() -> Option<String> {
    std::env::var("HOPE_FLOWS").ok().filter(|s| !s.is_empty())
}

pub fn list() -> Vec<Value> {
    if !cfg!(windows) && stand_in().is_none() {
        return Vec::new();
    }
    vec![json!({
        "name": NAME,
        "description": "Run one of the user's Power Automate desktop flows, by its name. Only when the user named the flow in this conversation (\"run my Morning report flow\"): Windows can't list them, so use the name as the user said it and never guess one. It waits a few seconds first so the user can stop it. A flow does whatever it was built to do, and Hope can't see inside it, whether it ran, or what it gave back. Power Automate may ask the user to confirm, and asks them for anything the flow needs.",
        "inputSchema": {
            "type": "object",
            "properties": { "name": { "type": "string", "description": "The flow's name, as the user said it" } },
            "required": ["name"]
        }
    })]
}

/// The link that runs the flow named `name`. Everything but plain letters and digits is written as
/// %XX, so a name can't add anything to the link, or to a command line.
fn link(name: &str) -> String {
    let mut out = String::from("ms-powerautomate:/console/flow/run?workflowName=");
    for b in name.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub async fn call(app: &App, thread: &Thread, args: &Value) -> Result<String, String> {
    let name = args.get("name").and_then(Value::as_str).unwrap_or("").trim();
    if name.is_empty() || name.chars().any(char::is_control) || name.chars().count() > MAX_NAME {
        return Err("Give the flow's name, as the user said it.".into());
    }
    let target = format!("Power Automate: run \"{name}\"");
    if let Some(why) = app.not_own_chat(thread) {
        app.ledger(&thread.id, Action::ShortcutsRun, "Power Automate: run a flow", "blocked (not your chat)", "");
        return Err(format!("Hope runs a flow only in the user's own chats, never one {why}. If they want it, they ask in a chat of their own."));
    }
    if app.mode(Action::ShortcutsRun) != crate::policy::Mode::Never {
        if let Err(why) = crate::asked::check_flow_run(&thread.id, name) {
            app.ledger(&thread.id, Action::ShortcutsRun, "Power Automate: run a flow", "blocked (not asked)", &why);
            return Err(why);
        }
        if !installed() {
            return Err("Power Automate isn't on this computer (or Windows doesn't know its links), so no flow can be run. The user can get it from the Microsoft Store.".into());
        }
    }
    app.gate_kind(&thread.id, Action::ShortcutsRun, &target, "Hope can't see what this flow does: it does whatever it was built to do.", Kind::last("Running a flow")).await?;
    open(&link(name))?;
    Ok(format!(
        "Asked Power Automate to run \"{name}\". Hope can't tell whether it ran or what it did: Power Automate may be asking the user to confirm, or for something the flow needs, and says so itself when there's no flow with that name or it isn't signed in."
    ))
}

/// Whether something here opens Power Automate's links.
fn installed() -> bool {
    match stand_in() {
        Some(program) => std::path::Path::new(&program).exists(),
        #[cfg(windows)]
        None => super::shell::opens_links(SCHEME),
        #[cfg(not(windows))]
        None => false,
    }
}

fn open(link: &str) -> Result<(), String> {
    let Some(program) = stand_in() else {
        #[cfg(windows)]
        return super::shell::open_link(link);
        #[cfg(not(windows))]
        return Err("Power Automate is only on Windows.".into());
    };
    let mut c = std::process::Command::new(program);
    c.arg(link).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    c.spawn().map(|_| ()).map_err(|e| format!("Hope couldn't open Power Automate's link: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_holds_the_name_and_nothing_else() {
        const RUN: &str = "ms-powerautomate:/console/flow/run?workflowName=";
        assert_eq!(link("Morning report"), format!("{RUN}Morning%20report"));
        assert_eq!(link("a&workflowId=1#x"), format!("{RUN}a%26workflowId%3D1%23x"));
        assert_eq!(link("50%\" & del x"), format!("{RUN}50%25%22%20%26%20del%20x"));
        assert_eq!(link("é"), format!("{RUN}%C3%A9"));
    }
}
