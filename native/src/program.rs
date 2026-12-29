//! Windows: the program whose window is in front, and the browsers Windows knows of.

use windows::Win32::Foundation::{CloseHandle, ERROR_SUCCESS, HWND, LPARAM};
use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ, RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW,
};
use windows::Win32::System::Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW};
use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, GetForegroundWindow, GetWindowThreadProcessId};
use windows::core::{BOOL, HSTRING, PCWSTR, PWSTR};

pub fn pid_of(window: HWND) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) };
    pid
}

/// The program a process runs, whole path; "" when Windows won't say.
pub fn program_of(pid: u32) -> String {
    unsafe {
        let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() };
        let mut path = [0u16; 1024];
        let mut n = path.len() as u32;
        let said = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut n);
        let _ = CloseHandle(process);
        if said.is_ok() { String::from_utf16_lossy(&path[..n as usize]) } else { String::new() }
    }
}

/// The program whose window is in front: its process and its file. Some Store apps are drawn inside
/// a window of Windows' own (ApplicationFrameHost), so then it's the app inside that counts.
pub fn in_front() -> Option<(u32, String)> {
    unsafe extern "system" fn other_pid(window: HWND, found: LPARAM) -> BOOL {
        // SAFETY: `found` is the pair below, alive for the whole of EnumChildWindows.
        let found = unsafe { &mut *(found.0 as *mut (u32, u32)) };
        let pid = pid_of(window);
        if pid != 0 && pid != found.0 {
            found.1 = pid;
        }
        (found.1 == 0).into()
    }
    let window = unsafe { GetForegroundWindow() };
    let pid = pid_of(window);
    let program = if pid == 0 { String::new() } else { program_of(pid) };
    if program.is_empty() {
        return None;
    }
    if program.to_lowercase().ends_with("\\applicationframehost.exe") {
        let mut found = (pid, 0u32);
        unsafe {
            let _ = EnumChildWindows(Some(window), Some(other_pid), LPARAM(&mut found as *mut _ as isize));
        }
        // Not known which app: nothing is said, never Windows' own program.
        return (found.1 != 0).then(|| (found.1, program_of(found.1))).filter(|(_, p)| !p.is_empty());
    }
    Some((pid, program))
}

fn value(root: HKEY, key: &str) -> Option<String> {
    let mut text = [0u16; 1024];
    let mut bytes = std::mem::size_of_val(&text) as u32;
    let r = unsafe { RegGetValueW(root, &HSTRING::from(key), PCWSTR::null(), RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ, None, Some(text.as_mut_ptr().cast()), Some(&mut bytes)) };
    (r == ERROR_SUCCESS).then(|| String::from_utf16_lossy(&text[..(bytes as usize / 2).saturating_sub(1).min(text.len())]))
}

/// The browsers on Windows' own list (Settings › Default apps reads it): each one's name, and the
/// command that starts it.
pub fn browsers() -> Vec<(String, String)> {
    const LIST: &str = "SOFTWARE\\Clients\\StartMenuInternet";
    let mut all = Vec::new();
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let mut key = HKEY::default();
        if unsafe { RegOpenKeyExW(root, &HSTRING::from(LIST), None, KEY_READ, &mut key) } != ERROR_SUCCESS {
            continue;
        }
        for i in 0..64 {
            let mut name = [0u16; 256];
            let mut n = name.len() as u32;
            if unsafe { RegEnumKeyExW(key, i, Some(PWSTR(name.as_mut_ptr())), &mut n, None, None, None, None) } != ERROR_SUCCESS {
                break;
            }
            let id = String::from_utf16_lossy(&name[..n as usize]);
            if let Some(command) = value(root, &format!("{LIST}\\{id}\\shell\\open\\command")) {
                all.push((value(root, &format!("{LIST}\\{id}")).filter(|n| !n.trim().is_empty()).unwrap_or(id), command));
            }
        }
        unsafe {
            let _ = RegCloseKey(key);
        }
    }
    all
}
