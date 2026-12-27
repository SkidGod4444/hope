// Activity's words for the core's action keys and decisions (core/src/policy.rs, and every
// ledger_add). scripts/check_activity.ts reads the core for ones with no words here.

const WHAT: Record<string, string> = {
  "run-command": "Command",
  "write-file": "File change",
  "read-file": "Read file",
  "list-folder": "Folder",
  "search-chats": "Chat search",
  "look-screen": "Screen look",
  "find-location": "Location",
  click: "Click",
  type: "Typing",
  point: "Point",
  "slack-write": "Slack",
  "gmail-write": "Gmail",
  "notion-write": "Notion",
  "calendar-write": "Google Calendar",
  "x-post": "Post on X",
  "outlook-mail-write": "Outlook mail",
  "outlook-calendar-write": "Outlook calendar",
  "todo-write": "To Do task",
  "onenote-write": "OneNote page",
  "notes-read": "Read notes",
  "notes-write": "New note",
  "mail-read": "Read Mail",
  "mail-draft": "Mail draft",
  "messages-read": "Read Messages",
  "apple-calendar-read": "Read Calendar",
  "apple-calendar-write": "Calendar event",
  "reminders-read": "Read Reminders",
  "reminders-write": "New reminder",
  "shortcuts-read": "List Shortcuts",
  // (On Windows, Power Automate's flows. This file is read without a window too: check_activity.ts.)
  "shortcuts-run": globalThis.window?.hope?.platform === "win32" ? "Run a flow" : "Run a Shortcut",
  "browser-read": "Browser tab",
  "clipboard-read": "Read clipboard",
  "clipboard-write": "Copy",
  "quick-reminders": "Quick reminder",
  "documents-read": "Read document",
  "selection-read": "Selected text",
  "password-fill": "Password fill",
  bot: "Bot",
  "ask-bot": "Asked a bot",
  schedule: "Schedule",
  settings: "Setting",
  connectors: "Account",
  fix: "Fix",
  undo: "Undo",
  backup: "Backup",
  // The phone (Telegram) was removed; its rows stay in older activity.
  phone: "Phone",
};

const DECIDED: Record<string, string> = {
  "allowed (auto: nothing risky)": "Allowed: not risky",
  "allowed (always)": "Allowed: Always",
  "allowed (this chat)": "Allowed: this chat",
  "allowed for this chat, no card": "Allowed: this chat",
  "allowed (a new file in the chat's own folder)": "Allowed: its own folder",
  "allowed (asked)": "Allowed: you asked",
  "allowed after the countdown": "Allowed after 3 seconds",
  "approved once": "You allowed it",
  "approved on the command's card": "You allowed it",
  "approved for this chat": "You allowed the chat",
  declined: "You said no",
  "no answer": "No answer",
  "stopped by the user during the countdown": "You stopped it",
  "stopped by the user": "You stopped it",
  "blocked by settings": "Blocked: Never",
  "blocked (protected)": "Blocked: off limits",
  "blocked (off limits)": "Blocked: off limits",
  "blocked (not asked)": "Blocked: not asked for",
  "blocked (not your chat)": "Blocked: not your chat",
  "blocked (not this bot's)": "Blocked: not for this bot",
  "blocked (only fill_login may)": "Blocked: password keys",
  "blocked (from your phone)": "Blocked: phone", // older activity, from before the phone was removed
  "not done (another app came in front)": "Not done: app changed",
  "new file moved to the journal": "Moved to undo folder",
};

const first = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : "");

/** What was done ("Read file"), short enough for its column. */
export const what = (action: string) => WHAT[action] ?? first(action.replaceAll("-", " "));

/** What came of it ("You allowed it"). */
export const decided = (decision: string) => DECIDED[decision] ?? first(decision);

/** What it was done to: a path short, with its own name whole; a setting in its words; the rest as is. */
export function place(target: string, action: string): string {
  if (action === "settings") return what(target);
  if (action === "run-command" || !/^(\/|[A-Z]:\\)/.test(target)) return target;
  const own = target.match(/[\\/]workspaces[\\/][0-9a-f]{32}(?:[\\/](.+))?$/);
  if (own) return own[1] ?? "its own folder";
  const short = target.replace(/^\/Users\/[^/]+|^\/home\/[^/]+|^[A-Z]:\\Users\\[^\\]+/, "~");
  const parts = short.split("/");
  return parts.length > 5 ? [...parts.slice(0, 2), "…", ...parts.slice(-2)].join("/") : short;
}
