//! Windows: the address of the tab in front of a browser built on Chromium (Chrome, Edge, Brave…), as
//! UI Automation gives it. Never of a private window: the browser's own top part names the page and
//! then itself, and adds a word in brackets when the window is private or a guest's ("Example -
//! Google Chrome (Incognito)", "Example - Microsoft Edge (InPrivate)"; measured 2026-12-28, and the
//! same in every language Chromium has). So what's after the page's own title must have no bracket at
//! all, here and in the window's title; anything that can't be matched counts as private. The address
//! is asked for only after that.

/// What `tab_of` can tell.
#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Tab {
    /// A normal window; which of `pages` is the one in front.
    Normal(usize),
    /// Private, or it can't be told that it isn't.
    Private,
    /// The page has no part that carries its title (yet).
    Unknown,
}

/// The tab in front of a window titled `window`, whose browser part is named `root`, with these pages
/// (their titles) in it: the page itself, and any the browser shows beside it (a side panel).
#[cfg_attr(not(windows), allow(dead_code))]
pub fn tab_of(window: &str, root: &str, pages: &[String]) -> Tab {
    let (window, root) = (tidy(window), tidy(root));
    if window.is_empty() || root.is_empty() {
        return Tab::Unknown;
    }
    let after = |whole: &str, title: &str| whole.strip_prefix(title).map(str::to_string).filter(|rest| rest.starts_with(|c: char| !c.is_alphanumeric()));
    // The longest title that both begin with: "Example" may be a side panel's, "Example Domain" the page's.
    let titles: Vec<String> = pages.iter().map(|p| tidy(p)).collect();
    let page = (0..titles.len())
        .filter(|&i| !titles[i].is_empty() && after(&window, &titles[i]).is_some() && after(&root, &titles[i]).is_some())
        .max_by_key(|&i| titles[i].len());
    let Some(i) = page else { return Tab::Unknown };
    let rests = [after(&window, &titles[i]).unwrap_or_default(), after(&root, &titles[i]).unwrap_or_default()];
    let named = |rest: &str| rest.chars().any(char::is_alphanumeric);
    if rests.iter().any(|r| r.contains(bracket)) || !rests.iter().all(|r| named(r)) { Tab::Private } else { Tab::Normal(i) }
}

fn bracket(c: char) -> bool {
    "()[]{}<>（）［］｛｝〔〕【】「」『』〈〉《》〖〗⟨⟩⁽⁾﴾﴿".contains(c)
}

/// One line, without the marks nobody sees that Edge and right-to-left languages put in titles.
fn tidy(s: &str) -> String {
    let seen = |c: &char| !matches!(*c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}' | '\u{ad}');
    s.chars().filter(seen).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(target_os = "windows")]
pub mod win {
    use super::{Tab, tab_of};
    use crate::element::win::answer_within;
    use std::collections::VecDeque;
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize};
    use windows::Win32::UI::Accessibility::{CUIAutomation8, IUIAutomation2, IUIAutomationElement, IUIAutomationValuePattern, UIA_DocumentControlTypeId, UIA_ValuePatternId};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GW_OWNER, GetClassNameW, GetWindow, GetWindowTextW, IsIconic, IsWindowVisible};
    use windows::core::BOOL;

    /// What one question to the browser may take.
    const EACH: Duration = Duration::from_millis(500);
    /// Its own parts are few; a page's are never walked.
    const PARTS: usize = 400;

    /// A browser's window: the program it belongs to, and whether that's one built on Chromium.
    pub struct Open {
        window: HWND,
        pub program: String,
        pub chromium: bool,
        small: bool,
    }

    fn title(w: HWND) -> String {
        let mut text = [0u16; 1024];
        let n = unsafe { GetWindowTextW(w, &mut text) }.max(0) as usize;
        String::from_utf16_lossy(&text[..n])
    }

    /// The browsers' windows, the one in front first. (Apps built on Chromium look the same: the
    /// program says which is a browser.)
    pub fn open() -> Vec<Open> {
        unsafe extern "system" fn each(w: HWND, all: LPARAM) -> BOOL {
            // SAFETY: `all` is the Vec below, alive for the whole of EnumWindows.
            let all = unsafe { &mut *(all.0 as *mut Vec<Open>) };
            unsafe {
                if !IsWindowVisible(w).as_bool() || GetWindow(w, GW_OWNER).is_ok_and(|o| !o.is_invalid()) || title(w).trim().is_empty() {
                    return true.into();
                }
                let mut class = [0u16; 64];
                let n = GetClassNameW(w, &mut class).max(0) as usize;
                let chromium = match String::from_utf16_lossy(&class[..n]).as_str() {
                    "Chrome_WidgetWin_1" => true,
                    "MozillaWindowClass" => false,
                    _ => return true.into(),
                };
                // On another desktop, or put away by Windows.
                let mut cloaked = 0u32;
                let away = DwmGetWindowAttribute(w, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4).is_ok() && cloaked != 0;
                let program = crate::program::program_of(crate::program::pid_of(w));
                if !program.is_empty() {
                    all.push(Open { window: w, program, chromium, small: away || IsIconic(w).as_bool() });
                }
            }
            true.into()
        }
        let mut all: Vec<Open> = Vec::new();
        unsafe {
            let _ = EnumWindows(Some(each), LPARAM(&mut all as *mut _ as isize));
        }
        all
    }

    /// The front tab of `program`'s window nearest the front.
    pub enum Said {
        NoWindow,
        Private,
        Page { title: String, url: String },
    }

    /// The browser's own top part and the pages in the window; a page's own parts aren't walked.
    fn parts(uia: &IUIAutomation2, window: HWND) -> windows::core::Result<(String, Vec<(String, IUIAutomationElement)>)> {
        unsafe {
            let walker = uia.ControlViewWalker()?;
            let mut next = VecDeque::from([uia.ElementFromHandle(window)?]);
            let (mut root, mut pages, mut seen) = (String::new(), Vec::new(), 0);
            while let Some(el) = next.pop_front() {
                seen += 1;
                if seen > PARTS {
                    break;
                }
                if el.CurrentControlType().is_ok_and(|t| t == UIA_DocumentControlTypeId) {
                    pages.push((el.CurrentName().map(|s| s.to_string()).unwrap_or_default(), el));
                    continue;
                }
                if root.is_empty() && el.CurrentClassName().is_ok_and(|c| c == "BrowserRootView") {
                    root = el.CurrentName().map(|s| s.to_string()).unwrap_or_default();
                }
                let mut child = walker.GetFirstChildElement(&el).ok();
                while let Some(c) = child {
                    child = walker.GetNextSiblingElement(&c).ok();
                    next.push_back(c);
                }
            }
            Ok((root, pages))
        }
    }

    fn read(window: HWND, patience: Duration) -> windows::core::Result<Said> {
        let uia: IUIAutomation2 = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)? };
        answer_within(&uia, EACH)?;
        let began = Instant::now();
        loop {
            if let Ok((root, pages)) = parts(&uia, window) {
                let titles: Vec<String> = pages.iter().map(|(t, _)| t.clone()).collect();
                match tab_of(&title(window), &root, &titles) {
                    Tab::Normal(i) => {
                        let url = unsafe {
                            pages[i].1.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).and_then(|v| v.CurrentValue()).map(|s| s.to_string())
                        };
                        if let Some(url) = url.ok().filter(|u| !u.is_empty()) {
                            return Ok(Said::Page { title: titles[i].clone(), url });
                        }
                    }
                    Tab::Private => return Ok(Said::Private),
                    Tab::Unknown => {}
                }
            }
            // A browser names its page's parts only once something asks, a moment later.
            if began.elapsed() >= patience {
                return Ok(Said::Private);
            }
            std::thread::sleep(Duration::from_millis(80));
        }
    }

    pub fn front(program: &str, patience: Duration) -> Said {
        let Some(w) = open().into_iter().find(|o| !o.small && o.program.eq_ignore_ascii_case(program)) else { return Said::NoWindow };
        if !w.chromium {
            return Said::Private;
        }
        // On the add-on's worker thread: COM for this call only.
        let init = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let said = read(w.window, patience).unwrap_or(Said::Private);
        if init.is_ok() {
            unsafe { CoUninitialize() };
        }
        said
    }
}

#[cfg(test)]
mod tests {
    use super::{Tab, tab_of};

    fn of(window: &str, root: &str, pages: &[&str]) -> Tab {
        tab_of(window, root, &pages.iter().map(|p| p.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn a_normal_window_is_read() {
        // As Chrome and Edge said them on Windows (2026-12-28; Edge has an unseen mark in its name).
        assert_eq!(of("Example Domain - Google Chrome", "Example Domain - Google Chrome", &["Example Domain"]), Tab::Normal(0));
        assert_eq!(of("Example Domain - Profile 1 - Microsoft\u{200b} Edge", "Example Domain - Microsoft Edge", &["Example Domain"]), Tab::Normal(0));
        assert_eq!(of("Song and 2 more pages - Work - Microsoft\u{200b} Edge", "Song - Audio playing - Microsoft Edge", &["Song"]), Tab::Normal(0));
        // The page's own title may say anything; only what the browser adds counts.
        for t in ["Plans (Incognito)", "[InPrivate] notes", "Notes - Google Chrome (Incognito)", "नमस्ते", "a  b\n c"] {
            let whole = format!("{t} - Google Chrome");
            assert_eq!(of(&whole, &whole, &[t]), Tab::Normal(0), "{t}");
        }
    }

    #[test]
    fn a_private_window_never_is() {
        for (window, root) in [
            ("Example Domain - Google Chrome", "Example Domain - Google Chrome (Incognito)"),
            ("Example Domain - Google Chrome", "Example Domain - Google Chrome (Guest)"),
            ("Example Domain - [InPrivate] - Microsoft\u{200b} Edge", "Example Domain - Microsoft Edge (InPrivate)"),
            ("Example Domain - [Guest] - Microsoft\u{200b} Edge", "Example Domain - Microsoft Edge"),
            ("Example Domain - Google Chrome", "Example Domain - Google Chrome（シークレット）"),
        ] {
            assert_eq!(of(window, root, &["Example Domain"]), Tab::Private, "{window} | {root}");
        }
        let odd = "Notes - Google Chrome (Incognito) - Google Chrome (Incognito)";
        assert_eq!(of("Notes - Google Chrome (Incognito) - Google Chrome", odd, &["Notes - Google Chrome (Incognito)"]), Tab::Private);
    }

    #[test]
    fn what_cant_be_matched_isnt_read() {
        let w = "Example Domain - Google Chrome";
        for (window, root, pages) in [(w, w, vec![]), (w, w, vec![""]), (w, w, vec!["Reading list"]), (w, "", vec!["Example Domain"]), ("", w, vec!["Example Domain"]), (w, "Another page - Google Chrome", vec!["Example Domain"]), (w, w, vec!["Exam"]), (w, "Example Domain", vec!["Example Domain"]), ("Example Domain", w, vec!["Example Domain"])] {
            assert_eq!(of(window, root, &pages), Tab::Unknown, "{window} | {root} | {pages:?}");
        }
    }

    #[test]
    fn the_page_and_not_what_is_beside_it() {
        let w = "Example - news - Google Chrome";
        assert_eq!(of(w, w, &["Reading list", "Example", "Example - news"]), Tab::Normal(2));
    }
}
