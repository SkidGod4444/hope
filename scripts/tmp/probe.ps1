# Temporary: how Windows really behaves, before Hope's Windows code is written. CI only.
param([string]$Part)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P p, IntPtr l);
  public static List<IntPtr> All() { var r = new List<IntPtr>(); EnumWindows((h, l) => { if (IsWindowVisible(h)) r.Add(h); return true; }, IntPtr.Zero); return r; }
  public static string Text(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  [StructLayout(LayoutKind.Sequential, Pack=4)] public struct PK { public Guid f; public uint p; }
  [StructLayout(LayoutKind.Sequential)] public struct PV { public ushort vt; ushort a, b, c; public IntPtr p; IntPtr q; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IPS { int GetCount(out uint c); int GetAt(uint i, out PK k); int GetValue(ref PK k, out PV v); int SetValue(ref PK k, ref PV v); int Commit(); }
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, out IPS s);
  public static string Aumid(IntPtr h) {
    var iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"); IPS s; if (SHGetPropertyStoreForWindow(h, ref iid, out s) != 0) return "?";
    var k = new PK { f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), p = 5 }; PV v; s.GetValue(ref k, out v);
    return v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "(vt " + v.vt + ")";
  }
}
"@
function Front { $h = [W]::GetForegroundWindow(); $p = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$p); $n = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName; "$n | $([W]::Cls($h)) | $([W]::Text($h))" }
function Down($k) { $e = if ($k -in 0x5B,0x5C) { 1 } else { 0 }; [W]::keybd_event($k, 0, $e, [UIntPtr]::Zero) }
function Up($k) { $e = if ($k -in 0x5B,0x5C) { 3 } else { 2 }; [W]::keybd_event($k, 0, $e, [UIntPtr]::Zero) }

if ($Part -eq 'keys') {
  $np = Start-Process notepad -PassThru; Start-Sleep 4
  "front before: $(Front)"
  $CTRL = 0xA2; $WIN = 0x5B; $ALT = 0xA4; $SH = 0xA0; $MASK = 0xE8
  $cases = [ordered]@{
    'Win alone (Start should open)' = { Down $WIN; Start-Sleep -m 60; Up $WIN }
    'Ctrl, Win; Win up first, quick' = { Down $CTRL; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 80; Up $WIN; Start-Sleep -m 20; Up $CTRL }
    'Ctrl, Win; Ctrl up first, quick' = { Down $CTRL; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 80; Up $CTRL; Start-Sleep -m 20; Up $WIN }
    'Win, Ctrl; Win up first, held 900' = { Down $WIN; Start-Sleep -m 30; Down $CTRL; Start-Sleep -m 900; Up $WIN; Start-Sleep -m 20; Up $CTRL }
    'Win, Ctrl; Ctrl up first, held 900' = { Down $WIN; Start-Sleep -m 30; Down $CTRL; Start-Sleep -m 900; Up $CTRL; Start-Sleep -m 20; Up $WIN }
    'Ctrl, Win; Ctrl up first, held 900' = { Down $CTRL; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 900; Up $CTRL; Start-Sleep -m 20; Up $WIN }
    'Alt, Win; Alt up first' = { Down $ALT; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 500; Up $ALT; Start-Sleep -m 20; Up $WIN }
    'Alt, Win; Win up first' = { Down $ALT; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 500; Up $WIN; Start-Sleep -m 20; Up $ALT }
    'Shift, Win; Shift up first' = { Down $SH; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 500; Up $SH; Start-Sleep -m 20; Up $WIN }
    'Shift, Win; Win up first' = { Down $SH; Start-Sleep -m 30; Down $WIN; Start-Sleep -m 500; Up $WIN; Start-Sleep -m 20; Up $SH }
    'Win alone with the mask key' = { Down $WIN; Start-Sleep -m 60; Down $MASK; Up $MASK; Start-Sleep -m 30; Up $WIN }
  }
  foreach ($c in $cases.Keys) {
    & $cases[$c]; Start-Sleep -m 1500
    "$c => $(Front)"
    if ((Front) -notmatch 'otepad') { Down 0x1B; Up 0x1B; Start-Sleep -m 800; [void][W]::SetForegroundWindow((Get-Process -Id $np.Id -ErrorAction SilentlyContinue).MainWindowHandle); Start-Sleep -m 500 }
  }
  Get-Process *notepad* | Stop-Process -Force
}

if ($Part -eq 'cmd') {
  $d = Join-Path $env:RUNNER_TEMP 'planted'; [void](New-Item -ItemType Directory -Force $d); Set-Location $d
  foreach ($n in 'findstr','where','tree','hostname','whoami','ipconfig','sort','more','dir','type','echo','ver','tasklist','systeminfo','git') { Set-Content "$n.cmd" "@echo PLANTED $n.cmd"; Set-Content "$n.bat" "@echo PLANTED $n.bat" }
  Copy-Item "$env:SystemRoot\System32\hostname.exe" "$d\tree.exe"
  foreach ($no in $null, '1') {
    if ($no) { $env:NoDefaultCurrentDirectoryInExePath = '1' } else { Remove-Item Env:NoDefaultCurrentDirectoryInExePath -ErrorAction SilentlyContinue }
    "--- NoDefaultCurrentDirectoryInExePath=$no"
    foreach ($n in 'findstr /?','where cmd','tree /?','hostname','whoami','ipconfig','sort /?','more /?','dir /b','type findstr.cmd','echo hi','ver','tasklist','git --version') {
      $o = (& $env:ComSpec /d /c $n 2>&1 | Out-String).Trim() -replace '\s+',' '
      "$n => $($o.Substring(0,[Math]::Min(70,$o.Length)))"
    }
  }
  "--- odd forms"
  foreach ($n in 'dir %USERNAME%', 'dir ^& echo BROKEOUT', 'echo a & echo TWO', 'dir "a" & echo TWO', 'dir "\\127.0.0.1\c$"', 'type "a%PATH:~0,1%b"', 'dir,/b', 'dir;/b', 'dir=/b', 'dir/b', 'dir.exe', 'echo.hi', 'echo(hi', '"dir" /b', '@dir /b', 'dir /b c:\users\..\windows\win.ini', 'more < findstr.cmd', 'set', 'type con:', 'type nul') {
    $o = ('' | & $env:ComSpec /d /c $n 2>&1 | Out-String).Trim() -replace '\s+',' '
    "$n => $($o.Substring(0,[Math]::Min(110,$o.Length)))"
  }
}

if ($Part -eq 'handlers') {
  foreach ($r in 'HKLM:\SOFTWARE\Clients\StartMenuInternet','HKLM:\SOFTWARE\WOW6432Node\Clients\StartMenuInternet','HKCU:\SOFTWARE\Clients\StartMenuInternet') {
    Get-ChildItem $r -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name) => $((Get-ItemProperty "$($_.PSPath)\shell\open\command" -ErrorAction SilentlyContinue).'(default)') name=$((Get-ItemProperty $_.PSPath).'(default)')" }
  }
  "RegisteredApplications:"; foreach ($r in 'HKLM:\SOFTWARE\RegisteredApplications','HKCU:\SOFTWARE\RegisteredApplications') { (Get-Item $r -ErrorAction SilentlyContinue).Property }
  "https choice:"; Get-ItemProperty 'HKCU:\SOFTWARE\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice' -ErrorAction SilentlyContinue | Format-List
}

if ($Part -eq 'tabs') {
  $pf = $env:ProgramFiles; $x = ${env:ProgramFiles(x86)}
  $t = Join-Path $env:RUNNER_TEMP 'prof'; $url = 'https://example.com/made-up?code=123#part'
  $runs = @(
    @('Edge', "$x\Microsoft\Edge\Application\msedge.exe", @("--user-data-dir=$t-e","--no-first-run","--no-default-browser-check",'--new-window',$url), @("--user-data-dir=$t-e","--no-first-run",'--inprivate',$url), @("--user-data-dir=$t-e","--no-first-run",'--guest',$url)),
    @('Chrome', "$pf\Google\Chrome\Application\chrome.exe", @("--user-data-dir=$t-c","--no-first-run","--no-default-browser-check",'--new-window',$url), @("--user-data-dir=$t-c","--no-first-run",'--incognito',$url), @("--user-data-dir=$t-c2","--no-first-run",'--guest',$url)),
    @('Firefox', "$pf\Mozilla Firefox\firefox.exe", @('-no-remote','-profile',"$t-f",$url), @('-profile',"$t-f",'-private-window',$url))
  )
  foreach ($r in $runs) {
    if ($r[0] -eq 'Firefox') { [void](New-Item -ItemType Directory -Force "$t-f"); Set-Content "$t-f\user.js" "user_pref(`"browser.aboutwelcome.enabled`", false);`nuser_pref(`"browser.preonboarding.enabled`", false);`nuser_pref(`"browser.shell.checkDefaultBrowser`", false);`nuser_pref(`"datareporting.policy.dataSubmissionEnabled`", false);`nuser_pref(`"browser.startup.homepage_override.mstone`", `"ignore`");" }
    for ($i = 2; $i -lt $r.Count; $i++) {
      $before = [W]::All()
      Start-Process $r[1] -ArgumentList $r[$i]; Start-Sleep 7
      foreach ($h in [W]::All()) {
        if ($before -contains $h) { continue }
        $cls = [W]::Cls($h); if ($cls -notmatch 'Chrome_WidgetWin|MozillaWindowClass') { continue }
        "=== $($r[0]) run $($i-1): class=$cls title=[$([W]::Text($h))] aumid=[$([W]::Aumid($h))]"
        $e = [System.Windows.Automation.AutomationElement]::FromHandle($h); Start-Sleep 2
        "    uia name=[$($e.Current.Name)]"
        $walk = [System.Windows.Automation.TreeWalker]::ControlViewWalker
        $q = New-Object System.Collections.Queue; $q.Enqueue(@($e, 0)); $n = 0; $sw = [Diagnostics.Stopwatch]::StartNew()
        while ($q.Count -and $n -lt 160 -and $sw.Elapsed.TotalSeconds -lt 12) {
          $it = $q.Dequeue(); $el = $it[0]; $dp = $it[1]; $n++
          try {
            $c = $el.Current; $ty = $c.ControlType.ProgrammaticName -replace 'ControlType\.',''
            $val = ''; $vp = $null; if ($ty -in 'Edit','Document','ComboBox' -and $el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) { $val = " value=[$($vp.Current.Value)]" }
            if ($c.Name -or $c.AutomationId -or $val) { "    $('  ' * $dp)$ty name=[$($c.Name)] id=[$($c.AutomationId)] class=[$($c.ClassName)]$val" }
            if ($ty -ne 'Document' -and $dp -lt 14) { $k = $walk.GetFirstChild($el); while ($k) { $q.Enqueue(@($k, ($dp + 1))); $k = $walk.GetNextSibling($k) } }
          } catch {}
        }
        "    ($n parts, $([int]$sw.Elapsed.TotalMilliseconds) ms)"
      }
    }
    Get-Process msedge, chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
  }
}
