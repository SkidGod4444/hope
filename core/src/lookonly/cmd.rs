//! What runs without a countdown on Windows. `cmd` reads a line its own way, so this is a short list of
//! commands that only look, each in the one plain form it takes, and everything else is "risky" (it
//! counts down). One command, no pipes, redirects, variables or escapes: with those out, what's read
//! here is what `cmd` runs. Measured on Windows Server 2025, 2026-12-28 (cmd's built-in commands are
//! never replaced by a file of that name; the others could be, so tools.rs runs them with
//! NoDefaultCurrentDirectoryInExePath and Windows' own folder first in PATH).

use std::path::Path;

use super::{ask, names_hope_folder, Asked, Check};
use crate::policy;

/// Characters that mean something to `cmd`, quoted or not (`&` chains even after a quote it reads as
/// closed), and the two that stand for several names' worth of files.
const SPECIAL: &str = "&|<>^%!()`'\u{a0}";
/// They part words, as a space does; only inside quotes are they themselves.
const PARTS_WORDS: &str = ",;=";

/// Commands with one form (or a few): the whole line, in small letters.
const WHOLE: &[&str] = &["ver", "vol", "cd", "date /t", "time /t", "whoami", "hostname", "ipconfig", "ipconfig /all", "tasklist", "systeminfo"];

/// Ok when `cmd` only looks.
pub fn check(cmd: &str, cwd: &Path, data_dir: &Path) -> Check {
    if names_hope_folder(cmd, data_dir) {
        return ask("hope-folder", "it names Hope's own folder");
    }
    let words = words(cmd)?;
    let line = words.iter().map(|w| w.text.to_lowercase()).collect::<Vec<_>>().join(" ");
    if words.iter().all(|w| !w.quoted) && WHOLE.contains(&line.as_str()) {
        return Ok(());
    }
    let Some((name, args)) = words.split_first() else { return unknown() };
    // Quoted, `cmd` looks for a program of that name instead of its own command.
    if name.quoted {
        return unknown();
    }
    match name.text.to_lowercase().as_str() {
        "echo" => Ok(()),
        "dir" => {
            for a in args {
                if a.text.starts_with('/') && !a.quoted {
                    if !dir_switch(&a.text) {
                        return unknown();
                    }
                } else {
                    place(&a.text, cwd, data_dir)?;
                }
            }
            Ok(())
        }
        "type" if !args.is_empty() => {
            for a in args {
                // A pattern could name a file nobody typed.
                if a.text.contains(['*', '?']) {
                    return unknown();
                }
                place(&a.text, cwd, data_dir)?;
            }
            Ok(())
        }
        "where" if args.len() == 1 && args[0].text.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) => Ok(()),
        _ => unknown(),
    }
}

fn unknown() -> Check {
    ask("other", "Hope doesn't know that this one only looks")
}

struct Word {
    text: String,
    quoted: bool,
}

/// The line's words, when it is one plain command: split at spaces, a quote only around a whole word.
fn words(cmd: &str) -> Result<Vec<Word>, Asked> {
    let no = |why: &str| ask("shell", why.to_string()).map(|_| Vec::new());
    if cmd.chars().any(|c| (c.is_control() && c != '\t') || (c.is_whitespace() && !matches!(c, ' ' | '\t')) || SPECIAL.contains(c)) {
        return no("it has more in it than one plain command");
    }
    let mut out: Vec<Word> = Vec::new();
    let mut rest = cmd.trim_matches([' ', '\t']);
    while !rest.is_empty() {
        let (word, after) = if let Some(r) = rest.strip_prefix('"') {
            let Some((inside, after)) = r.split_once('"') else { return no("a quote in it isn't closed") };
            if !(after.is_empty() || after.starts_with([' ', '\t'])) || inside.is_empty() {
                return no("its quotes don't go around a whole word");
            }
            (Word { text: inside.to_string(), quoted: true }, after)
        } else {
            let end = rest.find([' ', '\t']).unwrap_or(rest.len());
            let (w, after) = rest.split_at(end);
            if w.contains('"') || w.contains(|c| PARTS_WORDS.contains(c)) {
                return no("it has more in it than one plain command");
            }
            (Word { text: w.to_string(), quoted: false }, after)
        };
        out.push(word);
        rest = after.trim_start_matches([' ', '\t']);
    }
    Ok(out)
}

/// `dir`'s switches for how the list looks. Not /s (every folder under it) or /p (waits for a key).
fn dir_switch(s: &str) -> bool {
    let s = s.to_lowercase();
    let mut it = s[1..].trim_start_matches('-').chars();
    match it.next() {
        Some('b' | 'c' | 'd' | 'l' | 'n' | 'q' | 'r' | 'w' | 'x' | '4') => it.next().is_none(),
        Some('a') => it.all(|c| "dhsrail-:o".contains(c)),
        Some('o') => it.all(|c| "nsged-:".contains(c)),
        Some('t') => it.all(|c| "caw:".contains(c)),
        _ => false,
    }
}

/// A file or folder on this computer that nothing keeps off limits.
fn place(p: &str, cwd: &Path, data_dir: &Path) -> Check {
    let mut c = p.chars();
    let drive = matches!((c.next(), c.next()), (Some(d), Some(':')) if d.is_ascii_alphabetic());
    let path = if drive { &p[2..] } else { p };
    // `C:notes` is wherever that drive last was; another ":" names a hidden part of a file.
    if (drive && !path.starts_with('\\')) || path.contains(':') {
        return ask("shell", "it names a file in a way Hope can't follow");
    }
    // `\\server\share` signs in to another computer to look; `/` starts a switch.
    if path.contains("\\\\") || path.contains('/') || path.starts_with('~') {
        return ask("shell", "it names a file in a way Hope can't follow");
    }
    if path.split('\\').any(device) {
        return ask("shell", "it reads from a device, not a file");
    }
    let at = policy::resolve(p, cwd);
    match policy::denied(&at, data_dir) {
        Some(why) => ask("private", format!("it looks in {why}")),
        None => Ok(()),
    }
}

/// Names that are the keyboard, a port or nothing at all, in any folder and with any ending.
fn device(part: &str) -> bool {
    let stem = part.split('.').next().unwrap_or("").trim_end().to_lowercase();
    let numbered = |n: &str| stem.strip_prefix(n).is_some_and(|d| d.chars().count() == 1 && (d.chars().all(|c| c.is_ascii_digit()) || "¹²³".contains(d)));
    matches!(stem.as_str(), "con" | "prn" | "aux" | "nul" | "conin$" | "conout$" | "clock$") || numbered("com") || numbered("lpt")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(c: &str) -> Check {
        let home = policy::home().unwrap();
        check(c, &home, &home.join("AppData").join("Roaming").join("Hope"))
    }

    #[test]
    fn plain_looks_run() {
        for c in [
            "dir", "DIR", "dir /b", r"dir C:\Windows", r#"dir "C:\Program Files""#, r"dir /a:h /o-d /tw", "dir *.txt", r"dir Documents\*.pdf /b", r"dir ..",
            r"type notes.txt", r#"type "C:\Users\Public\my notes.txt""#, "type a.txt b.txt", "echo hello", "echo hello, there", "ver", "cd", "date /t", "time /t",
            "whoami", "hostname", "ipconfig /all", "tasklist", "systeminfo", "where git", "  dir   /b  ",
        ] {
            // (A comma parts words for cmd, so the line isn't followed: it counts down.)
            assert_eq!(run(c).is_ok(), c != "echo hello, there", "{c}: {:?}", run(c).err());
        }
    }

    #[test]
    fn everything_else_counts_down() {
        for c in [
            // more than one command, a redirect, a variable, an escape
            "dir & del x", "dir && del x", "dir | more", "dir > x.txt", "type < x", "dir %TEMP%", "dir !x!", "di^r", "(dir)", "dir\ndel x", "dir\u{a0}x", "for /f %i in (x) do del %i",
            r#"dir "a" & del "b""#, r#"echo "a & del b"#,
            // cmd reads these as a switch, another word or a program
            "dir/b", "dir,/b", "dir;/b", "dir=/b", r#""dir" /b"#, "dir.exe", "@dir", "echo.", "type.exe x", r#"dir "a"b"#, r#"type a"b c"d"#, r#"type """#, r#"type "a"#,
            // every folder under it, a wait for a key, another computer, a time to come
            "dir /s", r"dir /b /s C:\", "dir /p", "dir /a:h/s", "tasklist /s other", "ipconfig /release", "ipconfig /flushdns", "date 01-01-2030", "time 10:00", "cd ..", "whoami /all", "where /r . x", "where a b",
            r"dir \\server\share", r"type \\?\C:\x", r"type \\.\pipe\x", r"dir C:\\server", "dir //server/share",
            // devices, hidden parts of a file, a drive's own folder, patterns
            "type con", "type CON.txt", r"type C:\x\aux", "type nul", "type com1", "type lpt9.log", "type conin$", "type .env::$DATA", "type notes.txt:secret", "type C:notes.txt", "type *.txt", "type .en?", "type",
            "type C:/x/y", r"type ~\x", "type a/b",
            // programs
            "del x", "powershell -c dir", "python x.py", "findstr x y", "more x", "set", "path", "tree", "start x", "git status", "curl example.com", "attrib x", "reg query x", "wmic", "",
        ] {
            assert!(run(c).is_err(), "{c}");
        }
    }

    #[test]
    fn private_places_count_as_private() {
        for c in ["type .env", "dir .ssh", "type .npmrc"] {
            assert_eq!(run(c).err().map(|a| a.category), Some("private"), "{c}");
        }
    }

    /// (On CI only: it makes these folders in the home folder it runs in.) With Windows' own reading of a path: letter case, short names, `..`, a dot or a space after it.
    #[test]
    #[cfg(windows)]
    fn private_places_however_they_are_written() {
        if std::env::var("CI").as_deref() != Ok("true") {
            return;
        }
        let home = policy::home().unwrap();
        let shown = home.display().to_string().trim_start_matches(r"\\?\").to_string();
        for rel in [r"AppData\Roaming\Microsoft\Credentials", r".ssh", r"AppData\Local\Google\Chrome\User Data"] {
            std::fs::create_dir_all(home.join(rel)).unwrap();
            for c in [
                format!(r#"dir "{shown}\{rel}""#), format!(r#"dir "{}\{}""#, shown.to_uppercase(), rel.to_uppercase()), format!(r#"dir "{rel}""#),
                format!(r#"dir "{shown}\Documents\..\{rel}""#), format!(r#"dir "{rel}.""#), format!(r#"dir "{rel} ""#), format!(r#"dir "{}\{rel}""#, &shown[2..]),
            ] {
                assert_eq!(run(&c).err().map(|a| a.category), Some("private"), "{c}");
            }
        }
        std::fs::write(home.join(".env"), "x").unwrap();
        for c in ["type .env", "type .ENV", "type .env.", r#"type ".env ""#] {
            assert_eq!(run(c).err().map(|a| a.category), Some("private"), "{c}");
        }
        std::fs::remove_file(home.join(".env")).unwrap();
    }
}
