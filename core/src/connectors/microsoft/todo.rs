//! Microsoft To Do: the user's lists and the tasks on them. What Apple's Reminders offers on a Mac
//! (macapps/calendar.rs), and no more: Hope never changes, finishes or deletes a task.

use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use serde_json::{json, Value};

use super::{html, id_in, now_line, one_line, query, s, Fail, Graph};

/// Pages of 100 read from one list, at most.
const PAGES: usize = 10;
/// Lists looked through at most when none is named.
const MAX_LISTS: usize = 40;
const MAX_WORDS: usize = 8;

pub fn tasks_tool() -> (&'static str, String, Value) {
    (
        super::TASKS,
        "The user's Microsoft To Do tasks: those not done yet, due soonest first (no due day last); or, with completed, those done in the last 30 days. Its answer starts with the date and time now. Returns each task's title, list, due day, reminder, priority and notes, and the lists there are. Emails the user flagged in Outlook are a list of their own, read only when it's named. Not Hope's own quick reminders (list_quick_reminders lists those).".into(),
        json!({ "type": "object", "properties": {
            "list": { "type": "string", "description": "Only this list (its exact name). Optional." },
            "query": { "type": "string", "description": "Only tasks with all these words in the title or notes. Optional." },
            "completed": { "type": "boolean", "description": "Those done in the last 30 days instead (default false)" },
            "limit": { "type": "integer", "minimum": 1, "maximum": 100, "description": "At most this many (default 30)" }
        } }),
    )
}

/// The list Outlook fills with the emails the user flagged: other people's subject lines.
fn flagged(list: &Value) -> bool {
    s(list, "wellknownListName") == "flaggedEmails"
}

fn named(list: &Value, name: &str) -> bool {
    s(list, "displayName").trim().to_lowercase() == name.to_lowercase()
}

/// Everything a Graph list holds, page after page, and whether there was more than `pages` of them.
/// The next page is asked for only at Graph's own address: the token goes nowhere else.
fn all(g: &Graph, first: &str, pages: usize) -> Result<(Vec<Value>, bool), Fail> {
    let mut got = Vec::new();
    let mut path = first.to_string();
    for _ in 0..pages {
        let v = g.get(&path, None)?;
        got.extend(v.get("value").and_then(Value::as_array).cloned().unwrap_or_default());
        let Some(next) = v.get("@odata.nextLink").and_then(Value::as_str) else { return Ok((got, false)) };
        match next.strip_prefix(g.base).filter(|p| p.starts_with('/')) {
            Some(p) => path = p.to_string(),
            None => return Ok((got, true)),
        }
    }
    Ok((got, true))
}

fn lists(g: &Graph) -> Result<Vec<Value>, Fail> {
    Ok(all(g, "/me/todo/lists", 3)?.0)
}

pub fn tasks(g: &Graph, args: &Value) -> Result<String, Fail> {
    let now = Local::now();
    let list = one_line(s(args, "list"), 100);
    let words: Vec<String> = s(args, "query").split_whitespace().map(|w| w.trim_matches(['"', '\'', '“', '”']).to_lowercase()).filter(|w| !w.is_empty()).collect();
    if words.len() > MAX_WORDS {
        return Err(Fail::Other(format!("Search with at most {MAX_WORDS} words: each must match.")));
    }
    let done = args.get("completed").and_then(Value::as_bool).unwrap_or(false);
    let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(30).clamp(1, 100) as usize;

    let lists = lists(g)?;
    let names = format!("Lists: {}", lists.iter().map(list_name).collect::<Vec<_>>().join(", "));
    let wanted: Vec<&Value> = lists.iter().filter(|l| if list.is_empty() { !flagged(l) } else { named(l, &list) }).collect();
    // The lists' names are the account's words: this is an answer (fenced), not an error.
    if wanted.is_empty() && !list.is_empty() {
        return Ok(format!("There's no To Do list named \"{list}\".\n\n{names}"));
    }
    let mut more = wanted.len() > MAX_LISTS;
    let mut found: Vec<Task> = Vec::new();
    // To Do's page doesn't say its tasks take a filter: where one is refused, everything is read.
    // What comes back is checked here either way.
    let mut filter = true;
    let only = if done { "status eq 'completed'" } else { "status ne 'completed'" };
    for l in wanted.into_iter().take(MAX_LISTS) {
        let path = format!("/me/todo/lists/{}/tasks", id_in(l, "id")?);
        let tried = if filter { all(g, &query(&path, &[("$top", "100"), ("$filter", only)]), PAGES) } else { Err(Fail::Other(String::new())) };
        let (got, cut) = match tried {
            Err(Fail::Other(_)) => {
                filter = false;
                all(g, &path, PAGES)?
            }
            r => r?,
        };
        more |= cut;
        found.extend(got.iter().filter(|t| (s(t, "status") == "completed") == done).map(|t| Task::of(t, s(l, "displayName"))));
    }
    found.retain(|t| {
        let hay = format!("{}\n{}", t.title, t.notes).to_lowercase();
        words.iter().all(|w| hay.contains(w)) && (!done || t.done.is_some_and(|d| d >= now.date_naive() - Duration::days(30)))
    });
    if done {
        found.sort_by_key(|t| std::cmp::Reverse(t.done));
    } else {
        found.sort_by_key(|t| (t.due.is_none(), t.due));
    }

    let mut what = if done { "asks done in the last 30 days".to_string() } else { "asks not done yet".to_string() };
    if !list.is_empty() {
        what.push_str(&format!(" in \"{list}\""));
    }
    if !words.is_empty() {
        what.push_str(&format!(" with \"{}\"", words.join(" ")));
    }
    let mut out = format!("{}\n", now_line(now));
    if found.is_empty() {
        out.push_str(&format!("No t{what}."));
    } else {
        let order = if done { ", newest first" } else { ", due soonest first" };
        out.push_str(&format!("T{what} ({} of {}){order}:", found.len().min(limit), found.len()));
        for t in found.iter().take(limit) {
            out.push_str(&t.lines(now.date_naive()));
        }
    }
    if more {
        out.push_str("\n\n(There are more tasks than Hope reads at once, so some may be missing: name a list.)");
    }
    Ok(format!("{out}\n\n{names}"))
}

/// "Groceries (shared)".
fn list_name(l: &Value) -> String {
    let name = one_line(s(l, "displayName"), 60);
    match (flagged(l), shared(l)) {
        (true, _) => format!("{name} (emails the user flagged: only when named)"),
        (_, true) => format!("{name} (shared)"),
        _ => name,
    }
}

/// Whether other people see what's added to the list.
fn shared(l: &Value) -> bool {
    l.get("isShared") == Some(&json!(true)) || l.get("isOwner") == Some(&json!(false))
}

struct Task {
    title: String,
    list: String,
    due: Option<NaiveDate>,
    reminder: Option<String>,
    done: Option<NaiveDate>,
    high: bool,
    repeats: bool,
    notes: String,
}

impl Task {
    fn of(t: &Value, list: &str) -> Task {
        let body = t.pointer("/body/content").and_then(Value::as_str).unwrap_or("");
        let is_html = t.pointer("/body/contentType").and_then(Value::as_str).is_some_and(|k| k.eq_ignore_ascii_case("html"));
        let notes = if is_html { html::read(body).text } else { body.to_string() };
        Task {
            title: one_line(s(t, "title"), 200),
            list: one_line(list, 60),
            due: day_of(t.get("dueDateTime"), &Local),
            reminder: (t.get("isReminderOn") == Some(&json!(true))).then(|| time_of(t.get("reminderDateTime"))).flatten(),
            done: day_of(t.get("completedDateTime"), &Local),
            high: s(t, "importance") == "high",
            repeats: t.get("recurrence").is_some_and(|r| !r.is_null()),
            notes: one_line(&notes, 300),
        }
    }

    fn lines(&self, today: NaiveDate) -> String {
        let label = |d: NaiveDate| if d.year() == today.year() { d.format("%a %-d %b").to_string() } else { d.format("%a %-d %b %Y").to_string() };
        let mut about = vec![format!("list: {}", self.list)];
        if let Some(d) = self.done {
            about.push(format!("done {}", label(d)));
        } else if let Some(d) = self.due {
            about.push(format!("due {}", label(d)));
            if d < today {
                about.push("overdue".into());
            }
        }
        if let Some(r) = &self.reminder {
            about.push(format!("reminder {r}"));
        }
        if self.high {
            about.push("high priority".into());
        }
        if self.repeats {
            about.push("repeats".into());
        }
        let title = if self.title.is_empty() { "(no title)" } else { &self.title };
        let notes = if self.notes.is_empty() { String::new() } else { format!("\n  Notes: {}", self.notes) };
        format!("\n- {title} ({}){notes}", about.join("; "))
    }
}

/// A dateTimeTimeZone's own date and time, and whether it's in UTC (the other zones it may name are
/// Windows' names, which this computer may not know).
fn raw_time(v: Option<&Value>) -> Option<(NaiveDateTime, bool)> {
    let v = v?;
    let t = NaiveDateTime::parse_from_str(s(v, "dateTime"), "%Y-%m-%dT%H:%M:%S%.f").ok()?;
    Some((t, matches!(s(v, "timeZone"), "UTC" | "Etc/UTC" | "Etc/GMT" | "")))
}

/// The day a due or done date means to the user. To Do keeps a day, not a time, but gives it as a
/// time in UTC: midnight where the user is (their day), or midnight in UTC (that date, wherever they
/// are), or, for one Hope set, a time that's the same day in both.
fn day_of<Z: TimeZone>(v: Option<&Value>, zone: &Z) -> Option<NaiveDate> {
    let (t, utc) = raw_time(v)?;
    let here = zone.from_utc_datetime(&t).naive_local();
    Some(if !utc || (t.time() == NaiveTime::MIN && here.time() != NaiveTime::MIN) { t.date() } else { here.date() })
}

/// A reminder's time as the user reads it: local, or in the zone it names.
fn time_of(v: Option<&Value>) -> Option<String> {
    let (t, utc) = raw_time(v)?;
    if !utc {
        return Some(format!("{} ({})", t.format("%a %-d %b %Y, %H:%M"), one_line(s(v?, "timeZone"), 60)));
    }
    let here: DateTime<Local> = Utc.from_utc_datetime(&t).with_timezone(&Local);
    Some(super::shown(here))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    #[test]
    fn a_due_day_is_the_users_day_east_and_west_of_utc() {
        let v = |t: &str, z: &str| json!({ "dateTime": t, "timeZone": z });
        let day = |v: Value, hours: f64| day_of(Some(&v), &FixedOffset::east_opt((hours * 3600.0) as i32).unwrap()).unwrap().to_string();
        // Midnight where the user is.
        assert_eq!(day(v("2026-08-25T04:00:00.0000000", "UTC"), -4.0), "2026-08-25");
        assert_eq!(day(v("2026-08-24T18:30:00.0000000", "UTC"), 5.5), "2026-08-25");
        // Midnight in UTC: that date, even where it's still the day before.
        for hours in [-11.0, -4.0, 0.0, 5.5, 14.0] {
            assert_eq!(day(v("2026-08-25T00:00:00.0000000", "UTC"), hours), "2026-08-25", "{hours}");
        }
        // A zone Hope doesn't know: its own date.
        assert_eq!(day(v("2026-08-25T16:00:00", "Eastern Standard Time"), 5.5), "2026-08-25");
        assert_eq!(day_of(Some(&json!({ "dateTime": "soon", "timeZone": "UTC" })), &Utc), None);
        assert_eq!(day_of(None, &Utc), None);
    }

    #[test]
    fn a_reminder_says_its_zone_when_it_isnt_the_users() {
        let v = json!({ "dateTime": "2026-08-25T09:00:00.0000000", "timeZone": "Pacific Standard Time" });
        assert_eq!(time_of(Some(&v)).unwrap(), "Tue 25 Aug 2026, 09:00 (Pacific Standard Time)");
    }
}
