"""Filling a login with the user's password manager through the core (core/src/tools/fill.rs), with this
script standing in for the app (which app is in front, and the keys pressed). Through the test agent:
 - a card before every fill, naming the app in front as the app says it, and the shortcut; "for this
   chat" counts once; declined, nothing is pressed;
 - pressed once: the user's chosen shortcut, only while the browser the card named is still in front;
 - refused before any card: no browser in front, a schedule's chat, a bot's, and "Never";
 - press_keys refuses the managers' fill shortcuts and the chosen one, however they're written, and
   presses everything else as before;
 - the shortcut can be changed in Settings, to one with cmd, ctrl or option;
 - the activity log has the shortcut and the app's name.
Every system (on Windows with no stand-in: the tool is really offered there). Usage: python3 -I core_fill_turn.py <core> <data-dir>"""
import json, os, queue, sqlite3, subprocess, sys, tempfile, threading, time
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
core, data = sys.argv[1], sys.argv[2]
results = []
CMD = "cmd" if sys.platform == "darwin" else "ctrl"  # "cmd" means Ctrl elsewhere (tools.rs parse_keys)
WIN = sys.platform == "win32"
CHROME = "Google Chrome|chrome.exe|web" if WIN else "Google Chrome|com.google.Chrome|web"

class Core:
    def __init__(self):
        env = dict(os.environ, HOPE_DATA_DIR=data, HOPE_APPROVAL_MIN_MS="0", HOPE_COUNTDOWN_MS="300")
        if not WIN: env["HOPE_OSASCRIPT"] = "/usr/bin/false"
        self.p = subprocess.Popen([core], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(os.path.join(data, "core-stderr.log"), "a"),
                                  env=env, text=True, encoding="utf-8", bufsize=1)
        self.q = queue.Queue(); self.n = 0; self.cards = []; self.keys = []; self.decision = "once"
        self.front = CHROME; self.after = None  # the app in front, and what it becomes once a card is up
        threading.Thread(target=lambda: [self.q.put(json.loads(l)) for l in self.p.stdout], daemon=True).start()
        self.wait(lambda m: m.get("event") == "ready", 10)
    def wait(self, pred, timeout):
        end = time.time() + timeout
        while time.time() < end:
            try: m = self.q.get(timeout=0.5)
            except queue.Empty: continue
            if m.get("event") == "approval.request":
                self.cards.append(m)
                if self.after is not None: self.front = self.after
                self.call("approvals.respond", _wait=False, id=m["approvalId"], decision=self.decision)
            if m.get("event") == "input.do":
                if m["kind"] == "keys": self.keys.append((sorted(m["mods"]), m["key"], m.get("times")))
                self.call("input.result", _wait=False, requestId=m["requestId"], **({"note": self.front} if m["kind"] == "front" else {}))
            if pred(m): return m
        return None
    def call(self, method, _wait=True, **params):
        self.n += 1; i = self.n
        self.p.stdin.write(json.dumps({"id": i, "method": method, "params": params}) + "\n"); self.p.stdin.flush()
        if not _wait: return None
        m = self.wait(lambda m: m.get("id") == i, 60)
        return m and (m.get("result") if "result" in m else {"error": m.get("error")})
    def chat(self, agent="echo"):
        return self.call("threads.create", agent=agent, cwd=tempfile.gettempdir())["id"]
    def last(self, tid, before=0):
        msgs = self.call("threads.get", id=tid)["messages"][before:]
        self.shown = [m["meta"] for m in msgs if m["role"] == "approval"]
        card = [m for m in msgs if m["role"] == "tool"]
        meta = card[-1]["meta"] if card else {}
        return meta.get("tool"), meta.get("status"), meta.get("output") or ""
    def send(self, tid, text, front=CHROME, after=None, decision="once"):
        """One turn; the last tool card's (tool, status, output)."""
        self.cards = []; self.keys = []; self.front, self.after, self.decision = front, after, decision
        before = len(self.call("threads.get", id=tid)["messages"])
        self.call("threads.send", id=tid, text=text)
        self.wait(lambda m: m.get("event") == "turn.ended" and m.get("threadId") == tid, 60)
        return self.last(tid, before)
    def close(self):
        self.p.stdin.close(); self.p.wait(timeout=15)

def check(name, cond, extra=""):
    results.append(bool(cond)); print(f"{'PASS' if cond else 'FAIL'} {name} {extra}", flush=True)

c = Core()
chat = c.chat()
FILL = ([CMD], "\\", 1)

# ---------- a card, then the shortcut ----------
tool, status, out = c.send(chat, "fillpw")
card = c.shown[0] if c.shown else {}
words = f"{card.get('target')} {card.get('detail')}"
check("a fill asks first: the app in front and the shortcut", tool == "fill_login" and len(c.cards) == 1 and card.get("action") == "password-fill"
      and "Google Chrome" in words and ("⌘\\" if CMD == "cmd" else "Ctrl+\\") in words and "never sees" in words and card.get("onceOnly") is True, f"{card}")
check("then presses it once, and says it can't tell what was filled", status == "done" and c.keys == [FILL] and "can't tell" in out, f"{status} {c.keys} {out!r}")
tool, status, out = c.send(chat, "fillpw", decision="chat")
tool, status2, out = c.send(chat, "fillpw")
check("\"for this chat\" counted once: the next fill asks again", status == status2 == "done" and len(c.cards) == 1, f"{len(c.cards)} cards")
tool, status, out = c.send(chat, "fillpw", decision="deny")
check("declined: nothing is pressed", status == "failed" and "declined" in out and len(c.cards) == 1 and not c.keys, f"{status} {c.keys} {out!r}")

# ---------- only into the browser the card named ----------
for name, after in [("another app", "Phone Link|phoneexperiencehost.exe" if WIN else "Messages|com.apple.MobileSMS"),
                    ("another browser", "Microsoft Edge|msedge.exe|web" if WIN else "Safari|com.apple.Safari|web"), ("Hope itself, or unknown", "")]:
    tool, status, out = c.send(chat, "fillpw", after=after)
    check(f"in front after the yes: {name}: nothing is pressed", len(c.cards) == 1 and status == "failed" and not c.keys and "nothing was pressed" in out, f"{status} {c.keys} {out!r}")
for name, front in [("not a browser", "Code|code.exe" if WIN else "Code|com.microsoft.VSCode"), ("unknown", "")]:
    tool, status, out = c.send(chat, "fillpw", front=front)
    check(f"in front at the start: {name}: refused before any card", status == "failed" and not c.cards and not c.keys and "browser" in out, f"{status} {out!r}")
tool, status, out = c.send(chat, "fillpw", front="Firefox|firefox.exe" if WIN else "Firefox|org.mozilla.firefox")
check("a browser known only by its id counts", status == "done" and c.keys == [FILL], f"{status} {c.keys} {out!r}")

# ---------- press_keys can't do it instead ----------
known = ["cmd+\\", "Command+\\", "⌘+\\", "cmd+shift+l", "shift+cmd+L"] + (["ctrl+shift+u", "ctrl+shift+p"] if CMD == "cmd" else ["alt+shift+u", "Shift+Alt+P"])
bad = []
for k in known:
    tool, status, out = c.send(chat, f"keys {k}")
    if status != "failed" or c.keys or "fill_login" not in out: bad.append((k, status, c.keys, out))
check("press_keys refuses the managers' fill shortcuts, however written", not bad, f"{bad}")
bad = []
for k in ["enter", "cmd+l", "cmd+shift+k", "\\", "cmd+shift+t"]:
    tool, status, out = c.send(chat, f"keys {k}")
    if status != "done" or len(c.keys) != 1: bad.append((k, status, c.keys, out))
check("and presses the rest as before", not bad, f"{bad}")

# ---------- the user's own shortcut ----------
for v in ["enter", "l", "shift+l", "cmd+enter", "cmd+tab", "cmd", "cmd+nope", ""]:
    r = c.call("prefs.set", key="fill.keys", value=v)
    check(f"not a fill shortcut: {v!r}", "error" in (r or {}), f"{r}")
r = c.call("prefs.set", key="fill.keys", value="cmd+option+j")
tool, status, out = c.send(chat, "fillpw")
check("changed: the fill presses the new one, and the card names it", status == "done" and c.keys == [(sorted([CMD, "option"]), "j", 1)]
      and ("⌥⌘J" if CMD == "cmd" else "Ctrl+Alt+J") in f"{c.shown[0].get('target')} {c.shown[0].get('detail')}", f"{r} {c.keys} {c.shown}")
tool, status, out = c.send(chat, "keys option+cmd+j")
check("and press_keys refuses it", status == "failed" and not c.keys and "fill_login" in out, f"{status} {c.keys} {out!r}")
tool, status, out = c.send(chat, "keys cmd+\\")
check("and still the usual ones", status == "failed" and not c.keys, f"{status} {c.keys}")

# ---------- never for a schedule or a bot ----------
db = sqlite3.connect(os.path.join(data, "hope.db"), timeout=10)
run = c.chat()
db.execute("insert into scheduled_chats (thread_id, schedule_id) values (?, 7)", (run,)); db.commit()
tool, status, out = c.send(run, "fillpw")
check("a schedule's chat: refused, no card", tool == "fill_login" and status == "failed" and not c.cards and not c.keys and "own chats" in out, f"{status} {out!r}")
bot = c.call("bots.save", name="Filler", role="Signs in", engine="echo", may=["read-file", "type"])["id"]
# Its list changed behind the core's back: still not a bot's to do.
db.execute("update bots set may = ? where id = ?", ("read-file,type,password-fill", bot)); db.commit()
b = c.chat(bot)
tool, status, out = c.send(b, "fillpw")
check("a bot's chat: refused, no card", tool == "fill_login" and status == "failed" and not c.cards and not c.keys and "may not" in out, f"{status} {out!r}")
no = "select count(*) from ledger where action = 'password-fill' and decision = 'blocked (not this bot''s)'"
before = db.execute(no).fetchone()[0]
c.send(chat, "ask Filler fillpw")
after = db.execute(no).fetchone()[0]
check("a bot handed the job: refused, no card", after == before + 1 and not c.cards and not c.keys, f"{before} {after} {c.cards} {c.keys}")

# ---------- Permissions ----------
c.call("settings.set", action="password-fill", mode="never")
tool, status, out = c.send(chat, "fillpw")
check("Never: refused, no card", status == "failed" and "turned off" in out and not c.cards and not c.keys, f"{out!r}")
tool, status, out = c.send(chat, "keys cmd+\\")
check("Never: press_keys still refuses", status == "failed" and not c.keys, f"{status} {c.keys}")
c.close()

rows = db.execute("select target, decision, detail from ledger where action = 'password-fill'").fetchall()
said = [r[1] for r in rows]
check("the activity log has the fills, the noes and the refusals", said.count("approved once") >= 4 and "declined" in said and "blocked by settings" in said
      and any("not your chat" in d for d in said) and any("fill_login" in d for d in said) and any("Google Chrome" in r[0] for r in rows), f"{rows[:6]}")
print("ALL PASS" if all(results) else f"{results.count(False)} FAILED")
sys.exit(0 if all(results) else 1)
