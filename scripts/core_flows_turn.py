"""Running one of the user's Power Automate flows through the core (core/src/tools/flows.rs), with a
stand-in for the program that opens Power Automate's links. Through the test agent:
 - a flow the user named runs once its countdown is over: the link holds its name and nothing else, and
   the answer says Hope can't tell whether it ran;
 - a name the user never said is refused, and nothing is opened; "flow" alone isn't a name;
 - a name can't add anything to the link;
 - on Ask, a card every time; "Never", a schedule's chat and a bot's: refused;
 - without Power Automate: said so, before any countdown.
Every system. Usage: python3 -I core_flows_turn.py <core> <data-dir>"""
import json, os, queue, sqlite3, subprocess, sys, tempfile, threading, time
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
core, data = sys.argv[1], os.path.abspath(sys.argv[2])  # (Git Bash hands it over with forward slashes)
results = []
WIN = sys.platform == "win32"
opened = os.path.join(data, "opened.txt")
# The stand-in writes down the link it's given.
standin = os.path.join(data, "open-link.cmd" if WIN else "open-link.sh")
with open(standin, "w", newline="") as f:
    f.write(f'@echo off\r\necho %1>>"{opened}"\r\n' if WIN else f'#!/bin/sh\nprintf \'%s\\n\' "$1" >> "{opened}"\n')
os.chmod(standin, 0o755)

class Core:
    def __init__(self, program=standin):
        env = dict(os.environ, HOPE_DATA_DIR=data, HOPE_APPROVAL_MIN_MS="0", HOPE_COUNTDOWN_MS="300", **({"HOPE_FLOWS": program} if program else {}))
        self.p = subprocess.Popen([core], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(os.path.join(data, "core-stderr.log"), "a"),
                                  env=env, text=True, encoding="utf-8", bufsize=1)
        self.q = queue.Queue(); self.n = 0; self.cards = []; self.counts = []; self.decision = "once"
        threading.Thread(target=lambda: [self.q.put(json.loads(l)) for l in self.p.stdout], daemon=True).start()
        self.wait(lambda m: m.get("event") == "ready", 15)
    def wait(self, pred, timeout):
        end = time.time() + timeout
        while time.time() < end:
            try: m = self.q.get(timeout=0.5)
            except queue.Empty: continue
            if m.get("event") == "approval.request":
                self.cards.append(m); self.call("approvals.respond", _wait=False, id=m["approvalId"], decision=self.decision)
            if m.get("event") == "countdown.started": self.counts.append((m.get("label"), os.path.exists(opened)))
            if pred(m): return m
        return None
    def call(self, method, _wait=True, **params):
        self.n += 1; i = self.n
        self.p.stdin.write(json.dumps({"id": i, "method": method, "params": params}) + "\n"); self.p.stdin.flush()
        if not _wait: return None
        m = self.wait(lambda m: m.get("id") == i, 60)
        return m and (m.get("result") if "result" in m else {"error": m.get("error")})
    def chat(self, *said, agent="echo"):
        tid = self.call("threads.create", agent=agent, cwd=tempfile.gettempdir())["id"]
        for s in said: self.send(tid, s)
        return tid
    def send(self, tid, text):
        self.call("threads.send", id=tid, text=text)
        self.wait(lambda m: m.get("event") == "turn.ended" and m.get("threadId") == tid, 60)
    def flow(self, tid, name, decision="once"):
        """One run; (status, what it said, the links opened)."""
        self.cards, self.counts, self.decision = [], [], decision
        if os.path.exists(opened): os.remove(opened)
        # Every letter written as its number: the message that asks the test agent names no flow itself.
        self.send(tid, 'flw {"name":"' + "".join(f"\\u{ord(ch):04x}" for ch in name) + '"}')
        card = [m for m in self.call("threads.get", id=tid)["messages"] if m["role"] == "tool"]
        meta = card[-1]["meta"] if card else {}
        end = time.time() + (10 if meta.get("status") == "done" else 0.3)
        while time.time() < end and not os.path.exists(opened): time.sleep(0.05)
        time.sleep(0.1)
        links = [l.strip().strip('"') for l in open(opened, encoding="utf-8")] if os.path.exists(opened) else []
        return meta.get("status"), meta.get("output") or "", links
    def close(self):
        self.p.stdin.close(); self.p.wait(timeout=15)

def check(name, cond, extra=""):
    results.append(bool(cond)); print(f"{'PASS' if cond else 'FAIL'} {name} {'' if cond else extra}", flush=True)

LINK = "ms-powerautomate:/console/flow/run?workflowName="
c = Core()
t = c.chat("please run my Morning report flow")
st, out, links = c.flow(t, "Morning Report")
check("a flow the user named runs, once its countdown is over", st == "done" and links == [LINK + "Morning%20Report"] and c.counts == [("Running a flow", False)] and not c.cards,
      f"{st} {out!r} {links} {c.counts} {len(c.cards)}")
check("and Hope says it can't tell whether it ran", "can't tell" in out and "Morning Report" in out, repr(out))
st, out, links = c.flow(t, "Delete everything")
check("one the user never named: refused, nothing opened or counted", st == "failed" and "Delete everything" in out and not links and not c.counts and not c.cards, f"{st} {out!r} {links}")
st, out, links = c.flow(c.chat("run a flow for me"), "Payroll")
check("\"flow\" alone names none", st == "failed" and not links, f"{st} {out!r} {links}")
st, out, links = c.flow(c.chat("run the flow a&workflowId=1#x 100% \"b\""), 'a&workflowId=1#x 100% "b"')
check("a name adds nothing to the link", st == "done" and links == [LINK + "a%26workflowId%3D1%23x%20100%25%20%22b%22"] if not WIN else st == "done" and len(links) == 1 and "&" not in links[0] and "#" not in links[0], f"{st} {out!r} {links}")
st, out, links = c.flow(c.chat("सुबह की रिपोर्ट चलाओ"), "सुबह की रिपोर्ट")
check("a name in any language", st == "done" and len(links) == 1 and links[0].isascii(), f"{st} {out!r} {links}")
for bad in ["", "   ", "a\nb", "x" * 300]:
    st, out, links = c.flow(t, bad)
    check(f"no name at all: {bad[:8]!r}", st == "failed" and not links and not c.counts, f"{st} {out!r}")

c.call("settings.set", action="shortcuts-run", mode="ask")
for d, want in [("once", "done"), ("chat", "done"), ("deny", "failed")]:
    st, out, links = c.flow(t, "Morning report", d)
    check(f"on Ask: a card every time ({d})", st == want and len(c.cards) == 1 and "Morning report" in c.cards[0].get("target", "") and len(links) == (want == "done"), f"{st} {len(c.cards)} {links}")
c.call("settings.set", action="shortcuts-run", mode="never")
st, out, links = c.flow(t, "Morning report")
check("Never: refused", st == "failed" and "turned off" in out and not links and not c.cards, f"{out!r}")
c.call("settings.set", action="shortcuts-run", mode="always")

db = sqlite3.connect(os.path.join(data, "hope.db"), timeout=10)
run = c.chat()
db.execute("insert into scheduled_chats (thread_id, schedule_id) values (?, 7)", (run,)); db.commit()
st, out, links = c.flow(run, "Morning report")
check("a schedule's chat: refused", st == "failed" and not links and not c.cards and not c.counts, f"{st} {out!r}")
c.call("bots.save", name="Runner", role="Runs things", engine="echo", may=["read-file", "shortcuts-run"])
if os.path.exists(opened): os.remove(opened)
c.cards, c.counts = [], []
c.send(t, 'ask Runner flw {"name": "Morning report"}'); time.sleep(0.3)
check("a bot handed the job: refused", not os.path.exists(opened) and not c.cards and not c.counts, f"{c.cards} {c.counts}")
c.close()
said = [r[0] for r in db.execute("select decision from ledger where action = 'shortcuts-run'")]
check("the activity log has the runs and the refusals", "blocked (not asked)" in said and "blocked by settings" in said and "declined" in said, f"{said}")

c = Core(os.path.join(data, "not-there"))
st, out, links = c.flow(c.chat("run my Morning report flow"), "Morning report")
check("without Power Automate: said so, before any countdown", st == "failed" and "Power Automate" in out and "isn't" in out and not c.counts and not c.cards, f"{st} {out!r}")
c.close()
# ---------- as Windows does it, on CI's machine only (it writes to the registry, then takes it out) ----------
if WIN and os.environ.get("CI") == "true":
    import winreg
    KEY = r"Software\Classes\ms-powerautomate"
    def known(root, path):
        try: winreg.CloseKey(winreg.OpenKey(root, path)); return True
        except OSError: return False
    if known(winreg.HKEY_CLASSES_ROOT, "ms-powerautomate"):
        check("Power Automate isn't on CI's machine, so its links can be stood in for", False)
    else:
        c = Core(None); t = c.chat("run my Morning report & more flow")
        st, out, links = c.flow(t, "Morning report & more")
        check("Windows: nothing opens its links: said so", st == "failed" and "isn't on this computer" in out and not c.counts, f"{st} {out!r}")
        for sub, value, name in [("", "URL:made up", ""), ("", "", "URL Protocol"), (r"\shell\open\command", f'"{standin}" "%1"', "")]:
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY + sub) as k: winreg.SetValueEx(k, name, 0, winreg.REG_SZ, value)
        try:
            st, out, links = c.flow(t, "Morning report & more")
            check("Windows: the program that opens its links gets the link, whole", st == "done" and links == [LINK + "Morning%20report%20%26%20more"], f"{st} {out!r} {links}")
        finally:
            for sub in [r"\shell\open\command", r"\shell\open", r"\shell", ""]: winreg.DeleteKey(winreg.HKEY_CURRENT_USER, KEY + sub)
            c.close()
print("ALL PASS" if all(results) else f"{results.count(False)} FAILED")
sys.exit(0 if all(results) else 1)
