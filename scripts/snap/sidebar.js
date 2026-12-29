// The sidebar as the user picked it (2026-12-26, "Crew cards", with the logo at the left edge): ten
// made-up chats, measured for snapshots.mjs. Also with one chat, scrolled to its end, searched, and
// ten minutes later. The clock starts at noon UTC on 26 December 2026, so every run draws the same times.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !dm.get().ready; i++) await sleep(100);
  const real = Date.now.bind(Date);
  let shift = Date.UTC(2026, 11, 26, 12) - real();
  Date.now = () => real() + shift;
  const call = window.hope.call;
  await call("bots.save", { name: "Researcher", role: "Finds sources and quotes them", engine: "echo" });
  await call("bots.save", { name: "Writer", role: "Turns notes into a short post", engine: "echo" });
  let list = [];
  for (let i = 0; i < 50 && list.length < 2; i++) {
    list = (await call("bots.list"))?.bots ?? [];
    await sleep(100);
  }
  const bot = (name) => list.find((b) => b.name === name)?.id ?? "echo";
  await sleep(300);
  const M = 60e3, H = 3600e3, now = Date.now();
  const t = (n, title, state, ago, preview, extra = {}) => ({ id: `s${n}`, title, agent: "echo", cwd: "~", createdAt: now - ago - H, updatedAt: now - ago - 5e3, preview, state, overall: state, ...extra });
  const main = t(1, "Main", "idle", M, "Your 3 pm call moved to 4. I told the team.", { main: true, overall: "needs-you" });
  const threads = [
    main,
    t(2, "Plan the Goa trip in January", "needs-you", 4 * M, "Book the 6:40 flight?", { job: "day" }),
    t(3, "Clean up Downloads and sort by type", "working", 9 * M, "Moving 214 files", { job: "work" }),
    t(4, "Weekly report", "done", 2 * H, "Saved to Reports/week-51.md", { job: "work", finishedAt: now - 2 * H }),
    t(5, "Check flight prices", "idle", 5 * H, "Cheapest is ₹6,412", { parent: "s1", agent: bot("Researcher"), job: "work" }),
    t(6, "Read the lease", "needs-you", 6 * H, "Which clause?", { parent: "s1", agent: bot("Writer"), job: "day" }),
    t(7, "Invoice from Acme", "failed", 26 * H, "Couldn't open the file", { job: "day" }),
    t(8, "Compare laptops under ₹90,000 for college", "idle", 50 * H, "The Air wins on battery", { job: "work" }),
    t(9, "Birthday list", "idle", 200 * H, "Added 4 gift ideas", { job: "day" }),
    t(10, "Old tax papers", "idle", 890 * H, "Filed 12 PDFs", { job: "work" }),
    // A bot's chat filed under one that isn't the main agent.
    t(11, "Find three hotels", "needs-you", 3 * H, "Which area?", { parent: "s8", agent: bot("Writer"), job: "day" }),
  ];
  const side = document.querySelector("aside");
  const nav = () => side.querySelector("nav[aria-label=Agents]");
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect(), n = (x) => Math.round(x * 2) / 2;
    return { left: n(r.left), top: n(r.top), right: n(r.right), bottom: n(r.bottom) };
  };
  // What's drawn, without the words only a screen reader gets.
  const seen = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll(".sr-only").forEach((x) => x.remove());
    return c.textContent;
  };
  const rows = () => [...nav().querySelectorAll("button")].filter((b) => b.querySelector(".hm-mascot"));
  const row = (title) => rows().find((b) => b.textContent.startsWith(title));
  // The smallest piece that holds just this text, and whether all of it shows.
  const whole = (title) => {
    const el = [...nav().querySelectorAll("span")].filter((s) => s.textContent === title).pop();
    return !!el && el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
  };
  const time = (title) => seen(row(title) ?? side).match(/(now|\d+[mhd]|\d{1,2}:\d\d( [AP]M)?|Yesterday|[A-Z][a-z]{2} \d+|\d+ [A-Z][a-z]{2})(?=$|\D)/g)?.find((x) => !["3 pm"].includes(x)) ?? null;
  const logo = () => side.querySelector("svg[role=img][aria-label=Hope]");
  const show = async (o) => {
    dm.set({ view: "chat", activeId: "s1", query: "", busy: {}, waiting: {}, messages: { s1: [] }, ...o });
    window.dispatchEvent(new Event("focus")); // the times are read again
    await sleep(500);
  };

  await show({ threads: [main] });
  const one = { rows: rows().length, columns: new Set(rows().map((b) => box(b).left)).size, words: seen(rows()[0]) };

  await show({ threads, busy: { s3: true } });
  const cards = rows().filter((b) => !b.textContent.startsWith("Main") && !b.closest("[role=group]"));
  const kid = nav().querySelector("[role=group][aria-label^='Asked by Compare'] button");
  const parent = row("Compare laptops");
  const stop = [...side.querySelectorAll("button")].find((b) => /^Stop/.test(b.textContent.trim()));
  const search = side.querySelector("input[aria-label='Search agents']").closest("label");
  const ten = {
    logo: box(logo()),
    strokes: logo()?.querySelector("path")?.getAttribute("d") ?? null,
    spelled: [...side.querySelectorAll("span")].some((s) => s.textContent.trim().toLowerCase() === "hope"),
    mainSaid: (seen(row("Main")).match(/main/gi) ?? []).length,
    mainKeys: seen(row("Main")).match(/⌥⌘|Ctrl\+Win/)?.[0] ?? "",
    lefts: { search: box(search).left, main: box(row("Main")).left, card: box(cards[0]).left },
    // A scroll bar that takes room (Windows, Linux, a Mac with a mouse) moves the cards' right edge in.
    scrollBar: nav().offsetWidth - nav().clientWidth,
    rights: { search: box(search).right, main: box(row("Main")).right, card: Math.max(...cards.map((c) => box(c).right)) },
    face: box(row("Main").querySelector(".hm-mascot")).left,
    columns: [...new Set(cards.map((c) => box(c).left))].length,
    order: cards.map((c) => c.textContent.slice(0, 7)),
    whole: ["Plan the Goa trip in January", "Weekly report", "Invoice from Acme"].filter((x) => !whole(x)),
    times: Object.fromEntries(["Main", "Plan", "Clean", "Weekly", "Invoice", "Compare", "Birthday", "Old"].map((x) => [x, time(x)])),
    kid: kid && parent ? { name: seen(kid), inColumn: box(kid).left >= box(parent).left && box(kid).right <= box(parent).right, under: box(kid).top >= box(parent).bottom, said: kid.textContent } : null,
    listEnd: box(nav()).bottom,
    stop: box(stop?.parentElement)?.top ?? null,
    pages: ["Activity", "Fixes", "Schedules", "Permissions", "Settings"].filter((p) => ![...side.querySelectorAll("button")].some((b) => b.innerText.trim() === p)),
  };
  nav().scrollTop = 1e5;
  await sleep(200);
  const end = { last: Math.max(...rows().map((b) => box(b).bottom)), list: box(nav()).bottom };
  nav().scrollTop = 0;

  await show({ threads, query: "hotel" });
  const found = rows().map((b) => b.textContent.slice(0, 17));

  // What each page is painted on, and the sidebar beside it: its own fill, and anything on the page
  // big enough to be a background of its own. And how far what you've
  // picked there (the page, the chat) stands out from it, and a card you haven't: the contrast of its
  // fill or its outline, whichever is stronger.
  const ink = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (css) => {
    ink.clearRect(0, 0, 1, 1);
    ink.fillStyle = css;
    ink.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const light = (c) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const standsOut = (el) => {
    if (!el) return null;
    const under = rgba(getComputedStyle(side).backgroundColor).slice(0, 3);
    const c = getComputedStyle(el);
    const over = (css) => {
      const [r, g, b, a] = rgba(css);
      const [x, y] = [light([r, g, b].map((v, i) => v * a + under[i] * (1 - a))), light(under)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const line = c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 1 ? over(c.outlineColor) : 1;
    return Math.round(Math.max(over(c.backgroundColor), line) * 100) / 100;
  };
  const main_ = document.querySelector("main");
  const fill = (el) => { const c = getComputedStyle(el); return `${c.backgroundColor} ${c.backgroundImage}`; };
  const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
  const clear = (el) => /^(transparent|rgba\(0, 0, 0, 0\)) none$/.test(fill(el));
  const grounds = {};
  for (const view of ["chat", "new", "activity", "fixes", "schedules", "permissions", "settings"]) {
    await show({ threads, view });
    grounds[view] = { side: fill(side), page: fill(main_), over: [...main_.querySelectorAll("*")].filter((el) => area(el) > area(main_) * 0.6 && !clear(el)).map(fill) };
  }
  const current = () => side.querySelector("button[aria-current=page]");
  const picked = { page: standsOut(current()) };
  await show({ threads });
  picked.main = standsOut(current());
  picked.other = standsOut(row("Weekly"));
  await show({ threads, activeId: "s4" });
  picked.card = current() === row("Weekly") ? standsOut(current()) : null;
  await show({ threads, activeId: "s5" });
  picked.filed = standsOut(current());

  // Ten minutes on, with nothing new in any chat: the times move by themselves.
  await show({ threads, busy: { s3: true } });
  shift += 10 * M;
  window.dispatchEvent(new Event("focus"));
  await sleep(300);
  const later = time("Plan");
  shift -= 10 * M;
  window.dispatchEvent(new Event("focus"));
  await sleep(600);
  return { platform: dm.get().platform, one, ten, end, found, later, grounds, picked };
})();
