//! What a point of the screen is called ("button “Send”"), on Windows: the part under it as UI
//! Automation gives it, and the parts around it. The words are the same as on macOS (`mod ax` in
//! lib.rs), since the core reads both alike: Send, Buy and the like count down before a click
//! (core/src/policy.rs, `click_kind`). A label only: a field's own words are never read.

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

#[cfg(target_os = "windows")]
pub mod win {
    use super::{Part, Sort, label};
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::POINT;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize};
    use windows::Win32::UI::Accessibility::{
        CUIAutomation8, IUIAutomation2, IUIAutomationElement, IUIAutomationTreeWalker, UIA_ButtonControlTypeId, UIA_DocumentControlTypeId,
        UIA_EditControlTypeId, UIA_HyperlinkControlTypeId, UIA_PaneControlTypeId, UIA_TextControlTypeId, UIA_WindowControlTypeId,
    };

    /// The app waits 600 ms for one look (electron/input.mjs), then clicks: no use going on after.
    const ENOUGH: Duration = Duration::from_millis(500);
    /// What one question to another app may take, so one that hangs doesn't hold a thread for long (a
    /// browser waking up may take all of its patience to answer the first).
    const EACH_MS: u32 = 300;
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

    /// How far a browser is with naming what's here. It builds a page's parts only once something asks,
    /// so the first look at a window finds it waking up (Edge, Chrome and Firefox on CI, 2026-12-27).
    #[derive(Clone, Copy, PartialEq)]
    enum Awake {
        /// A bare pane of the browser's own, or a page with nothing in it: no parts yet. (An awake
        /// page's empty part is its document, never such a pane.)
        NotYet,
        /// A button or link with no name: Firefox gives the name a moment after the button. Some never
        /// have one, so this isn't waited for long.
        Unnamed,
        Yes,
    }

    fn awake(walker: &IUIAutomationTreeWalker, el: &IUIAutomationElement, me: &Part) -> Awake {
        unsafe {
            let browser = el.CurrentFrameworkId().is_ok_and(|f| f == "Chrome" || f == "Gecko");
            let kind = el.CurrentControlType().unwrap_or_default();
            if !browser {
                Awake::Yes
            } else if kind == UIA_PaneControlTypeId
                || kind == UIA_WindowControlTypeId
                || (kind == UIA_DocumentControlTypeId && walker.GetFirstChildElement(el).is_err())
            {
                Awake::NotYet
            } else if me.name.trim().is_empty() && [UIA_ButtonControlTypeId, UIA_HyperlinkControlTypeId, UIA_TextControlTypeId].contains(&kind) {
                Awake::Unnamed
            } else {
                Awake::Yes
            }
        }
    }

    /// One look: what the point is called, and how awake the browser there is.
    fn look(uia: &IUIAutomation2, at: POINT) -> windows::core::Result<(String, Awake)> {
        let began = Instant::now();
        unsafe {
            let mut el = uia.ElementFromPoint(at)?;
            if el.CurrentProcessId().is_ok_and(|p| p as u32 == std::process::id()) {
                return Ok((String::new(), Awake::Yes));
            }
            let (walker, desktop) = (uia.ControlViewWalker()?, uia.GetRootElement()?);
            let mut parts = vec![part(&el)];
            let awake = awake(&walker, &el, &parts[0]);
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
        let began = Instant::now();
        let uia: IUIAutomation2 = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)? };
        let each = EACH_MS.max(patience.as_millis() as u32);
        unsafe {
            uia.SetConnectionTimeout(each)?;
            uia.SetTransactionTimeout(each)?;
        }
        let mut unnamed: Option<Instant> = None;
        loop {
            let said = look(&uia, at);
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
    /// how many ms a browser that's only waking up may take to say.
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
    use super::{Part, Sort, label};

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
    fn a_name_is_one_short_line() {
        let long = label(&[part(Sort::Other, "button", &format!("Send\n to {}", "x".repeat(500)))]);
        assert!(long.starts_with("button “Send to xxx") && long.chars().count() <= 100, "{long}");
        assert_eq!(label(&[part(Sort::Other, "button", " \n ")]), "", "blank is no name");
    }
}
