// Speech-only Hope (ui/src/approvalVoice.ts): a waiting card is asked out loud, and answered by
// holding the talk keys and saying yes or no. The microphone never opens by itself (the user,
// 2026-12-16: it "heard" a no when nobody spoke). A click on the card hushes the question.
// Usage: bun scripts/check_approval_voice.ts
import { askAloud, createApprovalVoice, type Card } from "../ui/src/approvalVoice";

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.error(`FAIL ${what}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  }
};

const HOW = "Hold your talk keys and say yes or no.";
eq("a file: its name, not its path", askAloud("Create or change a file", "/Users/me/Library/Hope/workspaces/abc/notes.txt"), `Okay to create or change a file, notes.txt? ${HOW}`);
eq("a command isn't read out", askAloud("Run a command", "rm -rf ~/Downloads/old"), `Okay to run a command? It's on the card. ${HOW}`);
eq("a short target is said", askAloud("Run your Shortcuts", "Morning routine"), `Okay to run your Shortcuts, Morning routine? ${HOW}`);
eq("a long one isn't", askAloud("Send or change things in Slack", "x".repeat(90)), `Okay to send or change things in Slack? It's on the card. ${HOW}`);
eq("a link isn't", askAloud("Read a file", "https://example.com/a?b=c"), `Okay to read a file? It's on the card. ${HOW}`);
eq("names keep their capitals", askAloud("Read PDFs and Word files", "lease.pdf"), `Okay to read PDFs and Word files, lease.pdf? ${HOW}`);

function world() {
  const log: string[] = [];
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
  });
  return { v, log, finishSpeaking: () => speaking?.() };
}
const card: Card = { approvalId: "a1", threadId: "t1", action: "write-file", label: "Create or change a file", target: "/x/notes.txt" };

{
  const w = world();
  w.v.card(card);
  w.finishSpeaking();
  w.v.card(card);
  eq("asked once, and nothing else happens (no mic)", w.log, [`say Okay to create or change a file, notes.txt? ${HOW}`]);
  eq("the controller has no way to listen", Object.keys(w.v).sort(), ["card", "closed"]);
}
{
  const w = world();
  w.v.card(card);
  w.v.closed("a1");
  eq("clicked while it was asking: hushed", w.log.slice(1), ["hush"]);
  w.v.closed("zzz");
  eq("another card closing changes nothing", w.log.length, 2);
}
{
  const w = world();
  w.v.card(card);
  w.v.card({ ...card, approvalId: "a2", label: "Run a command", action: "run-command", target: "ls" });
  eq("a newer card hushes the first and asks its own", w.log.slice(1), ["hush", `say Okay to run a command? It's on the card. ${HOW}`]);
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("approval voice: all checks passed");
