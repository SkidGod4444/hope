// Hope's notes beside things on the screen (electron/notes.mjs, ui/src/Notes.tsx), all in one hidden
// window that stands for a 1000 x 640 screen. The test agent looks at a stand-in picture of that
// screen (HOPE_SCREEN_STUB), then puts a note beside each of three emails in a list, one beside a
// button (pinned) and one beside a point: through the core and the app, placed by
// electron/notes-place.mjs. Then it looks again (the notes must be out of that picture).
//
// Stand-ins for the things are drawn under the notes, so the picture shows each note beside its own.
// Measures: every note on the stage, none on another, none on any of the things.
// (notes-large.js and notes-dark.js run this same scene after changing the look.)
(async () => {
  const call = window.hope.call;
  const scene = window.__notesScene ?? {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const K = 1000 / 512; // the stand-in picture is 512 px wide, the stage 1000 points
  const t = await call("threads.create", { agent: "echo", cwd: "~" });
  const res = { steps: [] };
  const ended = () =>
    new Promise((resolve) => {
      const timer = setTimeout(() => (off(), resolve("timeout")), 20000);
      const off = window.hope.onEvent((m) => {
        if (m.event === "turn.ended" && m.threadId === t.id) {
          clearTimeout(timer);
          off();
          resolve(m.status);
        }
      });
    });
  const say = async (text) => {
    const done = ended();
    await call("threads.send", { id: t.id, text });
    const status = await done;
    const tool = (await call("threads.get", { id: t.id })).messages.filter((m) => m.role === "tool").at(-1);
    const step = { text: text.slice(0, 60), status, tool: tool?.meta?.tool, result: tool?.meta?.status, output: String(tool?.meta?.output ?? "").slice(0, 200) };
    res.steps.push(step);
    return step;
  };
  // The things, in the stage's points: three emails in a list, a button, a spot on a chart.
  const rows = [0, 1, 2].map((i) => ({ x: 40, y: 96 + i * 62, width: 420, height: 58 }));
  const button = { x: 838, y: 560, width: 96, height: 34 };
  const spot = { x: 642, y: 480, width: 0, height: 0 };
  const things = [...rows, button, spot];
  const px = (v) => (v / K).toFixed(3);
  const at = (b) => `${px(b.x + b.width / 2)} ${px(b.y + b.height / 2)}${b.width ? ` ${px(b.width)} ${px(b.height)}` : ""}`;
  const words = [
    "Priya needs the Q3 numbers by Friday. Reply today.",
    "Invoice #2041 is paid. Nothing to do.",
    "Rahul moved the launch review to Tuesday, 3 pm.",
    "Send goes to all 42 people on the list.",
    "The dip here is the outage on 9 December.",
  ];
  for (const text of scene.before ?? []) await say(text);
  await say("look");
  for (let i = 0; i < things.length; i++) await say(`sticky ${at(things[i])} ${things[i] === button ? "pin " : ""}${words[i]}`);
  for (const text of scene.after ?? []) await say(text);
  await say("look");
  await sleep(300);

  // Stand-ins for the things, under the notes: a mail list, a chart with a dip, a Send button.
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const c = dark ? { bg: "#111113", pane: "#1b1b1f", line: "#2c2c31", ink: "#d8d8dc", dim: "#77777f", blue: "#3b6fe0" } : { bg: "#e7e8ec", pane: "#ffffff", line: "#e2e2e6", ink: "#2a2a2e", dim: "#9a9aa2", blue: "#2d6cdf" };
  document.body.style.background = c.bg;
  const under = document.createElement("div");
  // Another app's window in real use, not Hope's: the audit judges the notes, not this.
  under.setAttribute("aria-hidden", "true");
  under.style.cssText = "position:fixed;inset:0;z-index:0;font:500 12px/16px Geist,system-ui,sans-serif;";
  const box = (b, css, html = "") => {
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;box-sizing:border-box;left:${b.x}px;top:${b.y}px;width:${b.width}px;height:${b.height}px;${css}`;
    el.innerHTML = html;
    under.appendChild(el);
    return el;
  };
  box({ x: 24, y: 40, width: 452, height: 300 }, `background:${c.pane};border:1px solid ${c.line};border-radius:12px;`, `<div style="padding:14px 16px;color:${c.ink};font-weight:600;font-size:13px">Inbox</div>`);
  const mail = [["Priya Nair", "Q3 numbers for the board deck"], ["Accounts", "Invoice #2041: payment received"], ["Rahul Mehta", "Launch review moved"]];
  rows.forEach((r, i) =>
    box(r, `border-top:1px solid ${c.line};padding:10px 14px;`, `<div style="color:${c.ink};font-weight:600">${mail[i][0]}</div><div style="color:${c.dim};margin-top:3px">${mail[i][1]}</div>`),
  );
  box({ x: 380, y: 380, width: 300, height: 170 }, `background:${c.pane};border:1px solid ${c.line};border-radius:12px;`,
    `<svg width="300" height="170" viewBox="0 0 300 170"><polyline fill="none" stroke="${c.blue}" stroke-width="2" points="16,60 70,52 130,58 196,50 262,100 284,64"/><circle cx="262" cy="100" r="4" fill="${c.blue}"/></svg>`);
  box(button, `background:${c.blue};color:#fff;border-radius:8px;display:grid;place-items:center;font-weight:600;font-size:13px`, "Send");
  document.body.insertBefore(under, document.body.firstChild);
  document.getElementById("root").style.cssText = "position:relative;z-index:1";

  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { id: el.dataset.note, side: el.dataset.side ?? null, x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), shown: getComputedStyle(el).visibility !== "hidden" };
  };
  const notes = [...document.querySelectorAll(".dm-note")].map(rect);
  const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const first = document.querySelector(".dm-note");
  const text = first?.querySelector(".dm-note-text");
  return {
    ...res,
    things,
    notes,
    stage: { width: innerWidth, height: innerHeight },
    onStage: notes.every((n) => n.shown && n.x >= 8 && n.y >= 8 && n.x + n.width <= innerWidth - 8 && n.y + n.height <= innerHeight - 8),
    onEachOther: notes.filter((a, i) => notes.some((b, j) => j > i && hits(a, b))).length,
    onThings: notes.filter((n) => [...rows, button].some((b) => hits(n, b)) || (n.x < spot.x && spot.x < n.x + n.width && n.y < spot.y && spot.y < n.y + n.height)).length,
    tails: document.querySelectorAll(".dm-note-tail").length,
    closes: [...document.querySelectorAll(".dm-note-close")].map((b) => b.getAttribute("aria-label")),
    faces: document.querySelectorAll(".dm-note-face svg").length,
    font: text ? getComputedStyle(text).fontSize : null,
    paper: first ? getComputedStyle(first).backgroundColor : null,
    ink: first ? getComputedStyle(first).color : null,
  };
})();
