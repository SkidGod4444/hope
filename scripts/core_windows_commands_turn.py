"""Commands on Windows through the core (core/src/lookonly/cmd.rs, tools.rs run_command), run for real by cmd.
Through the test agent, in a chat whose folder has a space in its name:
 - a command runs in the chat's folder, with its quotes as typed;
 - one that only looks (dir, type, cd, whoami…) runs at once; everything else counts down first;
 - a program planted in the chat's folder never stands in for Windows' own (whoami, where…), but the
   user's own build.bat still runs after its countdown;
 - what ran without an OK had none of the core's other variables (tokens), and Windows' own ones;
 - names in any language come through, both ways;
 - `open <address>` opens the default browser and `open -a <name>` an app of the Start menu;
 - a web page is fetched at once, with its address as typed;
 - another computer's files are never touched by a file tool, nor before a command's countdown;
 - off-limits places are refused however they're written: %APPDATA%, $env:, quotes, carets;
 - a file from the internet (Windows' mark on it) or in Downloads makes the next risky step ask.
Windows only. Usage: python -I core_windows_commands_turn.py <core> <data-dir>"""
import http.server, json, os, queue, subprocess, sys, tempfile, threading, time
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
    def run(self, tid, command, verb="run"):
        """One command; (how it went: "at once", "counted down" or "asked"; status; what it said)."""
        self.cards = self.counts = 0; began = time.time()
        self.call("threads.send", id=tid, text=f"{verb} {command}")
        # Longer than run_command's own limit (120 s): a slow command ends by itself and says so.
        self.wait(lambda m: m.get("event") == "turn.ended" and m.get("threadId") == tid, 150)
        self.took = time.time() - began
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
check("PowerShell with quotes in quotes: counts down, then works", how == "counted down" and out_of(out) == "milk and eggs", f"{how} {out!r} after {c.took:.0f} s")
check("and PowerShell starts in seconds (it finds its list of modules)", c.took < 15, f"{c.took:.0f} s")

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

name = "café नमस्ते 日本.txt"
with open(os.path.join(work, name), "w", encoding="utf-8") as f: f.write("ça va? ठीक है")
listed, read = c.run(t, "dir /b *.txt"), c.run(t, f'type "{name}"')
check("names and words in any language", name in listed[2] and "ça va? ठीक है" in read[2] and read[0] == "at once", f"{listed} {read}")

asked_for = []
class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        asked_for.append(self.path); self.send_response(200); self.end_headers(); self.wfile.write(b"the page")
    def log_message(self, *a): pass
web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page); threading.Thread(target=web.serve_forever, daemon=True).start()
here = f"http://127.0.0.1:{web.server_port}"
f = c.chat(work)
how, st, out = c.run(f, f'curl -s "{here}/weather?a=1&b=2"')
check("a web page is fetched at once, its address as typed", how == "at once" and "the page" in out and asked_for == ["/weather?a=1&b=2"], f"{how} {out!r} {asked_for}")
f = c.chat(work); asked_for.clear()
how, st, out = c.run(f, f"open {here}/opened?a=1&b=2")
end = time.time() + 40
while time.time() < end and "/opened?a=1&b=2" not in asked_for: time.sleep(0.5)
check("a page opens in the default browser, after its countdown", how == "counted down" and "/opened?a=1&b=2" in asked_for, f"{how} {out!r} {asked_for}")

def running(exe): return exe.lower() in subprocess.run(["tasklist", "/FI", f"IMAGENAME eq {exe}", "/NH"], capture_output=True, text=True).stdout.lower()
f = c.chat(work); was = running("mspaint.exe") or running("notepad.exe")
got = {n: c.run(f, f"open -a {n}") for n in ["Notepad", "Paint", "no such app here"]}
end = time.time() + 20
while time.time() < end and not (running("notepad.exe") or running("mspaint.exe")): time.sleep(0.5)
check("an app opens by its name, at once", not was and (running("notepad.exe") or running("mspaint.exe")) and any(how == "at once" and st == "done" for how, st, _ in got.values()), f"{got}")
check("an app nobody has is said so", got["no such app here"][1] == "failed" and "no app called" in got["no such app here"][2], f"{got['no such app here']}")

t0 = time.time()
got = [c.run(t, w, verb) for verb, w in [("read", r"\\192.0.2.1\share\x.txt"), ("ls", r"\\192.0.2.1\share"), ("ls", "//192.0.2.1/share")]]
check("another computer's files: refused by the file tools, at once and untouched", all(st == "failed" and "another computer" in out for _, st, out in got) and time.time() - t0 < 5, f"{got} {time.time() - t0:.1f}s")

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
    how, st, out = c.run(fresh, f'type "{path}"')
    # The reading and the risky step in the same turn (policy.rs asks_after_reading).
    plain, after = (c.run(fresh, f"{first} ;; run del nothing.txt", "steps")[0] for first in ["run cd", f'run type "{path}"'])
    check(f"a file with {name}: read at once, and a risky step after it asks", (how, plain, after) == ("at once", "counted down", "asked") and "hello" in out, f"{how} {plain} {after} {out!r}")
    os.remove(path)
c.p.stdin.close(); c.p.wait(timeout=15)
print("ALL PASS" if all(results) else f"{results.count(False)} FAILED")
sys.exit(0 if all(results) else 1)
