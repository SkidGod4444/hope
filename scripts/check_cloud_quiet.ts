// The cloud beside the pointer stays hidden while Hope only works (the user, 2026-12-17: "while
// working don't keep the chat bubble open, only show when Hope wants to respond"). The pill at the
// top shows that it's working. ui/src/cloudQuiet.ts.
// Usage: bun scripts/check_cloud_quiet.ts
import { cloudQuiet, LINGER_MS, readMs, type CloudState } from "../ui/src/cloudQuiet";

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (got !== want) {
    failed++;
    console.error(`FAIL ${what}: got ${got}, want ${want}`);
  }
};
const base: CloudState = {
  busy: false, asked: false, approval: false, listening: false, transcribing: false, typing: false,
  note: false, next: false, hover: false, speaking: false, writing: false,
  replyText: false, sinceWordsMs: null,
};
const at = (s: Partial<CloudState>) => cloudQuiet({ ...base, ...s });

// Working with nothing to say: hidden.
eq("asked, no words yet", at({ asked: true }), true);
eq("working, no words yet", at({ busy: true }), true);
// Words: shown while they come and a short moment after, then hidden while it keeps working.
eq("words arriving", at({ busy: true, replyText: true, writing: true }), false);
eq("words just finished", at({ busy: true, replyText: true, sinceWordsMs: 400 }), false);
eq("words done, no time yet", at({ busy: true, replyText: true, sinceWordsMs: null }), false);
eq("words read a while ago, still working (no step yet)", at({ busy: true, replyText: true, sinceWordsMs: LINGER_MS + 1 }), true);
eq("words read aloud", at({ busy: true, replyText: true, speaking: true, sinceWordsMs: LINGER_MS + 1 }), false);
eq("the answer, task done", at({ replyText: true, sinceWordsMs: LINGER_MS + 1 }), false);
eq("nothing working: not hidden by this rule", at({}), false);
// The answer at the end fades soon: 3 s for a few words, never more than 8 s.
eq("a short answer", readMs(10), 3000);
eq("a long answer", readMs(2000), 8000);
eq("in between", readMs(100), 4500);
// Things that need you, or answer you: always shown.
eq("a card waits", at({ busy: true, approval: true }), false);
eq("listening", at({ busy: true, listening: true }), false);
eq("writing down what you said", at({ busy: true, transcribing: true }), false);
eq("dictation typing", at({ busy: true, typing: true }), false);
eq("a note (didn't catch that)", at({ busy: true, note: true }), false);
eq("what you said next, held", at({ busy: true, next: true }), false);
eq("the pointer is on it", at({ busy: true, hover: true }), false);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("cloud quiet: all checks passed");
