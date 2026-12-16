// The text cloud (ui/src/cloud.ts): Hope's words are typed out beside the pointer at a pace you can
// read, a whole word at a time at the end, and catch up once the answer has all arrived. They are
// read aloud only when that was turned on (the user, 2026-12-16: text first, voice off by default).
// Usage: bun scripts/check_cloud.ts
import { afterChange, chimeFor, speaksAloud, type, wholeWords, type Typed } from "../ui/src/cloud";

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.error(`FAIL ${what}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  }
};
const ok = (what: string, yes: boolean, got?: unknown) => {
  if (!yes) {
    failed++;
    console.error(`FAIL ${what}${got === undefined ? "" : `\n  got:  ${JSON.stringify(got)}`}`);
  }
};

// Read aloud only when it was turned on.
eq("never chosen: silent", speaksAloud({}), false);
eq("turned on", speaksAloud({ "voice.speak": "1" }), true);
eq("turned off", speaksAloud({ "voice.speak": "0" }), false);
eq("anything else: silent", speaksAloud({ "voice.speak": "yes" }), false);

// A silent Hope still makes a short sound when a card starts waiting, so a task isn't left stuck
// unseen (the user, 2026-12-16). Once per card; never when the card is read aloud instead.
eq("a card appears, silent: chime", chimeFor("", "a1", false), true);
eq("a card appears, read aloud: no chime (it's spoken)", chimeFor("", "a1", true), false);
eq("the same card again: no chime", chimeFor("a1", "a1", false), false);
eq("the next card: chime", chimeFor("a1", "a2", false), true);
eq("the card is answered: no chime", chimeFor("a1", "", false), false);
eq("no card: no chime", chimeFor("", "", false), false);

/** Types `text` a frame (16 ms) at a time for `ms`; every count shown on the way. */
function run(text: string, ms: number, done: boolean, from: Typed = { shown: 0, ms: 0 }) {
  let at = from;
  const seen = [at.shown];
  for (let t = 0; t < ms; t += 16) {
    at = type(text, at, 16, done);
    seen.push(at.shown);
  }
  return { at, seen };
}
/** How long (ms, in frames) until all of a finished `text` is shown. */
function timeToType(text: string) {
  let at: Typed = { shown: 0, ms: 0 };
  let t = 0;
  while (at.shown < text.length && t < 600_000) {
    at = type(text, at, 16, true);
    t += 16;
  }
  return t;
}

const LINE = "Sure, the meeting moved to three. I told Priya and booked the small room for you.";
{
  // Letter by letter: a frame never adds more than a couple of letters of a short line.
  const { seen, at } = run(LINE, 20_000, true);
  const jumps = seen.slice(1).map((n, i) => n - seen[i]);
  ok("a short line is typed a letter or two at a time", Math.max(...jumps) <= 2, Math.max(...jumps));
  ok("it never goes backwards", jumps.every((j) => j >= 0));
  eq("all of it is shown in the end", at.shown, LINE.length);
  const t = timeToType(LINE);
  ok("at a pace you can read (a line takes 1–4 s)", t >= 1000 && t <= 4000, t);
  eq("no time is saved up once it's all typed", at.ms, 0);
}
{
  // A sentence's end is a short breath: the same letters take longer with a full stop between them.
  const flat = timeToType("one two three four five six seven");
  const stops = timeToType("one two. three four. five six. seven");
  ok("a full stop pauses", stops - flat >= 300, { flat, stops });
}
{
  // While the answer still arrives, a half-arrived last word waits (the end is never mid-word).
  const part = "It looks like the down";
  eq("words that have all arrived", wholeWords(part), "It looks like the ".length);
  eq("a sentence's end is a whole word", wholeWords("On it."), "On it.".length);
  eq("so is a line's end", wholeWords("Done\n"), 5);
  eq("one half-arrived word: nothing yet", wholeWords("Unbel"), 0);
  const { at } = run(part, 20_000, false);
  eq("typing stops before the half word", part.slice(0, at.shown), "It looks like the ");
  eq("and saves no time while it waits", at.ms, 0);
  const more = "It looks like the download finished.";
  const next = type(more, at, 16, false);
  ok("the rest goes on from there, a letter at a time", next.shown - at.shown <= 2, next.shown - at.shown);
  eq("the answer has ended: its last word is typed too", run(part, 20_000, true).at.shown, part.length);
  // What's shown is never taken back, even if the end now looks like a half word.
  eq("shown stays shown", type("On it.x", { shown: 6, ms: 0 }, 16, false).shown, 6);
}
{
  // A long answer that has all arrived doesn't take a minute: it catches up, then slows to the end.
  const long = "All of the files are in place now. ".repeat(60); // 2100 characters
  const t = timeToType(long);
  ok("a long finished answer is all there within 6 s", t <= 6000, t);
  ok("but isn't thrown on screen at once", t >= 1500, t);
  // Still arriving and far behind: it keeps within a few seconds of the newest words.
  const { at } = run(long, 4000, false);
  ok("far behind while it arrives: it hurries", long.length - at.shown < 700, long.length - at.shown);
}
{
  // An emoji is two code units: never half of one.
  const text = "Done 🎉🎉🎉 ok";
  const { seen } = run(text, 5000, true);
  const halves = seen.filter((n) => n > 0 && n < text.length && /[\ud800-\udbff]/.test(text[n - 1]));
  eq("an emoji is never cut in half", halves, []);
}
{
  eq("more of the same answer: typing goes on", afterChange("Hello th", "Hello there", 5), 5);
  eq("another text altogether: shown as it is", afterChange("Hello there", "Sorry, that failed.", 5), "Sorry, that failed.".length);
  eq("a shorter one too", afterChange("Hello there", "Hel", 8), 3);
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("cloud: all checks passed");
