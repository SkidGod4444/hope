# Temporary: how names in other languages come out of cmd, and how fast the Start menu can be listed.
import os, subprocess, sys, tempfile, time
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
d = tempfile.mkdtemp(); name = "café नमस्ते 日本.txt"
open(os.path.join(d, name), "w", encoding="utf-8").write("ça va? ठीक")
sys32 = os.path.join(os.environ["SystemRoot"], "System32"); chcp = os.path.join(sys32, "chcp.com"); cmd = os.path.join(sys32, "cmd.exe")
NO_WINDOW = 0x08000000
for what, line, flags in [
    ("now", f'{cmd} /d /s /c ">nul {chcp} 65001 & dir /b"', NO_WINDOW),
    ("says", f'{cmd} /d /s /c "{chcp} & {chcp} 65001 & {chcp}"', NO_WINDOW),
    ("nested", f'{cmd} /d /s /c ">nul {chcp} 65001 & {cmd} /d /s /c "dir /b""', NO_WINDOW),
    ("andand", f'{cmd} /d /s /c "{chcp} 65001>nul&&dir /b"', NO_WINDOW),
    ("own console", f'{cmd} /d /s /c ">nul {chcp} 65001 & dir /b"', 0x10),
    ("same console", f'{cmd} /d /s /c ">nul {chcp} 65001 & dir /b"', 0),
    ("unicode", f'{cmd} /u /d /s /c "dir /b"', NO_WINDOW),
    ("for", f'{cmd} /d /s /c ">nul {chcp} 65001 & (dir /b)"', NO_WINDOW),
]:
    r = subprocess.run(line, cwd=d, capture_output=True, stdin=subprocess.DEVNULL, creationflags=flags, timeout=30)
    print(what, r.returncode, r.stdout, r.stderr[:80], flush=True)
ps = os.path.join(sys32, "WindowsPowerShell", "v1.0", "powershell.exe")
for what, script in [
    ("nothing", "1"),
    ("com", "(New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder').Items() | ForEach-Object { $_.Name + [char]9 + $_.Path }"),
    ("startapps", "Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }"),
]:
    t = time.time()
    try:
        r = subprocess.run([ps, "-NoProfile", "-NonInteractive", "-Command", script], capture_output=True, stdin=subprocess.DEVNULL, creationflags=NO_WINDOW, timeout=40)
        out = r.stdout.decode("utf-8", "replace").splitlines()
        print(what, f"{time.time() - t:.1f}s", r.returncode, len(out), out[:12], r.stderr[:200], flush=True)
    except subprocess.TimeoutExpired as e:
        print(what, "TOO LONG", (e.stdout or b"")[:300], flush=True)
