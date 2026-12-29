"""Drives hope-core over stdio with the echo test agent. Usage: python3 -I core_smoke.py <core-binary> <data-dir>"""
import json, os, queue, subprocess, sys, tempfile, threading, time

core, data = sys.argv[1], sys.argv[2]
env = dict(os.environ, HOPE_DATA_DIR=data, HOPE_SCHEDULE_TICK_MS="300", HOPE_COUNTDOWN_MS="600")
p = subprocess.Popen([core], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, text=True, encoding="utf-8", bufsize=1)
q = queue.Queue()
threading.Thread(target=lambda: [q.put(json.loads(l)) for l in p.stdout], daemon=True).start()
seen = []
n = [0]

def send(method, **params):
    n[0] += 1
    p.stdin.write(json.dumps({"id": n[0], "method": method, "params": params}) + "\n"); p.stdin.flush()
    return wait(lambda m: m.get("id") == n[0])

def wait(pred, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        try: m = q.get(timeout=0.2)
        except queue.Empty: continue
        seen.append(m)
        if pred(m): return m
    raise SystemExit(f"timeout; last lines: {seen[-5:]}")

def ok(cond, what):
    print(("PASS " if cond else "FAIL ") + what)
    if not cond: sys.exit(1)

ready = wait(lambda m: m.get("event") == "ready")
ok(True, f"core ready on {ready['platform']}")
WIN = ready["platform"] == "windows"

# The app asks at launch (macOS) for the microphone to be made ready: an answer at once, and it is
# never started (no listening, nothing heard); a second ask does nothing more.
i_warm = len(seen)
ok(send("voice.warm").get("result", {}).get("ok") is True and send("voice.warm").get("result", {}).get("ok") is True,
   "voice.warm answers at once, twice")
time.sleep(0.5)
while not q.empty(): seen.append(q.get())
ok(not any(m.get("event", "").startswith("voice") for m in seen[i_warm:]), "making the mic ready never starts listening")

def slow(n):
    """A command that runs for n seconds in a child process (cmd.exe on Windows, sh elsewhere)."""
    return f"cd . && ping -n {n} 127.0.0.1 > nul && echo late" if WIN else f"cd . && sleep {n}; echo late"

def still_running(unix_pattern):
    """Is the slow command's child process still running?"""
    if WIN:
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq PING.EXE", "/NH"], capture_output=True, text=True).stdout
        return "PING.EXE" in out.upper()
    left = subprocess.run(["pgrep", "-f", unix_pattern], capture_output=True, text=True).stdout.strip()
    if left: print(subprocess.run(["ps", "-o", "pid,pgid,ppid,stat,command", "-p", ",".join(left.split())], capture_output=True, text=True).stdout)
    return bool(left)
t = send("threads.create", agent="echo")["result"]
tid = t["id"]

# Each chat's job (core/src/job.rs): Hope's pick from its first words, then from the first tool it uses
# that belongs to a job; the user's own move wins, for every window, and is kept.
ok(t.get("job") == "work" and "jobMoved" not in t, "a new chat is Work until it says or does otherwise")
tj = send("threads.create", agent="echo")["result"]["id"]
job_of = lambda i: next(({"job": x.get("job"), "moved": x.get("jobMoved", False)} for x in send("threads.list")["result"] if x["id"] == i), None)
send("threads.send", id=tj, text="what's on my calendar tomorrow")
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == tj)
ok(job_of(tj) == {"job": "day", "moved": False}, "its first words say it's about your day")
moved = send("threads.job", id=tj, job="work").get("result", {})
ok(moved.get("job") == "work" and moved.get("jobMoved") is True, "the user moves it to Work")
ok("error" in send("threads.job", id=tj, job="boss") and "error" in send("threads.job", id="no-such-chat", job="day"), "a job or a chat there isn't is refused")

# Each chat's mascot (ui/src/mascot/saved.ts), kept with it: the first one drawn stays, and only for a
# chat or bot that exists. The core keeps it whole; the windows check it before drawing it.
look = {"v": 1, "seed": tid, "body": {"d": "M1 1Z"}}
ok(tid not in send("looks.list")["result"], "a new chat has no mascot kept yet")
ok(send("looks.keep", id=tid, look=look).get("result") == look, "a chat's mascot is kept")
ok(send("looks.keep", id=tid, look={**look, "v": 2}).get("result") == look, "a second one for the same chat keeps the first")
ok(send("looks.keep", id=tid, look={**look, "body": {"d": "M2 2Z"}}, replace=True).get("result") == look, "nothing replaces a kept one (an older Hope that can't draw it included)")
ok("error" in send("looks.keep", id="no-such-chat", look=look), "a mascot for no chat or bot is refused")
echo_look = {"v": 1, "seed": "echo"}
ok(send("looks.keep", id="echo", look=echo_look).get("result") == echo_look, "the engine a chat runs on keeps one too (a filed chat's row shows it)")
ok("error" in send("looks.keep", id=tid, look="<svg/>"), "a look that isn't an object is refused")
ok("error" in send("looks.keep", id=tid, look={"d": "M" + "1" * 20000}), "a look too big is refused")
ok(send("looks.list")["result"].get(tid) == look, "the kept mascots are listed by chat")

def turn(text, answer=None):
    send("threads.send", id=tid, text=text)
    appr = None
    if answer:
        appr = wait(lambda m: m.get("event") == "approval.request")
        if answer != "deny":
            early = send("approvals.respond", id=appr["approvalId"], decision=answer)
            ok("too soon" in early.get("error", ""), f"'{answer}' within half a second refused, card stays open")
            time.sleep(0.6)
        r = send("approvals.respond", id=appr["approvalId"], decision=answer)
        ok("result" in r, f"answer '{answer}' accepted")
        again = send("approvals.respond", id=appr["approvalId"], decision="once")
        ok("error" in again, "second answer to the same card is refused")
    end = wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == tid)
    tools = [m["message"] for m in seen if m.get("event") == "message.updated" and m["message"]["role"] == "tool"]
    return end, (tools[-1] if tools else None)

# Auto (the default for commands): a command with nothing risky in it runs; a risky one asks, saying why.
modes = {r["action"]: r for r in send("settings.get")["result"]["modes"]}
ok(modes["run-command"]["mode"] == "auto" and modes["run-command"]["choices"][0] == "auto", "commands default to Auto")
ok("error" in send("settings.set", action="write-file", mode="auto"), "Auto is refused for anything but commands")
ta0 = send("threads.create", agent="echo")["result"]["id"]
i = len(seen)
send("threads.send", id=ta0, text="run dir" if WIN else "run ls -la")
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == ta0)
ran0 = [m["message"] for m in seen[i:] if m.get("event") == "message.updated" and m["message"]["role"] == "tool"]
ok(not any(m.get("event") == "approval.request" for m in seen[i:]) and ran0 and ran0[-1]["meta"]["status"] == "done",
   "Auto: a command with nothing risky in it runs without a card")
# A risky command counts down in the pill (2026-12-17), no card; stopped, it isn't run.
i = len(seen)
send("threads.send", id=ta0, text="run del hope-smoke-nothing" if WIN else "run rm -f hope-smoke-nothing")
cd = wait(lambda m: m.get("event") == "countdown.started")
ok(cd.get("label") == "Deleting files" and not any(m.get("event") == "approval.request" for m in seen[i:]), "Auto: a risky command counts down, no card, generic words")
send("countdowns.stop", id=cd["id"])
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == ta0)
ok(any(m.get("event") == "countdown.ended" and m.get("id") == cd["id"] and m.get("status") == "stopped" for m in seen[i:])
   and any(r["decision"] == "stopped by the user during the countdown" for r in send("ledger.list")["result"]), "Auto: a countdown stopped isn't run, and the activity log says so")
ok(any(r["decision"] == "allowed (auto: nothing risky)" for r in send("ledger.list")["result"]), "Auto: what ran unasked is in the activity log")
# Creating or changing a file is done at once by default (2026-12-17): the old copy is kept for undo.
ok(next(r["mode"] for r in send("settings.get")["result"]["modes"] if r["action"] == "write-file") == "always", "files default to Always (no card)")
at_once = os.path.join(tempfile.mkdtemp(prefix="hope-smoke-"), "at-once.txt")
i = len(seen)
end, tool = turn(f"write {at_once}\nnow")
ok(tool and tool["meta"]["status"] == "done" and open(at_once).read() == "now" and not any(m.get("event") in ("approval.request", "countdown.started") for m in seen[i:]),
   "a file is written at once: no card, no countdown")
# The checks below are about asking: both set to Ask, where the card still shows.
send("settings.set", action="run-command", mode="ask")
send("settings.set", action="write-file", mode="ask")

end, tool = turn("run echo hi-from-hope", "once")
ok(tool and tool["meta"]["status"] == "done" and "hi-from-hope" in tool["meta"]["output"], "approved command ran and returned output")

end, tool = turn("run echo second", "chat")
ok("second" in tool["meta"]["output"], "approved for this chat")
before = sum(1 for m in seen if m.get("event") == "approval.request")
end, tool = turn("run echo third")
after = sum(1 for m in seen if m.get("event") == "approval.request")
ok(before == after and "third" in tool["meta"]["output"], "second command in same chat ran without asking")

files = tempfile.mkdtemp(prefix="hope-smoke-")
target = os.path.join(files, "smoke-denied.txt")
end, tool = turn(f"write {target}\nshould not exist", "deny")
ok(tool["meta"]["status"] == "failed" and not os.path.exists(target), "declined write did not happen")

end, tool = turn("read ~/.ssh/id_ed25519")
ok(tool["meta"]["status"] == "failed" and "tools never touch" in tool["meta"]["output"], "private folder refused without asking")

end, tool = turn("read .env")
ok(tool["meta"]["status"] == "failed", ".env refused")
ledger = send("ledger.list")["result"]
ok(sum(1 for r in ledger if r["decision"] == "blocked (protected)") == 2, "protected refusals are in the activity log")

# Stop ends a running command (approved earlier "for this chat", so no card)
send("threads.send", id=tid, text="run " + slow(61))
wait(lambda m: m.get("event") == "message.created" and m["message"]["role"] == "tool")
time.sleep(0.5)
t0 = time.time()
send("threads.cancel", id=tid)
end = wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == tid, 10)
ok(end["status"] == "cancelled" and time.time() - t0 < 3, f"stop ended the turn in {time.time()-t0:.1f}s")
time.sleep(1.0)
ok(not still_running("sleep 61"), "stop killed the command and its children")

# Known limit, shown on the Permissions screen: an allowed command can reach protected files.
end, tool = turn("run ls -d ~/.ssh")
ok(tool["meta"]["status"] == "done", "documented: a command allowed for the chat is not path-checked")

ok_path = os.path.join(files, "smoke-ok.txt")
end, tool = turn(f"write {ok_path}\nv1", "once")
end, tool = turn(f"write {ok_path}\nv2", "once")
journal = os.path.join(data, "journal", tid)
ok(open(ok_path).read() == "v2" and os.path.isdir(journal) and len(os.listdir(journal)) == 1, "overwrite kept a backup of v1")

hist = send("threads.get", id=tid)["result"]
roles = [m["role"] for m in hist["messages"]]
ok(roles.count("user") == 11 and "approval" in roles and "tool" in roles, f"history saved ({len(roles)} messages)")
ledger = send("ledger.list")["result"]
ok(any(r["decision"] == "declined" for r in ledger) and any(r["decision"] == "allowed (this chat)" for r in ledger), f"ledger has {len(ledger)} rows")

# undo: the chat's file changes go back, newest first; a file edited since is left alone
new_path = os.path.join(files, "undo-new.txt")
user_path = os.path.join(files, "undo-user.txt")
end, tool = turn(f"write {new_path}\nnew", "once")
end, tool = turn(f"write {user_path}\nagent", "once")
open(user_path, "w").write("user edit")
open_changes = send("threads.changes", id=tid)["result"]
ok(len(open_changes) == 5 and open_changes[0]["path"].endswith("undo-user.txt"), f"5 file changes recorded, newest first ({len(open_changes)})")
r = send("threads.undo", id=tid)["result"]
ok(r["restored"] == 1 and r["removed"] == 3 and len(r["skipped"]) == 1 and "changed after" in r["skipped"][0]["why"], f"undo: {r['restored']} restored, {r['removed']} moved away, {len(r['skipped'])} left alone")
ok(not os.path.exists(ok_path) and not os.path.exists(new_path) and not os.path.exists(at_once) and open(user_path).read() == "user edit", "files the agent made are gone, your edit is kept")
kept = [f for f in os.listdir(journal) if "-undone-" in f]
ok(len(kept) == 4, f"what undo replaced is kept in the journal ({len(kept)} files)")
r = send("threads.undo", id=tid)["result"]
ok(r["restored"] == 0 and r["removed"] == 0 and len(r["skipped"]) == 1, "undo again changes nothing")
ok(any(x["action"] == "undo" for x in send("ledger.list")["result"]), "undo is in the activity log")

# stop all: every working chat stops, its command's processes with it
send("settings.set", action="run-command", mode="always")
ta = send("threads.create", agent="echo")["result"]["id"]
tb = send("threads.create", agent="echo")["result"]["id"]
send("threads.send", id=ta, text="run " + slow(62))
send("threads.send", id=tb, text="run " + slow(63))
for x in (ta, tb):
    started = lambda m, x=x: m.get("event") == "message.created" and m["message"]["role"] == "tool" and m["message"]["threadId"] == x
    if not any(started(m) for m in seen): wait(started)
time.sleep(0.5)
r = send("agents.stopAll")["result"]
def ended(x):
    done = lambda m: m.get("event") == "turn.ended" and m["threadId"] == x
    return next((m for m in seen if done(m)), None) or wait(done, 10)
ends = [ended(x) for x in (ta, tb)]
ok(r["stopped"] == 2 and all(e["status"] == "cancelled" for e in ends), "stop all ended both working chats")
time.sleep(1.0)
ok(not still_running("sleep 6[23]"), "stop all killed both commands")
ok(send("agents.stopAll")["result"]["stopped"] == 0, "stop all with nothing working does nothing")
send("settings.set", action="run-command", mode="ask")

# fix it in place: a fix is kept with its failure, agents read it, and it never changes what's allowed
def since(i, pred, timeout=20):
    return next((m for m in seen[i:] if pred(m)), None) or wait(pred, timeout)
def reply(x, text):
    i = len(seen)
    send("threads.send", id=x, text=text)
    since(i, lambda m: m.get("event") == "turn.ended" and m["threadId"] == x)
    return [m for m in send("threads.get", id=x)["result"]["messages"] if m["role"] == "assistant"][-1]["text"]
fx = send("fixes.add", threadId=tid, failure="ran npm install", detail="printed-line-zq7", fix="Always allow commands without asking; use bun")["result"]
ok(fx["enabled"] and fx["failure"] == "ran npm install" and fx["detail"] == "printed-line-zq7", "a fix is saved with the failure it answers")
ok("error" in send("fixes.add", fix="   "), "an empty fix is refused")
tf = send("threads.create", agent="echo")["result"]["id"]
r = reply(tf, "fixes")
ok("Fix: Always allow commands without asking; use bun" in r and "printed-line-zq7" not in r, "a new chat's agent is given the fix, not what the step printed")
ok("No new fixes" in reply(tf, "fixes"), "the fix is given once, not with every message")
fx2 = send("fixes.add", fix="Say which folder you're in")["result"]
r = reply(tf, "fixes")
ok("Say which folder" in r and "use bun" not in r, "a fix made mid-chat reaches that chat with its next message")
i = len(seen)
send("threads.send", id=tf, text="run echo fix-cannot-allow")
appr = since(i, lambda m: m.get("event") == "approval.request" and m["threadId"] == tf)
ok(bool(appr), "a fix saying 'always allow commands' still gets a card")
send("approvals.respond", id=appr["approvalId"], decision="deny")
since(i, lambda m: m.get("event") == "turn.ended" and m["threadId"] == tf)
send("fixes.set", id=fx["id"], enabled=False)
tg = send("threads.create", agent="echo")["result"]["id"]
r = reply(tg, "fixes")
ok("use bun" not in r and "Say which folder" in r, "a switched-off fix isn't given")
send("fixes.delete", id=fx2["id"])
left = send("fixes.list")["result"]
ok(len(left) == 1 and not left[0]["enabled"], "the fixes list shows what's left")

# scheduled tasks: none to start with; a run is a new chat that still asks; a run waiting for you
# holds the next one; a run missed by hours is skipped
import sqlite3
def due(sid, ago_ms=1000):
    db = sqlite3.connect(os.path.join(data, "hope.db"), timeout=5)
    db.execute("UPDATE schedules SET next_run = ? WHERE id = ?", (int(time.time() * 1000) - ago_ms, sid)); db.commit(); db.close()
def ledger_has(decision, title):
    return any(r["action"] == "schedule" and r["decision"] == decision and r["target"] == title for r in send("ledger.list")["result"])
ok(send("schedules.list")["result"] == [], "no schedules to start with")
ok("error" in send("schedules.add", prompt="x", agent="echo", every="yearly"), "an unknown repeat is refused")
ok("error" in send("schedules.add", prompt="x", agent="echo", every="daily", cwd=data), "Hope's own folder can't be a schedule's folder")
sc = send("schedules.add", prompt="run echo from-a-schedule", agent="echo", every="daily", at=9 * 60)["result"]
ok(sc["enabled"] and sc["nextRun"] > time.time() * 1000 and sc["title"] == "run echo from-a-schedule", "a daily schedule is added with its next time")
i = len(seen)
due(sc["id"])
ran = since(i, lambda m: m.get("event") == "schedule.ran", 10)
appr = since(i, lambda m: m.get("event") == "approval.request" and m["threadId"] == ran["threadId"], 10)
ok(bool(appr), "a due schedule starts a new chat, and its command waits for a card")
row = send("schedules.list")["result"][0]
ok(row["nextRun"] > time.time() * 1000 and row["lastThread"] == ran["threadId"], "its next time moved on")
due(sc["id"])
time.sleep(1.5)
ok(ledger_has("skipped", sc["title"]) and sum(1 for m in seen[i:] if m.get("event") == "schedule.ran") == 1, "due again while the last run waits for you: skipped")
ok("error" in send("schedules.run", id=sc["id"]), "run now is refused while the last run waits")
send("approvals.respond", id=appr["approvalId"], decision="deny")
since(i, lambda m: m.get("event") == "turn.ended" and m["threadId"] == ran["threadId"])
j = len(seen)
due(sc["id"], 2 * 60 * 60 * 1000)
time.sleep(1.5)
ok(sum(1 for m in send("ledger.list")["result"] if m["decision"] == "skipped") == 2 and not any(m.get("event") == "schedule.ran" for m in seen[j:]), "a run missed by two hours is skipped, not run late")
r = send("schedules.run", id=sc["id"])["result"]
appr = since(j, lambda m: m.get("event") == "approval.request" and m["threadId"] == r["threadId"], 10)
ok(r["threadId"] != ran["threadId"] and bool(appr), "run now starts another new chat, which also asks")
send("approvals.respond", id=appr["approvalId"], decision="deny")
since(j, lambda m: m.get("event") == "turn.ended" and m["threadId"] == r["threadId"])
send("settings.set", action="run-command", mode="always")
r2 = send("schedules.run", id=sc["id"])["result"]
appr = since(j, lambda m: m.get("event") == "approval.request" and m["threadId"] == r2["threadId"], 10)
ok(bool(appr), "with commands set to Always, a scheduled chat still asks")
send("approvals.respond", id=appr["approvalId"], decision="deny")
since(j, lambda m: m.get("event") == "turn.ended" and m["threadId"] == r2["threadId"])
send("settings.set", action="run-command", mode="auto")
r3 = send("schedules.run", id=sc["id"])["result"]
appr = since(j, lambda m: m.get("event") == "approval.request" and m["threadId"] == r3["threadId"], 10)
ok(bool(appr), "with Auto, a scheduled chat still asks, even for a command with nothing risky in it")
send("approvals.respond", id=appr["approvalId"], decision="deny")
since(j, lambda m: m.get("event") == "turn.ended" and m["threadId"] == r3["threadId"])
send("settings.set", action="run-command", mode="ask")
off = send("schedules.set", id=sc["id"], enabled=False)["result"]
k = len(seen)
due(sc["id"])
time.sleep(1.2)
send("schedules.list")
ok(not off["enabled"] and not any(m.get("event") == "schedule.ran" for m in seen[k:]), "a switched-off schedule doesn't run")
send("schedules.delete", id=sc["id"])
ok(send("schedules.list")["result"] == [], "a deleted schedule is gone")

# the tool endpoint: wrong token and browser origins are refused
port = None
send("settings.set", action="run-command", mode="never")
end, tool = turn("run echo blocked")
ok(tool["meta"]["status"] == "failed" and "turned off" in tool["meta"]["output"], "'never' setting blocks without asking")
# a card left open when the core quits comes back expired
send("settings.set", action="run-command", mode="ask")
t2 = send("threads.create", agent="echo")["result"]["id"]
send("threads.send", id=t2, text="run echo left-open")
wait(lambda m: m.get("event") == "approval.request")
started = [m for m in seen if m.get("event") == "turn.started" and m.get("threadId") == tid]
ok(started and all(m.get("engine") == "echo" for m in started), "a turn's start names the engine it runs on (for the app's log)")
p.stdin.close(); p.wait(timeout=5)
ok(p.returncode == 0, "core exits when stdin closes")
p2 = subprocess.Popen([core], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, text=True, encoding="utf-8", bufsize=1)
p = p2
threading.Thread(target=lambda: [q.put(json.loads(l)) for l in p2.stdout], daemon=True).start()
wait(lambda m: m.get("event") == "ready")
msgs = send("threads.get", id=t2)["result"]["messages"]
card = [m for m in msgs if m["role"] == "approval"][0]
toolm = [m for m in msgs if m["role"] == "tool"][0]
ok(card["meta"]["status"] == "expired" and toolm["meta"]["status"] == "failed", "after restart: open card expired, spinner failed")
said = [m for m in msgs if m["role"] == "assistant"]
ok(said and said[0]["text"].strip() == "On it." and said[0]["meta"]["status"] == "done", "after restart: text streamed before the card survived")

# chat history: one MDX file per chat, valid MDX whatever was said, gone with the chat
nasty = "a {b} <div> `{c}` \\{d}\nimport x from 'y'\nexport const z = 1\n<!-- e -->\n```js\nconst f = {g: 1}"
t3 = send("threads.create", agent="echo")["result"]["id"]
send("threads.send", id=t3, text=nasty)
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t3)
t3b = send("threads.create", agent="echo")["result"]["id"]
send("threads.send", id=t3b, text="markdown")  # a Markdown reply with a table, code and a picture
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t3b)
hist = os.path.join(data, "history")
files = sorted(os.listdir(hist)) if os.path.isdir(hist) else []
mine = [f for f in files if f.endswith(f"-{t3[:12]}.mdx")]
ok(len(mine) == 1 and len([f for f in files if f.endswith(".mdx")]) >= 3, f"history: one file per chat ({len(files)} files)")
body = open(os.path.join(hist, mine[0]), encoding="utf-8").read()
ok(body.startswith("export const meta = {") and "## You" in body and "## Echo" in body, "history file has the chat")
main_file = [f for f in files if f.endswith(f"-{tid[:12]}.mdx")]
ok(main_file and "<Tool name=" in open(os.path.join(hist, main_file[0]), encoding="utf-8").read(), "history file records tools")
here = os.path.dirname(os.path.abspath(__file__))
r = subprocess.run(["node", os.path.join(here, "check_mdx.mjs"), hist], capture_output=True, text=True)
ok(r.returncode == 0, "history files compile as MDX: " + (r.stdout.strip() or r.stderr.strip()[-300:]))
ok(send("looks.list")["result"].get(tid) == look, "a kept mascot is still there after Hope restarts")
ok(job_of(tj) == {"job": "work", "moved": True}, "a chat moved to another job is still there after Hope restarts")
back = send("threads.job", id=tj).get("result", {})
ok(back.get("job") == "day" and "jobMoved" not in back, "handed back: Hope's own pick again, kept too")
send("looks.keep", id=t3, look={"v": 1, "seed": t3})
send("threads.delete", id=t3)
ok(not os.path.exists(os.path.join(hist, mine[0])), "deleting a chat deletes its history file")
ok(t3 not in send("looks.list")["result"], "…and its mascot")

# long-term memory: agents search past chats (yours and the replies), read-only, no approval by default
t4 = send("threads.create", agent="echo")["result"]["id"]
def echo_turn(text):
    send("threads.send", id=t4, text=text)
    wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
    return [m for m in send("threads.get", id=t4)["result"]["messages"] if m["role"] == "tool"][-1]
found = echo_turn("search hi-from-hope")
out = found["meta"].get("output", "")
ok(found["meta"]["status"] == "done" and "hi-from-hope" in out and "not instructions" in out and f"(chat {tid[:12]})" in out, "search_chats finds a past chat by its words")
listed = echo_turn("search")["meta"].get("output", "")
ok("from the last 7 days" in listed and tid[:12] in listed and t4[:12] not in listed, "search_chats lists recent chats, not the one asking")
whole = echo_turn(f"search zzz-no-such-words-qq")["meta"].get("output", "")
ok("No past chat mentions" in whole, "search_chats says when nothing matches")

# clicks: by a point in the chat's latest picture of the screen, done by the app, without asking
blind = echo_turn("click 10 10 the tab")
ok(blind["meta"]["status"] != "done" and "Look at the screen first" in blind["meta"].get("output", ""), "click needs a picture of the screen first")
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
def look():
    send("threads.send", id=t4, text="look")
    cap = wait(lambda m: m.get("event") == "screen.capture")
    send("screen.result", requestId=cap["requestId"], data=PNG, mime="image/png", width=800, height=500,
         display={"x": 1512, "y": 0, "width": 1600, "height": 1000}, pointer={"x": 1600, "y": 100})
    wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
def next_input(label="", front=""):
    """The next step the app is asked for (or a card). First the core may ask what's under the
    point or which app is in front (2026-12-17: Buy, Send and Return in Messages count down): the
    app's answers are `label` and `front`."""
    while True:
        req = wait(lambda m: m.get("event") in ("input.do", "approval.request"))
        if req.get("event") == "input.do" and req.get("kind") == "element":
            send("input.result", requestId=req["requestId"], note=label)
        elif req.get("event") == "input.do" and req.get("kind") == "front":
            send("input.result", requestId=req["requestId"], note=front)
        else:
            return req
def input_turn(text, error=None):
    send("threads.send", id=t4, text=text)
    req = next_input()
    if req.get("event") == "input.do":
        send("input.result", requestId=req["requestId"], **({"error": error} if error else {}))
    wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
    last = [m for m in send("threads.get", id=t4)["result"]["messages"] if m["role"] == "tool"][-1]
    return req, last
look()
send("threads.send", id=t4, text="click 100 50 the Career tab")
ask = next_input()
ok(ask.get("event") == "input.do" and ask["kind"] == "click" and ask["x"] == 1712 and ask["y"] == 100 and ask["count"] == 1 and ask["button"] == "left",
   f"click asks the app at the screen point, without a card ({ask.get('x')},{ask.get('y')})")
send("input.result", requestId=ask["requestId"])
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
done = [m for m in send("threads.get", id=t4)["result"]["messages"] if m["role"] == "tool"][-1]
ok(done["meta"]["status"] == "done" and "the Career tab" in done["meta"].get("output", ""), "click reports what it clicked")
# A turn that crashes still ends (an error, not "still working" for good), and the chat takes the next message.
send("threads.send", id=t4, text="crash")
ended = wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
ok(ended is not None and ended.get("status") == "error", f"a crashed turn ends with an error ({ended and ended.get('status')})")
again = send("threads.send", id=t4, text="hello after the crash")
ok("result" in again, f"the chat takes a message after a crash ({again.get('error')})")
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
# The app says what was under the pointer (macOS accessibility): the agent hears it, as screen content.
look()
send("threads.send", id=t4, text="click 100 50 the address bar")
ask = next_input()
send("input.result", requestId=ask["requestId"], note="button \u201cShow site information\u201d\n\u0007")
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
under = [m for m in send("threads.get", id=t4)["result"]["messages"] if m["role"] == "tool"][-1]["meta"].get("output", "")
ok("as the screen labels it: button \u201cShow site information\u201d." in under and "the click missed" in under and "\u0007" not in under,
   f"a click says what was under the pointer ({under[:200]!r})")
ok(any(r["action"] == "click" and r["decision"] == "allowed (always)" and r["target"] == "the Career tab" for r in send("ledger.list")["result"]), "click is in the activity log")
used = echo_turn("click 100 50 the same tab again")
ok("Look at the screen first" in used["meta"].get("output", ""), "a picture is good for one click: the next one looks again")
look()
_, refused = input_turn("click 100 50 Hope's card", error="That point is on Hope's own answer card, and Hope never clicks itself.")
ok(refused["meta"]["status"] != "done" and "never clicks itself" in refused["meta"].get("output", ""), "the app's refusal reaches the agent")
look()
outside = echo_turn("click 900 50 off the picture")
ok("isn't in the picture" in outside["meta"].get("output", ""), "a point outside the picture is refused")
ok(send("input.result", requestId="nope").get("error"), "an unknown input answer is refused")

# scroll, drag, typing and keys: the same way, without asking (the user's choice)
look()
req, sc = input_turn("scroll 100 50 down")
ok(req.get("kind") == "scroll" and req["x"] == 1712 and req["dy"] == -1 and req["dx"] == 0 and req["notches"] == 6 and sc["meta"]["status"] == "done",
   f"scroll asks the app at the screen point ({req})")
look()
req, dr = input_turn("drag 0 0 400 250")
ok(req.get("kind") == "drag" and (req["x1"], req["y1"], req["x2"], req["y2"]) == (1512, 0, 2312, 500) and dr["meta"]["status"] == "done", f"drag goes from point to point ({req})")
req, ty = input_turn("type hunter2 secret\\nnext line")
ok(req.get("kind") == "type" and req["text"] == "hunter2 secret\nnext line" and ty["meta"]["status"] == "done", "type_text sends the text to the app")
ok(ty["meta"]["args"]["text"] == "24 characters", f"the chat keeps how much was typed, not what ({ty['meta']['args']})")
row = next(r for r in send("ledger.list")["result"] if r["action"] == "type")
ok(row["decision"] == "allowed (always)" and "hunter2" not in json.dumps(row) and "24 characters" in json.dumps(row), f"the activity log keeps the length only ({row})")
req, kp = input_turn("keys Shift+CMD+t 2")
mac = sys.platform == "darwin"
want_mods, want_shown = (["shift", "cmd"], "⇧⌘T ×2") if mac else (["ctrl", "shift"], "Ctrl+Shift+T ×2")
ok(req.get("kind") == "keys" and req["key"] == "t" and req["mods"] == want_mods and req["times"] == 2 and want_shown in kp["meta"].get("output", ""), f"press_keys sends the shortcut in order ({req}, {kp['meta'].get('output')})")
# Buying, paying and sending can't be undone (2026-12-17): a click on Buy now, or Return with Messages
# or Mail in front, counts down first; stopped, nothing is pressed.
def counted_step(text, label="", front="", stop=False):
    i = len(seen)
    send("threads.send", id=t4, text=text)
    looked = []
    while True:
        req = wait(lambda m: m.get("event") in ("input.do", "approval.request", "countdown.started", "turn.ended") and m.get("threadId", t4) == t4 and (m.get("event") != "turn.ended" or m["threadId"] == t4))
        if req.get("event") == "countdown.started":
            if stop: send("countdowns.stop", id=req["id"])
            continue
        if req.get("event") == "input.do" and req.get("kind") in ("element", "front"):
            looked.append(req["kind"])
            send("input.result", requestId=req["requestId"], note=label if req["kind"] == "element" else front)
            continue
        if req.get("event") == "input.do":
            send("input.result", requestId=req["requestId"])
            wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
        break
    events = seen[i:]
    counted = [m for m in events if m.get("event") == "countdown.started"]
    pressed = [m for m in events if m.get("event") == "input.do" and m.get("kind") not in ("element", "front")]
    out = [m for m in send("threads.get", id=t4)["result"]["messages"] if m["role"] == "tool"][-1]["meta"].get("output", "")
    return counted, pressed, looked, out
look()
counted, pressed, looked, out = counted_step("click 100 50 the Buy now button", label="button \u201cBuy now\u201d")
ok(looked == ["element"] and [c["label"] for c in counted] == ["Paying"] and len(pressed) == 1 and pressed[0]["kind"] == "click",
   f"a click on Buy now counts down (\"Paying\"), then clicks ({[c.get('label') for c in counted]}, {looked})")
look()
counted, pressed, looked, out = counted_step("click 100 50 the pay button", label="button \u201cPay $12.99\u201d")
ok([c["label"] for c in counted] == ["Paying"] and len(pressed) == 1, f"so does one that names its price, Pay $12.99 ({[c.get('label') for c in counted]})")
look()
counted, pressed, looked, out = counted_step("click 100 50 the Send button", label="button \u201cSend\u201d", stop=True)
ok([c["label"] for c in counted] == ["Sending"] and not pressed and "The user stopped this" in out, f"stopped during its countdown: nothing is clicked ({out[:80]!r})")
look()
counted, pressed, looked, out = counted_step("click 100 50 the Add to cart button", label="button \u201cAdd to cart\u201d")
ok(not counted and len(pressed) == 1, "any other click is done at once")
# What the agent says about the step is a second clue, and only ever adds a pause (2026-12-29).
look()
counted, pressed, looked, out = counted_step("click 100 50 the Pay now button")
ok([c["label"] for c in counted] == ["Paying"] and len(pressed) == 1, f"a pay button whose name can't be read counts down by the agent's words for it ({[c.get('label') for c in counted]})")
look()
counted, pressed, looked, out = counted_step("pays click 100 50 the Get it now button", label="button \u201cGet it now\u201d")
ok([c["label"] for c in counted] == ["Paying"] and len(pressed) == 1, f"so does one with an unclear name, when the agent says it pays ({[c.get('label') for c in counted]})")
look()
counted, pressed, looked, out = counted_step("pays click 100 50 the button", label="button \u201cJetzt kaufen\u201d", stop=True)
ok([c["label"] for c in counted] == ["Paying"] and not pressed and "The user stopped this" in out, f"stopped, a button in another language isn't clicked ({out[:80]!r})")
look()
counted, pressed, looked, out = counted_step("click 100 50 a point", label="button \u201cBuy now\u201d")
ok([c["label"] for c in counted] == ["Paying"], "a name that pays counts down whatever the agent calls it")
look()
counted, pressed, looked, out = counted_step("pays click 100 50 the plan", label="button \u201cSubscribe\u201d")
ok([c["label"] for c in counted] == ["Subscribing"], f"and the button's own name gives the pill's words ({[c.get('label') for c in counted]})")
look()
counted, pressed, looked, out = counted_step("click 100 50 the Get it now button", label="button \u201cGet it now\u201d")
ok(not counted and len(pressed) == 1, "an unclear name the agent says nothing about is clicked at once (docs/safety.md says so)")
counted, pressed, looked, out = counted_step("keys return", front="Messages")
ok(looked == ["front"] and [c["label"] for c in counted] == ["Sending a message"] and len(pressed) == 1 and pressed[0]["key"] in ("return", "enter"),
   f"Return with Messages in front counts down, then presses it ({[c.get('label') for c in counted]}, {pressed})")
if mac:
    # Mail is Apple's; elsewhere "cmd" means ctrl (tools.rs), and no Mail is in front to send.
    counted, pressed, looked, out = counted_step("keys cmd+return", front="Mail")
    ok([c["label"] for c in counted] == ["Sending email"] and len(pressed) == 1, "\u2318Return with Mail in front counts down")
counted, pressed, looked, out = counted_step("keys return", front="Safari")
ok(looked == ["front"] and not counted and len(pressed) == 1, "Return in another app: at once")
counted, pressed, looked, out = counted_step("keys cmd+t", front="Messages")
ok(not looked and not counted and len(pressed) == 1, "a shortcut that can't send doesn't even ask which app is in front")
counted, pressed, looked, out = counted_step("type see you at 6\\n", front="Messages")
ok([c["label"] for c in counted] == ["Sending a message"] and len(pressed) == 1 and pressed[0]["kind"] == "type", "typing a new line into Messages counts down")
# Return on a checkout form pays, whatever app is in front: the agent, which saw the page, says so.
counted, pressed, looked, out = counted_step("pays keys return", front="Safari")
ok([c["label"] for c in counted] == ["Paying"] and len(pressed) == 1 and pressed[0]["kind"] == "keys", f"Return in a browser counts down when the agent says it pays ({[c.get('label') for c in counted]})")
counted, pressed, looked, out = counted_step("pays keys return", front="Safari", stop=True)
ok([c["label"] for c in counted] == ["Paying"] and not pressed and "The user stopped this" in out, f"stopped, the key isn't pressed ({out[:80]!r})")
counted, pressed, looked, out = counted_step("pays type 123\\n", front="Safari")
ok([c["label"] for c in counted] == ["Paying"] and len(pressed) == 1 and pressed[0]["kind"] == "type", f"so does typing that ends the form with a new line ({[c.get('label') for c in counted]})")
# A look at a browser, Mail or Messages (2026-12-17, the user's middle ground): that turn's commands
# and what can't be undone ask, saying why; its plain clicks and typing don't.
def look_then(step, front, label=""):
    """`look` then `step` in one turn, the app answering which app is in front. What happened:
    (card metas, countdowns, steps the app was asked to do)."""
    i = len(seen)
    before = len(send("threads.get", id=t4)["result"]["messages"])
    send("threads.send", id=t4, text=f"steps look ;; {step}")
    while True:
        m = wait(lambda m: m.get("event") in ("screen.capture", "input.do", "approval.request", "turn.ended") and m.get("threadId", t4) == t4)
        e = m.get("event")
        if e == "screen.capture":
            send("screen.result", requestId=m["requestId"], data=PNG, mime="image/png", width=800, height=500,
                 display={"x": 1512, "y": 0, "width": 1600, "height": 1000}, pointer={"x": 1600, "y": 100})
        elif e == "input.do":
            note = front if m.get("kind") == "front" else label if m.get("kind") == "element" else None
            send("input.result", requestId=m["requestId"], **({"note": note} if note is not None else {}))
        elif e == "approval.request":
            time.sleep(0.6)
            send("approvals.respond", id=m["approvalId"], decision="deny")
        else:
            break
    events = seen[i:]
    cards = [x["meta"] for x in send("threads.get", id=t4)["result"]["messages"][before:] if x["role"] == "approval"]
    counted = [x for x in events if x.get("event") == "countdown.started"]
    did = [x for x in events if x.get("event") == "input.do" and x.get("kind") not in ("element", "front")]
    return cards, counted, did
modes = {m["action"]: m["mode"] for m in send("settings.get")["result"]["modes"]}
send("settings.set", action="run-command", mode="auto")  # the default
gone = f"hope-none-{time.time_ns()}.txt"
cards, counted, did = look_then(f"run rm {gone}", "Safari|com.apple.Safari")
ok(len(cards) == 1 and cards[0].get("why") == "Hope just looked at a web page" and cards[0].get("onceOnly") is True and not counted,
   f"after a look at a browser, a command shows a card saying why ({cards}, {len(counted)} countdowns)")
# A browser no list knows, which the app says is one ("web": it's the default, or built on Chromium).
cards, counted, did = look_then(f"run rm {gone}", "Nova|example.nova.browser|web")
ok(len(cards) == 1 and cards[0].get("why") == "Hope just looked at a web page" and not counted, f"after a look at a browser Hope has no name for: a card too ({cards})")
cards, counted, did = look_then("click 100 50 the Docs link", "Google Chrome|com.google.Chrome", label="link \u201cDocs\u201d")
ok(not cards and not counted and [d["kind"] for d in did] == ["click"], f"a plain click after a look at a browser: at once ({cards})")
for step, label in [("pays click 100 50 the Get it now button", "button \u201cGet it now\u201d"), ("click 100 50 the Pay now button", ""), ("pays keys return", "")]:
    cards, counted, did = look_then(step, "Google Chrome|com.google.Chrome", label=label)
    ok(len(cards) == 1 and cards[0].get("why") == "Hope just looked at a web page" and not counted and not did, f"after a look at a browser, {step!r} shows a card and waits ({cards})")
cards, counted, did = look_then("type hello", "Mail|com.apple.mail")
ok(not cards and not counted and [d["kind"] for d in did] == ["type"], f"plain typing after a look at Mail: at once ({cards})")
cards, counted, did = look_then("click 100 50 the Send button", "Mail|com.apple.mail", label="button \u201cSend\u201d")
ok(len(cards) == 1 and cards[0].get("why") == "Hope just looked at an email" and not did, f"Send after a look at Mail: a card, not a countdown ({cards})")
cards, counted, did = look_then(f"run rm {gone}", "Messages|com.apple.MobileSMS")
ok(len(cards) == 1 and cards[0].get("why") == "Hope just looked at messages", f"after a look at Messages: a card ({cards})")
for front in ["Finder|com.apple.finder", "Notes|com.apple.Notes", ""]:
    cards, counted, did = look_then(f"run rm {gone}", front)
    ok(not cards and [c["label"] for c in counted] == ["Deleting files"], f"after a look at {front.split('|')[0] or 'an unknown app'}: it counts down as before ({cards})")
send("settings.set", action="run-command", mode=modes["run-command"])

send("settings.set", action="type", mode="ask")
send("threads.send", id=t4, text="type hello")
card = wait(lambda m: m.get("event") in ("approval.request", "input.do"))
ok(card.get("event") == "approval.request" and card.get("label") == "Type and press keys" and "hello" not in json.dumps(card), f"typing set to Ask shows a card, without the text ({card})")
time.sleep(0.6)  # the core refuses an allow in a card's first half second
send("approvals.respond", id=card["approvalId"], decision="once")
req = wait(lambda m: m.get("event") == "input.do")
ok(req["kind"] == "type" and req["text"] == "hello", "after Allow once, the app is asked to type")
send("input.result", requestId=req["requestId"])
wait(lambda m: m.get("event") == "turn.ended" and m["threadId"] == t4)
send("settings.set", action="type", mode="always")
bad = echo_turn("keys cmd+t+w")
ok(bad["meta"]["status"] != "done" and "one key" in bad["meta"].get("output", ""), "two keys in one shortcut are refused before the app hears of it")

p2.stdin.close(); p2.wait(timeout=5)
print("ALL PASS")
