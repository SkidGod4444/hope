import { ShieldCheck } from "lucide-react";
import { setMode, useStore } from "./store";
import { Segmented, PageShell } from "./ui";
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

export function Permissions() {
  const modes = useStore((s) => s.modes);
  return (
    <PageShell
      title="Permissions"
      intro="What agents can do on this computer and in your accounts. Applies to every chat. Hope just does it; a step that can't be undone (sending, posting, deleting) waits 3 seconds in the pill at the top of the screen first, so you can stop it. Ask brings back the OK card."
    >
      <div data-permission-rows className="mt-6 divide-y divide-line rounded-2xl border border-line">
        {modes.filter((r) => !isConnectorAction(r.action) && (!r.mac || window.hope.platform === "darwin")).map((r) => (
          <div key={r.action} className="px-4 py-3.5">
          <div className="flex items-center gap-4">
            <span className="flex flex-1 items-center gap-2 text-[15px] font-medium">
              <span>{r.label}</span>
              {r.beta && <BetaPill />}
            </span>
            <Segmented
              label={r.label}
              value={r.mode}
              options={MODES.filter(([k]) => (r.choices ?? ["always", "ask", "never"]).includes(k))}
              onChange={(k) => setMode(r.action, k)}
            />
          </div>
          {r.beta && <p className="mt-1 text-[12px] text-muted">{BETA_NOTE}</p>}
          {r.mode === "auto" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Commands that only look run at once. Risky ones (deleting or saving files, running code, admin, other apps, sending data online, git changes, installs) wait 3 seconds in the pill first; ones that reach the off-limits places below are refused. Scheduled chats always ask.
            </p>
          )}
          {r.mode === "always" && r.action === "run-command" && (
            <p data-always-warning className="mt-1.5 text-[13px] text-ink">
              Every command runs without asking, including risky ones (deleting, installing, sending data online), after 3 seconds in the pill. Scheduled chats still ask.
            </p>
          )}
          {r.mode === "always" && r.action === "write-file" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Files are created and changed at once, never the off-limits ones below. A changed file's old copy is kept, so Undo in the chat puts it back. Scheduled chats still ask.
            </p>
          )}
          {r.action === "click" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Clicks, scrolls and drags on your screen. Move the mouse to stop. Never on Hope itself. {window.hope.platform === "darwin" ? "macOS asks once to let Hope control the computer. " : window.hope.platform === "linux" ? "Linux: X11 desktops only (Wayland doesn't allow it). " : ""}Scheduled chats always ask.
            </p>
          )}
          {r.action === "type" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Types and presses shortcuts in the front app, including Return in Terminal. Move the mouse to stop. Never into Hope itself. The activity log records the character count, not the text. Scheduled chats always ask.
            </p>
          )}
          {r.action === "notes-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Only when you ask about your notes in a chat. Never in scheduled chats or for another bot. Locked notes stay locked.
            </p>
          )}
          {r.action === "notes-write" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">New notes only (on Ask, shown in full first). Never changes, moves or deletes a note.</p>
          )}
          {r.action === "mail-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Every account in Apple Mail, only when you ask about your email in a chat. Never in scheduled chats or for another bot. Messages aren't marked read. Mail must be open.
            </p>
          )}
          {r.action === "messages-read" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Off by default. iMessage and texts on this Mac, only when you ask about your messages in a chat. Never in scheduled chats or for another bot, and never sends. Requires Full Disk Access, which also lets commands you allow reach other apps' data. Turning this off doesn't remove that access: remove it in System Settings too.{" "}
              <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => window.hope.openFullDiskAccess()}>
                Open Full Disk Access
              </button>
            </p>
          )}
          {r.action === "apple-calendar-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Every calendar in Apple Calendar, only when you ask about your calendar in a chat or a schedule you set up names it. Never for another bot.
            </p>
          )}
          {r.action === "apple-calendar-write" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">New events only (on Ask, shown in full first). Never invites anyone, and never changes or deletes an event.</p>
          )}
          {r.action === "reminders-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Only when you ask about your reminders in a chat, or a schedule you set up names them. Never for another bot.
            </p>
          )}
          {r.action === "reminders-write" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">New reminders only (on Ask, shown first). Never changes, completes or deletes a reminder.</p>
          )}
          {r.action === "shortcuts-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              The names and folders of your shortcuts, in your own chats only. Never for a schedule or another bot.
            </p>
          )}
          {r.action === "shortcuts-run" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              One shortcut at a time, when your message says "shortcut" or its full name. Waits 3 seconds in the pill every time (on Ask, a card every time), because Hope can't see what a shortcut does. Schedules can't run one. Clicks and commands can still open Shortcuts.
            </p>
          )}
          {r.action === "browser-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              The address and title of the front tab in Safari, Chrome and every browser built on Chromium (Arc, Brave, Edge, Vivaldi…), only when you refer to it in a chat. Your default browser unless you name another or it's in front. Never the page itself, and never a private or incognito window. Safari also needs Accessibility, to tell its private windows from the rest. Never for a schedule or another bot.
            </p>
          )}
          {r.action === "password-fill" && r.mode !== "never" && (
            <>
              <p className="mt-1.5 text-[13px] text-muted">
                Presses your password manager's own shortcut on the sign-in page in front, so Hope never sees a password. Asks every time, and only works in a web browser. Never for a schedule or a bot. Clicks and commands can still reach your manager's own windows while it's unlocked.
              </p>
              <FillKeys />
            </>
          )}
          {r.action === "clipboard-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Copied text, only when you mention it in a chat. Items a password manager marks hidden are never read; pictures and files only by kind and size. Never for a schedule or another bot. The activity log records only the length.
            </p>
          )}
          {r.action === "clipboard-write" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Replaces your clipboard, only when you ask in a chat. Never for a schedule or another bot. On Ask, the full text is shown first.
            </p>
          )}
          {r.action === "quick-reminders" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              A notification at the time you ask for, titled "Reminder you set". It fires only while this computer is awake and Hope is running; otherwise it arrives late, marked missed. Your own chats only. Separate from Apple Reminders.
            </p>
          )}
          {r.action === "documents-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              Text from PDF, Word, PowerPoint and OpenDocument files, sent to the agent. Scanned PDFs have no text to read. On Ask, a card names the file first, and commands that read a document ask the same way. Never the off-limits places below, and never while "Read a file" is off.
            </p>
          )}
          {r.action === "mail-draft" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">Drafts only (on Ask, shown in full first), left in Mail's Drafts. Never sends, deletes or moves mail.</p>
          )}
          {r.action === "look-screen" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              A picture of the screen under your pointer, sent only to that agent. Hope keeps none. Scheduled chats always ask.
            </p>
          )}
          {r.action === "selection-read" && r.mode !== "never" && (
            <p className="mt-1.5 text-[13px] text-muted">
              The text you've selected and the app's name, only when you refer to it in a chat or say "this". Never password fields or anything else in the app. Your clipboard isn't touched. Never for a schedule or another bot.
            </p>
          )}
          </div>
        ))}
      </div>
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Connectors</h2>
      <Connectors />
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Bots</h2>
      <BotsSettings />
      <h2 className="mt-8 mb-2.5 text-[12px] font-semibold tracking-[.08em] text-muted uppercase">Off limits to file tools</h2>
      <div className="rounded-2xl bg-side px-4 py-3.5">
        <p className="text-[14px] text-ink/70">File tools never read or change these, whatever the settings above:</p>
        <ul className="mt-2 grid gap-1 text-[14px] sm:grid-cols-2">
          {PROTECTED.map((p) => (
            <li key={p} className="flex items-center gap-2">
              <ShieldCheck size={14} className="shrink-0 text-ink" />
              {p}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-ink">Commands you allow run with your full access and can reach these. Read each command before allowing it.</p>
      </div>
    </PageShell>
  );
}
