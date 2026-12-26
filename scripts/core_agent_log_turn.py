"""What an agent's program writes to its error output never reaches Hope's log (#79): a stand-in
codemax that prints a made-up secret there, whole and in a line with no end. The log says only that
something was written and how long it was.
macOS and Linux (the stand-in is a script with #!). Usage: python3 -I core_agent_log_turn.py <core> <data-dir>"""
import json, os, queue, subprocess, sys, tempfile, threading, time
core, data = sys.argv[1], sys.argv[2]
results = []

def check(name, cond, extra=""):
    results.append(bool(cond)); print(f"{'PASS' if cond else 'FAIL'} {name} {extra}", flush=True)

SECRET = "the user's dictated password is hunter2-made-up"
fake = os.path.join(data, "codemax-standin")
with open(fake, "w") as f:
    f.write(f"""#!{sys.executable} -I
import json, sys, time
sys.stderr.write({SECRET!r} + "\\n"); sys.stderr.flush()
print(json.dumps({{"event": "ready"}}), flush=True)
sys.stderr.write({SECRET!r}); sys.stderr.flush()  # no line end
for line in sys.stdin:
    break
time.sleep(0.3)
""")
os.chmod(fake, 0o700)
log = os.path.join(data, "core-stderr.log")
env = dict(os.environ, HOPE_DATA_DIR=data, HOPE_APPROVAL_MIN_MS="0", HOPE_CODEMAX=fake)
env.pop("HOPE_GATE", None)
p = subprocess.Popen([core], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(log, "a"), env=env, text=True, bufsize=1)
q = queue.Queue()
threading.Thread(target=lambda: [q.put(json.loads(l)) for l in p.stdout], daemon=True).start()
n = 0
def wait(pred, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        try: m = q.get(timeout=0.5)
        except queue.Empty: continue
        if pred(m): return m
def call(method, **params):
    global n
    n += 1; i = n
    p.stdin.write(json.dumps({"id": i, "method": method, "params": params}) + "\n"); p.stdin.flush()
    return (wait(lambda m: m.get("id") == i) or {}).get("result")
wait(lambda m: m.get("event") == "ready", 10)
tid = call("threads.create", agent="claude", cwd=tempfile.gettempdir())["id"]
call("threads.send", id=tid, text="hello")
ended = wait(lambda m: m.get("event") == "turn.ended" and m.get("threadId") == tid)
check("the stand-in agent ran and stopped", ended is not None, f"{ended}")
time.sleep(0.5)
p.stdin.close(); p.wait(timeout=15)
said = open(log, encoding="utf-8", errors="replace").read()
check("nothing it wrote is in the log", "hunter2" not in said and "password" not in said, f"{said[-300:]!r}")
check("the log says how long each line was", said.count(f"codemax wrote {len(SECRET)} characters") == 2, f"{said[-300:]!r}")
print("ALL PASS" if all(results) else f"{results.count(False)} FAILED")
sys.exit(0 if all(results) else 1)
