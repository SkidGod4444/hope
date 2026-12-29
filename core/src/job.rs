//! A chat's job: which of Hope's two helpers it belongs to. "work" is work on the computer (files,
//! apps, code, commands); "day" is the user's day (calendar, reminders, mail, messages, notes).
//! The app draws each as its own Hope; the main agent is Hope himself, whatever its job says.
//!
//! Hope picks, the user can move it. The pick starts as a guess from the words of the chat's first
//! message and is fixed by the first tool the chat uses that belongs to a job (`of_tool`): once a tool
//! fixed it, it never changes again, so a chat doesn't flip between helpers as it goes. The user's own
//! choice (`threads.job`) wins over the pick until they hand it back. Kept on the chat (store.rs:
//! job_pick, job_firm, job_chosen), so every window agrees and it survives restarts.

use crate::store::Thread;

pub const WORK: &str = "work";
pub const DAY: &str = "day";

pub fn valid(job: &str) -> bool {
    job == WORK || job == DAY
}

/// Every tool of Hope's own, and the job it belongs to. None: it turns up in both kinds of chat
/// (looking at the screen, the clipboard, asking a bot), so it says nothing.
const TOOLS: &[(&str, Option<&str>)] = &[
    // tools.rs: files, commands and the apps on screen
    ("run_command", Some(WORK)),
    ("read_file", Some(WORK)),
    ("write_file", Some(WORK)),
    ("list_folder", Some(WORK)),
    ("click", Some(WORK)),
    ("scroll", Some(WORK)),
    ("drag", Some(WORK)),
    ("type_text", Some(WORK)),
    ("press_keys", Some(WORK)),
    ("fill_login", None),
    ("look_at_screen", None),
    ("search_chats", None),
    ("find_location", None),
    ("ask_bot", None),
    // tools/teach.rs, clipboard.rs, selection.rs
    ("point_at", None),
    ("clear_pointer", None),
    // tools/notes.rs
    ("note_show", None),
    ("note_clear", None),
    ("cloud_style", None),
    ("read_clipboard", None),
    ("write_clipboard", None),
    ("read_selection", None),
    // macapps/: Calendar and Reminders, Mail, Messages, Notes; Shortcuts and the browser's tab
    ("apple_calendar_events", Some(DAY)),
    ("apple_calendar_add_event", Some(DAY)),
    ("list_reminders", Some(DAY)),
    ("create_reminder", Some(DAY)),
    ("search_mail", Some(DAY)),
    ("read_mail", Some(DAY)),
    ("draft_mail", Some(DAY)),
    ("search_messages", Some(DAY)),
    ("read_messages", Some(DAY)),
    ("messages_status", Some(DAY)),
    ("search_notes", Some(DAY)),
    ("read_note", Some(DAY)),
    ("create_note", Some(DAY)),
    ("list_shortcuts", Some(WORK)),
    ("run_shortcut", Some(WORK)),
    ("run_flow", Some(WORK)),
    ("read_browser_tab", None),
    // remind.rs
    ("set_quick_reminder", Some(DAY)),
    ("list_quick_reminders", Some(DAY)),
    ("cancel_quick_reminder", Some(DAY)),
    // connectors/: which accounts there are
    ("connected_accounts", None),
];

/// The connected accounts' tools, by their prefix (connectors/vendor.rs `prefixes`): mail, calendars,
/// messages and notes are the day's; files are work; X is neither.
const ACCOUNTS: &[(&str, Option<&str>)] = &[
    ("gmail_", Some(DAY)),
    ("calendar_", Some(DAY)),
    ("outlook_", Some(DAY)),
    ("slack_", Some(DAY)),
    ("notion_", Some(DAY)),
    ("onedrive_", Some(WORK)),
    ("todo_", Some(DAY)),
    ("onenote_", Some(DAY)),
    ("x_", None),
];

/// Whether `name` is in the table at all (the tests walk Hope's tool list with this).
#[cfg(test)]
pub fn knows(name: &str) -> bool {
    TOOLS.iter().any(|(n, _)| *n == name) || ACCOUNTS.iter().any(|(p, _)| name.starts_with(p))
}

/// The job a tool belongs to, if it says anything.
pub fn of_tool(name: &str) -> Option<&'static str> {
    if let Some((_, job)) = TOOLS.iter().find(|(n, _)| *n == name) {
        return *job;
    }
    ACCOUNTS.iter().find(|(p, _)| name.starts_with(p)).and_then(|(_, job)| *job)
}

/// Words that make a first message read as the user's day. Whole words, any case.
const DAY_WORDS: &[&str] = &[
    "calendar", "meeting", "meetings", "appointment", "appointments", "agenda", "birthday", "remind", "reminder", "reminders",
    "mail", "mails", "email", "emails", "inbox", "gmail", "outlook", "message", "messages", "imessage", "slack", "note", "notes",
    "notion", "onenote", "today", "tomorrow", "tonight",
];

/// The starting guess, from the words of a chat's first message: the day's if it names one of the
/// day's things, else work.
pub fn guess(text: &str) -> &'static str {
    let lower = text.to_lowercase();
    let day = lower.split(|c: char| !c.is_alphanumeric()).any(|w| DAY_WORDS.contains(&w));
    if day { DAY } else { WORK }
}

/// The job a chat shows: the user's choice, else Hope's pick, else work.
pub fn shown(t: &Thread) -> &'static str {
    let named = |j: &Option<String>| j.as_deref().and_then(|j| [WORK, DAY].into_iter().find(|k| *k == j));
    named(&t.job_chosen).or_else(|| named(&t.job_pick)).unwrap_or(WORK)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app::App;
    use serde_json::json;
    use std::sync::Arc;

    fn app(name: &str) -> Arc<App> {
        let dir = std::env::temp_dir().join(format!("hope-job-{name}-{}", crate::app::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = crate::store::Store::open(&dir.join("t.db")).unwrap();
        Arc::new(App::new(crate::protocol::Out::start(), store, dir))
    }
    fn job_of(app: &App, id: &str) -> (String, bool) {
        let t = app.views().unwrap().into_iter().find(|t| t.id == id).unwrap();
        (t.job, t.job_moved)
    }

    #[test]
    fn every_tool_hope_offers_has_a_place_in_the_table() {
        let mut names: Vec<String> = Vec::new();
        let mut take = |v: &serde_json::Value| names.push(v["name"].as_str().unwrap().to_string());
        crate::tools::list().as_array().unwrap().iter().for_each(&mut take);
        crate::macapps::all_tools().iter().for_each(&mut take);
        crate::remind::tools().iter().for_each(&mut take);
        assert!(names.len() > 25, "{names:?}");
        for n in &names {
            assert!(knows(n), "{n} is in no job's table (job.rs TOOLS): say work, day or neither");
        }
        // and nothing in the table that Hope no longer offers (some are listed only where the system
        // has them, or once an account is connected)
        let conditional = ["click", "scroll", "drag", "type_text", "press_keys", "fill_login", "run_flow", "connected_accounts", "messages_status"];
        for (n, _) in TOOLS {
            assert!(names.iter().any(|m| m == n) || conditional.contains(n), "{n} is no tool of Hope's any more");
        }
        for s in crate::asked::Source::ALL {
            for p in crate::connectors::vendor::prefixes(s) {
                assert!(knows(&format!("{p}_search")), "the {p} account's tools are in no job's table (job.rs ACCOUNTS)");
            }
        }
    }

    #[test]
    fn tools_and_words_say_which_job() {
        assert_eq!(of_tool("run_command"), Some(WORK));
        assert_eq!(of_tool("apple_calendar_events"), Some(DAY));
        assert_eq!(of_tool("outlook_search_mail"), Some(DAY));
        assert_eq!(of_tool("onedrive_read"), Some(WORK));
        assert_eq!(of_tool("todo_tasks"), Some(DAY));
        assert_eq!(of_tool("onenote_read"), Some(DAY));
        assert_eq!(of_tool("gmail_create_draft"), Some(DAY));
        assert_eq!(of_tool("look_at_screen"), None);
        assert_eq!(of_tool("x_post"), None);
        assert_eq!(of_tool("no_such_tool"), None);
        assert_eq!(guess("What's on my calendar tomorrow?"), DAY);
        assert_eq!(guess("Remind me to call Asha at 5"), DAY);
        assert_eq!(guess("any EMAIL from the bank"), DAY);
        assert_eq!(guess("fix the failing test in parser.rs"), WORK);
        assert_eq!(guess("rename the files in Downloads"), WORK);
        assert_eq!(guess("denoted, remainder, mailbox"), WORK, "whole words only");
        assert_eq!(guess(""), WORK);
    }

    #[tokio::test]
    async fn hope_picks_once_and_the_users_choice_wins() {
        let app = app("pick");
        let t = app.create_thread("echo", "New chat", Some("~")).unwrap();
        assert_eq!(job_of(&app, &t.id), (WORK.into(), false), "before anything: work");
        // the first message's words are the starting guess; later words change nothing
        app.job_guess(&t.id, "what's on my calendar today");
        assert_eq!(job_of(&app, &t.id), (DAY.into(), false));
        app.job_guess(&t.id, "now fix the build");
        assert_eq!(job_of(&app, &t.id), (DAY.into(), false));
        // a tool that says nothing changes nothing; the first that does fixes it
        app.job_used(&t.id, "look_at_screen");
        assert_eq!(job_of(&app, &t.id).0, DAY);
        app.job_used(&t.id, "run_command");
        assert_eq!(job_of(&app, &t.id), (WORK.into(), false), "the first job's tool fixes the pick");
        for tool in ["search_mail", "apple_calendar_events", "create_note", "search_mail"] {
            app.job_used(&t.id, tool);
        }
        assert_eq!(job_of(&app, &t.id).0, WORK, "and it never flips back");
        app.job_guess(&t.id, "my calendar");
        assert_eq!(job_of(&app, &t.id).0, WORK);
        // the user moves it: that wins, over tools too, until they hand it back
        assert_eq!(app.set_job(&t.id, Some(DAY)).unwrap().job, DAY);
        assert_eq!(job_of(&app, &t.id), (DAY.into(), true));
        app.job_used(&t.id, "write_file");
        assert_eq!(job_of(&app, &t.id), (DAY.into(), true));
        assert_eq!(app.set_job(&t.id, None).unwrap().job, WORK, "handed back: Hope's pick again");
        assert_eq!(job_of(&app, &t.id), (WORK.into(), false));
        assert!(app.set_job(&t.id, Some("boss")).is_err());
        assert!(app.set_job("no-such-chat", Some(DAY)).is_err());
    }

    #[tokio::test]
    async fn a_chat_filed_under_another_shows_that_ones_job() {
        let app = app("filed");
        let root = app.create_thread("echo", "Plan my week", Some("~")).unwrap();
        let under = app.create_thread("echo", "Asked a bot", Some("~")).unwrap();
        app.db(|d| d.set_setting(&format!("team.from.{}", under.id), &root.id)).unwrap();
        app.job_used(&root.id, "apple_calendar_events");
        app.job_used(&under.id, "run_command");
        assert_eq!(job_of(&app, &root.id).0, DAY);
        assert_eq!(job_of(&app, &under.id).0, DAY, "what a bot did for it doesn't split it off");
        assert!(app.set_job(&under.id, Some(WORK)).is_err(), "it moves with the chat it's filed under");
    }

    #[tokio::test]
    async fn a_tool_the_chat_runs_fixes_its_job() {
        let app = app("run");
        let t = app.create_thread("echo", "New chat", Some("~")).unwrap();
        app.job_guess(&t.id, "what's in my notes about the launch");
        assert_eq!(job_of(&app, &t.id).0, DAY);
        // refused or not, it's what the chat set out to do
        let _ = crate::mcp::run_tool(&app, &t, "list_folder", &json!({ "path": "~" })).await;
        assert_eq!(job_of(&app, &t.id).0, WORK);
    }
}
