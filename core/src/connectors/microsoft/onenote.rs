//! OneNote: the user's pages. What Apple's Notes offers on a Mac (macapps/notes.rs), and no more:
//! Hope never changes, moves or deletes a page. One thing less: Microsoft Graph has no search of the
//! text inside pages (its "Get OneNote content" page lists every option), so pages are found by title.

use chrono::{DateTime, Local};
use serde_json::{json, Value};

use super::{html, id_in, line, one_line, query, s, shown, Fail, Graph, Method, Plan};
use crate::policy::Action;

const MAX_WORDS: usize = 8;
const MAX_QUERY: usize = 300;
/// Sections of one name looked in at most.
const MAX_SECTIONS: usize = 5;
// A page's limits, the same as a note's on a Mac.
const MAX_TITLE: usize = 200;
const MAX_TEXT: usize = 20_000;

pub fn tools() -> [(&'static str, String, Value); 3] {
    [
        (
            super::PAGES,
            "Finds pages in the user's OneNote with all the given words in the title, last changed first; with no words, the most recently changed pages. Only titles are searched, not the text inside pages: if nothing matches, try fewer or other words, or look through the latest pages. Returns each page's title, section, when it changed and its id. Then onenote_read for a page's whole text.".into(),
            json!({ "type": "object", "properties": {
                "query": { "type": "string", "description": "Words to look for in the title (all of them, any case). Empty: the most recent pages." },
                "section": { "type": "string", "description": "Only this section (its exact name). Optional." },
                "limit": { "type": "integer", "minimum": 1, "maximum": 25, "description": "At most this many (default 10)" }
            } }),
        ),
        (
            super::READ_PAGE,
            "Reads one OneNote page by the id onenote_search gave: its title, section, dates and text (pictures and attached files are counted, not read).".into(),
            json!({ "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"] }),
        ),
        (
            super::ADD_PAGE,
            "Adds a new page to the user's OneNote, with a title and plain text (no formatting; new lines are kept). It goes in the section named, or OneNote's default section. A notebook others share waits a few seconds first, so the user can stop it. To add to a page there already, make a new one and say so.".into(),
            json!({ "type": "object", "properties": {
                "title": { "type": "string", "description": "The page's title" },
                "text": { "type": "string", "description": "The page's text, plain" },
                "section": { "type": "string", "description": "A section's exact name (optional; one that's already there)" }
            }, "required": ["title"] }),
        ),
    ]
}

/// OneNote's own refusals, by their number, where there's something to do about it.
pub fn said(code: &str) -> Option<&'static str> {
    Some(match code {
        "20266" => "This OneNote has too many sections for Microsoft to go through at once. Ask the user for one section's name, and look in that.",
        "10004" => "That OneNote section is locked with a password, so nothing can be added to it.",
        "30102" => "That OneNote section is full. Use another one.",
        "40004" | "40006" => "Microsoft hasn't been asked to let Hope do that in OneNote. Tell the user to open Hope's Permissions › Connectors, press Disconnect next to Microsoft 365, then Connect.",
        _ => return None,
    })
}

/// Text inside an OData string: a quote is doubled, so it can't end the string.
fn quoted(t: &str) -> String {
    format!("'{}'", t.to_lowercase().replace('\'', "''"))
}

/// A section's notebook, with whether others share it: OneNote leaves that out unless it's asked for.
const NOTEBOOK: (&str, &str) = ("$expand", "parentNotebook($select=id,displayName,isShared)");

/// The user's sections with this name (any case).
fn sections(g: &Graph, name: &str) -> Result<Vec<Value>, Fail> {
    let filter = format!("tolower(displayName) eq {}", quoted(name));
    Ok(list(&g.get(&query("/me/onenote/sections", &[("$filter", &filter), NOTEBOOK]), None)?))
}

fn list(v: &Value) -> Vec<Value> {
    v.get("value").and_then(Value::as_array).cloned().unwrap_or_default()
}

/// Said without the sections there are: the account's own words come from a read.
fn no_section(name: &str) -> Fail {
    Fail::Other(format!("There's no OneNote section named \"{name}\". Ask the user for its exact name, or leave it out."))
}

pub fn pages(g: &Graph, args: &Value) -> Result<String, Fail> {
    let asked = s(args, "query").trim();
    let words: Vec<String> = asked.split_whitespace().map(|w| w.trim_matches(['"', '“', '”']).to_string()).filter(|w| !w.is_empty()).collect();
    if asked.chars().count() > MAX_QUERY || words.len() > MAX_WORDS {
        return Err(Fail::Other(format!("Search with at most {MAX_WORDS} words: each must match.")));
    }
    let section = line(args, "section", "section's exact name", 100)?;
    let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(10).clamp(1, 25);
    let paths = if section.is_empty() {
        vec!["/me/onenote/pages".to_string()]
    } else {
        let found = sections(g, &section)?;
        if found.is_empty() {
            return Err(no_section(&section));
        }
        found.iter().take(MAX_SECTIONS).map(|x| Ok(format!("/me/onenote/sections/{}/pages", id_in(x, "id")?))).collect::<Result<_, Fail>>()?
    };
    let top = limit.to_string();
    let filter = words.iter().map(|w| format!("contains(tolower(title),{})", quoted(w))).collect::<Vec<_>>().join(" and ");
    let mut found = Vec::new();
    let mut more = false;
    for path in &paths {
        let mut pairs = vec![("$orderby", "lastModifiedDateTime desc"), ("$top", top.as_str())];
        if !filter.is_empty() {
            pairs.push(("$filter", filter.as_str()));
        }
        let v = g.get(&query(path, &pairs), None)?;
        more |= v.get("@odata.nextLink").is_some();
        found.extend(list(&v));
    }
    if found.is_empty() {
        return Ok(if words.is_empty() {
            "There are no OneNote pages there.".into()
        } else {
            format!("No OneNote page has all of these in its title: {}. (Microsoft doesn't search the text inside pages.)", words.join(", "))
        });
    }
    // Several sections of one name: one list, in the same order.
    if paths.len() > 1 {
        found.sort_by(|a, b| s(b, "lastModifiedDateTime").cmp(s(a, "lastModifiedDateTime")));
        more |= found.len() > limit as usize;
        found.truncate(limit as usize);
    }
    let lines: Vec<String> = found
        .iter()
        .map(|p| format!("- {} (section: {}; changed {}; id: {})", title_of(p), section_of(p), when(p, "lastModifiedDateTime"), s(p, "id")))
        .collect();
    let more = if more { "\n(There are more: use other words, or a higher limit.)" } else { "" };
    Ok(format!("{}, last changed first:\n{}{more}", super::count(found.len(), "page", "pages"), lines.join("\n")))
}

fn title_of(p: &Value) -> String {
    let t = one_line(s(p, "title"), 200);
    if t.is_empty() { "(no title)".into() } else { t }
}

fn section_of(p: &Value) -> String {
    let t = one_line(p.pointer("/parentSection/displayName").and_then(Value::as_str).unwrap_or(""), 80);
    if t.is_empty() { "?".into() } else { t }
}

fn when(p: &Value, k: &str) -> String {
    DateTime::parse_from_rfc3339(s(p, k)).map(|t| shown(t.with_timezone(&Local))).unwrap_or_else(|_| "?".into())
}

pub fn read_page(g: &Graph, args: &Value) -> Result<String, Fail> {
    let id = id_in(args, "id")?;
    let p = g.get(&format!("/me/onenote/pages/{id}"), None)?;
    let page = html::read(&g.get_html(&format!("/me/onenote/pages/{id}/content"))?);
    let mut out = format!("Title: {}\nSection: {}\nCreated: {}\nChanged: {}\n", title_of(&p), section_of(&p), when(&p, "createdDateTime"), when(&p, "lastModifiedDateTime"));
    if page.extras > 0 {
        out.push_str(&format!("Pictures and files (not read): {}\n", page.extras));
    }
    out.push('\n');
    if page.text.is_empty() {
        out.push_str("(The page has no text.)");
    } else if page.text.chars().count() > MAX_TEXT {
        out.extend(page.text.chars().take(MAX_TEXT));
        out.push_str(&format!("\n[…cut: the page is longer than the {MAX_TEXT} characters Hope reads]"));
    } else {
        out.push_str(&page.text);
    }
    Ok(out)
}

pub fn plan_add(g: &Graph, args: &Value) -> Result<Plan, Fail> {
    let title = line(args, "title", "page's title", MAX_TITLE)?;
    if title.is_empty() {
        return Err(Fail::Other("Give the page's title.".into()));
    }
    let name = line(args, "section", "section's exact name", 100)?;
    let text: String = s(args, "text").trim_end().replace("\r\n", "\n").chars().filter(|c| !c.is_control() || matches!(c, '\n' | '\t')).collect();
    if text.chars().count() > MAX_TEXT {
        return Err(Fail::Other(format!("That's too long for one page from Hope (at most {MAX_TEXT} characters).")));
    }
    // The section is looked up, never named to Microsoft in the call that adds the page: that way
    // of asking makes a new section when there's none of the name.
    let found = if name.is_empty() {
        // Refused (OneNote's page shows this filter for notebooks only): Microsoft picks, below.
        match g.get(&query("/me/onenote/sections", &[("$filter", "isDefault eq true"), NOTEBOOK]), None) {
            Err(Fail::Other(_)) => vec![],
            r => list(&r?),
        }
    } else {
        sections(g, &name)?
    };
    let section = match found.as_slice() {
        [one] => Some(one),
        // The default section of the default notebook, by Microsoft's own choice.
        _ if name.is_empty() => None,
        [] => return Err(no_section(&name)),
        _ => return Err(Fail::Other(format!("More than one OneNote section is named \"{name}\", so Hope can't tell which is meant. Ask the user, or leave it out for their default."))),
    };
    let path = match section {
        Some(x) => format!("/me/onenote/sections/{}/pages", id_in(x, "id")?),
        None => "/me/onenote/pages".into(),
    };
    // Shared unless Microsoft says it isn't.
    let others = section.and_then(|x| x.pointer("/parentNotebook/isShared")) != Some(&json!(false));
    let place = if name.is_empty() { "the user's default section".to_string() } else { format!("the section \"{name}\"") };
    let to = if name.is_empty() { "the user's default OneNote section".to_string() } else { format!("the OneNote section \"{name}\"") };
    Ok(Plan {
        action: Action::OnenoteWrite,
        last: others.then_some("Adding to a shared notebook"),
        target: format!("OneNote: new page in {place}{}", if others { " (others may see this notebook)" } else { "" }),
        detail: if text.is_empty() { title.clone() } else { format!("{title}\n\n{text}") },
        method: Method::Page,
        path,
        body: json!(page_html(&title, &text)),
        done: format!("Added the page \"{}\" to {to}{}", one_line(&title, 120), if others { " (others may see this notebook)" } else { "" }),
    })
}

/// A new page: its title, and each line of plain text as a paragraph. Everything the agent wrote is
/// escaped, so it can't add links, pictures (which OneNote would fetch) or anything else but words.
fn page_html(title: &str, text: &str) -> String {
    let lines: String = text
        .lines()
        .map(|l| {
            let words = l.trim_start_matches([' ', '\t']);
            let indent: usize = l[..l.len() - words.len()].chars().map(|c| if c == '\t' { 4 } else { 1 }).sum();
            // An empty paragraph would vanish, and so would the spaces that start a line.
            let blank = if words.is_empty() { 1 } else { indent };
            format!("<p>{}{}</p>", "&#160;".repeat(blank), escape(words))
        })
        .collect();
    format!("<!DOCTYPE html>\n<html><head><title>{}</title></head><body>{lines}</body></html>", escape(title))
}

fn escape(t: &str) -> String {
    let mut out = String::with_capacity(t.len());
    for c in t.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            // No character of XML's.
            '\u{fffe}' | '\u{ffff}' => {}
            c => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_written_reads_back_the_same() {
        let text = "Rice: 2 cups\n\n  - wash <twice>\n\tdon't \"rush\" & wait &amp; see\nनमस्ते 👋";
        let page = html::read(&page_html("T", text));
        assert_eq!(page.text, "Rice: 2 cups\n\n  - wash <twice>\n    don't \"rush\" & wait &amp; see\nनमस्ते 👋");
        assert_eq!(page.extras, 0);
    }

    #[test]
    fn a_quote_stays_inside_its_string() {
        assert_eq!(quoted("Mom's X') or ('a' eq 'a"), "'mom''s x'') or (''a'' eq ''a'");
    }

    #[test]
    fn onenotes_refusals_say_what_to_do() {
        assert!(said("20266").unwrap().contains("too many sections"));
        assert!(said("40004").unwrap().contains("Disconnect"));
        assert_eq!(said("ErrorItemNotFound"), None);
    }
}
