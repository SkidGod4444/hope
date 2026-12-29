//! How run_command starts Windows' command line, and what it opens there without one.
//! macOS and Linux run `/bin/sh -c`; the two differ enough to be kept apart.

use std::path::{Path, PathBuf};

/// `open <address>` or `open -a <name>` and nothing else: a page for the default browser, or an app by
/// its name in the Start menu. macOS has an `open` of its own; on Windows Hope does it, with no command
/// line in between (`start` runs any program or file it's given).
#[derive(Debug, PartialEq, Eq)]
pub enum Opens {
    Page(String),
    App(String),
}

pub fn opens(command: &str) -> Option<Opens> {
    let rest = command.trim().strip_prefix("open")?;
    let rest = rest.strip_prefix([' ', '\t'])?.trim();
    let bare = |s: &str| {
        let s = s.trim();
        let s = ['"', '\''].iter().find_map(|q| s.strip_prefix(*q)?.strip_suffix(*q)).unwrap_or(s);
        (!s.is_empty() && !s.chars().any(|c| c.is_control() || "\"'<>|^`\\".contains(c))).then(|| s.to_string())
    };
    if let Some(name) = rest.strip_prefix("-a").and_then(|r| r.strip_prefix([' ', '\t'])) {
        return bare(name).filter(|n| !n.starts_with('-') && !n.contains(['/', '%', '&', ';'])).map(Opens::App);
    }
    let address = bare(rest)?;
    let lower = address.to_ascii_lowercase();
    let host = lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://"))?;
    (!host.is_empty() && !host.starts_with('/') && !address.contains(char::is_whitespace)).then_some(Opens::Page(address))
}

/// The app among `known` (its name, its id) that `name` means: the same name, letter case aside. Never
/// one that takes a program off the computer. Otherwise the closest names, for the agent to choose from.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn pick<'a>(known: &'a [(String, String)], name: &str) -> Result<&'a (String, String), String> {
    let want = name.trim().to_lowercase();
    let removes = |n: &str| n.to_lowercase().contains("uninstall");
    if let Some(app) = known.iter().find(|(n, _)| n.to_lowercase() == want && !removes(n)) {
        return Ok(app);
    }
    let near: Vec<&str> = known
        .iter()
        .map(|(n, _)| n.as_str())
        .filter(|n| !removes(n) && { let n = n.to_lowercase(); n.contains(&want) || want.contains(&n) })
        .take(5)
        .collect();
    Err(if near.is_empty() {
        format!("There's no app called “{name}” in the Start menu.")
    } else {
        format!("There's no app called “{name}” in the Start menu. Close to it: {}.", near.join(", "))
    })
}

/// `p` without Windows' long form (`\\?\C:\x`), which cmd can't work in and nobody types.
pub fn plain(p: &Path) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        _ => p.to_path_buf(),
    }
}

#[cfg(windows)]
pub use win::*;

#[cfg(windows)]
mod win {
    use super::*;
    use std::process::Stdio;
    use tokio::process::Command;

    /// What a command nobody OK'd keeps of the environment: what Windows and its programs need, and
    /// none of what a person or another app put there (tokens, keys).
    const KEPT: &[&str] = &[
        "SystemRoot", "windir", "SystemDrive", "ComSpec", "PATH", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
        "USERNAME", "USERDOMAIN", "COMPUTERNAME", "PUBLIC", "ALLUSERSPROFILE", "APPDATA", "LOCALAPPDATA", "ProgramData",
        "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "CommonProgramFiles", "CommonProgramFiles(x86)", "CommonProgramW6432",
        "OS", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "LANG", "TZ",
        // Where PowerShell keeps its list of modules, on a PC that moved it: without it PowerShell
        // looks through every module first (22 s in place of 0.3 on GitHub's Windows, which has many).
        "PSModuleAnalysisCachePath",
    ];

    /// Windows' own folder of programs.
    fn system32() -> PathBuf {
        PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join("System32")
    }

    /// `command` for cmd, exactly as typed: /s takes off the outer pair of quotes and nothing else, and
    /// /d runs nothing first (AutoRun). Names in any language come through only when the hidden console
    /// is on UTF-8 before that cmd starts (it looks once), so another one sets it and starts it. That one
    /// gets the line in a variable it fills in after it has read its own (/v, `!…!`), so nothing in the
    /// line means anything to it. Called last: the environment is the command's.
    pub fn command_line(command: &str, clean: bool) -> Command {
        let sys = system32();
        let cmd = sys.join("cmd.exe");
        let mut c = Command::new(&cmd);
        if clean {
            clean_env(&mut c);
        }
        c.env("HOPE_RUN", format!("\"{command}\""));
        c.raw_arg(format!("/v:on /d /s /c \">nul {} 65001 & {} /d /s /c !HOPE_RUN!\"", sys.join("chcp.com").display(), cmd.display()));
        c
    }

    fn clean_env(c: &mut Command) {
        c.env_clear();
        for k in KEPT {
            if let Some(v) = std::env::var_os(k) {
                c.env(k, v);
            }
        }
    }

    /// Windows' own programs before any other of the same name, and none from the folder it runs in.
    pub fn own_programs_first(c: &mut Command) {
        c.env("NoDefaultCurrentDirectoryInExePath", "1");
        let mut dirs = vec![system32()];
        dirs.extend(std::env::var_os("PATH").iter().flat_map(std::env::split_paths).filter(|d| d.is_absolute()));
        if let Ok(path) = std::env::join_paths(dirs) {
            c.env("PATH", path);
        }
    }

    pub async fn open(what: &Opens) -> Result<String, String> {
        match what {
            // What the default browser's own links go through; no shell reads the address.
            Opens::Page(address) => {
                open_link(address)?;
                Ok(format!("exit code 0\nOpened {address} in the default browser."))
            }
            Opens::App(name) => {
                let known = start_menu().await?;
                let (name, id) = pick(&known, name)?;
                let mut c = Command::new(system32().with_file_name("explorer.exe"));
                c.raw_arg(format!("\"shell:AppsFolder\\{id}\""));
                start(c)?;
                Ok(format!("exit code 0\nOpened {name}."))
            }
        }
    }

    /// Opens an address or a link with whatever Windows opens that kind with.
    pub fn open_link(link: &str) -> Result<(), String> {
        let mut c = Command::new(system32().join("rundll32.exe"));
        c.raw_arg(format!("url.dll,FileProtocolHandler {link}"));
        start(c)
    }

    /// Whether a program here opens links that begin with `scheme:` (AssocQueryString, which knows
    /// apps from the Microsoft Store too).
    pub fn opens_links(scheme: &str) -> bool {
        #[link(name = "shlwapi")]
        unsafe extern "system" {
            fn AssocQueryStringW(flags: u32, what: i32, assoc: *const u16, extra: *const u16, out: *mut u16, len: *mut u32) -> i32;
        }
        // A Store app is known by its name only; a program put in the registry by hand may have only
        // its command. (IGNORE_UNKNOWN: not what Windows runs for links nothing opens.)
        const IS_PROTOCOL: u32 = 0x1000;
        const IGNORE_UNKNOWN: u32 = 0x400;
        const COMMAND: i32 = 1;
        const FRIENDLY_APP_NAME: i32 = 4;
        let scheme: Vec<u16> = scheme.encode_utf16().chain([0]).collect();
        [(IS_PROTOCOL, FRIENDLY_APP_NAME), (IGNORE_UNKNOWN, COMMAND)].into_iter().any(|(flags, what)| {
            let (mut said, mut len) = ([0u16; 2048], 2048u32);
            // SAFETY: the scheme ends in a zero, and `len` is what `said` holds.
            let r = unsafe { AssocQueryStringW(flags, what, scheme.as_ptr(), std::ptr::null(), said.as_mut_ptr(), &mut len) };
            r == 0 && said[0] != 0
        })
    }

    fn start(mut c: Command) -> Result<(), String> {
        c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        clean_env(&mut c);
        c.spawn().map(|_| ()).map_err(|e| format!("Windows couldn't open it: {e}"))
    }

    /// The Start menu's apps: each one's name and the id Windows opens it by.
    async fn start_menu() -> Result<Vec<(String, String)>, String> {
        let mut c = Command::new(system32().join(r"WindowsPowerShell\v1.0\powershell.exe"));
        c.args(["-NoProfile", "-NonInteractive", "-Command"])
            .arg("[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }")
            .stdin(Stdio::null())
            .kill_on_drop(true)
            .creation_flags(0x0800_0000);
        // (Windows' own program and Hope's own words, so with the whole environment.)
        let out = tokio::time::timeout(std::time::Duration::from_secs(20), c.output())
            .await
            .map_err(|_| "Windows took too long to list its apps.".to_string())?
            .map_err(|e| format!("Hope couldn't list the Start menu's apps: {e}"))?;
        let known: Vec<(String, String)> = String::from_utf8_lossy(&out.stdout)
            .lines()
            .filter_map(|l| l.trim_end().split_once('\t'))
            .filter(|(n, id)| !n.is_empty() && !id.is_empty() && !id.contains('"'))
            .map(|(n, id)| (n.to_string(), id.to_string()))
            .collect();
        if known.is_empty() { Err("Hope couldn't list the Start menu's apps.".into()) } else { Ok(known) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_or_an_app_by_name_and_nothing_else() {
        let page = |s: &str| Some(Opens::Page(s.into()));
        let app = |s: &str| Some(Opens::App(s.into()));
        assert_eq!(opens("open https://example.com/a?b=1&c=2"), page("https://example.com/a?b=1&c=2"));
        assert_eq!(opens(" open \"http://example.com\" "), page("http://example.com"));
        assert_eq!(opens("open -a Notepad"), app("Notepad"));
        assert_eq!(opens("open -a \"Visual Studio Code\""), app("Visual Studio Code"));
        assert_eq!(opens("open -a 'Google Chrome'"), app("Google Chrome"));
        for c in [
            "open", "open ", "opening https://a.com", "open file:///C:/x.bat", r"open C:\x.exe", "open x.bat", "open ms-settings:", "open https://", "open https:///x",
            "open https://a.com https://b.com", "open https://a.com\" & del x", "open https://a.com & del x", "open https://a.com|more", "open https://a.com\ndel x",
            "open -a", "open -a ", r"open -a C:\x.exe", "open -a x/y", "open -a -n", "open -a Notepad & del x", "open -a \"Notepad\" x.txt\"", "open -n -a Notepad", "start https://a.com",
        ] {
            assert_eq!(opens(c), None, "{c}");
        }
    }

    #[test]
    fn an_app_is_the_one_with_that_name() {
        let known: Vec<(String, String)> = ["Notepad", "Google Chrome", "Uninstall Zoom", "Zoom Workplace"].iter().map(|n| (n.to_string(), format!("id.{n}"))).collect();
        assert_eq!(pick(&known, "notepad").unwrap().1, "id.Notepad");
        assert_eq!(pick(&known, "Chrome").unwrap_err(), "There's no app called “Chrome” in the Start menu. Close to it: Google Chrome.");
        assert_eq!(pick(&known, "uninstall zoom").unwrap_err(), "There's no app called “uninstall zoom” in the Start menu.");
        assert_eq!(pick(&known, "Zoom").unwrap_err(), "There's no app called “Zoom” in the Start menu. Close to it: Zoom Workplace.");
        assert_eq!(pick(&known, "Paint").unwrap_err(), "There's no app called “Paint” in the Start menu.");
    }

    #[cfg(windows)]
    #[test]
    fn windows_knows_which_links_it_opens() {
        assert!(opens_links("https"));
        assert!(!opens_links("hope-made-up-scheme"));
    }

    #[test]
    fn a_long_form_path_is_said_plainly() {
        assert_eq!(plain(Path::new(r"\\?\C:\Users\me")), PathBuf::from(r"C:\Users\me"));
        assert_eq!(plain(Path::new(r"\\?\UNC\server\share")), PathBuf::from(r"\\?\UNC\server\share"));
        assert_eq!(plain(Path::new("/tmp/x")), PathBuf::from("/tmp/x"));
    }
}
