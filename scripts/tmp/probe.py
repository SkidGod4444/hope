# Temporary: which way of opening a made-up link reaches the program registered for it.
import os, subprocess, sys, tempfile, time, winreg
S32 = os.path.join(os.environ["SystemRoot"], "System32")
d = tempfile.mkdtemp()
CLEAN = {k: v for k, v in os.environ.items() if k.upper() in ('SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN', 'COMPUTERNAME', 'PUBLIC', 'ALLUSERSPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'COMMONPROGRAMFILES', 'COMMONPROGRAMFILES(X86)', 'COMMONPROGRAMW6432', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'LANG', 'TZ')}
def put(scheme, command):
    base = rf"Software\Classes\{scheme}"
    for sub, value, name in [("", "URL:made up", ""), ("", "", "URL Protocol"), (r"\shell\open\command", command, "")]:
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + sub) as k: winreg.SetValueEx(k, name, 0, winreg.REG_SZ, value)
def drop(scheme):
    for sub in [r"\shell\open\command", r"\shell\open", r"\shell", ""]: winreg.DeleteKey(winreg.HKEY_CURRENT_USER, rf"Software\Classes\{scheme}" + sub)
n = 0
for handler in ["cmd", "py"]:
    for how in ["rundll32 whole env", "rundll32 clean env", "startfile", "explorer clean env"]:
        n += 1; scheme = f"hope-probe-{n}"; out = os.path.join(d, f"{n}.txt")
        if handler == "cmd":
            f = os.path.join(d, f"{n}.cmd"); open(f, "w", newline="").write(f'@echo off\r\necho %1>>"{out}"\r\n'); command = f'"{f}" "%1"'
        else:
            f = os.path.join(d, f"{n}.py"); open(f, "w").write(f'import sys; open({out!r}, "w").write(sys.argv[1])'); command = f'"{sys.executable}" "{f}" "%1"'
        put(scheme, command); link = f"{scheme}:/console/flow/run?workflowName=Morning%20report%20%26%20more"
        t = time.time(); err = ""
        try:
            if how == "startfile": os.startfile(link)
            elif how.startswith("explorer"): subprocess.Popen([os.path.join(os.environ["SystemRoot"], "explorer.exe"), link], env=CLEAN)
            else: subprocess.Popen(f'"{S32}\\rundll32.exe" url.dll,FileProtocolHandler {link}', env=None if "whole" in how else CLEAN)
        except Exception as e: err = repr(e)
        while time.time() - t < 12 and not os.path.exists(out): time.sleep(0.1)
        got = open(out).read().strip() if os.path.exists(out) else None
        print("PROBE", handler, "|", how, "|", f"{time.time() - t:.1f} s", "|", got, err, flush=True)
        drop(scheme)
print(subprocess.run(["tasklist"], capture_output=True, text=True).stdout.count("OpenWith"), "OpenWith windows")
