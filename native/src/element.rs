//! What a point of the screen is called ("button “Send”"), on Windows: the part under it as UI
//! Automation gives it, and the parts around it. The words are the same as on macOS (`mod ax` in
//! lib.rs), since the core reads both alike: Send, Buy and the like count down before a click
//! (core/src/policy.rs, `click_kind`). A label only: a field's own words are never read.

use std::time::Duration;

/// What a part of a window is, as far as its name goes.
#[allow(dead_code)]
#[derive(Clone, Copy, PartialEq)]
pub enum Sort {
    Password,
    /// A field someone types in.
    Field,
    /// Words by themselves. Inside a field they're what was typed.
    Text,
    Other,
}

/// One part: what the system calls its kind ("button"), and its name.
#[allow(dead_code)]
pub struct Part {
    pub sort: Sort,
    pub kind: String,
    pub name: String,
}

/// What to call the first of `parts` (the one under the point; then what it's in, inside out).
#[allow(dead_code)]
pub fn label(parts: &[Part]) -> String {
    let Some(first) = parts.first() else { return String::new() };
    if parts.iter().any(|p| p.sort == Sort::Password) {
        return "password field".into();
    }
    // Words inside a field are what someone typed there: the field is named instead, if it has a name.
    if first.sort == Sort::Text
        && let Some(field) = parts.iter().find(|p| p.sort == Sort::Field)
    {
        return named(field).unwrap_or_default();
    }
    if let Some(me) = named(first) {
        return me;
    }
    // An unnamed part (an icon): which named part it's in. Nothing named: nothing said.
    match parts[1..].iter().find_map(named) {
        Some(around) if first.kind.is_empty() => around,
        Some(around) => format!("{} in {around}", first.kind),
        None => String::new(),
    }
}

fn named(p: &Part) -> Option<String> {
    let name: String = p.name.split_whitespace().collect::<Vec<_>>().join(" ").chars().filter(|c| !c.is_control()).take(80).collect();
    (!name.is_empty()).then(|| format!("{} “{name}”", p.kind))
}

/// How long a browser's window may be waited for: `patience` from the first time Hope asked it
/// anything (`since`), and a moment after that.
#[cfg_attr(not(windows), allow(dead_code))]
fn allowed(patience: Duration, since: Option<Duration>) -> Duration {
    /// A browser may stop naming things when nothing has asked for a while; it's quick to start again.
    const DOZED: Duration = Duration::from_millis(600);
    since.map_or(patience, |s| patience.saturating_sub(s).max(patience.min(DOZED)))
}

#[cfg(target_os = "windows")]
pub mod win {
    use super::{Part, Sort, allowed, label};
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::POINT;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize};
    use windows::Win32::UI::Accessibility::{
        CUIAutomation8, IUIAutomation2, IUIAutomationElement, IUIAutomationTreeWalker, UIA_ButtonControlTypeId, UIA_DocumentControlTypeId,
        UIA_EditControlTypeId, UIA_HyperlinkControlTypeId, UIA_PaneControlTypeId, UIA_TextControlTypeId, UIA_WindowControlTypeId,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GA_PARENT, GetAncestor, GetClassNameW, GetDesktopWindow, GetWindowThreadProcessId, WindowFromPoint};

    /// The app waits 600 ms for one look (electron/input.mjs), then clicks: no use going on after.
    const ENOUGH: Duration = Duration::from_millis(500);
    /// What one question to another app may take, so one that hangs doesn't hold a thread for long.
    const EACH: Duration = Duration::from_millis(300);
    /// How long a button with no name gets to be given one.
    const NAME_AFTER: Duration = Duration::from_millis(600);

    fn part(el: &IUIAutomationElement) -> Part {
        unsafe {
            let sort = if el.CurrentIsPassword().is_ok_and(|b| b.as_bool()) {
                Sort::Password
            } else {
                match el.CurrentControlType() {
                    Ok(t) if t == UIA_EditControlTypeId => Sort::Field,
                    Ok(t) if t == UIA_TextControlTypeId => Sort::Text,
                    _ => Sort::Other,
                }
            };
            Part {
                sort,
                kind: el.CurrentLocalizedControlType().map(|s| s.to_string()).unwrap_or_default(),
                name: el.CurrentName().map(|s| s.to_string()).unwrap_or_default(),
            }
        }
    }

    /// The browser's window at the point, if it's one: Edge, Chrome and the like, apps built on them
    /// (Slack, VS Code), Firefox. They build a page's parts only once something asks.
    fn browser_window(at: POINT) -> Option<(isize, u32)> {
        unsafe {
            let mut w = WindowFromPoint(at);
            let mut browser = false;
            // A page can sit in another program's window (WebView2), so the ones around it count too.
            for _ in 0..16 {
                let mut class = [0u16; 64];
                let n = GetClassNameW(w, &mut class).max(0) as usize;
                let class = String::from_utf16_lossy(&class[..n]);
                browser |= class.starts_with("Chrome_") || class.starts_with("Mozilla");
                match GetAncestor(w, GA_PARENT) {
                    up if up.is_invalid() || up == GetDesktopWindow() => break,
                    up => w = up,
                }
            }
            let mut pid = 0;
            GetWindowThreadProcessId(w, Some(&mut pid));
            browser.then_some((w.0 as isize, pid))
        }
    }

    /// When Hope first asked each browser's window anything (the last 64 of them).
    static ASKED: Mutex<Vec<((isize, u32), Instant)>> = Mutex::new(Vec::new());

    /// How long ago Hope first asked this window something; None when this is the first time.
    fn asked(window: (isize, u32)) -> Option<Duration> {
        let mut asked = crate::locked(&ASKED);
        if let Some((_, first)) = asked.iter().find(|(w, _)| *w == window) {
            return Some(first.elapsed());
        }
        if asked.len() >= 64 {
            asked.remove(0);
        }
        asked.push((window, Instant::now()));
        None
    }

    /// How far a browser is with naming what's here (Edge, Chrome and Firefox on CI, 2026-12-27).
    #[derive(Clone, Copy, PartialEq)]
    enum Awake {
        /// A bare pane of the browser's own, a page with nothing in it, or no answer: no parts yet.
        NotYet,
        /// A button or link with no name: Firefox gives the name a moment after the button. Some never
        /// have one, so this isn't waited for long.
        Unnamed,
        Yes,
    }

    fn awake(walker: &IUIAutomationTreeWalker, el: &IUIAutomationElement, me: &Part) -> Awake {
        let Ok(kind) = (unsafe { el.CurrentControlType() }) else { return Awake::NotYet };
        if kind == UIA_PaneControlTypeId
            || kind == UIA_WindowControlTypeId
            || (kind == UIA_DocumentControlTypeId && unsafe { walker.GetFirstChildElement(el) }.is_err())
        {
            Awake::NotYet
        } else if me.name.trim().is_empty() && [UIA_ButtonControlTypeId, UIA_HyperlinkControlTypeId, UIA_TextControlTypeId].contains(&kind) {
            Awake::Unnamed
        } else {
            Awake::Yes
        }
    }

    /// What one question to another app may take.
    pub fn answer_within(uia: &IUIAutomation2, limit: Duration) -> windows::core::Result<()> {
        unsafe {
            uia.SetConnectionTimeout(limit.as_millis() as u32)?;
            uia.SetTransactionTimeout(limit.as_millis() as u32)
        }
    }

    /// One look: what the point is called, and how awake the browser there is. `first`: what the first
    /// question may take (a browser waking up may take all of its time over it).
    fn look(uia: &IUIAutomation2, at: POINT, browser: bool, first: Duration) -> windows::core::Result<(String, Awake)> {
        answer_within(uia, first.max(EACH))?;
        unsafe {
            let mut el = uia.ElementFromPoint(at)?;
            answer_within(uia, EACH)?;
            let began = Instant::now();
            if el.CurrentProcessId().is_ok_and(|p| p as u32 == std::process::id()) {
                return Ok((String::new(), Awake::Yes));
            }
            let (walker, desktop) = (uia.ControlViewWalker()?, uia.GetRootElement()?);
            let mut parts = vec![part(&el)];
            let awake = if browser { awake(&walker, &el, &parts[0]) } else { Awake::Yes };
            // The part, and up to four around it (as on macOS), never the desktop itself.
            while parts.len() < 5 && began.elapsed() < ENOUGH {
                let Ok(up) = walker.GetParentElement(&el) else { break };
                if uia.CompareElements(&up, &desktop).is_ok_and(|b| b.as_bool()) {
                    break;
                }
                parts.push(part(&up));
                el = up;
            }
            Ok((label(&parts), awake))
        }
    }

    fn read(at: POINT, patience: Duration) -> windows::core::Result<String> {
        let window = browser_window(at);
        let patience = window.map_or(Duration::ZERO, |w| allowed(patience, asked(w)));
        let began = Instant::now();
        let uia: IUIAutomation2 = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)? };
        let mut unnamed: Option<Instant> = None;
        loop {
            let said = look(&uia, at, window.is_some(), patience.saturating_sub(began.elapsed()));
            let done = match said {
                Ok((_, Awake::Yes)) => true,
                Ok((_, Awake::Unnamed)) => unnamed.get_or_insert_with(Instant::now).elapsed() >= NAME_AFTER,
                Ok((_, Awake::NotYet)) | Err(_) => false,
            };
            if done || began.elapsed() >= patience {
                return said.map(|(s, _)| s);
            }
            std::thread::sleep(Duration::from_millis(40));
        }
    }

    /// What's at a point of the desktop (physical pixels); "" when unknown or Hope's own. `patience`:
    /// how many ms a browser that's only waking up may take to say, counted from the first time it's asked.
    pub fn at(x: f64, y: f64, patience: u32) -> String {
        // On the add-on's worker thread: COM for this call only.
        let init = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let said = read(POINT { x: x.round() as i32, y: y.round() as i32 }, Duration::from_millis(patience.into())).unwrap_or_default();
        if init.is_ok() {
            unsafe { CoUninitialize() };
        }
        said
    }
}

#[cfg(test)]
mod tests {
    use super::{Part, Sort, allowed, label};
    use std::time::Duration;

    fn part(sort: Sort, kind: &str, name: &str) -> Part {
        Part { sort, kind: kind.into(), name: name.into() }
    }

    #[test]
    fn a_named_part_is_its_kind_and_name() {
        assert_eq!(label(&[part(Sort::Other, "button", "Send"), part(Sort::Other, "window", "Mail")]), "button “Send”");
        assert_eq!(label(&[part(Sort::Text, "text", "Send"), part(Sort::Other, "button", "Send")]), "text “Send”");
        assert_eq!(label(&[part(Sort::Field, "edit", "Message")]), "edit “Message”");
    }

    #[test]
    fn an_unnamed_part_says_what_its_in() {
        let icon = || part(Sort::Other, "image", "");
        assert_eq!(label(&[icon(), part(Sort::Other, "group", ""), part(Sort::Other, "button", "Buy now")]), "image in button “Buy now”");
        assert_eq!(label(&[icon(), part(Sort::Other, "group", "")]), "", "nothing named: nothing said");
        assert_eq!(label(&[part(Sort::Other, "", ""), part(Sort::Other, "button", "Pay")]), "button “Pay”");
        assert_eq!(label(&[]), "");
    }

    #[test]
    fn what_was_typed_is_never_a_name() {
        let typed = || part(Sort::Text, "text", "see you at 6");
        assert_eq!(label(&[typed(), part(Sort::Other, "group", ""), part(Sort::Field, "edit", "Message")]), "edit “Message”");
        assert_eq!(label(&[typed(), part(Sort::Field, "edit", "")]), "", "a field with no name: nothing said");
        assert_eq!(label(&[part(Sort::Password, "edit", "PIN")]), "password field");
        assert_eq!(label(&[typed(), part(Sort::Password, "edit", "PIN")]), "password field");
    }

    #[test]
    fn a_window_is_waited_for_when_its_new_to_hope_and_hardly_after() {
        let (s, ms) = (Duration::from_secs, Duration::from_millis);
        assert_eq!(allowed(s(3), None), s(3), "never asked before: all of it");
        assert_eq!(allowed(s(3), Some(s(1))), s(2), "what's left of it");
        assert_eq!(allowed(s(3), Some(s(60))), ms(600), "it has had its time: a moment, in case it dozed off");
        assert_eq!(allowed(Duration::ZERO, None), Duration::ZERO, "as the click is made: no waiting");
        assert_eq!(allowed(ms(200), Some(s(60))), ms(200), "never more than was asked");
    }

    #[test]
    fn a_name_is_one_short_line() {
        let long = label(&[part(Sort::Other, "button", &format!("Send\n to {}", "x".repeat(500)))]);
        assert!(long.starts_with("button “Send to xxx") && long.chars().count() <= 100, "{long}");
        assert_eq!(label(&[part(Sort::Other, "button", " \n ")]), "", "blank is no name");
    }
}
