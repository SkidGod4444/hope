// Hope at the top of the screen (the pill): when it shows, what it says, what it counts, when Stop is
// there, and where its window goes. `bun scripts/check_pill.ts`
(globalThis as any).window = { hope: { platform: "darwin", onEvent() {}, call: async () => ({}) } };
const { pillOf, stepOf, pillOn, DONE_MS, STOPPED_MS } = await import("../ui/src/pill-state");
const { placePill, pillAt, WIDTH, HEIGHT, TOP, PILL_H, PILL_TOP } = await import("../electron/pill-place.mjs");
const { escPress, escArmed, createEscStop, ESC_MS, RESUME_TEXT, resumeTurn } = await import("../electron/esc-stop.mjs");

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  if (!ok) failed++;
};

let made = 0;
const NOW = 1_000_000;
const agent = (id: string, state = "idle", extra: Record<string, unknown> = {}) => ({
  id, title: id.toUpperCase(), agent: "claude", cwd: "~", createdAt: ++made, updatedAt: 0, preview: "said something private",
  state, overall: state, ...extra,
}) as any;
const main = (state = "idle", extra: Record<string, unknown> = {}) => agent("main", state, { main: true, ...extra });
/** A helper chat whose turn ended `ago` ms before NOW. */
const ended = (id: string, state: string, ago: number, extra: Record<string, unknown> = {}) => agent(id, state, { finishedAt: NOW - ago, ...extra });
const pill = (threads: any[], o: { busy?: any; waiting?: any; voice?: string; now?: number; step?: string | null; countdowns?: any; stopped?: any } = {}) =>
  pillOf(threads, o.busy ?? {}, o.waiting ?? {}, o.voice ?? "idle", o.now ?? NOW, o.step, { countdowns: o.countdowns, stopped: o.stopped });
const brief = (p: any) => [p.visible, p.text, p.needYou, p.done, p.canStop];

// Hidden when nothing is happening.
check("nobody yet: hidden", brief(pill([])), [false, "", 0, 0, false]);
check("idle: hidden", brief(pill([main(), agent("a")])), [false, "", 0, 0, false]);
check("idle: nothing to wait for", pill([main()]).until, null);
check("the voice only ready, or in error: hidden", [pill([main()], { voice: "ready" }).visible, pill([main()], { voice: "error" }).visible, pill([main()], { voice: "downloading" }).visible], [false, false, false]);

// Listening.
const listening = pill([main()], { voice: "listening" });
check("listening: shown, says so, Stop there", brief(listening), [true, "Listening…", 0, 0, true]);
check("listening: Stop is there for the listening", [listening.stop, listening.face], ["voice", "working"]);
const heard = pill([main()], { voice: "transcribing" });
check("let go (what was said is written down): Working…, Stop still there", [heard.visible, heard.text, heard.stop], [true, "Working…", "voice"]);
check("listening with no main agent yet: still shown", brief(pill([], { voice: "listening" })), [true, "Listening…", 0, 0, true]);

// The main agent at work.
const working = pill([main("working")]);
check("main working: shown, Stop there", brief(working), [true, "Working…", 0, 0, true]);
check("main working: Stop is there for its turn", [working.stop, working.mainId, working.face], ["turn", "main", "working"]);
check("main working: the step it's on", pill([main("working")], { step: "Clicking the address bar" }).text, "Clicking the address bar");
check("a long step is cut short", pill([main("working")], { step: "Dragging " + "the very long thing ".repeat(8) }).text.length <= 44, true);
check("a turn starting here shows at once", brief(pill([main()], { busy: { main: true } })), [true, "Working…", 0, 0, true]);
check("a step is only said while it works", pill([main()], { step: "Clicked the address bar" }).visible, false);

// The main agent waiting on a card: said here, answered on the card.
const asking = pill([main("needs-you")]);
check("main waiting on a card: Needs your OK", [asking.visible, asking.text, asking.face, asking.needYou], [true, "Needs your OK", "needs-you", 0]);
check("a card here shows at once", pill([main("working")], { busy: { main: true }, waiting: { main: 1 } }).text, "Needs your OK");
check("waiting on a card: Stop is still there (it stops the turn; the card is refused with it)", [asking.canStop, asking.stop], [true, "turn"]);
check("the pill can't answer a card: it has no way to", Object.keys(asking).some((k) => /allow|approve|respond|answer/i.test(k)), false);
check("listening while a card waits (a spoken yes or no): Listening…", pill([main("needs-you")], { voice: "listening" }).text, "Listening…");

// Other agents: counted, never named.
const one = pill([main(), agent("a", "needs-you")]);
check("a helper waiting: shown, 1 needs you, no Stop", [one.visible, one.text, one.needYou, one.canStop, one.stop], [true, "", 1, false, null]);
check("a helper waiting: stays until answered", [one.until, pill([main(), agent("a", "needs-you")], { now: NOW + 10 * DONE_MS }).needYou], [null, 1]);
check("two waiting, either job", pill([main(), agent("a", "needs-you"), agent("b", "needs-you", { job: "day" })]).needYou, 2);
check("a helper only working: hidden (nothing for you)", brief(pill([main(), agent("a", "working")])), [false, "", 0, 0, false]);
check("a helper's card here shows at once", pill([main(), agent("a", "working")], { waiting: { a: 1 } }).needYou, 1);
check("a bot's chat is counted on its own chat only", pill([main(), agent("lead", "idle", { overall: "needs-you" }), agent("ops", "needs-you", { parent: "lead" })]).needYou, 1);
check("a scheduled run is never counted", pill([main(), agent("run", "needs-you", { schedule: 3 })]).visible, false);

// Done: for a while, then gone (the main window still shows it).
const fresh = pill([main(), ended("a", "done", 1_000)]);
check("a helper just done: shown, 1 done", [fresh.visible, fresh.done, fresh.canStop], [true, 1, false]);
check("and it says when it goes", fresh.until, NOW - 1_000 + DONE_MS);
check("just before the window ends: still there", pill([main(), ended("a", "done", DONE_MS - 1)]).done, 1);
check("after the window: hidden", brief(pill([main(), ended("a", "done", DONE_MS)])), [false, "", 0, 0, false]);
check("the window is 20 s", DONE_MS, 20_000);
check("yesterday's unseen done never shows at launch", pill([main(), ended("a", "done", 86_400_000)]).visible, false);
check("done with no time said (an older core): not shown", pill([main(), agent("a", "done")]).visible, false);
check("the soonest to go is the one waited for", pill([main(), ended("a", "done", 5_000), ended("b", "done", 15_000)]).until, NOW - 15_000 + DONE_MS);
check("two done, one past the window: 1 done", pill([main(), ended("a", "done", 5_000), ended("b", "done", 25_000)]).done, 1);
const broke = pill([main(), ended("a", "failed", 1_000)]);
check("a helper that didn't finish: said for the same while", [broke.visible, broke.failed, broke.done, broke.until], [true, 1, 0, NOW - 1_000 + DONE_MS]);
check("and gone after", pill([main(), ended("a", "failed", DONE_MS + 1)]).visible, false);
check("the main agent's own done isn't the pill's (its answer is by the pointer)", pill([main("done", { finishedAt: NOW - 1_000 })]).visible, false);
check("nor its failure", pill([main("failed", { finishedAt: NOW - 1_000 })]).visible, false);

// Mixed.
const mixed = pill([main("working"), agent("a", "needs-you"), agent("b", "needs-you", { job: "day" }), ended("c", "done", 2_000), agent("d", "working")], { step: "Looking at your screen" });
check("main working, two waiting, one done", [...brief(mixed), mixed.stop], [true, "Looking at your screen", 2, 1, true, "turn"]);
check("main working and a helper waiting: the working words, 1 needs you, Stop", brief(pill([main("working"), agent("a", "needs-you")])), [true, "Working…", 1, 0, true]);
check("needs you outlasts a done beside it", brief(pill([main(), agent("a", "needs-you"), ended("b", "done", DONE_MS + 5)])), [true, "", 1, 0, false]);
check("listening over everything", pill([main("working"), agent("a", "needs-you")], { voice: "listening" }).text, "Listening…");
check("listening while main works: Stop is there either way", pill([main("working")], { voice: "listening" }).stop, "voice");

// What a click opens: the one chat it's about, or the list of agents.
check("only Hope at work: his chat", pill([main("working")]).open, "main");
check("one helper waiting: that chat", pill([main(), agent("a", "needs-you")]).open, "a");
check("Hope at work, one helper waiting: that chat (it needs you)", pill([main("working"), agent("a", "needs-you")]).open, "a");
check("several: the list", pill([main(), agent("a", "needs-you"), agent("b", "needs-you")]).open, null);
check("one done: that chat", pill([main(), ended("a", "done", 1_000)]).open, "a");
check("one waiting and one done: the list", pill([main(), agent("a", "needs-you"), ended("b", "done", 1_000)]).open, null);
check("only listening: the list", pill([main()], { voice: "listening" }).open, null);

// Only states and counts: nothing anyone said, no chat's name.
{
  const p = pill([main("working"), agent("secret-name", "needs-you"), ended("c", "done", 1)], { step: "Typing into the password field" });
  check("no words of a chat's own, no names", [JSON.stringify(p).includes("private"), JSON.stringify(p).includes("SECRET")], [false, false]);
  check("what a screen reader hears", p.said, "Hope: Typing into the password field. 1 needs you. 1 done.");
  check("…with two", pill([main(), agent("a", "needs-you"), agent("b", "needs-you"), ended("c", "failed", 1)]).said, "Hope: 2 need you. 1 didn't finish.");
}

// The step the main agent is on: the last one since its last words (ui/src/steps.ts words it).
const msg = (role: string, status = "done", tool = "click") => ({ id: String(++made), threadId: "main", role, text: "typed words", meta: { tool, status, args: { what: "the address bar" } }, createdAt: 0 }) as any;
check("no messages: no step", stepOf(undefined, "darwin"), null);
check("a step running", stepOf([msg("user"), msg("tool", "running")], "darwin"), "Clicking the address bar");
check("the newest step", stepOf([msg("user"), msg("tool", "done"), msg("tool", "running", "look_at_screen")], "darwin"), "Looking at your screen");
check("words since: no step (it's talking)", stepOf([msg("user"), msg("tool", "done"), msg("assistant")], "darwin"), null);
check("a new question: the last turn's step is gone", stepOf([msg("user"), msg("tool", "done"), msg("user")], "darwin"), null);
check("a card in between doesn't hide the step", stepOf([msg("user"), msg("tool", "running"), msg("approval", "pending")], "darwin"), "Clicking the address bar");

// A step that can't be undone (sending, posting, deleting) counts down here before it runs (the
// user's choice, 2026-12-17): what it is, the seconds left ticking down, Esc to stop. Never what's
// sent or to whom: the core sends generic words only.
{
  const cd = (threadId: string, at: number, label = "Sending email", ms = 3000) => ({ [threadId]: { id: "c1", threadId, label, ms, at } });
  const p = pill([main("working")], { busy: { main: true }, countdowns: cd("main", NOW), step: "Clicking the address bar" });
  check("countdown: what it is, 3 seconds, Esc to stop", p.text, "Sending email in 3… Esc to stop");
  check("countdown: shown, Stop there (it stops the turn)", [p.visible, p.canStop, p.stop, p.open], [true, true, "turn", "main"]);
  check("countdown: it says when the number next changes", p.until, NOW + 1000);
  check("ticks: 2", pill([main("working")], { countdowns: cd("main", NOW), now: NOW + 1000 }).text, "Sending email in 2… Esc to stop");
  check("ticks: 1, then stays at 1 until it runs", [pill([main("working")], { countdowns: cd("main", NOW), now: NOW + 2500 }).text, pill([main("working")], { countdowns: cd("main", NOW), now: NOW + 3200 }).text], ["Sending email in 1… Esc to stop", "Sending email in 1… Esc to stop"]);
  check("…and its next change is a second after the last", pill([main("working")], { countdowns: cd("main", NOW), now: NOW + 1500 }).until, NOW + 2000);
  check("never cut short as a step is", pill([main("working")], { countdowns: cd("main", NOW, "Changing your calendar") }).text, "Changing your calendar in 3… Esc to stop");
  check("over listening and over a card", [pill([main("working")], { voice: "listening", countdowns: cd("main", NOW) }).text, pill([main("needs-you")], { countdowns: cd("main", NOW) }).text], ["Sending email in 3… Esc to stop", "Sending email in 3… Esc to stop"]);
  const helper = pill([main(), agent("a", "working")], { countdowns: cd("a", NOW, "Posting in Slack") });
  check("a helper's countdown shows too, and opens that chat", [helper.visible, helper.text, helper.open, helper.canStop], [true, "Posting in Slack in 3… Esc to stop", "a", true]);
  check("countdown: no words of a chat's own, still no way to answer a card", [JSON.stringify(p).includes("private"), Object.keys(p).some((k) => /allow|approve|respond|answer/i.test(k))], [false, false]);
  check("what a screen reader hears", p.said, "Hope: Sending email in 3… Esc to stop.");
}

// Stopped by Esc twice or Stop: "Stopped · Undo" for 5 s; Undo has the chat carry on.
{
  const stopped = { threadId: "main", at: NOW - 1_000 };
  const s = pill([main()], { stopped });
  check("stopped: shown, says so, Undo, no Stop", [s.visible, s.text, s.undo, s.resume, s.canStop], [true, "Stopped", true, "main", false]);
  check("stopped: for 5 s", [STOPPED_MS, s.until], [5_000, NOW - 1_000 + 5_000]);
  check("just inside 5 s: still there", pill([main()], { stopped, now: NOW + 3_999 }).undo, true);
  check("after 5 s: gone", brief(pill([main()], { stopped, now: NOW + 4_000 })), [false, "", 0, 0, false]);
  check("working again (a new turn): no Undo", [pill([main("working")], { stopped }).undo, pill([main()], { busy: { main: true }, stopped }).undo], [false, false]);
  check("a helper stopped (from its chat): nothing here", pill([main(), agent("a")], { stopped: { threadId: "a", at: NOW - 1_000 } }).visible, false);
  check("what a screen reader hears", s.said, "Hope: Stopped.");
  check("Undo can't answer a card either", Object.keys(s).some((k) => /allow|approve|respond|answer/i.test(k)), false);
  // Undo: the chat is told to carry on, as a message of the user's (the turn isn't sent again: a step
  // that already ran, a sent email, would run twice).
  const calls: any[] = [];
  await resumeTurn((m: string, p: any) => (calls.push([m, p]), Promise.resolve({})), "main");
  check("Undo: one message to that chat, to carry on", calls, [["threads.send", { id: "main", text: RESUME_TEXT }]]);
  check("…in plain words, which aren't a yes or a no", RESUME_TEXT, "Continue where you left off.");
}

// Settings: on unless switched off; the old edge choices count as on.
check("the setting: unset, right, left are on; off is off", [pillOn(undefined), pillOn(null), pillOn("right"), pillOn("left"), pillOn("on"), pillOn("off")], [true, true, true, true, true, false]);

// Where the window goes: top centre of the work area, just under the menu bar.
const wa = { x: 0, y: 25, width: 1440, height: 875 };
const b = placePill(wa);
check("the window's size", [b.width, b.height], [WIDTH, HEIGHT]);
check("centred", b.x + b.width / 2, wa.x + wa.width / 2);
check("just under the menu bar", [b.y, TOP >= 0 && TOP <= 12], [wa.y + TOP, true]);
check("the pill itself starts a few px under the menu bar", b.y + PILL_TOP - wa.y <= 12, true);
const second = { x: 1440, y: -200, width: 1920, height: 1080 }; // a screen to the right, higher up
const s = placePill(second);
check("a second screen: its own top centre", [s.x + s.width / 2, s.y], [second.x + second.width / 2, second.y + TOP]);
const odd = placePill({ x: 0, y: 25, width: 1441, height: 800 });
check("whole pixels", [Number.isInteger(odd.x), Number.isInteger(odd.y)], [true, true]);
const narrow = { x: 100, y: 0, width: 300, height: 400 };
const n = placePill(narrow);
check("a screen narrower than the window: never past its sides", [n.x, n.width], [narrow.x, narrow.width]);

// On Apple's glass the window is the pill: the glass fills a window, so it is as wide as the pill is
// drawn, 40 px tall, where the pill was in the wider window.
const f = placePill(wa, 236);
check("on glass: the window is the pill", [f.width, f.height, f.y, f.x + f.width / 2], [236, PILL_H, wa.y + TOP + PILL_TOP, wa.x + wa.width / 2]);
check("on glass: the same place as the pill in the wider window", f.y, b.y + PILL_TOP);
check("on glass, an odd width: whole pixels", Number.isInteger(placePill(wa, 235).x), true);
check("on glass: never narrower than a circle, never past the screen", [placePill(wa, 3).width, placePill(narrow, 900).width], [PILL_H, narrow.width]);

// Bluish glass (ui/src/pill.css, the --pill-* numbers): a wash in Hope's blues over glass you can
// see through. The words keep WCAG AA (4.5:1) over the worst that can be behind glass: plain white in
// the dark theme, plain black in the light one (a blur only averages what's behind). Apple's glass
// is counted as perfectly clear.
{
  const { contrast, over } = await import("../electron/glass-look.mjs");
  // (The numbers are the wash's, ui/src/wash.css: the cloud and the notes share them; check_wash.ts.)
  const css = (await import("node:fs")).readFileSync(new URL("../ui/src/wash.css", import.meta.url), "utf8");
  const block = (name: string) => css.split(`/* wash:${name} */`)[1]?.split("/* wash:end */")[0] ?? "";
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const read = (name: string) => {
    const b = block(name);
    const v = (k: string) => b.match(new RegExp(`--wash${k === "wash" ? "" : `-${k}`}:\\s*([^;]+);`))?.[1].trim() ?? "";
    return { wash: hex(v("wash")), ink: hex(v("ink")), frost: Number(v("frost")), quiet: Number(v("quiet")) };
  };
  const hue = ([r, g, bl]: number[]) => bl > r + 20 && bl > g;
  for (const [theme, back, other] of [["light", [0, 0, 0], [255, 255, 255]], ["dark", [255, 255, 255], [0, 0, 0]]] as const) {
    const p = read(theme);
    const worst = over(p.wash, p.frost, [...back]);
    const easy = over(p.wash, p.frost, [...other]);
    check(`${theme}: the wash is a blue`, hue(p.wash), true);
    check(`${theme}: you can see through it (a quarter or more of what's behind)`, 1 - p.frost >= 0.25 && p.frost < 1, true);
    check(`${theme}: still blue over the worst behind it`, hue(worst), true);
    check(`${theme}: the words keep 4.5:1 over the worst behind`, contrast(p.ink, worst) >= 4.5, true);
    check(`${theme}: and over the other kind of wallpaper`, contrast(p.ink, easy) >= 4.5, true);
    check(`${theme}: the quieter counts ("1 done") keep 4.5:1 too`, Math.min(contrast(over(p.ink, p.quiet, worst), worst), contrast(over(p.ink, p.quiet, easy), easy)) >= 4.5, true);
    check(`${theme}: Stop (the words' colour, solid) stands out from the pill`, Math.min(contrast(p.ink, worst), contrast(p.ink, easy)) >= 3, true);
    check(`${theme}: Stop's square reads on it`, contrast(p.wash, p.ink) >= 4.5, true);
  }
}

// Linux (X11): whether the pointer is on the pill, from the window's bounds and the pill's width
// (no pointer events reach a click-through window there).
const mid = { x: b.x + b.width / 2, y: b.y + PILL_TOP + PILL_H / 2 };
check("on the pill's middle", pillAt(b, mid, 200), true);
check("inside its ends", [pillAt(b, { x: mid.x - 99, y: mid.y }, 200), pillAt(b, { x: mid.x + 99, y: mid.y }, 200)], [true, true]);
check("beside it (the window is wider than the pill)", [pillAt(b, { x: mid.x - 101, y: mid.y }, 200), pillAt(b, { x: mid.x + 101, y: mid.y }, 200)], [false, false]);
check("above and below it", [pillAt(b, { x: mid.x, y: b.y + PILL_TOP - 1 }, 200), pillAt(b, { x: mid.x, y: b.y + PILL_TOP + PILL_H + 1 }, 200)], [false, false]);
check("no pill drawn: nowhere", pillAt(b, mid, 0), false);

// Esc twice within a second stops Hope (electron/esc-stop.mjs). One Esc is never enough, and Hope
// never takes the key from the app in front: it only notices it being pressed.
{
  /** Presses at these times: at which ones Hope stops. */
  const stops = (...at: number[]) => {
    let last: number | null = null;
    const out: number[] = [];
    for (const t of at) {
      const r = escPress(last, t);
      last = r.last;
      if (r.stop) out.push(t);
    }
    return out;
  };
  check("the window is one second", ESC_MS, 1000);
  check("one Esc: nothing", stops(5_000), []);
  check("twice, quickly: stops on the second", stops(5_000, 5_300), [5_300]);
  check("twice, just inside a second", stops(5_000, 5_999), [5_999]);
  check("twice, a second apart or more: nothing", [stops(5_000, 6_000), stops(5_000, 9_000)], [[], []]);
  check("too slow, then quick: the late one counts as a first", stops(5_000, 7_000, 7_400), [7_400]);
  check("three quick: one stop, the third starts over", stops(5_000, 5_200, 5_400), [5_200]);
  check("four quick: two stops", stops(5_000, 5_200, 5_400, 5_600), [5_200, 5_600]);
  check("the first press is remembered, a stop forgets it", [escPress(null, 5_000), escPress(5_000, 5_500)], [{ stop: false, last: 5_000 }, { stop: true, last: null }]);
  check("a clock that went back: a first press again", escPress(5_000, 4_000), { stop: false, last: 4_000 });
  check("the very first press, whatever the clock says: a first press", escPress(null, 400), { stop: false, last: 400 });
  // Looked for only while there is something to stop.
  check("idle: Esc isn't looked for", escArmed({ working: false, voice: "idle", speaking: false }), false);
  check("the voice ready or in error: not looked for", [escArmed({ working: false, voice: "ready", speaking: false }), escArmed({ working: false, voice: "error", speaking: false })], [false, false]);
  check("working, listening, writing down what was said, reading aloud: looked for", [
    escArmed({ working: true, voice: "idle", speaking: false }),
    escArmed({ working: false, voice: "listening", speaking: false }),
    escArmed({ working: false, voice: "transcribing", speaking: false }),
    escArmed({ working: false, voice: "idle", speaking: true }),
  ], [true, true, true, true]);
  // The two together, as the app runs them: the core is asked to look only while there's something
  // to stop, and told to stop looking after; two presses in a second stop Hope once.
  const asked: boolean[] = [];
  let stopped = 0;
  let clock = 10_000;
  const esc = createEscStop({ arm: (on: boolean) => asked.push(on), stop: () => stopped++, now: () => clock });
  const idle = { working: false, voice: "idle", speaking: false };
  esc.update(idle);
  check("idle from the start: never asked to look", asked, []);
  esc.pressed();
  clock += 200;
  esc.pressed();
  check("Esc twice while idle (a stray word from the core): nothing stops", stopped, 0);
  esc.update({ ...idle, working: true });
  esc.update({ ...idle, working: true, voice: "listening" });
  check("working: asked to look, once", asked, [true]);
  esc.pressed();
  check("one Esc: nothing stops", stopped, 0);
  clock += 400;
  esc.pressed();
  check("a second within a second: Hope stops", stopped, 1);
  esc.update(idle);
  check("nothing left to stop: told to stop looking", asked, [true, false]);
  esc.update({ ...idle, working: true });
  esc.pressed();
  esc.update(idle);
  esc.update({ ...idle, voice: "listening" });
  clock += 300;
  esc.pressed();
  check("an Esc from the last thing Hope did doesn't count toward stopping the next", stopped, 1);
  clock += 300;
  esc.pressed();
  check("…two during this one do", stopped, 2);
}

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
