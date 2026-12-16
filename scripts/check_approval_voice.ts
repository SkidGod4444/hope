// Speech-only Hope (ui/src/approvalVoice.ts): a waiting card is asked out loud; for a low-risk ask
// the microphone opens only after the question and only for LISTEN_MS (a send, a post, a Shortcut or
// a command waits for the talk keys instead: any voice nearby could say "yes"), and what's heard goes to the card's chat (the core
// answers the card with a plain yes or no). A click on the card stops all of it.
// Usage: bun scripts/check_approval_voice.ts
import { askAloud, createApprovalVoice, LISTEN_MS, listensByItself, type Card } from "../ui/src/approvalVoice";

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.error(`FAIL ${what}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  }
};

// Which asks open the mic by themselves: low-risk ones only. Anything unknown doesn't.
for (const a of ["write-file", "documents-read", "notes-write", "mail-draft", "reminders-write", "apple-calendar-write"]) eq(`${a} listens by itself`, listensByItself(a), true);
for (const a of ["run-command", "gmail-write", "slack-write", "x-post", "notion-write", "calendar-write", "outlook-mail-write", "outlook-calendar-write", "shortcuts-run", "made-up", ""])
  eq(`${a || "(none)"} waits for the talk keys`, listensByItself(a), false);
eq("a file: its name, not its path", askAloud("Create or change a file", "/Users/me/Library/Hope/workspaces/abc/notes.txt", true), "Okay to create or change a file, notes.txt? Say yes or no.");
eq("a command isn't read out", askAloud("Run a command", "rm -rf ~/Downloads/old", false), "Okay to run a command? It's on the card. Hold your talk keys and say yes or no.");
eq("a short target is said", askAloud("Run your Shortcuts", "Morning routine", true), "Okay to run your Shortcuts, Morning routine? Say yes or no.");
eq("a long one isn't", askAloud("Send or change things in Slack", "x".repeat(90), false), "Okay to send or change things in Slack? It's on the card. Hold your talk keys and say yes or no.");
eq("a link isn't", askAloud("Read a file", "https://example.com/a?b=c", true), "Okay to read a file? It's on the card. Say yes or no.");

/** A fake world: what was said, when the mic opened and closed, and the timers to run by hand. */
function world(answer: (text: string) => { answered?: string } | null = () => null) {
  const log: string[] = [];
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let n = 0;
  let speaking: (() => void) | null = null;
  const v = createApprovalVoice({
    speak: (text, done) => {
      log.push(`say ${text}`);
      speaking = done;
      return () => {
        log.push("hush");
        speaking = null;
      };
    },
    listen: async () => void log.push("listen"),
    stopListening: () => void log.push("stop"),
    cancelListening: () => void log.push("cancel"),
    answer: async (threadId, text) => {
      log.push(`send ${threadId} ${text}`);
      return answer(text);
    },
    setTimer: (fn, ms) => {
      timers.set(++n, { fn, ms });
      return n;
    },
    clearTimer: (t) => void timers.delete(t as number),
  });
  return {
    v,
    log,
    timers,
    finishSpeaking: () => {
      const d = speaking;
      speaking = null;
      d?.();
    },
    runTimers: () => {
      for (const [k, t] of [...timers]) {
        timers.delete(k);
        t.fn();
      }
    },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const card: Card = { approvalId: "a1", threadId: "t1", action: "write-file", label: "Create or change a file", target: "/x/notes.txt" };

{
  const w = world((t) => (t === "yes" ? { answered: "once" } : null));
  w.v.card(card);
  eq("asked out loud, the mic still closed", w.log, ["say Okay to create or change a file, notes.txt? Say yes or no."]);
  w.finishSpeaking();
  await tick();
  eq("the mic opens once the question is said", w.log.at(-1), "listen");
  eq("for LISTEN_MS", [...w.timers.values()].map((t) => t.ms), [LISTEN_MS]);
  w.runTimers();
  eq("then closes by itself", w.log.at(-1), "stop");
  w.v.heard("yes");
  await tick();
  eq("what was heard goes to the card's chat", w.log.at(-1), "send t1 yes");
  w.v.card(card);
  eq("the same card isn't asked twice", w.log.filter((l) => l.startsWith("say")).length, 1);
}
{
  const w = world(() => null);
  w.v.card(card);
  w.finishSpeaking();
  await tick();
  w.v.heard("yes but call it todo.txt");
  await tick();
  eq("not an answer: said so, the mic stays closed", w.log.slice(-2), ["send t1 yes but call it todo.txt", "say I didn't catch a yes or no. The card is still waiting."]);
  eq("the time limit stopped with the answer", w.timers.size, 0);
  w.finishSpeaking();
  await tick();
  eq("and it doesn't listen again", w.log.filter((l) => l === "listen").length, 1);
}
{
  const w = world();
  w.v.card(card);
  w.v.closed("a1");
  w.finishSpeaking();
  await tick();
  eq("clicked while it was asking: hushed, the mic never opens", w.log.slice(1), ["hush"]);
}
{
  const w = world();
  w.v.card(card);
  w.finishSpeaking();
  await tick();
  w.v.closed("a1");
  w.v.heard("no");
  await tick();
  eq("clicked while it listened: what's heard is thrown away", w.log.slice(-2), ["listen", "cancel"]);
  eq("and its timer is gone", w.timers.size, 0);
}
{
  const w = world();
  w.v.heard("yes");
  w.v.closed("zzz");
  await tick();
  eq("nothing waiting: a yes goes nowhere", w.log, []);
}
{
  const w = world();
  w.v.card(card);
  w.v.card({ ...card, approvalId: "a2", threadId: "t2", label: "Read PDFs and Word files", action: "documents-read", target: "lease.pdf" });
  eq("a newer card hushes the first and asks its own", w.log, ["say Okay to create or change a file, notes.txt? Say yes or no.", "hush", "say Okay to read PDFs and Word files, lease.pdf? Say yes or no."]);
}

{
  const w = world();
  w.v.card({ approvalId: "s1", threadId: "t1", action: "gmail-write", label: "Draft or change email in Gmail", target: "To Dana: lunch" });
  w.finishSpeaking();
  await tick();
  eq("a send is asked out loud, but the mic waits for the talk keys", w.log, ["say Okay to draft or change email in Gmail, To Dana: lunch? Hold your talk keys and say yes or no."]);
  eq("no timer for it", w.timers.size, 0);
  w.v.heard("yes");
  await tick();
  eq("and nothing the mic heard by itself answers it", w.log.length, 1);
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("approval voice: all checks passed");
