// The crew (your agents on the screen's edge): who's there, in what order, and where the window goes.
// `bun scripts/check_crew.ts`
(globalThis as any).window = { hope: { platform: "darwin", onEvent() {}, call: async () => ({}) } };
const { crewOf, CREW_MAX } = await import("../ui/src/crew-list");
const { lookOf } = await import("../ui/src/mascot/mascot");
const { hopeSvg } = await import("../ui/src/mascot/hope");
const { furOf, JOBS } = await import("../ui/src/jobs");
const { placeCrew, slotAt, SIZE, REST, PAD, GAP, MORE, MAX, WIDE } = await import("../electron/crew-place.mjs");

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  if (!ok) failed++;
};

let made = 0;
const agent = (id: string, state = "idle", extra: Record<string, unknown> = {}) => ({
  id, title: id.toUpperCase(), agent: "claude", cwd: "~", createdAt: ++made, updatedAt: 0, preview: "said something private",
  state, overall: state, ...extra,
}) as any;
const day = (id: string, state = "idle", extra: Record<string, unknown> = {}) => agent(id, state, { job: "day", ...extra });
const who = (r: { shown: { key: string }[] }) => r.shown.map((m) => m.key);
const chats = (r: { shown: { key: string; chats: { id: string }[] }[] }, key: string) => r.shown.find((m) => m.key === key)?.chats.map((c) => c.id) ?? [];

// Who's there: Hope always, a helper while a chat of its job has something going on.
check("nobody yet: nobody", who(crewOf([], {}, {})), []);
const main = agent("main", "idle", { main: true });
check("the main agent is always there", who(crewOf([main, agent("a")], {}, {})), ["main"]);
check("idle chats bring no helper", who(crewOf([agent("a"), day("b")], {}, {})), []);
check("a work chat working: the Work helper", who(crewOf([main, agent("w", "working")], {}, {})), ["main", "work"]);
check("a day chat with news: the Your day helper", who(crewOf([main, day("d", "done")], {}, {})), ["main", "day"]);
check("a chat with no job said (an older core): work", who(crewOf([agent("x", "failed", { job: undefined })], {}, {})), ["work"]);
const full = crewOf([main, agent("w", "working"), day("n", "needs-you"), agent("d", "done"), day("f", "failed"), agent("idle")], {}, {});
check("three at most: Hope, Work, Your day, always in that order", who(full), ["main", "work", "day"]);
check("never more than fit", who(full).length <= CREW_MAX && CREW_MAX === MAX, true);
check("a helper lists its chats, the most pressing first", [chats(full, "work"), chats(full, "day")], [["w", "d"], ["n", "f"]]);
check("and shows the most pressing state among them", full.shown.map((m) => m.state), ["idle", "working", "needs-you"]);
check("the main agent is never counted under a helper", crewOf([agent("main", "working", { main: true, job: "day" }), day("x", "done")], {}, {}).shown.map((m) => [m.key, m.chats.length]), [["main", 1], ["day", 1]]);
check("the same state: the oldest chat first", chats(crewOf([agent("b", "working", { createdAt: 9 }), agent("a", "working", { createdAt: 2 })], {}, {}), "work"), ["a", "b"]);
check("a bot's chat is never listed on its own", chats(crewOf([agent("lead", "idle", { overall: "needs-you" }), agent("ops", "needs-you", { parent: "lead" })], {}, {}), "work"), ["lead"]);
check("its bot needs you: shown on it", crewOf([agent("lead", "idle", { overall: "needs-you" })], {}, {}).shown[0].state, "needs-you");
check("a scheduled run brings no helper", who(crewOf([day("run", "needs-you", { schedule: 3 })], {}, {})), []);
check("a turn starting here shows at once", who(crewOf([agent("x")], { x: true }, {})), ["work"]);
check("a card here shows at once", crewOf([day("x", "working")], { x: true }, { x: 1 }).shown[0].state, "needs-you");
check("moved to the other job: the other helper", who(crewOf([agent("x", "working", { job: "day", jobMoved: true })], {}, {})), ["day"]);
{
  const m = crewOf([agent("x", "done")], {}, {}).shown[0];
  check("only names and states: no words of its own", [Object.keys(m).sort(), Object.keys(m.chats[0]).sort(), JSON.stringify(m).includes("private")], [["chats", "key", "main", "state", "title"], ["id", "state", "title"], false]);
  check("a helper is named by its job", [m.title, crewOf([day("y", "done")], {}, {}).shown[0].title], [JOBS.work.label, JOBS.day.label]);
}

// Each character is one of the three Hopes (ui/src/mascot/hope.ts; scripts/check_hope.ts checks it whole).
const art = { blue: "blue.webp", red: "red.webp", cream: "cream.webp" };
check("its Hope is the same every time", hopeSvg(lookOf("abc"), "working", { size: 48, art, fur: "red" }), hopeSvg(lookOf("abc"), "working", { size: 48, art, fur: "red" }));
check("the main agent is blue Hope, whatever its job says", [furOf({ main: true, job: "day" }), furOf({ job: "day" }), furOf({ job: "work" }), furOf({})], ["blue", JOBS.day.fur, JOBS.work.fur, JOBS.work.fur]);
check("three Hopes, three furs", new Set(["blue", JOBS.day.fur, JOBS.work.fur]).size, 3);
check("the main agent is marked", hopeSvg(lookOf("abc"), "idle", { size: 48, main: true, art, fur: "blue" }).includes('data-main=""'), true);

// Where the window goes: on the work area's edge, only as big as the characters.
const wa = { x: 0, y: 25, width: 1440, height: 875 };
const one = placeCrew(wa, 1, false, "right");
check("one character: just its size", [one.width, one.height], [SIZE + 2 * PAD, SIZE + 2 * PAD]);
check("on the right edge", one.x + one.width, wa.x + wa.width - 4);
check("a little below the middle", one.y + one.height / 2 > wa.y + wa.height / 2, true);
const left = placeCrew(wa, 1, false, "left");
check("or on the left", left.x, wa.x + 4);
const three = placeCrew(wa, 3, true, "right");
check("three and a +N: taller by them", three.height, 2 * PAD + 3 * SIZE + 2 * GAP + GAP + MORE);
check("never more than MAX tall", placeCrew(wa, 20, false).height, placeCrew(wa, MAX, false).height);
const wide = placeCrew(wa, 2, false, "right", true);
check("a name beside one: wider, inward", [wide.width, wide.x + wide.width], [WIDE, one.x + one.width]);
check("same top when it widens (the characters don't move)", wide.y, placeCrew(wa, 2, false, "right").y);
const short = { x: 1440, y: 0, width: 800, height: 200 }; // a short second screen, right of the first
const s = placeCrew(short, 5, true, "right");
check("a short screen: from its top", s.y >= short.y && s.y + s.height <= short.y + short.height + 1 || s.y === short.y + 4, true);
check("a screen to the right: on its edge", s.x + s.width, short.x + short.width - 4);

// Linux (X11): which character the pointer is on, from the window's bounds (no events reach it there).
const b3 = placeCrew(wa, 3, true, "right");
const mid = (i: number) => ({ x: b3.x + b3.width - PAD - SIZE / 2, y: b3.y + PAD + i * (SIZE + GAP) + SIZE / 2 });
check("on each character", [0, 1, 2].map((i) => slotAt(b3, mid(i), 3, true, "right")), [0, 1, 2]);
check("between two: none", slotAt(b3, { x: mid(0).x, y: b3.y + PAD + SIZE + GAP / 2 }, 3, true, "right"), null);
check("on the +N", slotAt(b3, { x: mid(0).x, y: b3.y + PAD + 3 * SIZE + 2 * GAP + GAP + MORE / 2 }, 3, true, "right"), "more");
check("beside the column (where the name shows): none", slotAt(placeCrew(wa, 3, true, "right", true), { x: b3.x - 40, y: mid(1).y }, 3, true, "right"), null);
const wideB = placeCrew(wa, 3, true, "right", true);
check("widened: the same characters at the same places", [0, 1, 2].map((i) => slotAt(wideB, mid(i), 3, true, "right")), [0, 1, 2]);
const l3 = placeCrew(wa, 2, false, "left");
check("left edge", slotAt(l3, { x: l3.x + PAD + SIZE / 2, y: l3.y + PAD + SIZE / 2 }, 2, false, "left"), 0);
check("above the column: none", slotAt(b3, { x: mid(0).x, y: b3.y + 2 }, 3, true, "right"), null);
// The main agent resting (idle): REST big in its slot's outer bottom corner; the others as before.
const corner = { x: b3.x + b3.width - PAD - REST / 2, y: b3.y + PAD + SIZE - REST / 2 };
check("resting: on its small drawing", slotAt(b3, corner, 3, true, "right", true), 0);
check("resting: the rest of its slot is empty", slotAt(b3, { x: b3.x + b3.width - PAD - 40, y: b3.y + PAD + 6 }, 3, true, "right", true), null);
check("resting: the next one as before", slotAt(b3, mid(1), 3, true, "right", true), 1);
const lr = placeCrew(wa, 1, false, "left");
check("resting, left edge: its outer corner is the left one", slotAt(lr, { x: lr.x + PAD + REST / 2, y: lr.y + PAD + SIZE - REST / 2 }, 1, false, "left", true), 0);

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
