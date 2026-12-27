# Temporary: how names in other languages come out of cmd, and how fast the Start menu can be listed.
import os, subprocess, sys, tempfile, time
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
d = tempfile.mkdtemp(); name = "café नमस्ते 日本.txt"
open(os.path.join(d, name), "w", encoding="utf-8").write("ça va? ठीक")
sys32 = os.path.join(os.environ["SystemRoot"], "System32"); chcp = os.path.join(sys32, "chcp.com"); cmd = os.path.join(sys32, "cmd.exe")
NO_WINDOW = 0x08000000
KEPT = ["SystemRoot", "windir", "SystemDrive", "ComSpec", "PATH", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
        "USERNAME", "USERDOMAIN", "COMPUTERNAME", "PUBLIC", "ALLUSERSPROFILE", "APPDATA", "LOCALAPPDATA", "ProgramData",
        "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "CommonProgramFiles", "CommonProgramFiles(x86)", "CommonProgramW6432",
        "OS", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "LANG", "TZ"]
clean = {k: os.environ[k] for k in KEPT if k in os.environ}
ps = os.path.join(sys32, "WindowsPowerShell", "v1.0", "powershell.exe")
utf8 = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; "
S = "Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }"
for what, script, env in [
    ("startapps", S, None), ("utf8", utf8 + S, None), ("clean", S, clean), ("clean utf8", utf8 + S, clean),
    ("clean modules", S, dict(clean, PSModulePath=os.path.join(sys32, "WindowsPowerShell", "v1.0", "Modules"))),
    ("clean com", "(New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder').Items() | ForEach-Object { $_.Name + [char]9 + $_.Path }", clean),
]:
    t = time.time()
    try:
        r = subprocess.run([ps, "-NoProfile", "-NonInteractive", "-Command", script], capture_output=True, stdin=subprocess.DEVNULL, creationflags=NO_WINDOW, timeout=25, env=env)
        out = r.stdout.decode("utf-8", "replace").splitlines()
        print(what, f"{time.time() - t:.1f}s", r.returncode, len(out), [o for o in out if "otepad" in o or "Paint" in o], r.stderr[:200], flush=True)
    except subprocess.TimeoutExpired as e:
        print(what, "TOO LONG", (e.stdout or b"")[:300], flush=True)
