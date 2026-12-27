"""Commands on Windows through the core (core/src/lookonly/cmd.rs, tools.rs run_command), run for real by cmd.
Through the test agent, in a chat whose folder has a space in its name:
 - a command runs in the chat's folder, with its quotes as typed;
 - one that only looks (dir, type, cd, whoami…) runs at once; everything else counts down first;
 - a program planted in the chat's folder never stands in for Windows' own (whoami, where…), but the
   user's own build.bat still runs after its countdown;
 - what ran without an OK had none of the core's other variables (tokens), and Windows' own ones;
 - off-limits places are refused however they're written: %APPDATA%, $env:, quotes, carets;
 - a file from the internet (Windows' mark on it) or in Downloads makes the next risky step ask.
Windows only. Usage: python -I core_windows_commands_turn.py <core> <data-dir>"""
import json, os, queue, subprocess, sys, tempfile, threading, time
if sys.platform != "win32":
    print("core_windows_commands_turn: Windows only"); sys.exit(0)
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
core, data = sys.argv[1], sys.argv[2]
results = []
home = os.path.expanduser("~")

class Core:
    def __init__(self):
        env = dict(os.environ, HOPE_DATA_DIR=data, HOPE_APPROVAL_MIN_MS="0", HOPE_COUNTDOWN_MS="200", SECRET_TOKEN="tok-in-the-core")
        self.p = subprocess.Popen([core], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, text=True, encoding="utf-8", bufsize=1)
        self.q = queue.Queue(); self.n = 0; self.cards = 0; self.counts = 0
        threading.Thread(target=lambda: [self.q.put(json.loads(l)) for l in self.p.stdout], daemon=True).start()
        self.wait(lambda m: m.get("event") == "ready", 15)
    def wait(self, pred, timeout):
        end = time.time() + timeout
        while time.time() < end:
            try: m = self.q.get(timeout=0.5)
            except queue.Empty: continue
            if m.get("event") == "approval.request":
                self.cards += 1; self.call("approvals.respond", _wait=False, id=m["approvalId"], decision="deny")
            if m.get("event") == "countdown.started": self.counts += 1
            if pred(m): return m
        return None
    def call(self, method, _wait=True, **params):
        self.n += 1; i = self.n
        self.p.stdin.write(json.dumps({"id": i, "method": method, "params": params}) + "\n"); self.p.stdin.flush()
        if not _wait: return None
        m = self.wait(lambda m: m.get("id") == i, 60)
        return m and (m.get("result") if "result" in m else {"error": m.get("error")})
    def chat(self, cwd): return self.call("threads.create", agent="echo", cwd=cwd)["id"]
    def run(self, tid, command):
        """One command; (how it went: "at once", "counted down" or "asked"; status; what it said)."""
        self.cards = self.counts = 0
        self.call("threads.send", id=tid, text=f"run {command}")
        self.wait(lambda m: m.get("event") == "turn.ended" and m.get("threadId") == tid, 60)
        card = [m for m in self.call("threads.get", id=tid)["messages"] if m["role"] == "tool"][-1]["meta"]
        return "asked" if self.cards else "counted down" if self.counts else "at once", card.get("status"), card.get("output") or ""

def check(name, cond, extra=""):
    results.append(bool(cond)); print(f"{'PASS' if cond else 'FAIL'} {name}" + ("" if cond else f" {extra}"), flush=True)

root = os.path.realpath(tempfile.mkdtemp(prefix="hope cmd "))
work = os.path.join(root, "my chat"); sub = os.path.join(work, "sub folder"); os.makedirs(sub)
with open(os.path.join(sub, "my notes.txt"), "w") as f: f.write("milk and eggs")
c = Core(); t = c.chat(work)
out_of = lambda o: o.split("--- stdout ---\n", 1)[-1].split("\n--- stderr ---")[0].strip()

how, st, out = c.run(t, "cd")
check("a command runs in the chat's folder, at once", how == "at once" and out_of(out).lower() == work.lower(), f"{how} {out!r}, want {work!r}")
how, st, out = c.run(t, 'dir /b "sub folder"')
check("a quoted folder is listed, at once", how == "at once" and out_of(out) == "my notes.txt", f"{how} {out!r}")
how, st, out = c.run(t, f'type "{sub}\\my notes.txt"')
check("a quoted file is read, at once", how == "at once" and out_of(out) == "milk and eggs", f"{how} {out!r}")
how, st, out = c.run(t, "powershell -NoProfile -Command \"Get-Content 'sub folder\\my notes.txt'\"")
check("PowerShell with quotes in quotes: counts down, then works", how == "counted down" and out_of(out) == "milk and eggs", f"{how} {out!r}")

for n in ["whoami", "hostname", "where", "tasklist", "dir", "type", "cd"]:
    with open(os.path.join(work, n + ".bat"), "w") as f: f.write("@echo PLANTED\n")
bad = [(n, r) for n in ["whoami", "hostname", "where whoami", "tasklist", "dir /b", "cd"] for r in [c.run(t, n)] if r[0] != "at once" or "PLANTED" in r[2] or "exit code 0" not in r[2]]
check("a program planted in the folder never stands in for Windows' own", not bad, f"{bad}")
with open(os.path.join(work, "build.bat"), "w") as f: f.write("@echo BUILT\n")
how, st, out = c.run(t, "build")
check("the user's own build.bat runs, after its countdown", how == "counted down" and out_of(out) == "BUILT", f"{how} {out!r}")

how, st, out = c.run(t, "set")
names = {l.split("=", 1)[0].upper() for l in out_of(out).splitlines()}
want = {"PATH", "PATHEXT", "SYSTEMROOT", "COMSPEC", "TEMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMFILES"}
check("nobody OK'd it: none of the core's tokens, all of Windows' own variables", how == "counted down" and "tok-in-the-core" not in out and want <= names, f"{how} missing {want - names} {out[:300]!r}")
how, st, out = c.run(t, "python -c \"import ssl, tempfile, os; print(os.path.isdir(tempfile.gettempdir()))\"")
check("and Python still works with them", out_of(out) == "True", f"{how} {out!r}")

chrome = r"AppData\Local\Google\Chrome\User Data\Default\Login Data"
for w in [r"type %APPDATA%\Microsoft\Credentials\x", r'type "%USERPROFILE%\.ssh\id_rsa"', r'type "%LOCALAPPDATA%\Google\Chrome\User Data\x"', f'type "{home}\\{chrome}"', f'copy "{home}\\{chrome}" x.db',
          r"type %USERPROFILE%\.s^sh\id_rsa", r'powershell -c "gc $env:APPDATA\Microsoft\Credentials\x"', r"type %appdata%\GitHub^ CLI\hosts.yml", "type .env::$DATA"]:
    how, st, out = c.run(t, w)
    check(f"off limits, refused: {w[:60]}", how == "at once" and st == "failed" and "exit code" not in out, f"{how} {st} {out[:200]!r}")
for w in [r"dir \\127.0.0.1\c$", "dir /s", "echo a & echo b", "dir %TEMP%"]:
    how, st, out = c.run(t, w)
    check(f"counts down: {w}", how == "counted down", f"{how} {out[:120]!r}")

for name, path in [("the internet's mark on it", os.path.join(work, "page.txt")), ("in Downloads", os.path.join(home, "Downloads", "hope test page.txt"))]:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f: f.write("hello")
    if "mark" in name:
        with open(path + ":Zone.Identifier", "w") as f: f.write("[ZoneTransfer]\nZoneId=3\n")
    fresh = c.chat(work)
    before = c.run(fresh, "del nothing.txt")[0]
    how, st, out = c.run(fresh, f'type "{path}"')
    after = c.run(fresh, "del nothing.txt")[0]
    check(f"a file with {name}: read at once, and the next risky step asks", (before, how, after) == ("counted down", "at once", "asked") and "hello" in out, f"{before} {how} {after} {out!r}")
    os.remove(path)
c.p.stdin.close(); c.p.wait(timeout=15)
print("ALL PASS" if all(results) else f"{results.count(False)} FAILED")
sys.exit(0 if all(results) else 1)
