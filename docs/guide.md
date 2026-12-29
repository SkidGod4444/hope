# Using Hope

The full guide. The [README](../README.md) has the short version.

## Ask

macOS: tap **⌥⌘** (both together, then let go) to open the bar; type and press Enter.
Windows: tap **Ctrl+Win** the same way.
Windows and Linux: **Ctrl+Alt+Space** (the tray menu shows the fallback if it's taken:
Alt+Shift+Space or Ctrl+Shift+Space).

## Talk

macOS: **hold ⌥⌘**. Windows: **hold Ctrl+Win**. "Listening…" appears beside the pointer, and what you said is sent
when you let go. Everywhere: hold the bar's mic button. On macOS the keys are read from the
modifier-key state only, so Hope needs no Input Monitoring permission and never sees what you
type; ⌥⌘ followed by another key or a click (⌥⌘Esc, ⌥⌘D, …) is ignored. If another app wants the
same keys, pick ⌃⌥, ⌃⌘ or Right ⌘ alone instead (Settings › Shortcuts). On Windows the choices are
Ctrl+Win, Alt+Win and Shift+Win; they're read from the keyboard's state too, the Start menu stays
shut, and Ctrl+Win with another key (Ctrl+Win+D, …) is ignored. They can't be seen while an app run
as administrator is in front.

## Dictate

**Hold Right ⌥** (macOS) or **Right Ctrl** (Windows, Linux on X11) on its own and
talk; let go, and what you said is typed where your text cursor is, in any app, like the system's
dictation, in English whatever you speak (Hindi said, English typed; with Sarvam). It isn't sent to
an agent and nothing is read aloud. The key is read from the keyboard's state, never by watching
keystrokes (macOS: as ⌥⌘, no Input Monitoring; Windows: GetAsyncKeyState; X11: XQueryKeymap), and
other keys are only looked at, for whether one is down, while a modifier is held. Another key or a
click while you hold it cancels, so shortcuts and special characters still work. **No right-hand
key on your keyboard?** Pick **Ctrl twice** (⌃ twice on macOS) in Settings ›
Shortcuts: tap Ctrl, then press it again within 0.4 s and hold it while you talk. Either
Ctrl counts; a Ctrl held without the tap, a slow second press, or another key between does nothing.
On macOS, Apple's own Dictation can be set to Control pressed twice too: when it's on, Settings says
so, and changing its shortcut (System Settings › Keyboard › Dictation) keeps them apart.
Right Alt isn't used on Windows and Linux: let go on its own it opens apps' menu bars, and it is
AltGr on many layouts. The words go in at once on macOS and Windows (up to 20 characters a key event) and about
30 characters a second on Linux (a key each, held as IBus needs to keep them in order). Typing goes through the same checks as an agent's (never into Hope
itself; never into an app run as administrator on Windows; Accessibility asked the first time on
macOS). Turn it off in Settings › Shortcuts. Wayland doesn't let apps see which
keys are held, so on GNOME dictation gets a shortcut of its own in GNOME's settings (Super+Alt+D
unless taken, added in setup on its own yes): press it and talk, press it again, and the words are
typed a moment later, once its keys are up. The stop key calls off a dictation that's listening.
Other Wayland desktops: not yet.

## Answers at once, works after

When a request needs work, the agent first says what it's doing
("Sure, checking the weather where you are."). The card shows that line and reads it aloud right
away while the work goes on, then reads the answer after it.

## Talks like a person, not a log

The card and the chats show what you said, the answers, and
cards that need your OK, never the agent's steps. **Activity** lists every step. When a step
failed, **Teach a fix** under that answer saves what the agent should do next time.

## The answer card

sits beside the pointer and follows it while Hope listens, works and reads
the answer, never under the pointer and always on the screen. It holds still while a card waits
for your OK and as soon as you move toward it, so you can scroll or click it. Point at it to keep
it, close it or open the chat. ↑ in the empty bar brings the
last one back.

## Ask again mid-answer

Said while an answer is still coming, a question waits on the card as
"Next: …" and is asked by itself once that answer has been read. Questions from the bar go to
your **main agent**: one conversation that goes on however long it's quiet, until you press
**Start fresh** (↺ in the bar, or in its header in Agents). With bots of your own, the bar can hand it
to one of them, which starts it fresh. Which AI Hope runs on is picked in Settings › AI, and nowhere
else. Where you set **Ask** in Permissions, the main agent's cards have **Allow once** and **Deny**,
never "for this chat", since you talk to it all day.

## Where the bar opens

bottom centre by default; Settings › Appearance › **Bar position** picks top centre or
next to the pointer.

## Light or dark

dark by default; **Light**, or **Match the system** (switches with your
computer), in Settings › Appearance. Every window follows at once: the bar, the
answer card, setup and Agents.

## Open Hope…

in the menu bar opens Agents. Each conversation is an agent: its name (click it to rename it), the
AI it runs on (picked in Settings › AI) and where it works. The list says what each is
doing: **Needs your OK**, **Working…**, **Didn't finish**, or **Done** until you've looked. The main
agent is first (★ in an agent's header makes it the main one). What an agent asked one of your bots
shows under it; a scheduled run is under its schedule in **Schedules** (a dot there when one has
news). Search looks through all of them. Deleting an agent deletes what it asked your bots too.

When an agent needs your OK in a conversation you didn't ask from the bar, the card appears in the
screen's top corner and a notification says so.

## Hope at the top of the screen

While Hope is doing something, a small pill sits at the top centre of your screen, just under the
menu bar. When nothing is happening, nothing is there. (Settings › Appearance: **On** or **Off**.)

- Hope's face, in his blue headphones, and what he's doing: **Listening…**, the step he's on
  ("Clicking the address bar"; never what he types), **Needs your OK** (only where you set Ask), or a
  step that can't be undone counting down: **Sending email in 3… Esc to stop**, ticking 3, 2, 1.
  Then it runs.
- A round **Stop** while he listens or works. It stops Hope's turn, the listening, reading aloud,
  and any step counting down. Your other agents carry on (the menu bar's **Stop** stops everyone).
  To stop only the step counting down, say or type **stop** or **no**: the agent is told and goes on.
- After Stop or Esc twice: **Stopped · Undo** for 5 seconds. **Undo** tells that chat "Continue
  where you left off." (it doesn't re-send your request, which could repeat a step that already ran).
- What your other agents have for you: **2 need you** stays until you've answered them; **1 done**
  or **1 didn't finish** shows for 20 seconds (Agents keeps showing it after).
- Click the pill to open the chat it's about, or the list of agents when it's about several.

On a Mac and on Windows, pressing **Esc twice within a second** stops Hope too, whatever app is in
front (on Windows, except an app run as administrator). Hope
never takes the key: one Esc still does what it does in your app, and Hope only looks at it while
he is working, listening or reading aloud.

The pill only reports and stops. You answer a card on the card itself (beside the pointer, or in its chat),
never on the pill. It shows counts and what's going on, never a chat's name or anyone's words. It
appears on the screen your pointer is on and stays there until it goes. It shows over full-screen
apps too. Agents never see it in pictures of the screen, and clicks beside it go to the app
underneath. Your own screen shares and recordings do show it. Not under Wayland yet.

Your chats still belong to one of two helpers in Agents: **Work**, in a cap, takes the chats that
work on your computer (files, apps, code and commands); **Your day**, in a beanie, takes your
calendar, reminders, mail, messages and notes. **Hope**, in blue headphones, is your main agent.
Hope picks each chat's helper from what the chat does. To change it, open the chat's menu (the
helper's name in its header) and pick **Move to …**, or **Let Hope pick** to give it back.

## Settings

(bottom of that window's sidebar, **Settings…** in the menu bar, or ⌘, / Ctrl+,):
the look, keys and dictation, voice, and updates. **Permissions**, beside it, keeps everything about what
may be done: each action, your connected accounts, your bots, and what's off limits.

Your own Anthropic and OpenAI keys are hidden for now in the app that comes with Hope's server, except
where one is already saved or in use; a build without the server has them. Hope Basic, the $5.99 plan,
runs on an AI tool on this computer (Claude Code, Codex, Cursor, OpenCode, Grok or Antigravity) and
never on an API key; it can only be started once one of them is installed. With your own Anthropic
key, **Settings › AI › Your own API keys › Claude model** is what your main agent and your own
chats run on (Opus 5.5 unless you change it). A bot on Claude runs on its own, cheaper model,
picked in **Permissions › Bots**: Sonnet 5.5 (the default) or Haiku 5.5 for small, quick jobs. Bots
think at medium effort, which keeps them quick and cheap. The tasks your agents hand to that bot run
on it too.

## What agents may do

Agents act only through Hope's tools. Each has a setting in **Permissions**: Auto (commands
only), Ask, Always or Never. Hope just does it; a step it knows can't be undone (sending or posting to
other people, deleting in an account, paying, running a shortcut, a risky command) waits 3 seconds in the
pill first, and **Ask** brings back the OK card. Once Hope has read text from outside in a turn (a
web page, an email or message, a downloaded file or document), that turn's commands, clicks,
typing and steps that can't be undone ask first, and the card says why.

| Action | Default |
|---|---|
| Run a command | **Auto**: runs at once unless something in it is risky; risky ones count down 3 seconds; ones naming an off-limits place are refused |
| Create or change a file | **Always** (a changed file's old copy is kept for Undo) |
| Read a file, look inside a folder, search your past chats | **Always** |
| Look at your screen | **Always** (macOS asks once for Screen Recording) |
| Find where you are | **Always** (the system asks once: macOS Location Services, Windows' location setting, the Linux desktop's box) |
| Click, scroll and drag on your screen | **Always** (macOS asks once for Accessibility; Linux: X11, or on Wayland through the desktop's box, asked once; tried on GNOME) |
| Type and press keys | **Always** (the same Accessibility switch on macOS; Linux: X11, or Wayland as above) |
| Fill logins from your password manager (Mac and Windows, Beta) | **Ask**, every time: it presses your manager's own shortcut on the sign-in page in front, and Hope never sees the password |

On the web, agents use your default browser unless you name another.

What Auto counts as risky, and the limits nothing can lift, are under [Safety](safety.md).

## Voice

Voice needs your own [Sarvam AI](https://www.sarvam.ai) key (Settings › Voice). Without one there is
no listening and nothing is read aloud; typing works as always. A recording stops itself after 60 s.

**With a Sarvam key**, what you say becomes text with `saaras:v4`: English, Hindi and other Indian languages, mixed too. Recordings over 29 s go
in parts cut at a quiet moment. Answers are read aloud with `bulbul:v4-flash` in Hindi, Bengali,
Tamil, Telugu, Gujarati, Kannada, Malayalam, Marathi, Punjabi and Odia. Each language is picked from
the answer's script (Marathi when that's what you last spoke). Hindi written in Latin letters is read
as Hindi too.

**Add a [Deepgram](https://deepgram.com) key too**, and English answers are read in an American voice
(Aura-2 `aura-2-thalia-en`). Answers in Indian languages stay with Sarvam.

**Ask in Hindi or Hinglish** and the answer is written in English, then read aloud in Hinglish:
each sentence goes through Sarvam's translator (`mayura:v1`) and Sarvam's Hindi voice reads it.

**Reading aloud streams:** each sentence is sent the moment it's complete, so the first sound comes
about 0.3–0.4 s after a sentence, or about 2.2 s for Hinglish. If streaming fails, sentences are
fetched whole; if one can't be fetched either, the rest of that answer isn't read, and the card has it.

**What leaves your computer:** with a Sarvam key, your recording goes to Sarvam. With a Sarvam or
Deepgram key, the words of each answer read aloud go to that service. Silence and a blocked mic are
caught before anything is sent, and Hope saves no audio. Each key is locked with Electron's
`safeStorage` (the macOS Keychain, Windows DPAPI or the Linux secret store; Linux without one won't
keep it). It's unlocked only when voice needs it and handed to the core over its stdin: never an
environment variable, command line, page or log line.

## Same on every system

The bar, the answer card, setup and the history window use the same layout, sizes, fonts and colours
on macOS, Windows and Linux. What each system forces:

| | macOS | Windows | Linux |
|---|---|---|---|
| Bar and setup surface | Apple's Liquid Glass edge (macOS 26+) around a solid fill in your theme (dark by default) | the same, solid | the same, solid |
| Open the bar | tap ⌥⌘ (opens at the chosen place) | tap Ctrl+Win, or Ctrl+Alt+Space (or the next free of Alt+Shift+Space, Ctrl+Shift+Space) | Ctrl+Alt+Space, as on Windows; on Wayland through the desktop's shortcut portal (it asks once) |
| Talk | hold ⌥⌘ or the mic button | hold Ctrl+Win or the mic button | hold the mic button |
| Dictate (typed where you are) | hold Right ⌥ alone, or ⌃ twice (tap, then hold) | hold Right Ctrl alone, or Ctrl twice | hold Right Ctrl alone, or Ctrl twice, on X11; GNOME on Wayland: press its shortcut, talk, press again (no held keys for apps); other Wayland desktops not yet |
| Answer card | solid dark card that follows the pointer, read aloud | the same | the same on X11 (following not yet run on a real Linux display); on Wayland it stays where it opened (Wayland doesn't tell apps where the pointer is) |
| Clicking the answer card | while the pointer is on it | while the pointer is on it | only while a card waits for your OK (the window can't tell where the pointer is) |
| Setup asks for | mic, notifications, Desktop/Documents/Downloads, Screen Recording | nothing (shows the mic if Windows has it off) | nothing |
| Your own apps | Notes, Mail, Calendar, Reminders, Messages, Shortcuts, on this Mac | Outlook, To Do and OneNote through your Microsoft account; Power Automate flows you name. No texts: Hope sees only what Phone Link shows on the screen | Outlook, To Do and OneNote through your Microsoft account |
| Your browser's front tab | Safari and browsers built on Chromium | browsers built on Chromium; not Firefox | not yet |
| Filling logins | your password manager's shortcut, asked every time | the same | not yet |
| Finding where you are | Location Services, with the area's name | Windows' location service, coordinates only | the desktop's Location portal (GeoClue), coordinates only |
| History window buttons | traffic lights, top left | system buttons over the top right | same as Windows |

## Linux

**Linux, Wayland.** Wayland only gives an app global keys through the desktop's shortcut portal,
which Hope turns on (`GlobalShortcutsPortal`); not every desktop has one, and GNOME hides tray
icons without the AppIndicator extension. Starting Hope while it runs opens the bar, so a
keyboard shortcut in the system's settings that starts Hope always works. Wayland also doesn't
let apps place their windows, so the bar opens where the desktop puts it, not bottom centre. CI
draws on X11 (Xvfb), so it can't check any of this: try it on a real Ubuntu or Fedora desktop.
