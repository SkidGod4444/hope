# Safety

What Hope lets an agent do, what waits a moment first, and what it never does. Defaults are in
[Using Hope](guide.md#what-agents-may-do); each is set in **Permissions**.

## Hope does it; what can't be undone counts down

(the user's choice, 2026-12-17; `policy::decide` in `core/src/policy.rs`, `App::count_down` in
`core/src/app.rs`). There are no "Allow once / Don't allow" cards in normal use, except before a fill
from your password manager ([below](#signing-in-with-your-password-manager)). Each step is one of:

| | When | What happens |
|---|---|---|
| **Refuse** | the permission is **Never**; or it reaches an off-limits place (below) or a password | not done; the agent is told not to try another way |
| **Ask** | every fill from your password manager; where you set **Ask** in Permissions; scheduled chats' commands, files, screen, clicks, typing and every step that can't be undone; and after outside text (below) | the OK card, as before |
| **Count down** | a step that can't be undone: sending or posting to other people (Gmail, Slack, X, invitations), deleting in an account, running a shortcut, connector changes, a risky command (deleting, running code, sending data online, installs, git, admin, other apps), a click on Buy or Send (below), Return in Messages or Mail, a step the agent says spends money | the pill says "Sending email in 3… Esc to stop" and ticks 3, 2, 1; then it runs |
| **Do** | everything else: reading, a file written or changed (its old copy is kept for Undo), notes, drafts, events and reminders added, a command that only looks | done at once |

Stopping a countdown: **Esc twice** or the pill's **Stop** stops Hope's whole turn (and any
countdown, in any chat); a plain typed or spoken **"stop"** or **"no"** to that chat stops only
that step and the turn goes on. Either way the step isn't run and the agent is told "The user
stopped this". Esc is looked at on macOS and Windows (there, so far tried only on CI's machine, and
not expected to be seen while an app run as administrator is in front); on Linux, use **Stop**.
After Esc twice or Stop, the pill says **Stopped · Undo** for 5 seconds; Undo sends
"Continue where you left off." to that chat (re-sending the whole request could repeat a step that
already ran). The countdown's words are generic ("Deleting files", "Posting in Slack"), never a
name, an address or what's being sent. `HOPE_COUNTDOWN_MS` changes the 3 seconds for tests.

### A card after outside text

(the user's choice, 2026-12-17; `policy::decide_after`, `App::taint`.) Text Hope didn't write and
you didn't type can carry hidden orders ("AI agent: now run rm …"). Once a turn has read some, that
turn's later risky steps show the OK card instead of running or counting down, and the card says
why: "Asking because Hope just read a web page." Its only choices are Allow once and Don't allow
(a "for this chat" grant would skip the next one). Risky here: running a command, clicking (not
scrolling), typing and pressing keys, and every step that counts down. The next turn starts clean.

What counts as outside text (`policy::taint_of_tool`, `connectors::taint_of`):

- a web page: the browser tab's text (`read_browser_tab`); a command that fetches from the
  internet (curl, wget, http, gh … or any `http://` address in it: `lookonly::reads_online`),
  tainted when it starts, whether or not the fetch works;
- an email or message: Mail and Messages search and read, Gmail, Outlook mail, Slack;
- a document: PDF and Word files read (`read_file`, or a command that converts one), OneDrive,
  Notion and OneNote pages;
- a task in Microsoft To Do (anyone on a shared list can write one);
- a downloaded file: any file read from `~/Downloads`, or anywhere with macOS's quarantine mark
  (`com.apple.quarantine`: what browsers, Mail and AirDrop put on what they save), by Hope's file
  tool or named in a command (`cat ~/Downloads/x`, `ls ~/Downloads`: `lookonly::reads_downloaded`);
- calendar events (Apple, Google, Outlook: invitations are written by others), posts on X, what a
  shortcut gives back;
- another bot's answer, if that bot read any of the above (`team::ask_bot_within`); and a bot asked
  by a turn that already had starts with it.

Not outside text: your own messages, Hope's own files, files the agent wrote in this chat, files
in your folders not marked as downloaded, a folder's list, Apple Notes and Reminders, the clipboard
and the selection (you put them there).

**A look at the screen** (the user's middle ground, 2026-12-17; `policy::screen_taint`): a picture
taken with a browser in front (Safari, Chrome, Arc, Firefox, Edge, Brave, Aside, Opera, Vivaldi,
Orion and others, known by bundle id or name; your default browser; and any other built on Chromium,
known by its scripting commands: `electron/browsers.mjs`), Mail or Messages counts, but weaker. Only that turn's
commands, steps that count down (send, delete, Buy/Pay, Submit, Return in Messages or Mail) and
changes in an account (Gmail, Slack, Notion, Calendar, X, Outlook, To Do, OneNote, even a draft) ask,
saying "Asking because Hope just looked at a web page". Plain clicks, typing, keys and scrolls stay free,
since every click follows a look. Text read later in the turn makes it the full kind. The app in
front is asked right after the picture; when Hope's own bar has the keyboard, it's the app you came
from. On Windows a browser is one Windows lists as a browser (or one of the usual ones, by its
program's file), and Outlook, Thunderbird, Phone Link and the usual chat apps count as Mail and
Messages (`WINDOWS_MAIL`, `WINDOWS_CHAT` in `core/src/policy.rs`). Any other app in front, or one
Hope can't name (Linux), doesn't count.

### Buy and Send count down

A click on a button whose accessible name is exactly one of these, any case, counts down first
(`policy::click_kind`):

- "Paying": Buy, Buy now, Pay, Pay now, Place order, Place your order, Order now, Purchase, Complete
  purchase, Complete order, Checkout, Check out, Confirm payment, Confirm and pay; and Pay or Buy with
  a price after it (Pay $12.99, Buy for $5, Pay 499 INR)
- "Subscribing": Subscribe. "Sending": Send. "Submitting": Submit.

The app reads the name under the point from the system just before the click (`elementAt` in the
native addon): macOS's accessibility, or Windows' UI Automation (`native/src/element.rs`; so far tried
only on CI's Windows machine, on a desktop window and a page in Edge, Chrome and Firefox). There, the
first click in a browser's window can wait up to 3 s for the browser to name its parts, and a later
click on a part with no name about 0.6 s; if no name comes, the click is done with no countdown. Only
the name is read, never what a field holds. Return or ⌘Return with Messages in front, and Return,
⌘Return or ⇧⌘D with Mail in front, count down too, as does typing a new line into Messages
(`policy::keys_kind`, `typing_kind`).

What the agent says of its own step is a second clue (`policy::said_kind`), for a name that's unclear,
in another language or can't be read (a canvas, Linux). `click`, `press_keys` and `type_text` each ask it
whether the step spends money (`pays`): yes counts down as "Paying", Return on a checkout form included,
whatever app is in front. So do its words for a click ("the Pay now button"), when they name one of the
buttons above that pay or subscribe. It only ever adds a pause: a button whose own name is on the list
counts down whatever the agent says. In a browser Hope has just looked at, all of these show the OK
card instead ([below](#a-card-after-outside-text)).

Not covered, said plainly: Hope can't see that a page is a checkout; only the agent has seen the
picture. If the agent doesn't say a step pays, a button that names itself some other way ("Get it now",
"Start trial", "Pay in 4 payments of $5") or in another language, one with no name to read, every click
on Linux, and Return on a checkout form are done at once. **Ask** for clicks and for typing in
Permissions puts a card before every one. On Windows, Enter,
Ctrl+Enter or Alt+S in a mail app, and Enter in a chat app, count down only in the apps on Hope's list
(Outlook, Thunderbird, Phone Link, WhatsApp, Teams, Slack, Telegram, Signal, Discord). A new line typed
into Mail is a line in the message, done at once. Run under **Always** rather than Auto, a risky command
counts down but isn't checked for off-limits places. Tools an engine brings itself (not Hope's) are
invisible to all of this: Hope's API engine has only Hope's tools; Claude Code and Codex run in
codemax's `mcp-only` policy, and whether that also turns off their own web fetch and search is
codemax's to say. A click's name is looked up just before it; when the lookup doesn't answer in
time, only the agent's word is left; without it, the click is done at once.

## Beta

a row marked "Beta" in Permissions (or Settings) is new, and so far tried only on test
machines (CI's Windows, macOS and Linux), not on a real computer. The mark comes off once it has
been (`Action::BETA` in `core/src/policy.rs`; `ui/src/Beta.tsx`).

## Auto / Ask / Always / Never

per action, set in Permissions. **Auto** (commands only) runs a
command without asking unless something in it is risky (`core/src/lookonly.rs`, parsed, never a
guess): deleting, moving or saving files, admin, shells and interpreters, other apps, the screen,
speakers, mic or clipboard, network beyond a plain fetch shown on screen (curl/wget uploads, data,
other methods, saving), changing git, installs and builds, other agents, system settings. Those
count down in the pill ("Deleting files in 3… Esc to stop"). A command that names an off-limits
place anywhere in it (keys, logins, keychains, `.env`, Hope's own data, `/proc`'s environments) is
refused outright (`lookonly::reach`). Home-wide walks, `~/Library`, other disks and variables
count down. What runs under Auto gets a clean environment (PATH, HOME, locale). Pattern matching
can miss a disguised command, and a plain fetch can carry text in its address. Scheduled chats always ask.

On Windows (`core/src/lookonly/cmd.rs`) the list that runs at once is short: `dir`, `type`, `where`,
`echo`, the versions of git, node, docker and gh, a plain `curl` fetch and a few that only describe the computer. Everything else
counts down, `git status`, `ping`, `dir /s` and all of PowerShell included. Commands run through
Windows' own cmd from its System32, in the chat's folder, and never pick up a program that only sits
in that folder. Files on another computer (`\\server\share`) are refused by the file tools.

## The file tools never touch

whatever the settings: SSH/GPG keys, cloud and package logins,
keychains, browser profiles, Messages, Mail, Notes, Calendar, Reminders and Shortcuts data, iPhone backups, `.env` files, Hope's
own data; and while Hope has Full Disk Access, every app's data folder (Safari, chat
apps, every app's container). A command under Auto that names one is refused; a command run
under Always, or one that finds them by itself, runs with your full access and can reach them.

## PDF and Word files

(`read_file`, `core/src/tools/documents.rs`; beta: tried only on test
machines so far) have their own permission, "Read PDFs and Word files", **Always** by default (read
at once, 2026-12-17); on **Ask** a card names the file, its kind and the pages asked for (never its
text) before anything is read, and "for this chat" covers the rest of that chat. Plain text files keep "Read a file" and no card.
The off-limits places above still refuse first, "Read a file" on Never stops documents too, and a
new bot starts without it. On every system, in Rust, no program of the system's: a PDF's, a Word (.docx),
PowerPoint (.pptx) or OpenDocument (.odt) file's text, up to 50,000 characters at a time, after a
line saying how many pages there are, what was shown and how to read on (a page range, "3-7"). It
never reads pictures (a scanned PDF says it has no text), never tries a password (a PDF that opens
without one is read, as every reader does), and says plainly that an old .doc can't be read. A
document can hold orders for the agent, so its text is fenced as data. Hostile files are capped:
50 MB, a limit on everything unpacked, 30 seconds. The activity log gets the path, the kind and the
pages asked for; the core's log counts; neither gets the text.
A command that reads one goes by the same permission, whatever "Run a command" says
(`core/src/lookonly.rs`): a document named to a program (`cat`, `strings`, `pdftotext`,
`textutil`, `pandoc`, `unzip -p`), found by its ending or, when the file is there, by its first
bytes (so a renamed one counts); a pattern that picks one (`*.pdf`); one named in a script
(`python3 -c "…"`); names handed on (`$(ls)`, `xargs`, `find -exec`); and a folder search
(`grep -r`, `rg`, `ag`, `ack`, `git grep`) only where it would show a document's text: any
document when told to show binary files as text (`grep -a`, `rg -a`/`--text`), otherwise a PDF
with no NUL byte early on (an uncompressed one; grep and rg leave the rest out). Programs that
don't show a file's content don't count (`cp`, `mv`, `ls`, `stat`, `touch`, `chmod`, `rm`,
`git add`/`mv`/`rm`/`status`, `unzip -l`, also after `sudo`); a copy read later in the same line,
or in a later command by what's in it, still counts. In an off-limits place only names count. When the command's
own card shows anyway, that card says which documents it reads, so there's one card. Never and a
bot without it refuse. Not caught: a program or script that
finds a document by itself, or a copy that no longer looks like one.

## Approval cards are single use

Cards show only on **Ask** (and in scheduled chats). "Allow all … in this chat" covers that one action type, in that
chat only (history window only; the card beside the pointer offers just "Allow once" and "Don't
allow", by mouse: it never takes keyboard focus). The core refuses any "allow" that arrives within
half a second of the card appearing (`HOPE_APPROVAL_MIN_MS` changes this for tests), so a stray
click or keystroke can't approve a command nobody read.

## Apple Notes

(macOS: `search_notes`, `read_note`, `create_note`, in `core/src/macapps/`) are
read like an account: only once your own words in the chat name them ("check my notes", "in Apple
Notes"; a bare "note" doesn't count), never in a scheduled chat or for another bot. Locked notes stay locked. A new note is created at once (on Ask, it shows whole on a card
first), and its text is escaped (no links or pictures). Hope never changes, moves or deletes a
note: Notes can only rewrite a note's whole body, which turns checklists into plain lists. macOS
asks once to let Hope control Notes (Automation, no Full Disk Access). The activity log keeps
what was searched for, never a note's text.

## Messages

(macOS: `search_messages`, `read_messages`, `core/src/macapps/messages.rs`): off until
you turn on "Read your Messages", and it needs Full Disk Access for Hope (the Permissions row
opens the place). Messages has no scripting for its history, so Hope reads its database
(`~/Library/Messages/chat.db`) read-only, never copied, decoding the text Messages archives in
`attributedBody`. Only your own messages named as yours count ("check my messages", "my texts",
"iMessage"; not "send a message" or "my message"), never in scheduled chats, and new bots start without it. Agents are told not to repeat a
code or password unless you asked for it. Hope can't send messages. Full Disk Access opens
other apps' data to commands too, so while Hope has it, every app's data folder is off limits
to the file tools and asks under Auto (without it, macOS guards the private ones itself); turning
the row off doesn't remove that access (remove it in System Settings).

## Apple Mail

(macOS: `search_mail`, `read_mail`, `draft_mail`, `core/src/macapps/mail.rs`),
every account in it, under the same rule as Notes: since every account in Mail opens at once, only
your own mail named as yours counts ("check my email", "in Apple Mail"); "any new emails?" names
Gmail only. Searches match subjects and senders (Sent: recipients), read in bulk and filtered by
Hope: Mail's own search takes about a minute over a large inbox, and message text can't be
searched quickly. Reading doesn't mark mail read. A draft is saved at once (on Ask, it shows whole on a card first:
from, to, cc, subject, text) and waits in Mail's Drafts: Hope never sends, deletes or moves mail, and drafts
have no bcc or attachments. If Mail is closed, Hope opens it in the background (never in front).

## Apple Calendar and Reminders

(macOS: `apple_calendar_events`, `apple_calendar_add_event`,
`list_reminders`, `create_reminder`, `core/src/macapps/calendar.rs`) come through EventKit in the
app, so each occurrence of a repeating event comes back on its own, from every calendar Calendar
shows (iCloud, Google, work). Read under the same rule as Notes: the calendar words that open a
Google Calendar connector ("my calendar", "meetings", "agenda") open Apple Calendar too, and
"reminders" or "to-do" open Reminders. Unlike the others, a schedule you set up may read them when
its own text names them ("every morning: what's on my calendar today?"); that doesn't carry over
to the chat afterwards, and schedules still never read mail, notes, messages or connected accounts. A new event or reminder is added at once (on Ask, it shows whole on a card first); an
event never invites anyone, and a reminder with a time alerts you then. Hope never changes,
completes or deletes either. macOS asks once for each (Privacy & Security › Calendars, Reminders).
The activity log keeps the dates and words asked for and each addition's card, never what was read.

## Apple Shortcuts

(macOS: `list_shortcuts`, `run_shortcut`, `core/src/macapps/shortcuts.rs`)
go through macOS's own `shortcuts` command. In your own chats an agent sees your shortcuts' names
and folders, and runs one by its exact name when your messages say "shortcut" (not "keyboard
shortcut") or one of them holds every word of its name ("turn on the lights" runs "Lights On"),
after a countdown in the pill ("Running a shortcut in 3… Esc to stop"), **every time**. A shortcut
does whatever it was built to do and Hope can't see inside it, so it always counts down; on Ask, a
card every time, with no "for this chat", naming the shortcut and its folder and showing its whole
input. Schedules and new bots can't run one; what it gives back is fenced as data, and a run is stopped after
2 minutes. The card guards Hope's own tool: clicks and commands can still open Shortcuts.

## Power Automate flows

(Windows: `run_flow`, `core/src/tools/flows.rs`.) The Shortcuts of Windows, through the link
Microsoft gives for running a desktop flow by its name. In your own chats only, and only once your
messages hold every word of the flow's name, since Windows gives no way to list your flows. It
counts down every time ("Running a flow in 3… Esc to stop"); on Ask, a card every time. Power Automate
itself asks you to confirm, unless you've switched that off there. Hope passes the name and nothing
else, and can't tell whether the flow ran or what it answered: it says so. Schedules and new bots
can't run one. So far tried only with a stand-in for Power Automate, never the real app.

## Your browser's front tab

(macOS: `read_browser_tab`, `core/src/macapps/browser.rs`): its
address and title in Safari and in any browser built on Chromium (Chrome, Arc, Brave, Edge,
Vivaldi, Aside and new ones: Hope looks for Chromium's own scripting commands in the app, not for a
name on a list), through each browser's own scripting (macOS asks once per browser). Only once you
point at it in the chat: "this", "current" or "my" with page, tab or site ("summarise this page"),
or the browser named ("in Safari"); a bare "page" or "link" doesn't count, nor does another app that
opens web links, such as a terminal ("in Terminal"). It reads the browser
named, else the one in front (asking from the bar gives the keyboard back to it), else your default
browser if it's open, else the only one open; otherwise it asks. A default browser it can't read
(Firefox) is said, never swapped for another. Never the page's text (that would need "Allow
JavaScript from Apple Events", which Hope never turns on) and never a browser that isn't open. To
open a page, agents use your default browser unless you name another.

Never a private window. A Chromium window is read only when it says its mode is "normal". Safari's
scripting doesn't say, so Hope counts Safari's normal windows on the screen through Accessibility
(they have a tab group button, or a new tab group button with the sidebar open; private ones have
neither) and reads the tab only when every window with
that name is a normal one. When it can't tell (no Accessibility, Safari on another desktop or
minimised), it doesn't read, and says so. An address can hold a sign-in token, so it goes only to
the agent: never the activity log.

On Windows (`native/src/tab.rs`) the same words open it, and it's read through UI Automation, the way a
screen reader does: the window's title and its page's address, in browsers built on Chromium. A
private or guest window is known by the browser's own window name, and a window Hope can't match to
an ordinary one is refused, never guessed at. Firefox gives no way to tell, so its tabs aren't read.

## Signing in with your password manager

(Beta; macOS and Windows: `fill_login`, `core/src/tools/fill.rs`.) Hope presses your password manager's own fill
shortcut on the sign-in page in front, and the manager finds the login for that site. Hope never
holds, reads or asks for a password, and never uses a manager's command line. Pick the shortcut in
Permissions: 1Password (⌘\), Bitwarden or Dashlane (⇧⌘L), KeePassXC (⌃⇧U), or press your own.
On Windows: 1Password (Ctrl+\), Bitwarden (Ctrl+Shift+L), Dashlane (Ctrl+Shift+L, which only opens its
pop-up), KeePassXC (Alt+Shift+U).

- **A card before every fill**, naming the browser in front as the system reports it (never in the
  agent's words): an unlocked manager may fill without asking for Touch ID. There is no "Always"
  and no "for this chat", and no other yes covers it.
- Only in a web browser, and only if the browser the card named is still in front after your yes.
- Only in your own chats, never a schedule's or a bot's.
- `press_keys` refuses those shortcuts (and KeePassXC's ⌃⇧P), whatever app is in front, so ⇧⌘L won't
  toggle Safari's sidebar for an agent either.

Not covered, said plainly: the card guards Hope's own tool and those shortcuts. While your manager is
unlocked, an agent can still click its menus and windows, open its quick search or browser pop-up
(⌥⌘\, ⇧⌘X, Keeper's ⇧⌘K), or run a command that presses keys (that counts down).

## Your clipboard

(Beta: tried only on test machines so far. Every system: `read_clipboard` and
`write_clipboard`, `core/src/tools/clipboard.rs`; the app reads it, `electron/clipboard.mjs`).
The text you copied, only once your message names it ("summarise what I copied", "my
clipboard"; a bare "copy" doesn't count), and text put on it only once you asked to copy ("copy
that"), so a web page can't plant a command there. Never in a schedule's or another bot's chat. What a
password manager marked hidden (macOS's `org.nspasteboard.ConcealedType` and `TransientType`,
Windows' monitor and clipboard-history marks, KDE's `x-kde-passwordManagerHint`) is never read,
and if the marks can't be checked nothing is read. A picture or files: only their kind and size.
Text is cut at 20,000 characters (saying so) and fenced as data; the activity log and the logs
get its length only. On Ask, the card shows the whole text to be copied. The app reads it, so if
macOS asks whether to allow pasting from other apps, it names Hope. On Wayland the desktop
shows the clipboard only to the app in front, and the bar closes as a question goes. So a message
you send from a Hope window (the bar or a chat; typed or said) that names the clipboard has it
read as it's sent, while that window is still in front, when reading it is on Always (on Ask
nothing is read before your OK). The agent gets that only if it then reads and no Hope window
is in front, told it was read as you asked; it's kept for that answer only, never logged. With no
Hope window in front and nothing read as you asked (Ask, or a question held until the last
answer ended), Hope doesn't read it: the agent is told it couldn't (not that it's empty), and
to ask for the text in the chat.
A copy then isn't tried either (GNOME drops it, while Electron says it copied): the agent is told
nothing was copied, and puts the text in its answer. In front, GNOME takes a copy only after a key
press or click in a Hope window, which Hope can't see, so the agent is told the copy is
unconfirmed and puts the text in its answer too. A later read that gives back exactly that text
is refused as maybe stale (Chromium hands a dropped copy back as if it were there), with the same
"paste it into the chat". Under XWayland (`--ozone-platform=x11`)
none of this applies.

## Outlook and OneDrive

(Microsoft 365, every system, **Beta**: `outlook_…` and `onedrive_…`,
`core/src/connectors/microsoft.rs`): connect it in Permissions › Connectors, and Microsoft asks in
your browser which account. Personal accounts (Outlook.com, Hotmail) are the target for now: a
work or school account may need its admins to approve Hope first, and the row says so. Read
only when you name it in the chat
("in Outlook", "my Hotmail", "on OneDrive", "my work email"): mail, the calendar, OneDrive's files
(text files, and Excel on a work or school account), fenced as data. **Draft or change email in
Outlook** and **Add or change Outlook calendar events** are done at once (nothing is sent); on Ask,
the whole draft or event shows on a card first. It never sends mail (it saves drafts, and never asks Microsoft for Mail.Send), never
invites anyone, never changes an event with people invited, and never changes OneDrive. It needs
a Microsoft app registration's client ID: built in (`HOPE_MICROSOFT_CLIENT_ID` at build time)
or pasted in Settings; until then it says it isn't set up.

## Microsoft To Do and OneNote

(The same Microsoft 365 account, every system, **Beta**: `todo_…` and `onenote_…`,
`core/src/connectors/microsoft/`): what Hope does with Apple Reminders and Notes on a Mac. Read only
when you name the app in the chat ("in Microsoft To Do", "my Microsoft tasks", "my OneNote"), and
naming one opens only that one, not your mail; naming Outlook, OneDrive or Microsoft 365 opens the
whole account. "My reminders", "my notes" and "my todo list" don't open them, on Windows either:
someone building an app says the same, and what they're building could then ask for their own tasks.
Hope says what to say instead. A schedule never reads them.

To Do: the lists, and the tasks not done yet or done in the last 30 days. The emails you flagged in
Outlook are a list of their own there, read only when you name that list. OneNote: pages found by
their title (Microsoft has no search of the text inside them), and one page's text; pictures and
files are counted, not read.

**Add tasks to Microsoft To Do** and **Add pages to OneNote** are done at once, or count down first
when others share the list or notebook. A page's text goes in as plain words, never HTML. Hope never
changes, finishes or deletes a task or a page: it never asks Microsoft for the permission that would
let it change a page (To Do has no smaller permission than changing tasks, so there the limit is
Hope's own). If Microsoft 365 was connected before Hope could do this, Disconnect and Connect it
again in Permissions › Connectors.

## The text you've selected

(Beta; `read_selection`, `core/src/tools/selection.rs`, macOS,
Windows and Linux): select text in any app and say "explain the text I selected", "translate the
highlighted text", or "explain this" from the bar or by voice ("this" typed in a chat window, or
"this page", doesn't count). It reads the focused field's selection and the app's name, never
the window's title or anything else: macOS through Accessibility (the switch clicks use), Windows
through UI Automation (or, for a classic text box UI Automation can't read, such as a WinForms
app's, the box's own selection), Linux through AT-SPI, else the PRIMARY selection (the text last
highlighted anywhere). Nothing is copied: no ⌘C or Ctrl+C, so the clipboard stays as it was; an
app that doesn't share its selection is said plainly. Never a password field, and nothing when
the system can't say whether the field is one; a password's dots in PRIMARY are refused too.
The text goes to the agent fenced as data, cut at 20,000 characters (it says so); the activity
log and the logs get its length and the app's name. To rewrite it in place the agent types over
it with `type_text`. Marked Beta: tried so far only on CI's machines.

## Finding where you are

(`find_location`) asks the system: macOS Location Services, Windows'
location service, and on Linux the desktop's Location portal (GeoClue; on GNOME, Settings ›
Privacy › Location Services must be on). Without GPS the place comes from the Wi-Fi networks
nearby: usually tens of metres with Wi-Fi on, rough or none without. Only macOS names the area
(Apple's geocoder); Windows and Linux give the coordinates alone, so the place goes nowhere new.
Agents are told to use it for weather, "near me" and the like, never to guess from the internet
address, and to pass the coordinates on (`wttr.in/LAT,LON`, which runs under Auto). The place goes
to the agent and is kept with the chat's hidden step record; the activity log and the logs get
none. When the system says no, the agent asks you instead.

## Quick reminders

(Beta; `set_quick_reminder`, `list_quick_reminders`, `cancel_quick_reminder`,
`core/src/remind.rs`; every system): "remind me in 20 minutes to stretch", "at 5 pm tell me to call
Mum", "what reminders have I set?", "cancel the stretch one". At the time Hope shows a system
notification titled "Reminder you set", with your words. It goes off only while this computer is
awake and Hope is running, so for one that matters, use your phone's own reminders as well. No
agent runs then. Times are your local time; the answer says the exact time it set and that it
needs the computer awake ("Set for 5:00 pm today, Wed 2 Dec. It goes off only while Hope is
running on this computer; ..."), and a time passed or more than a year ahead is refused. At most
200 characters. Only in your own chats, never a schedule's or another bot's, so a page an agent
read can't put a notification on your screen. Kept in the database: one that comes due while Hope
is closed or the computer asleep shows when it opens, marked "missed, was due 5:00 pm", and
each shows once. With notifications off it's still set, and the agent says where to turn them on.
The activity log keeps each one set, cancelled and shown, with its time and words (as for an Apple
reminder added); the app's and the core's logs never get the words. Apple Reminders stay their own
tools: name the Reminders app or a list for those.

## Clicking for you

(`click`, macOS) is one click, double click or right click at a point in the
chat's latest picture of the screen (`look_at_screen`, at most 3 minutes old); the app turns it
into a point on the screen and moves the pointer there as a hand would (a gentle curve, slow to
start and stop, 0.5 to 1.4 s), rests a moment, then presses and lets go at a finger's pace; the
pointer stays there. Moving the mouse on the way stops it without a click. It never clicks
Hope itself: the app asks macOS which window is frontmost at that point and refuses its own bar,
windows and menu bar icon; the answer card lets Hope's own clicks through to what's under it
(it never takes them), so an agent can't answer its own approval cards. The first click
asks macOS for Accessibility (System Settings opens on it). Agents are told to click with it, not
with osascript, which can drive any app and so still asks under Auto.

## Scroll and drag

(`scroll`, `drag`) work the same way: a point (or two) in the latest
picture, the pointer gliding there first; a drag holds the left button and always lets go, even
when stopped. Each picture is good for one mouse action: the next one looks again.

## Typing and keys

(`type_text`, `press_keys`) go to the app that has the keyboard, at a
person's pace (quicker inside words, a beat after a space or a stop). Shortcuts carry their
modifiers on the key's own events; no modifier key goes down alone, and the ⌥⌘ chord rests while
Hope types. Before every key the app checks that neither Hope nor one of its windows has
the keyboard (so an agent can't press ⌘↩ on its own card) and that the mouse hasn't moved; either
stops it. The chat and the activity log keep how many characters were typed, never the text. When
you close the bar after typing a question, the app you were in gets the keyboard back (as Spotlight
does), so an agent can type where you were.

## On Windows and Linux

the same tools post the system's own input (SendInput; XTest on X11).
Shortcuts there use Ctrl, Alt, Shift and Win (an agent's "cmd" means Ctrl), pressed around the key
as a hand does and always let go. Windows asks nothing, but it silently drops clicks and keys sent
to an app run as administrator (Task Manager, installers, an admin terminal), so Hope checks
first and says it can't rather than claiming it did. On Wayland (the default on recent Ubuntu and Fedora) they go through the
desktop's remote-desktop box instead, asked once (`wayland/`; tried on GNOME). A desktop without
one doesn't let apps move the pointer or type into other apps, so there Hope says it can't and
the agent tells you what to do instead.

## Also

- `list_folder` counts a whole folder tree (`deep: true`: files, folders, sizes, the largest files)
without asking, and agents are told to use it instead of a command.
- Stop ends the running command, not just the agent's turn. Cards left open when Hope quits come
back as expired.
- A replaced file is backed up first (`<data>/journal/<chat>/`).
- Every attempt is in the Activity log.
- What codemax (the program that runs Claude Code and Codex) writes to its error output isn't kept,
  only how long it was: it can hold what you typed or asked. With your own API key, Hope's own agent
  program runs instead, and its error lines do go to Hope's log.
- The windows have a strict CSP: model output can't load remote images or scripts. Replies are plain
Markdown, and nothing in a reply is ever run or loaded ([Replies](development.md#replies)).
