// The Permissions page: commands on Auto (the default), with what Auto means under them. Apple
// Notes', Mail's, Messages', Calendar's and Reminders' rows only on a Mac (core/src/macapps);
// Messages' explains itself and its Full Disk Access while off.
(async () => {
  const dm = window.__dm;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const end = Date.now() + 5000;
  while (Date.now() < end && !dm.get().modes.length) await sleep(100);
  dm.set({ view: "permissions" });
  await sleep(300);
  // Permissions shows one part at a time (This computer, Apps on a Mac, Connectors, Bots): open one by its tab.
  const part = async (name) => {
    const by = Date.now() + 5000;
    let tab;
    while (Date.now() < by && !(tab = [...document.querySelectorAll("main [role=tab]")].find((b) => b.textContent === name))) await sleep(50);
    tab?.click();
    await sleep(200);
    return !!tab;
  };
  // The actions are on two parts (the Mac's own apps on "Apps", a Mac's page only): read on each, put together.
  const parts = [...document.querySelectorAll("main [role=tab]")].map((b) => b.textContent).filter((t) => t === "This computer" || t === "Apps");
  const across = async (read) => {
    const all = [];
    for (const p of parts) (await part(p)), all.push(...read());
    await part("This computer");
    return all;
  };
  const rows = await across(() => [...document.querySelectorAll("span")].map((s) => s.textContent));
  const fullDisk = (await across(() => [...document.querySelectorAll("button")].map((b) => b.textContent))).includes("Open Full Disk Access");
  // "Beta" pills: the rows that show one, against the rows the core marks beta (and are drawn here:
  // not an account's, and a Mac row only on a Mac). Then one row marked beta for a moment, so the
  // pill is drawn even while no feature is beta.
  const pilled = () => across(() => [...document.querySelectorAll("[data-permission-rows] span")].filter((s) => s.textContent === "Beta").map((s) => s.previousElementSibling?.textContent));
  const here = window.hope.platform;
  const drawn = (r) => (!r.mac || here === "darwin" || (r.windows && here === "win32")) && rows.includes(r.label);
  const beta = { want: dm.get().modes.filter((r) => r.beta && drawn(r)).map((r) => r.label).sort(), got: (await pilled()).sort() };
  const real = dm.get().modes;
  dm.set({ modes: real.map((r) => (r.action === "read-file" ? { ...r, beta: true } : r)) });
  await sleep(200);
  beta.forced = (await pilled()).sort();
  beta.note = [...document.querySelectorAll("p")].some((p) => p.textContent === "Beta: not yet widely tested.");
  dm.set({ modes: real });
  await sleep(200);
  beta.after = await pilled();
  return {
    beta,
    platform: window.hope.platform,
    notesRead: rows.includes("Read your notes"),
    notesWrite: rows.includes("Create notes"),
    mailRead: rows.includes("Read your Mail"),
    mailDraft: rows.includes("Draft emails in Mail"),
    messagesRead: rows.includes("Read your Messages"),
    parts,
    messagesExplained: fullDisk,
    calendarRead: rows.includes("Read your Apple Calendar"),
    calendarWrite: rows.includes("Add events to Apple Calendar"),
    remindersRead: rows.includes("Read your Reminders"),
    remindersWrite: rows.includes("Add reminders"),
    shortcutsRead: rows.includes("See your Shortcuts"),
    shortcutsRun: rows.includes(window.hope.platform === "win32" ? "Run your Power Automate flows" : "Run your Shortcuts"),
    browserRead: rows.includes("Read your browser's front tab"),
    clipboardRead: rows.includes("Read your clipboard"),
    clipboardWrite: rows.includes("Copy to your clipboard"),
    quickReminders: rows.includes("Set reminders for you"),
    documentsRead: rows.includes("Read PDFs and Word files"),
    selectionRead: rows.includes("Read what you've selected"),
  };
})();
