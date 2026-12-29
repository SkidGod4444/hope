import { useState, type ReactNode } from "react";
import { ChevronDown, Search, ShieldCheck } from "lucide-react";
import { onThisSystem, setMode, useStore, type ModeRow } from "./store";
import { Segmented, PageShell, SectionTitle, Tabs } from "./ui";
import { Connectors, isConnectorAction } from "./Connectors";
import { BETA_NOTE, BetaPill } from "./Beta";
import { BotsSettings } from "./BotsSettings";
import { FillKeys } from "./FillKeys";

const MODES = [
  ["auto", "Auto"],
  ["always", "Always"],
  ["ask", "Ask"],
  ["never", "Never"],
] as const;

const PROTECTED = [
  "SSH and GPG keys",
  "Cloud, git and package-manager logins",
  "Keychains and password stores",
  "Browser profiles and cookies",
  "Messages, Mail, Notes, Calendar and Reminders data",
  "iPhone backups",
  "With Full Disk Access: every app's data (Safari, WhatsApp, Telegram…)",
  ".env secret files",
  "Hope's own settings and approvals",
];

const mac = () => window.hope.platform === "darwin";

/** Under a row whatever is picked short of Never, without a click: what waits, what always asks, what
 * leaves the computer, how to stop it. (`always`: every time, Never too.) */
type About = { warn?: (r: ModeRow) => ReactNode; always?: boolean; more?: () => ReactNode };
const ABOUT: Record<string, About> = {
  "write-file": {
    warn: (r) => r.mode === "always" && "Files are created and changed at once, never the off-limits ones below. Scheduled chats still ask.",
    more: () => "A changed file's old copy is kept, so Undo in the chat puts it back.",
  },
  click: {
    warn: () => `Move the mouse to stop. ${window.hope.platform === "linux" ? "Linux: X11 desktops only (Wayland doesn't allow it). " : ""}Scheduled chats always ask.`,
    more: () => `Clicks, scrolls and drags on your screen. Never on Hope itself.${mac() ? " macOS asks once to let Hope control the computer." : ""}`,
  },
  type: {
    warn: () => "Types in the front app, including Return in Terminal. Move the mouse to stop. Scheduled chats always ask.",
    more: () => "Presses shortcuts too. Never into Hope itself. The activity log records the character count, not the text.",
  },
  "notes-read": { more: () => "Only when you ask about your notes in a chat. Never in scheduled chats or for another bot. Locked notes stay locked." },
  "notes-write": { more: () => "New notes only (on Ask, shown in full first). Never changes, moves or deletes a note." },
  "mail-read": {
    more: () => "Every account in Apple Mail, only when you ask about your email in a chat. Never in scheduled chats or for another bot. Messages aren't marked read. Mail must be open.",
  },
  "messages-read": {
    always: true,
    warn: () => (
      <>
        Off by default. Requires Full Disk Access, which also lets commands you allow reach other apps' data. Turning this off doesn't remove that access:
        remove it in System Settings too.{" "}
        <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => window.hope.openFullDiskAccess()}>
          Open Full Disk Access
        </button>
      </>
    ),
    more: () => "iMessage and texts on this Mac, only when you ask about your messages in a chat. Never in scheduled chats or for another bot, and never sends.",
  },
  "apple-calendar-read": {
    more: () => "Every calendar in Apple Calendar, only when you ask about your calendar in a chat or a schedule you set up names it. Never for another bot.",
  },
  "apple-calendar-write": { more: () => "New events only (on Ask, shown in full first). Never invites anyone, and never changes or deletes an event." },
  "reminders-read": { more: () => "Only when you ask about your reminders in a chat, or a schedule you set up names them. Never for another bot." },
  "reminders-write": { more: () => "New reminders only (on Ask, shown first). Never changes, completes or deletes a reminder." },
  "shortcuts-read": { more: () => "The names and folders of your shortcuts, in your own chats only. Never for a schedule or another bot." },
  "shortcuts-run": {
    warn: () => `Waits 3 seconds in the pill every time (on Ask, a card every time), because Hope can't see what a ${mac() ? "shortcut" : "flow"} does.`,
    more: () =>
      mac()
        ? `One shortcut at a time, when your message says "shortcut" or its full name. Schedules can't run one. Clicks and commands can still open Shortcuts.`
        : "One flow at a time, when your message says its full name. Power Automate asks you too, unless you turned that off there. Never for a schedule or another bot. Clicks and commands can still open Power Automate.",
  },
  "browser-read": {
    warn: () => "The front tab's address and title only. Never the page itself, and never a private or incognito window.",
    more: () =>
      mac()
        ? "Safari, Chrome and every browser built on Chromium (Arc, Brave, Edge, Vivaldi…), only when you refer to the tab in a chat. Your default browser unless you name another or it's in front. Safari also needs Accessibility, to tell its private windows from the rest. Never for a schedule or another bot."
        : "Edge, Chrome and other browsers built on Chromium, only when you refer to the tab in a chat. Not Firefox: it doesn't tell Hope which windows are private. Your default browser unless you name another or it's in front. Never for a schedule or another bot.",
  },
  "password-fill": {
    warn: () => "Asks every time. Hope presses your password manager's own shortcut, so it never sees a password. Clicks and commands can still reach your manager's own windows while it's unlocked.",
    more: () => "Only on the sign-in page in front, in a web browser. Never for a schedule or a bot.",
  },
  "clipboard-read": {
    more: () =>
      "Copied text, only when you mention it in a chat. Items a password manager marks hidden are never read; pictures and files only by kind and size. Never for a schedule or another bot. The activity log records only the length.",
  },
  "clipboard-write": { more: () => "Replaces your clipboard, only when you ask in a chat. Never for a schedule or another bot. On Ask, the full text is shown first." },
  "quick-reminders": {
    more: () =>
      `A notification at the time you ask for, titled "Reminder you set". It fires only while this computer is awake and Hope is running; otherwise it arrives late, marked missed. Your own chats only. Separate from Apple Reminders.`,
  },
  "documents-read": {
    warn: () => "Text from PDF, Word, PowerPoint and OpenDocument files, sent to the agent. Never the off-limits places below.",
    more: () => `Scanned PDFs have no text to read. On Ask, a card names the file first, and commands that read a document ask the same way. Never while "Read a file" is off.`,
  },
  "mail-draft": { more: () => "Drafts only (on Ask, shown in full first), left in Mail's Drafts. Never sends, deletes or moves mail." },
  "look-screen": { warn: () => "A picture of the screen under your pointer, sent only to that agent. Hope keeps none. Scheduled chats always ask." },
  "selection-read": {
    more: () =>
      `The text you've selected and the app's name, only when you refer to it in a chat or say "this". Never password fields or anything else in the app. Your clipboard isn't touched. Never for a schedule or another bot.`,
  },
};

/** The rows in groups a person looks for them by. An action the core adds later lands in the last one. */
type Part = "computer" | "apps" | "connectors" | "bots";
const GROUPS: [Part, string, string[]][] = [
  ["computer", "Files and commands", ["run-command", "write-file", "read-file", "list-folder", "documents-read", "search-chats"]],
  ["computer", "Screen and keyboard", ["look-screen", "point", "click", "type", "selection-read", "clipboard-read", "clipboard-write"]],
  ["apps", "Notes, Mail and Messages", ["notes-read", "notes-write", "mail-read", "mail-draft", "messages-read"]],
  ["apps", "Calendar and Reminders", ["apple-calendar-read", "apple-calendar-write", "reminders-read", "reminders-write"]],
  ["apps", mac() ? "Shortcuts, browser and passwords" : window.hope.platform === "win32" ? "Flows, browser and passwords" : "Browser and passwords", ["shortcuts-read", "shortcuts-run", "browser-read", "password-fill"]],
  ["computer", "Other", []],
];
const GROUPED = new Set(GROUPS.flatMap(([, , list]) => list));
/** The rows whose words point to the off-limits list under them. */
const POINTS_BELOW = ["run-command", "write-file", "documents-read"];
/** Whether a row sits on the Apps part (the Mac's own apps, and what isn't on every system). */
const isApp = (action: string) => GROUPS.some(([part, , list]) => part === "apps" && list.includes(action));

function PermissionRow({ r }: { r: ModeRow }) {
  const about = ABOUT[r.action] ?? {};
  const [open, setOpen] = useState(false);
  const shown = about.always || r.mode !== "never";
  const warn = shown && about.warn?.(r);
  const more = about.more?.();
  const id = `about-${r.action}`;
  return (
    <div className="px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex min-w-[9rem] flex-1 items-center gap-2 text-[15px] font-medium">
          <span>{r.label}</span>
          {r.beta && <BetaPill />}
          {more && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              aria-label={`About ${r.label}`}
              title="What this covers"
              onClick={() => setOpen(!open)}
              className="grid size-6 shrink-0 place-items-center rounded-md text-muted hover:bg-black/5 hover:text-ink"
            >
              <ChevronDown size={15} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          )}
        </span>
        <Segmented
          small
          label={r.label}
          value={r.mode}
          options={MODES.filter(([k]) => (r.choices ?? ["always", "ask", "never"]).includes(k))}
          onChange={(k) => setMode(r.action, k)}
        />
      </div>
      {r.mode === "auto" && (
        <p className="mt-1.5 text-[13px] leading-snug text-muted">
          Commands that only look run at once. Risky ones (deleting or saving files, running code, admin, other apps, sending data online, git changes,
          installs) wait 3 seconds in the pill first; ones that reach the off-limits places below are refused. Scheduled chats always ask.
        </p>
      )}
      {r.mode === "always" && r.action === "run-command" && (
        <p data-always-warning className="mt-1.5 text-[13px] leading-snug text-ink">
          Every command runs without asking, including risky ones (deleting, installing, sending data online), after 3 seconds in the pill. Scheduled chats
          still ask.
        </p>
      )}
      {warn && <p className="mt-1.5 text-[13px] leading-snug text-muted">{warn}</p>}
      {open && more && (
        <p id={id} className="mt-1.5 text-[13px] leading-snug text-muted">
          {more}
        </p>
      )}
      {r.action === "password-fill" && r.mode !== "never" && <FillKeys />}
    </div>
  );
}

/** What each choice means, once, above the rows (and what "Beta" on a row means, when one has it). */
function Legend({ beta }: { beta: boolean }) {
  return (
    <div className="mt-5 rounded-2xl bg-side px-4 py-3 text-[13px] leading-snug">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="font-semibold">Always</dt>
        <dd className="text-ink/75">Hope just does it. A step it knows can't be undone (sending, posting, deleting, paying) waits 3 seconds in the pill at the top of the screen first, so you can stop it.</dd>
        <dt className="font-semibold">Ask</dt>
        <dd className="text-ink/75">An OK card comes first.</dd>
        <dt className="font-semibold">Never</dt>
        <dd className="text-ink/75">Refused, without asking.</dd>
      </dl>
      {beta && <p className="mt-2 border-t border-line pt-2 text-ink/75">{BETA_NOTE}</p>}
    </div>
  );
}

/** Permissions › This computer and › Apps: what each choice means, the part's actions in their groups,
 * and (This computer) what file tools never touch. The box finds a row on either part by a word of its name. */
function Actions({ part }: { part: "computer" | "apps" }) {
  const modes = useStore((s) => s.modes);
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  // (A Mac's core drawing Windows' page says Shortcuts; Windows' own says this already.)
  const flows = (r: ModeRow) => (r.action === "shortcuts-run" && window.hope.platform === "win32" ? { ...r, label: "Run your Power Automate flows" } : r);
  const rows = modes.map(flows).filter((r) => !isConnectorAction(r.action) && onThisSystem(r) && (!q || r.label.toLowerCase().includes(q)));
  const groups = GROUPS.filter(([p]) => q || p === part)
    .map(([, title, list]) => [title, list.length ? list.flatMap((a) => rows.filter((r) => r.action === a)) : rows.filter((r) => !GROUPED.has(r.action))] as const)
    .filter(([, list]) => list.length);
  return (
    <>
      <Legend beta={groups.some(([, list]) => list.some((r) => r.beta))} />
      <label className="mt-3 flex h-9 items-center gap-2 rounded-full border border-line px-3.5 text-muted focus-within:border-muted/60">
        <Search size={15} aria-hidden />
        <input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && find && setFind("")}
          aria-label="Find a permission"
          placeholder="Find a permission"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-muted"
        />
      </label>
      {groups.map(([title, list], i) => (
        <section key={title} aria-label={title}>
          <SectionTitle first={i === 0}>{title}</SectionTitle>
          <div data-permission-rows className="divide-y divide-line rounded-2xl border border-line">
            {list.map((r) => (
              <PermissionRow key={r.action} r={r} />
            ))}
          </div>
        </section>
      ))}
      <p role="status" className={q && !groups.length ? "mt-6 text-center text-[14px] text-muted" : "sr-only"}>
        {q && !groups.length ? `No permission matches “${find.trim()}”.` : ""}
      </p>
      {/* With every row of the part, and whenever a found row points to it ("the off-limits places below"). */}
      {(q ? groups.some(([, list]) => list.some((r) => POINTS_BELOW.includes(r.action))) : part === "computer") && (
        <>
          <SectionTitle>Off limits to file tools</SectionTitle>
          <div className="rounded-2xl bg-side px-4 py-3.5">
            <p className="text-[14px] text-ink/70">File tools never read or change these, whatever the settings above:</p>
            <ul className="mt-2 grid gap-x-4 gap-y-1 text-[14px] sm:grid-cols-2">
              {PROTECTED.map((p) => (
                <li key={p} className="flex items-start gap-2">
                  <ShieldCheck size={14} className="mt-[3px] shrink-0 text-ink" />
                  {p}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-ink">Commands you allow run with your full access and can reach these. Read each command before allowing it.</p>
          </div>
        </>
      )}
    </>
  );
}

const PARTS: readonly (readonly [Part, string])[] = [
  ["computer", "This computer"],
  ["apps", "Apps"],
  ["connectors", "Connectors"],
  ["bots", "Bots"],
];
/** The part last looked at, kept while the window is open (going to Activity and back keeps it). */
let lastPart: Part = "computer";

export function Permissions() {
  const [part, setPart] = useState<Part>(lastPart);
  // The Apps part: the Mac's own apps, and passwords on Windows. Only where a row of it is drawn.
  const hasApps = useStore((s) => s.modes.some((r) => isApp(r.action) && onThisSystem(r)));
  const parts = PARTS.filter(([p]) => p !== "apps" || hasApps);
  const shown = parts.some(([p]) => p === part) ? part : "computer";
  const show = (p: Part) => {
    lastPart = p;
    setPart(p);
  };
  return (
    <PageShell title="Permissions" intro="What agents may do on this computer and in your accounts. Applies to every chat.">
      <Tabs label="Permissions" value={shown} options={parts} onChange={show} />
      <div role="tabpanel" id={`panel-${shown}`} aria-labelledby={`tab-${shown}`}>
        {(shown === "computer" || shown === "apps") && <Actions key={shown} part={shown} />}
        {shown === "connectors" && <Connectors />}
        {shown === "bots" && <BotsSettings />}
      </div>
    </PageShell>
  );
}
