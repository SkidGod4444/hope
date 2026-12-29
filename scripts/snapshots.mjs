// Draws Hope's bar, the answer beside the pointer, setup and history windows hidden (never a screen capture) in light and dark,
// on whatever system runs it, and saves each as <os>-<view>-<theme>.png plus a .json of where its
// parts are and how they're drawn. It also checks the bar opens bottom centre and grows upward.
//
//   node scripts/snapshots.mjs <out folder> [darwin|win32|linux]
//
// The optional system draws that system's version of the pages (for checking them on a Mac).
// On Linux, run it under a display: xvfb-run -a node scripts/snapshots.mjs out
// Compare two systems' results with: python3 scripts/compare_snapshots.py <a> <a-os> <b> <b-os>
// A packaged build instead of the source: HOPE_SNAPSHOT_APP=<its executable> (it uses its own core).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pointerRun } from "./check_pointer.mjs";
import { refuseOldSettings } from "../electron/old-app.mjs";

refuseOldSettings(); // DUNEBOT_… settings from before the rename would be skipped without a word

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.resolve(process.argv[2] ?? "snapshots");
const as = process.argv[3] ?? "";
const tag = as || process.platform;
const packaged = process.env.HOPE_SNAPSHOT_APP;
const core = path.join(root, "core", "target", "debug", process.platform === "win32" ? "hope-core.exe" : "hope-core");
const electron = path.join(root, "node_modules", "electron", "cli.js");
if (!packaged && !fs.existsSync(core)) throw new Error(`build the core first (bun run core): ${core}`);
fs.mkdirSync(out, { recursive: true });

const snapFile = (n) => path.join(root, "scripts", "snap", `${n}.js`);
/** One script made of several, run one after the other in the page (the last one's result is kept):
 * a scene and what's set up before it. */
function scriptsJoined(name, ...files) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hope-snap-script-")), `${name}.js`);
  fs.writeFileSync(file, files.map((f) => fs.readFileSync(snapFile(f), "utf8")).join("\n;\n"));
  return file;
}
// Hope's notes beside things on the screen: the stand-in picture the test agent looks at, and the
// app's own stage for them (electron/main.mjs NOTES_STAGE: one hidden window for a 1000 x 640 screen).
const NOTES = { HOPE_SCREEN_STUB: path.join(root, "electron", "assets", "icon.png") };

/** Hope's wash in a theme, as a page computes it ("rgb(201, 215, 248)"): read from ui/src/wash.css,
 * the one place the pill, the cloud and the notes take it from. */
function washOf(theme) {
  const css = fs.readFileSync(path.join(root, "ui", "src", "wash.css"), "utf8");
  const block = css.split(`/* wash:${theme} */`)[1]?.split("/* wash:end */")[0] ?? "";
  const rgb = (k) => {
    const h = block.match(new RegExp(`--wash${k}:\\s*(#[0-9a-fA-F]{6});`))?.[1] ?? "#000000";
    return `rgb(${[1, 3, 5].map((n) => parseInt(h.slice(n, n + 2), 16)).join(", ")})`;
  };
  return { wash: rgb(""), ink: rgb("-ink") };
}
const SHOTS = [
  ["bar", "bar", { HOPE_SNAPSHOT_PLACE: "1" }],
  ["caption", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption.js") }],
  ["caption-markdown", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-markdown.js") }],
  ["caption-hover", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-hover.js") }],
  ["caption-long-code", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-long-code.js") }],
  // A long answer on its newest lines: the lines above fade under the card's top edge.
  ["caption-long-answer", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-long-answer.js") }],
  ["caption-approval-long", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval-long.js") }],
  ["caption-approval-all", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval-all.js") }],
  ["caption-approval", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval.js") }],
  ["caption-approval-still", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval-still.js") }],
  // After outside text (a fetched page), a risky step asks and says why (2026-12-17).
  ["caption-approval-outside", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval-outside.js") }],
  // The answer card following a scripted pointer, then holding still while a card waits for an OK.
  ["caption-follow", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-follow.js"), HOPE_SNAPSHOT_FOLLOW: "1" }],
  ["caption-grab", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-grab.js"), HOPE_SNAPSHOT_FOLLOW: "grab" }],
  // Sarvam's MP3s play on the built page (blob: audio allowed by its CSP).
  ["caption-sarvam", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-sarvam.js") }],
  // Sarvam's streamed audio plays through the page's AudioContext as it arrives.
  ["caption-stream", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-stream.js") }],
  ["caption-next", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-next.js") }],
  ["caption-approval-next", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval-next.js") }],
  ["caption-first-line", "caption", { HOPE_SNAPSHOT_WAIT: "100", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-first-line.js") }],
  ["caption-held-read", "caption", { HOPE_SNAPSHOT_WAIT: "100", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-held-read.js") }],
  // The first question of a new chat, spoken from the bar, is read aloud.
  ["caption-voice-ask", "caption", { HOPE_SNAPSHOT_WAIT: "100", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-voice-ask.js") }],
  // A card closing just as a new one opens leaves the new one open and read aloud (main and the page).
  // (FOLLOW "show": the scripted pointer and main's show hook only; the follow checks are caption-follow's.)
  ["caption-reopen", "caption", { HOPE_SNAPSHOT_FOLLOW: "show", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-reopen.js") }],
  // The test agent clicks, scrolls, drags, types and presses keys; the app logs it (stand-ins, no real input).
  ["caption-click", "caption", {
    HOPE_SCREEN_STUB: path.join(root, "electron", "assets", "icon.png"),
    HOPE_INPUT_STUB: "1",
    HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-click.js"),
  }],
  // Teaching: the test agent points at a tab in a stand-in picture, looks again, then clicks under the
  // highlight (stand-ins); the click must not be refused as Hope's own window (check_pointer.mjs).
  ["pointer", "pointer", {
    HOPE_SCREEN_STUB: path.join(root, "electron", "assets", "icon.png"),
    HOPE_INPUT_STUB: "1",
    HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "pointer.js"),
  }],
  // Hope's notes (electron/notes.mjs): five notes, each beside its own stand-in thing; the same with
  // the largest named text, one note too many and one cleared; and the dark look put on while they're up.
  ["notes", "notes", { ...NOTES, HOPE_SNAPSHOT_SCRIPT: snapFile("notes") }],
  ["notes-large", "notes", { ...NOTES, HOPE_SNAPSHOT_SCRIPT: scriptsJoined("notes-large", "notes-large", "notes") }],
  ["notes-dark", "notes", { ...NOTES, HOPE_SNAPSHOT_SCRIPT: scriptsJoined("notes-dark", "notes-dark", "notes") }],
  // The cloud beside the pointer with large words, and on the dark look (the agent's cloud_style).
  ["cloud-style-large", "caption", { HOPE_SNAPSHOT_SCRIPT: snapFile("cloud-style-large") }],
  // The cloud as it is on Apple's glass (macOS 26+): the window is the card itself, as the pill's is,
  // so the picture is the card and nothing round it; Hope's face sits inside its corner. Over a
  // stand-in backdrop (a snapshot has no real glass): a card waiting for an OK, and an answer.
  ["cloud-glass", "caption", { HOPE_SNAPSHOT_CLOUD: "glass", HOPE_SNAPSHOT_MATERIAL: "glass", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-approval.js") }],
  ["cloud-glass-large", "caption", { HOPE_SNAPSHOT_CLOUD: "glass", HOPE_SNAPSHOT_MATERIAL: "glass", HOPE_SNAPSHOT_SCRIPT: snapFile("cloud-style-large") }],
  ["cloud-glass-answer", "caption", { HOPE_SNAPSHOT_CLOUD: "glass", HOPE_SNAPSHOT_MATERIAL: "glass", HOPE_SNAPSHOT_STANDIN: "dark", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-markdown.js") }],
  ["cloud-style-dark", "caption", { HOPE_SNAPSHOT_SCRIPT: scriptsJoined("cloud-style-dark", "cloud-style-dark", "cloud-style-large") }],
  // Dictation: words as if just said (no microphone) typed through the app's stand-in keyboard; then
  // with Hope's own window holding the keyboard, nothing typed and the card says why.
  ["caption-dictation", "caption", { HOPE_INPUT_STUB: "1", HOPE_DICTATION_TEST: "1", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-dictation.js") }],
  ["caption-dictation-refused", "caption", {
    HOPE_INPUT_STUB: "1",
    HOPE_DICTATION_TEST: "1",
    HOPE_SNAPSHOT_KEYBOARD: "ours",
    HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "caption-dictation.js"),
  }],
  ["bar-held", "bar", { HOPE_SNAPSHOT_HELD: "1", HOPE_SNAPSHOT_WAIT: "100", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "bar-held.js") }],
  // Hope's pill at the top of the screen: listening, at work on a step (Stop), waiting for your OK,
  // other agents' news ("2 need you", "1 done"), all of it at once, and nothing when idle. The last
  // two are the Mac's glass over a busy backdrop, bright and dark.
  ...["pill-listening", "pill-working", "pill-needs-ok", "pill-countdown", "pill-stopped", "pill-others", "pill-mixed", "pill-idle"].map((n) => [n, "pill", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", `${n}.js`) }]),
  // Liquid glass is macOS's (electron-liquid-glass); elsewhere the pill has no glass to draw.
  ...(process.platform === "darwin"
    ? [
        ["pill-glass", "pill", { HOPE_SNAPSHOT_MATERIAL: "glass", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "pill-mixed.js") }],
        ["pill-glass-dark", "pill", { HOPE_SNAPSHOT_MATERIAL: "glass", HOPE_SNAPSHOT_STANDIN: "dark", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "pill-others.js") }],
      ]
    : []),
  ["setup", "setup", {}],
  ["main", "main", {}],
  // The sidebar with ten made-up chats: the logo at the left edge, the main agent's wide card, the
  // others as cards in two columns. On a Mac also on its glass.
  ["sidebar", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "sidebar.js") }],
  ...(tag === "darwin" ? [["sidebar-glass", "main", { HOPE_SNAPSHOT_MATERIAL: "glass", HOPE_SNAPSHOT_STANDIN: "dark", HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "sidebar.js") }]] : []),
  ["chat", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "chat.js") }],
  ["chat-fix", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "fixes-chat.js") }],
  ["chat-markdown", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "markdown.js") }],
  ["fixes", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "fixes-page.js") }],
  ["schedules", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "schedules.js") }],
  // A delete asks first (here on a switched-off schedule), and a draft stays with its chat.
  ["schedules-delete", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "schedules-delete.js") }],
  ["toast-focus", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "toast-focus.js") }],
  ["chat-draft", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "chat-draft.js") }],
  // Activity in plain words (a file change you allowed, a schedule and a bot added).
  ["activity", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "activity.js") }],
  ["permissions", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "permissions.js") }],
  // Cards for long text: a note of several lines, then one long line, each whole in the card's box (a
  // stand-in osascript, a script with #!, so not on Windows).
  ...(process.platform === "win32" ? [] : [["approval-long", "main", {
    HOPE_OSASCRIPT: path.join(root, "scripts", "osascript_standin.py"),
    HOPE_NOTES_LOG: path.join(os.tmpdir(), "hope-snap-notes.jsonl"),
    HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "approval-long.js"),
  }]]),
  // A Shortcuts run's card: its two-line input whole in the box, and no "for this chat" (a stand-in
  // shortcuts command, a script with #!, so not on Windows).
  ...(process.platform === "win32" ? [] : [["approval-shortcut", "main", {
    HOPE_SHORTCUTS: path.join(root, "scripts", "shortcuts_standin.py"),
    HOPE_SHORTCUTS_LOG: path.join(os.tmpdir(), "hope-snap-shortcuts.jsonl"),
    HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "approval-shortcut.js"),
  }]]),
  // The card before a password manager's fill, in the chat and beside the pointer (macOS's and
  // Windows' tool; the shortcut in it is the core's, so not drawn for the other system).
  ...(tag === process.platform && tag !== "linux" ? ["main", "caption"].map((view) => [view === "main" ? "approval-fill" : "caption-approval-fill", view, {
    HOPE_INPUT_STUB: tag === "win32" ? "front:Google Chrome|chrome.exe|web" : "front:Google Chrome|com.google.Chrome|web",
    HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "approval-fill.js"),
  }]) : []),
  // Settings (bottom of the sidebar, or ⌘,): the look, keys, voice and updates; Permissions keeps every safety control.
  ["settings", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "settings.js") }],
  // The password manager's row, where Hope can fill (core/src/tools/fill.rs).
  ...(tag !== "linux" ? [["permissions-fill", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "permissions-fill.js") }]] : []),
  ["permissions-voice", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "permissions-voice.js") }],
  // Settings › Look: the other theme picked; the window's colours follow (drawn in the one picked).
  ["permissions-theme", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "permissions-theme.js") }],
  // Settings › Keys: the dictation key picker, "Ctrl twice" picked (for keyboards with no right-hand key).
  ["settings-dictation-key", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "settings-dictation-key.js"), HOPE_SNAPSHOT_APPLE_DICTATION: "1" }],
  // Settings › Account with Hope's server (made-up answers, no server): nothing bought, credits, a refused card, out of reach.
  ["account-start", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "account.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": false, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": false, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"none\"}, \"credits\": null, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  ["plan-tools", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "plan-tools.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": false, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": false, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"none\"}, \"credits\": null, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  ["account-credits", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "account.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": true, \"hopeAI\": true, \"voice\": true, \"selected\": \"hope_ai\", \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": true, \"hopeAI\": true, \"voice\": true, \"selected\": \"hope_ai\", \"topUp\": \"none\"}, \"credits\": {\"available\": 12.5}, \"topUpDollars\": 25, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"topUpDollars\": {\"min\": 5, \"max\": 100}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  ["account-card", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "account.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": true, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"card_failed\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": true, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"card_failed\"}, \"credits\": {\"available\": 0}, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": \"active\", \"access\": true, \"paidThrough\": \"2027-01-09T00:00:00.000Z\", \"renews\": true}}}" }],
  ["account-unreachable", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "account.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"reason\": \"unreachable\"}, \"account\": {\"unreachable\": true}}" }],
  // A start the Hope account refused: the card in the main window, the line in the bar.
  ["refusal", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "refusal.js") }],
  ["bar-refusal", "bar", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "refusal.js") }],
  // Hope Basic has no voice: nothing in the bar or Settings offers to talk or dictate.
  ["bar-no-voice", "bar", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "no-voice.js"), HOPE_SNAPSHOT_ACCOUNT: JSON.stringify({ known: { access: { ownAgent: true, hopeAI: false, voice: false, selected: "own_agent", topUp: "none" } }, account: { unreachable: true } }) }],
  ["settings-no-voice", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "no-voice.js"), HOPE_SNAPSHOT_ACCOUNT: JSON.stringify({ known: { access: { ownAgent: true, hopeAI: false, voice: false, selected: "own_agent", topUp: "none" } }, account: { unreachable: true } }) }],
  // The user's own Anthropic and OpenAI keys, hidden for now: nothing bought (both plans on offer), Hope Plus, Hope Basic.
  ["no-own-keys-new", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "no-own-keys.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": false, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": false, \"hopeAI\": false, \"voice\": false, \"selected\": null, \"topUp\": \"none\"}, \"credits\": {\"available\": 0}, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  ["no-own-keys-plus", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "no-own-keys.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": true, \"hopeAI\": true, \"voice\": true, \"selected\": \"hope_ai\", \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": true, \"hopeAI\": true, \"voice\": true, \"selected\": \"hope_ai\", \"topUp\": \"none\"}, \"credits\": {\"available\": 12.5}, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  ["no-own-keys-basic", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "no-own-keys.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": true, \"hopeAI\": false, \"voice\": false, \"selected\": \"own_agent\", \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": true, \"hopeAI\": false, \"voice\": false, \"selected\": \"own_agent\", \"topUp\": \"none\"}, \"credits\": {\"available\": 0}, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  // Voice kept off for someone who had picked this computer's voice, until they turn it on: with Hope's
  // server, and with their own keys.
  ["settings-voice-asks", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "voice-asks.js"), HOPE_SNAPSHOT_ACCOUNT: "{\"known\": {\"access\": {\"ownAgent\": true, \"hopeAI\": true, \"voice\": true, \"selected\": \"hope_ai\", \"topUp\": \"none\"}}, \"account\": {\"signedIn\": true, \"access\": {\"ownAgent\": true, \"hopeAI\": true, \"voice\": true, \"selected\": \"hope_ai\", \"topUp\": \"none\"}, \"credits\": {\"available\": 12.5}, \"topUpDollars\": 25, \"prices\": {\"currency\": \"USD\", \"taxOnTop\": true, \"start\": {\"cents\": 2000, \"credits\": 25}, \"topUp\": {\"cents\": 1000, \"credits\": 10}, \"topUpDollars\": {\"min\": 5, \"max\": 100}, \"ownAgent\": {\"cents\": 599, \"every\": \"month\"}}, \"ownAgent\": {\"status\": null, \"access\": false, \"paidThrough\": null, \"renews\": false}}}" }],
  ["settings-voice-asks-own", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "voice-asks.js") }],
  // Settings › Updates: the new-version check turned off and on, and the line once a newer version is known.
  ["settings-updates", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "settings-updates.js") }],
  // Permissions › Bots (three bots, one open in the editor), and the bar's picker with them in it.
  ["bots", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "bots.js") }],
  ["bar-bots", "bar", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "bar-bots.js") }],
  // New bot: all 15 actions in two groups; it starts with this computer's, none of your accounts'.
  ["bots-new", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "bots-new.js") }],
  ["permissions-connectors", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "permissions-connectors.js") }],
  // Microsoft 365's form: not set up yet (no Microsoft app built in), the client ID of the user's own
  // app registration and its redirect URI, no secret box (a public client), and the Beta mark.
  ["permissions-microsoft", "main", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "permissions-microsoft.js") }],
  // The log kept in a file (a test folder per run): the app's lines and the core's, all of them.
  ["log-file", "caption", { HOPE_SNAPSHOT_SCRIPT: path.join(root, "scripts", "snap", "log-file.js") }],
];
const problems = [];
// The New bot editor's chips, a Mac's page (the Mac's own apps: reading in the first group, changes
// with the accounts); Windows' has the browser's tab and flows, other systems' neither.
const BOT_PILLS = { darwin: "23,13", win32: "17,9", linux: "15,9" };
const MAC_ONLY = ["notes-read", "notes-write", "mail-read", "mail-draft", "messages-read", "apple-calendar-read", "apple-calendar-write", "reminders-read", "reminders-write", "shortcuts-read", "shortcuts-run", "browser-read", "password-fill"];
// The core's default for a new bot, as the page sees it: a Mac drawing another system's page has a
// core that offers the Mac's apps, which that page doesn't show.
const botCore = (res) => (res.coreDefault ?? []).filter((k) => res.platform === "darwin" || !MAC_ONLY.includes(k) || (res.platform === "win32" && k === "browser-read"));
// HOPE_SNAPSHOT_ONLY=caption,caption-stream: just those views.
const only = process.env.HOPE_SNAPSHOT_ONLY?.split(",").map((s) => s.trim()).filter(Boolean);

for (const theme of ["light", "dark"])
  for (const [name, view, extra] of SHOTS) {
    if (only?.length && !only.includes(name)) continue;
    const file = path.join(out, `${tag}-${name}-${theme}.png`);
    fs.rmSync(file, { force: true });
    const env = {
      ...process.env,
      HOPE_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "hope-snap-")),
      HOPE_APPROVAL_MIN_MS: "0",
      ...(packaged ? {} : { HOPE_CORE: core }),
      HOPE_SNAPSHOT: file,
      HOPE_SNAPSHOT_STILL: "1",
      HOPE_SNAPSHOT_VIEW: view,
      HOPE_SNAPSHOT_THEME: theme,
      // Times on the pages read the same on every system (the digits are tabular).
      TZ: "UTC",
      // Glass can't be captured; every system is drawn on the plain card so they can be compared.
      HOPE_SNAPSHOT_MATERIAL: "none",
      // The same agents everywhere (the test agent only), found at once.
      HOPE_CODEMAX: path.join(root, "no-codemax-for-snapshots"),
      ...(as ? { HOPE_SNAPSHOT_PLATFORM: as } : {}),
      ...extra,
      ...(name === "log-file" ? { HOPE_LOG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "hope-log-")) } : {}),
    };
    const args = packaged ? [] : [electron, "."];
    if (process.platform === "linux") args.push("--no-sandbox"); // containers and CI have no setuid sandbox
    const r = spawnSync(packaged ?? process.execPath, args, { cwd: root, env, encoding: "utf8", timeout: 90_000 });
    const log = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    const problemsBefore = problems.length;
    if (!fs.existsSync(file)) {
      problems.push(`${name} ${theme}: no picture (exit ${r.status ?? r.signal})\n${log.slice(-1500)}`);
      continue;
    }
    let note = "";
    if (log.includes("never held still")) note += " (never held still: taken after 15 s anyway)";
    if (extra.HOPE_SNAPSHOT_PLACE) {
      // "bar placed: card 596x60 at 378,794; gap below 24, left 378, right 378"
      const seen = [...log.matchAll(/bar (placed|resized): card (\d+)x(\d+) at -?\d+,-?\d+; gap below (-?\d+), left (-?\d+), right (-?\d+)/g)];
      for (const what of ["placed", "resized"]) {
        const m = seen.find((s) => s[1] === what);
        if (!m) {
          problems.push(`${name} ${theme}: no "bar ${what}" line in the log`);
          continue;
        }
        const [, , w, h, below, left, right] = m.map(Number);
        if (below !== 24) problems.push(`${name} ${theme}: bar ${what} ${below}px above the bottom, want 24`);
        if (Math.abs(left - right) > 1) problems.push(`${name} ${theme}: bar ${what} off centre (left ${left}, right ${right})`);
        note += ` ${what} ${w}x${h}`;
      }
    }
    if (name === "caption-sarvam") {
      // "speech: 2 queued, 2 started, 2 ended, …; sarvam read 2, 0 not read"
      const m = log.match(/speech: .*sarvam read (\d+), (\d+) not read/);
      if (!m) problems.push(`${name} ${theme}: no "speech:" line in the log`);
      else if (m[1] !== "2" || m[2] !== "0") problems.push(`${name} ${theme}: Sarvam read ${m[1]}, ${m[2]} not read (blob audio blocked?)`);
      else note += " sarvam played 2 of 2";
    }
    if (name === "caption-voice-ask") {
      // A new chat's first answer: read aloud (a "speech:" line with sentences streamed).
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (!/speech: .*streamed [1-9]/.test(log)) problems.push(`${name} ${theme}: a new chat's first answer wasn't read aloud (${JSON.stringify(res)})\n${log.split("\n").filter((l) => /speech|caption|turn/.test(l)).slice(-6).join("\n")}`);
      else note += " read aloud";
    }
    if (name === "caption-reopen") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const lines = `\n${log.split("\n").filter((l) => /speech|caption|turn/.test(l)).slice(-8).join("\n")}`;
      if (!res) problems.push(`${name} ${theme}: the script returned nothing`);
      else {
        const [x, y] = res.numbers ?? [];
        if (!(typeof x === "number" && y === x + 1)) problems.push(`${name} ${theme}: main's cards weren't numbered one after another (${JSON.stringify(res.numbers)})`);
        if (!/caption: an older card's close ignored/.test(log)) problems.push(`${name} ${theme}: main let an older card's close hide the newer card${lines}`);
        if (!res.caught) problems.push(`${name} ${theme}: the fading card's close timer was never set`);
        if (!res.open) problems.push(`${name} ${theme}: the old card's close took the new card with it (${JSON.stringify(res)})`);
        if (!res.read || !/speech: .*streamed [1-9]/.test(log)) problems.push(`${name} ${theme}: the new card's answer wasn't read aloud (${JSON.stringify(res)})${lines}`);
        if (problems.length === problemsBefore) note += " old close ignored, new card read aloud";
      }
    }
    if (name === "caption-click") {
      // The picture is 512 px of the display under the pointer: (10, 20) in it is a point on that display.
      const want = [
        /input: stand-in click ×1 at -?\d+,-?\d+/,
        /input: stand-in scroll 0,-1 ×6 at -?\d+,-?\d+/,
        /input: stand-in drag -?\d+,-?\d+ → -?\d+,-?\d+/,
        /input: stand-in typing, 11 characters/,
        /input: stand-in keys ctrl\+t ×2/,
      ];
      const missing = want.filter((re) => !re.test(log));
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (missing.length) problems.push(`${name} ${theme}: the app didn't take ${missing.map(String).join(", ")}; steps ${JSON.stringify(res)}\n${log.split("\n").filter((l) => /input|screen|turn/.test(l)).slice(-10).join("\n")}`);
      else note += " clicked, scrolled, dragged, typed and pressed keys (stand-ins)";
    }
    if (name.startsWith("notes")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const lines = `\n${log.split("\n").filter((l) => /notes|input|screen|turn/.test(l)).slice(-12).join("\n")}`;
      if (!res) problems.push(`${name} ${theme}: the script returned nothing${lines}`);
      else {
        const why = [];
        const failed = (res.steps ?? []).filter((st) => st.status !== "done" || st.result !== "done");
        if (failed.length) why.push(`steps failed: ${JSON.stringify(failed)}`);
        // notes-large puts up one more than fit (the oldest comes down) and clears one by its id.
        const want = name === "notes-large" ? { n: 4, ids: ["n3", "n4", "n5", "n6"] } : { n: 5, ids: ["n1", "n2", "n3", "n4", "n5"] };
        const ids = (res.notes ?? []).map((n) => n.id);
        if (JSON.stringify(ids) !== JSON.stringify(want.ids)) why.push(`the notes up are ${JSON.stringify(ids)}, want ${JSON.stringify(want.ids)}`);
        if (res.stage?.width !== 1000 || res.stage?.height !== 640) why.push(`the stage is ${JSON.stringify(res.stage)}, want 1000x640`);
        if (!res.onStage) why.push(`a note is hidden or off the stage: ${JSON.stringify(res.notes)}`);
        if (res.onEachOther) why.push(`${res.onEachOther} notes are on another note: ${JSON.stringify(res.notes)}`);
        if (res.onThings) why.push(`${res.onThings} notes are on one of the things: ${JSON.stringify(res.notes)}`);
        // Each of the first three is beside its own email: to the list's right, in the list's order.
        const mail = (res.notes ?? []).filter((n) => ["n1", "n2", "n3"].includes(n.id));
        if (!mail.every((n) => n.side === "right" && n.x === 470) || !mail.every((n, i) => i === 0 || n.y > mail[i - 1].y)) why.push(`the emails' notes aren't a column to the list's right: ${JSON.stringify(mail)}`);
        if (res.tails !== want.n || res.faces !== want.n || res.closes?.length !== want.n || res.closes.some((c) => c !== "Close this note")) why.push(`each note has a tail, Hope's face and a close button: ${res.tails} tails, ${res.faces} faces, ${JSON.stringify(res.closes)}`);
        // The look: 13 px on the cloud's paper; x-large is 18 px; the dark look is dark in either theme.
        // (Hope's wash, the pill's: read from the one place it's written, ui/src/wash.css.)
        const paper = { light: washOf("light").wash, dark: washOf("dark").wash };
        const look = name === "notes-large" ? { font: "18px", paper: paper[theme] } : name === "notes-dark" ? { font: "13px", paper: "rgb(28, 28, 30)" } : { font: "13px", paper: paper[theme] };
        if (res.font !== look.font || res.paper !== look.paper) why.push(`its words are ${res.font} on ${res.paper}, want ${look.font} on ${look.paper}`);
        if (!/notes: hidden while a picture of the screen is taken/.test(log)) why.push("the notes weren't hidden while the second picture was taken");
        if (name === "notes-large" && !/notes: n1 down \(one more than fit\)/.test(log)) why.push("the sixth note didn't take the oldest down");
        if (name === "notes-large" && !/notes: n2 down \(the agent took it down\)/.test(log)) why.push("note n2 wasn't cleared by its id");
        if (/approval\.request|Needs your OK/.test(JSON.stringify(res.steps))) why.push("a note asked for an OK");
        if (why.length) problems.push(`${name} ${theme}: ${why.join("; ")}${lines}`);
        else note += ` ${want.n} notes, each beside its own thing, ${res.font} words`;
      }
    }
    if (name.startsWith("cloud-glass")) {
      // The picture is the window: on glass that's the card (360 wide, as tall as its words), not the
      // wider window (392 x 352) the card is drawn in elsewhere.
      const png = fs.readFileSync(file);
      const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      // (With x-large words the card is 1.2 times the size: 432 wide, up to 384 tall.)
      const [cw, ch] = name === "cloud-glass-large" ? [432, 384] : [360, 320];
      const k = Math.round(w / cw);
      if (w !== cw * k || !(h >= 40 * k && h <= ch * k)) problems.push(`${name} ${theme}: the picture is ${w}x${h}, want the card alone (${cw} wide, 40 to ${ch} tall, times the screen's scale)`);
      else note += ` the window is the card, ${w / k}x${h / k}`;
    }
    if (name.startsWith("cloud-style")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (!res?.found) problems.push(`${name} ${theme}: no cloud (${JSON.stringify(res)})`);
      else {
        const why = [];
        const large = name === "cloud-style-large";
        // Large: 18 px words in a card and a window 1.2 times the size; dark: the usual size, dark paper.
        const want = large ? { window: { width: 464, height: 416 }, width: 432, words: 18 } : { window: { width: 392, height: 352 }, width: 360, words: 15 };
        // A short screen (GitHub's macOS runner) keeps the window shorter than 352 from the start; then
        // only its width is exact, and its height mustn't shrink (the card fitting is checked below).
        const cut = res.before?.height < 352;
        // A card is never taller than half the screen's room less 56 px (cloud-style.mjs fitCard): on
        // a screen too short for the large card (GitHub's Windows runner) the window is that tall.
        if (res.screen?.height) want.window.height = Math.min(want.window.height - 32, Math.floor((res.screen.height - 56) / 2)) + 32;
        if (res.before?.width !== 392 || res.before?.height > 352) why.push(`the window began ${JSON.stringify(res.before)}, want 392x352`);
        if (cut ? res.window?.width !== want.window.width || res.window?.height < res.before.height : JSON.stringify(res.window) !== JSON.stringify(want.window))
          why.push(`the window is ${JSON.stringify(res.window)}, want ${JSON.stringify(want.window)}${cut ? ` (the screen cut it to ${res.before.height} tall)` : ""}${res.screen ? ` on a ${res.screen.width}x${res.screen.height} screen` : ""}`);
        if (res.card?.width !== want.width) why.push(`the card is ${res.card?.width} wide, want ${want.width}`);
        if (!res.inside) why.push(`the card isn't inside its window, shadow's room and all: ${JSON.stringify(res.card)} in ${JSON.stringify(res.window)}`);
        if (Math.abs(res.words - want.words) > 0.05) why.push(`the words are ${res.words} px, want ${want.words}`);
        const dark = large ? theme === "dark" : true;
        if (!large && (res.paper !== "rgb(28, 28, 30)" || res.ink !== "rgb(242, 242, 242)" || res.look !== "dark")) why.push(`the dark look is ${res.ink} on ${res.paper} (${res.look})`);
        if (large && res.look !== null) why.push(`large words alone put a look on: ${res.look}`);
        // With no look chosen the cloud is in Hope's wash, the pill's (ui/src/wash.css), drawn solid here.
        if (large && (res.paper !== washOf(theme).wash || res.ink !== washOf(theme).ink)) why.push(`the cloud is ${res.ink} on ${res.paper}, want the pill's wash: ${washOf(theme).ink} on ${washOf(theme).wash}`);
        // Code is coloured for the paper it's on: light colours on dark paper, dark ones on light.
        // ("rgb(36, 41, 46)", or "color(srgb 0.9 0.9 0.9 / 0.6)" for a mixed one.)
        const bright = (c) => {
          const lum = (c.replace(/^color\(srgb/, "").match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => Number(v) * (c.startsWith("color(") ? 255 : 1));
          return lum.length === 3 && (lum[0] * 299 + lum[1] * 587 + lum[2] * 114) / 1000 > 128;
        };
        const wrong = (res.code ?? []).filter((c) => bright(c) !== dark);
        if (!res.code?.length || wrong.length) why.push(`code is ${JSON.stringify(res.code)} on ${dark ? "dark" : "light"} paper`);
        if (why.length) problems.push(`${name} ${theme}: ${why.join("; ")}`);
        else note += ` ${res.words} px words, card ${res.card.width}x${res.card.height} in a ${res.window.width}x${res.window.height} window`;
      }
    }
    if (name === "pointer") {
      const run = pointerRun(log);
      for (const p of run.problems) problems.push(`${name} ${theme}: ${p}\n${log.split("\n").filter((l) => /pointer|input|screen|turn/.test(l)).slice(-10).join("\n")}`);
      note += run.note;
    }
    if (name.startsWith("caption-dictation")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const states = (res?.states ?? []).map((s) => s.state).join(",");
      const typed = /input: stand-in typing, 15 characters/.test(log);
      const why = [];
      if (!res?.listening) why.push("the card never said Listening…");
      if (name === "caption-dictation") {
        if (!typed) why.push("the app never typed (stand-in) the 15 characters");
        if (states !== "typing,typed") why.push(`the card was told ${states || "nothing"}`);
        if (!/dictation typed, 15 characters/.test(log)) why.push("no \"dictation typed\" line in the log");
      } else {
        if (typed) why.push("it typed, though Hope's own window had the keyboard");
        if (!/input: type: Hope's own window has the keyboard/.test(log)) why.push("typeText's refusal isn't in the log");
        if (states !== "typing,refused") why.push(`the card was told ${states || "nothing"}`);
        if (!/own windows/.test(res?.note ?? "")) why.push(`the card showed "${res?.note ?? ""}"`);
      }
      if (/Hello from Hope/.test(log)) why.push("the words are in the log");
      if (why.length) problems.push(`${name} ${theme}: ${why.join("; ")} (${JSON.stringify(res)})\n${log.split("\n").filter((l) => /dictation|input/.test(l)).slice(-8).join("\n")}`);
      else note += name === "caption-dictation" ? ` typed (stand-in)${res.typingShown ? ", \"Typing…\" shown" : ""}` : " refused, the card said why";
    }
    if (name === "bots" || name === "bar-bots") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const good =
        name === "bots"
          ? res?.rows?.join() === "Researcher,Writer" && res.editor && res.editing === "Ops" && res.pressed?.join() === "Run commands,Read files" && res.handCursor && res.line === "May: run commands, read files"
          : res?.groups?.join() === "Bots" && res.options?.join() === "Hope,Researcher,Writer,Ops" && res.picked && /Wr\s*Writer/.test(res.label ?? "") && res.handCursor;
      if (!good) problems.push(`${name} ${theme}: ${JSON.stringify(res)}`);
      else note += name === "bots" ? " three bots, Ops in the editor, hand cursor on every button" : " bots in the picker, Writer picked";
    }
    if (name === "activity") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const has = (what, decided) => res?.rows?.some(([w, d]) => w === what && d === decided);
      // A new file in the chat's own folder needs no yes since the cards went (b3a8f95).
      const good = has("File change", "Allowed: its own folder") && has("Schedule", "Added") && has("Bot", "Added") && !res.rows.some(([w]) => /^[a-z]+(-[a-z]+)+$/.test(w ?? ""));
      if (!good) problems.push(`${name} ${theme}: ${JSON.stringify(res)}`);
      else note += " plain words: File change · Allowed: its own folder, Schedule · Added, Bot · Added";
    }
    if (name === "bots-new" || name === "schedules-delete" || name === "chat-draft") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const accounts = ["slack-write", "gmail-write", "notion-write", "calendar-write", "x-post", "outlook-mail-write", "outlook-calendar-write", "todo-write", "onenote-write"];
      const good =
        name === "bots-new"
          ? res?.groups?.join() === "On this computer,Changes in your accounts (sending, posting, editing)" &&
            res.pills?.join() === BOT_PILLS[res.platform] &&
            res.on?.[0]?.length === botCore(res).length &&
            res.on?.[1]?.length === 0 &&
            !res.coreDefault.some((k) => accounts.includes(k)) &&
            res.summary?.some((s) => /No account changes(, Messages or running Shortcuts| or running flows)?; the rest Permissions allows$/.test(s)) &&
            res.summary?.some((s) => /^Runs on Claude \(your API key\) · Haiku 5\.5 · /.test(s)) &&
            res.model?.value === "claude-haiku-5-5" &&
            res.model?.options?.join() === "On Sonnet 5.5,On Haiku 5.5" &&
            res.newBotModel === false &&
            // The chips are behind one line until it's opened: closed first, no chip showing, the line saying where they stand.
            res.closed?.is === true &&
            res.closed.chips === 0 &&
            /No account changes(, Messages or running Shortcuts| or running flows)?; the rest Permissions allows$/.test(res.closed.line ?? "") &&
            res.opened === true
          : name === "schedules-delete"
            ? res?.dialog === "Delete this schedule?" && /won't run again/.test(res.text ?? "") && res.focused === "Cancel" && res.faded === 0 && res.rows === 5 && res.left === 5 && res.inView === true
            : res?.started === true &&
              res.answered === true &&
              res.chats === true &&
              res.inOther === "" &&
              res.back === "Half a thought for the first chat" &&
              /First chat/.test(res.open ?? "") &&
              !/Second chat/.test(res.open ?? "") &&
              res.rows?.join() === "Second chat,First chat"; // newest on top, the order every run draws
      if (!good) problems.push(`${name} ${theme}: ${JSON.stringify(res)}`);
      else
        note +=
          name === "bots-new"
            ? ` ${res.pills[0] + res.pills[1]} actions in two groups, a new bot starts without account changes (here and in the core); a Claude API bot shows Haiku 5.5 and offers Sonnet 5.5 or Haiku 5.5`
            : name === "schedules-delete"
              ? " asks first, comes into view from the window's bottom, Cancel has the keyboard, not dimmed with the off row"
              : " the draft stays with its chat";
    }
    if (name === "caption-held-read") {
      // The held question goes only after the answer has been read: "speech:" (reading over) first.
      const read = log.search(/speech: .*streamed [1-9]/);
      const done = log.indexOf("card done with the answer");
      if (read < 0 || done < 0 || done < read) problems.push(`${name} ${theme}: reading over at ${read}, card done at ${done} (done must come after)\n${log.split("\n").filter((l) => /speech|card |turn/.test(l)).slice(-8).join("\n")}`);
      else note += " waited for the reading to end";
    }
    if (name === "settings") {
      // ⌘, opens Settings (look, keys, your own AI keys, voice, updates); every safety control stays on Permissions.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const want = "AI,Voice,Appearance,Shortcuts,Updates";
      // Permissions' parts are tabs now (Apps: the Mac's own apps, on a Mac's page only): Connectors
      // and Bots each open from theirs, and off limits is the last section of This computer.
      const mac = res?.permissions?.tabs?.includes("Apps");
      const ok =
        res?.byKey === "Settings" &&
        res.permissions.title === "Permissions" &&
        res.permissions.tabs.join() === (mac ? "This computer,Apps,Connectors,Bots" : "This computer,Connectors,Bots") &&
        res.permissions.opens.Connectors === true &&
        res.permissions.opens.Bots === true &&
        res.permissions.sections.at(-1) === "Off limits to file tools" &&
        !res.permissions.theme &&
        res.settings.title === "Settings" &&
        res.settings.sections.join() === want &&
        res.settings.active;
      if (!ok) problems.push(`${name} ${theme}: pages ${JSON.stringify(res)}`);
      else note += ` ⌘, opens it; Settings: ${want}; Permissions: actions, Connectors, Bots, off limits`;
    }
    if (name === "settings-dictation-key") {
      // Picking the second key saves it, and the row says what to do with it now. macOS (drawn with
      // Apple's Dictation on): the clash warning shows after ⌃ twice is picked, not before.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const mac = res?.platform === "darwin"; // the page drawn (snapshots may draw another system's)
      const want = mac ? ["Right ⌥,⌃ twice", "Hold Right ⌥ to type what you say", "⌃ twice", "Tap ⌃, then hold it to type what you say"] : ["Right Ctrl,Ctrl twice", "Hold Right Ctrl to type what you say", "Ctrl twice", "Tap Ctrl, then hold it to type what you say"];
      const ok =
        res?.found &&
        res.buttons?.join() === want[0] &&
        res.before === want[1] &&
        res.picked === want[2] &&
        res.after === want[3] &&
        res.pref === "ctrl-twice" &&
        res.warnedBefore === false &&
        (mac ? /Apple's Dictation is also turned on/.test(res.warning ?? "") : res.warning === null);
      if (!ok) problems.push(`${name} ${theme}: the dictation key picker didn't pick Ctrl twice (${JSON.stringify(res)})`);
      else note += ` dictation key: ${res.buttons.join(" / ")}; picked ${res.picked}${mac ? "; Apple Dictation warning shown" : ""}`;
    }
    if (name === "approval-long") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok = res?.lines?.box?.endsWith("\n\nShopping\n\nmilk\neggs\nbread") && res.lines.oneLine === 0 && res.one?.box?.endsWith(`\n\n${res.long}`) && res.one.oneLine === 0;
      if (!ok) problems.push(`${name} ${theme}: long text should show whole in the card's box (${JSON.stringify(res)})`);
      else note += " a note of several lines, then one long line: each whole in the box";
    }
    if (name === "approval-shortcut") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok = res?.found && res.box.startsWith('Shortcuts: run "Echo back" (folder "Tools")\n\nIts input:\nfirst line\nsecond line\n\n')
        && res.box.includes("can't see what this shortcut does") && res.buttons.includes("Allow once") && res.buttons.includes("Don't allow")
        && !res.buttons.some((b) => /chat/i.test(b)) && res.oneLine === 0;
      if (!ok) problems.push(`${name} ${theme}: the card should show the whole input in its box and offer no "for this chat" (${JSON.stringify(res)})`);
      else note += " the input whole in the box; Allow once and Don't allow only";
    }
    if (name === "approval-fill" || name === "caption-approval-fill") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok = res?.found && /wants to fill in your login here$/.test(res.label) && res.text.includes("Google Chrome") && res.text.includes("Hope never sees") && res.cut.length === 0
        && res.buttons.some((b) => b.startsWith("Allow once")) && res.buttons.some((b) => b.startsWith("Don't allow")) && !res.buttons.some((b) => /chat|always|show all/i.test(b));
      if (!ok) problems.push(`${name} ${theme}: the card should name the browser, say Hope never sees the password, fit whole, and offer only once or not (${JSON.stringify(res)})`);
      else note += ` "${res.label}", ${res.buttons.join(" · ")}`;
    }
    if (name === "caption-approval-outside") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok = res?.why === "Asking because Hope just read a web page." && !res.counted && res.waiting > 0 && !res.buttons.some((b) => /chat/i.test(b));
      if (!ok) problems.push(`${name} ${theme}: after a fetched page, rm should show a card saying "Asking because Hope just read a web page.", not count down, with no "for this chat" (${JSON.stringify(res)})`);
      else note += ` "${res.why}", no countdown, ${res.buttons.join(" · ")}`;
    }
    if (name === "permissions") {
      // The Mac's own apps' rows on a Mac only; Windows has two of them: the browser's tab, and its
      // shortcuts, which are Power Automate's flows.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const mac = res?.platform === "darwin";
      const rows = ["notesRead", "notesWrite", "mailRead", "mailDraft", "messagesRead", "messagesExplained", "calendarRead", "calendarWrite", "remindersRead", "remindersWrite", "shortcutsRead", "shortcutsRun", "browserRead"];
      const here = (k) => mac || (res?.platform === "win32" && ["shortcutsRun", "browserRead"].includes(k));
      if (!res || rows.some((k) => res[k] !== here(k))) problems.push(`${name} ${theme}: the Mac apps' rows (Notes, Mail, Messages, Calendar, Reminders, Shortcuts, browser) should be ${mac ? "shown" : "hidden"} (${JSON.stringify(res)})`);
      else note += mac ? " Notes, Mail, Messages, Calendar, Reminders, Shortcuts and browser rows shown" : res.platform === "win32" ? " of the Mac apps' rows, flows and the browser only" : " no Mac app rows";
      if (res?.selectionRead !== true) problems.push(`${name} ${theme}: the "Read what you've selected" row should show on every system`);
      else note += "; selected text row shown";
      const b = res?.beta;
      if (!b || JSON.stringify(b.want) !== JSON.stringify(b.got) || JSON.stringify(b.forced) !== JSON.stringify([...new Set([...b.want, "Read a file"])].sort()) || !b.note || b.after?.length !== b.got.length)
        problems.push(`${name} ${theme}: every beta row (and only those) should show "Beta" and its line (${JSON.stringify(b)})`);
      else note += `; Beta on ${b.got.length ? b.got.join(", ") : "no row yet"} (and drawn when marked)`;
      if (!res || res.clipboardRead !== true || res.clipboardWrite !== true) problems.push(`${name} ${theme}: the clipboard's rows should show on every system (${JSON.stringify(res)})`);
      else note += "; clipboard rows shown";
      // Quick reminders on every system, marked Beta.
      if (res && (res.quickReminders !== true || !res.beta?.got?.includes("Set reminders for you")))
        problems.push(`${name} ${theme}: the quick reminders row should be shown on every system, marked Beta (${JSON.stringify(res)})`);
      else if (res) note += "; quick reminders row shown, Beta";
      if (!res || res.documentsRead !== true) problems.push(`${name} ${theme}: the documents row should show on every system (${JSON.stringify(res)})`);
      else note += "; documents row shown";
    }
    if (name === "permissions-fill") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const is = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      const mac = tag === "darwin";
      const ok = res?.found && is(res.choices, ["Ask", "Never"]) && is(res.managers, ["1Password", "Bitwarden, Dashlane", "KeePassXC", "Other"])
        && is(res.first, ["1Password", mac ? "⌘\\" : "Ctrl+\\"]) && is(res.second, ["Bitwarden, Dashlane", ...(mac ? ["⇧⌘L", "cmd+shift+l"] : ["Ctrl+Shift+L", "ctrl+shift+l"])]) && res.focused
        && res.plain?.[0] === res.second[2] && (mac ? /⌘, ⌃ or ⌥/ : /Ctrl or Alt/).test(res.plain?.[1] ?? "") && is(res.other, ["Other", ...(mac ? ["⌥⌘J", "option+cmd+j"] : ["Ctrl+Alt+J", "ctrl+option+j"])]) && res.never;
      if (!ok) problems.push(`${name} ${theme}: the fill row should offer Ask and Never, and take the shortcut by the manager's name or as pressed (${JSON.stringify(res)})`);
      else note += ` Ask or Never; 1Password ${res.first[1]}, Bitwarden ${res.second[1]}, or the one pressed`;
    }
    if (name === "permissions-microsoft") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok = res?.found && res.form && !res.secretBox && res.notSetUp && res.redirect === "http://localhost/callback" && res.beta && res.betaNote && res.opened;
      if (!ok) problems.push(`${name} ${theme}: Microsoft 365's form should say it isn't set up, ask for a client ID with no secret box, show http://localhost/callback and the Beta mark (${JSON.stringify(res)})`);
      else note += " not set up yet; client ID, no secret box; http://localhost/callback; Beta";
    }
    if (name.startsWith("settings-voice-asks")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const goes = name.endsWith("-own") ? /what you say goes to Sarvam AI/ : /what you say goes through Hope's server to Sarvam AI/;
      const ok = res?.usual?.text && !res.usual.turnOn && res.asked.turnOn && /this computer's own voice/i.test(res.asked.text) && goes.test(res.asked.text) && !res.agreed.turnOn && res.agreed.text === res.usual.text;
      if (!ok) problems.push(`${name} ${theme}: voice should be off with one "Turn on", saying where speech goes, and be as usual after it (${JSON.stringify(res)})`);
      else note += " off until Turn on is pressed";
    }
    if (name.endsWith("-no-voice")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok = res?.offers?.length === 0 && (res.bar ? res.send : res.needsPlus);
      if (!ok) problems.push(`${name} ${theme}: Hope Basic should offer nothing to talk or dictate with (${JSON.stringify(res)})`);
      else note += " Hope Basic: nothing offers to talk or dictate";
    }
    if (name.startsWith("no-own-keys-")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const hidden = (r) => r?.ais.join() === "Hope's AI,Claude Code,Codex" && r.keys.length === 0 && r.boxes === 0;
      const basic = name.endsWith("-basic");
      const ok =
        hidden(res?.usual) &&
        hidden(res.bare) &&
        res.usual.none === null &&
        // Hope Basic with no AI app here: says what to do, as a key was the other way.
        (basic ? /Install one \(Claude Code, Codex, .*Antigravity\)/.test(res.bare.none ?? "") : res.bare.none === null) &&
        res.saved.keys.includes("Your own API keys") &&
        // Hope Basic runs on AI tools only: a saved key can be removed there, not picked, by a bot either.
        res.saved.ais.includes("Claude (your API key)") === !basic &&
        (!basic || (res.onKey?.missing?.includes("not on an API key") && res.bot && !res.bot.some((e) => /API key/.test(e)) && res.bot.some((e) => /Claude Code/.test(e))));
      if (!ok) problems.push(`${name} ${theme}: own keys should be hidden, but not a saved one (${JSON.stringify(res)})`);
      else note += " own keys hidden; a saved one still shown";
    }
    if (name.startsWith("account-") || name === "refusal" || name === "bar-refusal") {
      // What each made-up account shows (scripts/snap/account.js, refusal.js).
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const want = {
        "account-start": { buttons: ["Sign in or out", "Start", "Start"], says: ["$20 plus tax for 25 credits", "$5.99 a month plus tax"] },
        "account-credits": { buttons: ["Sign in or out", "Billing"], says: ["12.5 credits left", "charged $25 plus tax for 25 credits: 10 right away, the other 15 once the payment clears", "Top-up amount", "$5 to $100"] },
        "account-card": { buttons: ["Sign in or out", "Update card", "Manage"], says: ["Your card was declined", "and renews then"] },
        "account-unreachable": { buttons: ["Sign in or out", "Try again"], says: ["Can't reach Hope's server"] },
        refusal: { buttons: ["Open account", "✕"], says: ["Talking to Hope comes with Hope Plus"] },
        "bar-refusal": { buttons: ["Open account"], says: ["Talking to Hope comes with Hope Plus"] },
      }[name];
      const ok = res?.found && JSON.stringify(res.buttons) === JSON.stringify(want.buttons) && want.says.every((w) => res.text.includes(w));
      if (!ok) problems.push(`${name} ${theme}: should show ${JSON.stringify(want)} (${JSON.stringify(res)})`);
      else note += ` ${want.buttons.join(", ")}`;
    }
    if (name.startsWith("sidebar")) {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const why = [];
      const want = (ok, what) => ok || why.push(what);
      if (!res?.ten) why.push("the page's script didn't finish");
      else {
        const { ten, one, end } = res;
        const mac = res.platform === "darwin";
        // The user, 2026-12-26: the logo at the left side, without so much margin before it. On a Mac
        // it's under the window's buttons (they end 35 px down), in line with the faces below.
        want(ten.logo && Math.abs(ten.logo.left - ten.face) <= 1, "the logo isn't at the left edge, over the faces");
        want(!mac || ten.logo?.top >= 40, "the logo is under the window's buttons");
        want(ten.strokes && fs.readFileSync(path.join(root, "assets", "icon", "hope.svg"), "utf8").includes(`d="${ten.strokes}"`), "the logo isn't the icon's H");
        want(!ten.spelled, "the name is spelled out beside or instead of the logo");
        want(ten.mainSaid === 1 && one.words.match(/main/gi)?.length === 1, "the main agent says Main twice");
        want(ten.mainKeys === ({ darwin: "⌥⌘", win32: "Ctrl+Win" }[tag] ?? ""), `the main agent's keys on its card (${ten.mainKeys || "none"})`);
        const { search, ...cards } = ten.lefts; // on a Mac the search has the logo before it
        want(new Set(Object.values(mac ? cards : ten.lefts)).size === 1 && ten.rights.main === ten.rights.card && ten.rights.search - ten.scrollBar === ten.rights.card, "the edges don't line up");
        want(!mac || (search >= ten.logo?.right + 8 && search <= ten.logo?.right + 12), "the search isn't right after the logo");
        want(ten.columns === 2, `${ten.columns} column(s) of cards`);
        want(ten.order.join() === "Plan th,Clean u,Weekly ,Invoice,Compare,Birthda,Old tax", "the cards aren't newest first, their names first");
        want(!ten.whole.length, `cut short: ${ten.whole.join(", ")}`);
        const { Birthday, Old, ...recent } = ten.times;
        want(JSON.stringify(recent) === '{"Main":"1m","Plan":"4m","Clean":"9m","Weekly":"2h","Invoice":"1d","Compare":"2d"}' && /^(Dec 18|18 Dec)$/.test(Birthday) && /^(Nov 19|19 Nov)$/.test(Old), "the times aren't short");
        want(res.later === "14m", "the times don't move by themselves");
        want(ten.kid?.inColumn && ten.kid.under && ten.kid.name.startsWith("Writer") && ten.kid.said.includes("Needs approval"), "a bot's chat isn't under the card it's filed under");
        want(ten.stop - ten.listEnd >= 8, "the list runs into the Stop box");
        want(!ten.pages.length, `no ${ten.pages.join(", ")} button`);
        want(end.last <= end.list - 4, "the last card is cut at the end of the list");
        want(one.rows === 1, "one chat isn't one card");
        want(res.found.length === 1 && res.found[0] === "Find three hotels", "a search doesn't find a filed chat");
        // The user, 2026-12-27: the sidebar and every page on one background.
        const grounds = Object.entries(res.grounds ?? {});
        want(grounds.length === 7, "not every page's background was read");
        for (const [view, g] of grounds) {
          want(g.side === g.page, `the sidebar's background isn't the ${view} page's (${g.side} beside ${g.page})`);
          want(!g.over.length, `the ${view} page paints another background over it (${g.over.join(", ")})`);
        }
        want(new Set(grounds.map(([, g]) => g.page)).size === 1, "the pages aren't all on one background");
        // On one background, white on white marks nothing: what you've picked has to stand out by 3:1
        // (what WCAG asks of a control's state), and a card you haven't picked mustn't.
        const { other, ...picked } = res.picked ?? {};
        for (const what of ["page", "main", "card", "filed"]) want(picked[what] >= 3, `the picked ${what} doesn't stand out (${picked[what]}:1)`);
        want(other > 1 && other < 1.5, `a card that isn't picked looks picked, or isn't drawn (${other}:1)`);
      }
      if (why.length) problems.push(`${name} ${theme}: ${why.join("; ")} (${JSON.stringify(res)})`);
      else note += " the logo at the left edge, two columns of cards, short times that move, nothing cut, one background with every page";
    }
    if (name === "plan-tools") {
      // Hope Basic is only sold where it can run: no AI tool on this computer, no Start (a saved key isn't one).
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok =
        res?.none?.button === "Check again" && /Needs an AI tool on this computer, and there's none yet/.test(res.none.text) &&
        res.keyOnly.button === "Check again" &&
        res.grok.button === "Start" && /On this computer: Grok\./.test(res.grok.text) && /Antigravity/.test(res.grok.text) &&
        res.unknown.button === "Start" && !/On this computer:/.test(res.unknown.text);
      if (!ok) problems.push(`${name} ${theme}: Hope Basic should need an AI tool here (${JSON.stringify(res)})`);
      else note += " Hope Basic: Start only with an AI tool here";
    }
    if (name === "settings-updates") {
      // The switch saves "off" and "on"; a newer version shows with a link to the releases page; and
      // a test run never asks GitHub.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok =
        res?.found &&
        res.before?.on === true &&
        res.before?.line === false &&
        res.off === "off" &&
        res.on === "on" &&
        JSON.stringify(res.betas) === '[null,"on","off"]' &&
        /^Hope 9\.9\.9 is available\./.test(res.line ?? "") &&
        res.link === "https://github.com/SkidGod4444/hope/releases/tag/v9.9.9" &&
        !/updates: /.test(log);
      if (!ok) problems.push(`${name} ${theme}: the updates switch or its line (${JSON.stringify(res)}; log ${log.includes("updates: ") ? "asked GitHub" : "asked nothing"})`);
      else note += " updates: off and on saved; betas off until turned on; 9.9.9 shown with its own page; GitHub never asked";
    }
    if (name === "permissions-theme") {
      // Picking Light in a dark window (Dark in a light one) turns the whole window over, and it stays picked.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const want = theme === "dark" ? ["Light", "light"] : ["Dark", "dark"];
      const ok =
        res?.found &&
        res.buttons?.join() === "Dark,Light,System" &&
        res.before.dark === (theme === "dark") &&
        res.after.dark === (theme !== "dark") &&
        res.before.body !== res.after.body &&
        res.picked === want[0] &&
        res.pref === want[1];
      if (!ok) problems.push(`${name} ${theme}: Theme ${JSON.stringify(res)}`);
      else note += ` ${want[0]} picked: ${res.before.body} → ${res.after.body}`;
    }
    if (name.startsWith("pill-")) {
      // What the pill says in each state, Stop only while Hope works or listens, the pill in the
      // middle of its window where pill-place.mjs says, and no chat's name or words on the page.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const WANT = {
        "pill-listening": { text: "Listening…", news: [], stop: "Stop Hope", state: "working", level: true },
        "pill-working": { text: "Clicking the address bar", news: [], stop: "Stop Hope", state: "working", level: false },
        "pill-needs-ok": { text: "Needs your OK", news: [], stop: "Stop Hope", state: "needs-you", level: false },
        // A step that can't be undone, counting down (2026-12-17): the whole line, never cut short.
        "pill-countdown": { text: "Sending email in 3… Esc to stop", news: [], stop: "Stop Hope", state: "working", level: false, whole: true },
        // After Esc twice or Stop: "Stopped · Undo", no Stop (nothing runs), the pill and Undo as buttons.
        "pill-stopped": { text: "Stopped", news: [], stop: null, state: "idle", level: false, undo: "Undo", buttons: 2 },
        "pill-others": { text: "", news: ["2 need you", "1 done"], stop: null, state: "needs-you", level: false },
        "pill-mixed": { text: "Typing into the search field", news: ["2 need you", "1 done", "1 didn't finish"], stop: "Stop Hope", state: "working", level: false },
      };
      WANT["pill-glass"] = WANT["pill-mixed"];
      WANT["pill-glass-dark"] = WANT["pill-others"];
      const want = WANT[name];
      if (name === "pill-idle") {
        if (!res || res.found || res.buttons.length || res.said) problems.push(`${name} ${theme}: something is drawn while idle ${JSON.stringify(res)}`);
        else note += " nothing drawn";
      } else if (
        !res?.found ||
        res.text !== want.text ||
        res.news.join("|") !== want.news.join("|") ||
        res.stop !== want.stop ||
        res.state !== want.state ||
        res.level !== want.level ||
        !res.face ||
        res.box.top !== 8 ||
        res.box.height !== 40 ||
        res.box.off > 1 ||
        !res.inside ||
        res.private ||
        res.buttons.length !== (want.buttons ?? (want.stop ? 2 : 1)) ||
        (want.undo !== undefined && res.undo !== want.undo) ||
        (want.whole && !res.whole) ||
        res.buttons.some((b) => /allow|approve|deny/i.test(b ?? "")) ||
        res.window.width !== 560 ||
        res.window.height !== 72
      )
        problems.push(`${name} ${theme}: ${JSON.stringify(res)}`);
      else note += ` "${[res.text, ...res.news, res.undo].filter(Boolean).join(" · ")}"${res.stop ? ", Stop" : ", no Stop"}, ${res.box.width} px wide, centred, no names or words`;
    }
    if (name === "caption-approval-still") {
      // The card holds still under the pointer: hovering it, or a refused click's hint, never moves Allow once.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (!res?.found || res.hovered !== res.before || res.hinted !== res.before || !res.hint || !res.stillWaiting)
        problems.push(`${name} ${theme}: Allow once moved ${JSON.stringify(res)}`);
      else if (res.chimes !== 1) problems.push(`${name} ${theme}: a silent card should chime once, got ${res.chimes}`);
      else note += " Allow once stays put on hover and after a refused click; one chime";
    }
    if (name === "caption-hover") {
      // Pointer over the card: Open in Agents and Close in the row under the words, none over the answer.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (!res?.found || !res.row || res.buttons.join() !== "Read answers aloud,Open in Agents,Close" || res.covered || !res.inCard)
        problems.push(`${name} ${theme}: buttons ${JSON.stringify(res)}`);
      else note += " buttons in the row under the answer, none over its words";
    }
    if (name === "caption-long-code" || name === "caption-approval-long" || name === "caption-approval-all" || name === "toast-focus") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const ok =
        name === "caption-long-code" ? res?.found && res.hidden === 0 && res.whole && res.lines >= 2
        : name === "caption-approval-long" ? res?.found && res.pre <= 130 && res.scrolls && res.title && res.buttons && /^Show all: \d+ more lines$/.test(res.more ?? "") && res.refused && res.stillWaiting
        : name === "caption-approval-all" ? res?.found && res.whole && res.lastFile && res.showGone && res.stillWaiting
        : res?.found && res.outlineUnfocused === "none" && (res.focused = (() => { try { return JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".focus.script.json", "utf8")).outline; } catch { return null; } })()) === "solid 2px" && res.toast && res.toast.w <= 520 && res.toast.radius === "16px" && res.toast.inWindow;
      if (!ok) problems.push(`${name} ${theme}: ${JSON.stringify(res)}`);
      else
        note +=
          name === "caption-long-code" ? ` long code line wraps (${res.lines} lines), nothing hidden`
          : name === "caption-approval-long" ? ` command box ${res.pre}px and scrolls; question and buttons in view; "${res.more}"; Allow waits until it's all seen`
          : name === "caption-approval-all" ? " Show all: the whole command, its last file too; still waiting for an answer"
          : ` keyboard focus outline ${res.focused} (none without it); toast ${res.toast.w}x${res.toast.h} box`;
    }
    if (name === "caption-long-answer") {
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const faded = (x) => !!x && x.fades && /gradient/.test(x.mask);
      const plain = (x) => !!x && !x.fades && x.mask === "none";
      const why = [];
      if (!plain(res?.short)) why.push("a short answer fades");
      if (!(res?.down?.top > 0)) why.push("the long answer didn't scroll to its newest lines");
      else if (!faded(res.down)) why.push("scrolled down, the top doesn't fade");
      if (!(res?.atStart?.top === 0 && plain(res.atStart))) why.push("back at its start, the top still fades");
      if (!(res?.next?.top === 0 && plain(res.next))) why.push("a short answer to the next question (after a long one) fades");
      if (!faded(res?.end)) why.push("the picture's card (scrolled down) has no fade");
      if (why.length) problems.push(`${name} ${theme}: ${why.join("; ")} (${JSON.stringify(res)})`);
      else note += ` top fades while scrolled down (${res.down.top}px), none at the start, on a short answer, or on the next short answer`;
    }
    if (name === "caption-first-line") {
      // "On it." read while the command still ran, then "Done." after it.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (!res?.ok) problems.push(`${name} ${theme}: first line ${JSON.stringify(res)}\n${log.split("\n").filter((l) => /speech|card |turn/.test(l)).slice(-8).join("\n")}`);
      else note += " first line read while working (the card said what it was doing), then the answer";
    }
    if (name === "bar-held") {
      // Said mid-answer: held, the card done with that answer, then asked by itself.
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      const marks = ["bar holds a question until the answer ends", "card done with the answer"].filter((l) => !log.includes(l));
      if (!res?.ok || marks.length) problems.push(`${name} ${theme}: held question ${JSON.stringify(res)}; missing in the log: ${marks.join(", ") || "none"}\n${log.split("\n").filter((l) => /bar |card |turn|caption/.test(l)).slice(-12).join("\n")}`);
      else note += " held, then asked by itself";
    }
    if (name === "caption-stream") {
      // "…; sarvam read 2, 0 not read; streamed 2, first sound 63 ms"
      const m = log.match(/speech: .*sarvam read (\d+), (\d+) not read;? streamed (\d+), first sound (\d+) ms/);
      if (!m) problems.push(`${name} ${theme}: no streamed "speech:" line in the log\n${log.split("\n").filter((l) => /speech|stream|audio|error/i.test(l)).slice(-6).join("\n")}`);
      else if (m[1] !== "2" || m[2] !== "0" || m[3] !== "2") problems.push(`${name} ${theme}: streamed ${m[3]}, sarvam read ${m[1]}, ${m[2]} not read`);
      else note += ` streamed 2 of 2, first sound ${m[4]} ms`;
    }
    if (extra.HOPE_SNAPSHOT_FOLLOW === "grab") {
      // "grab: held at tick 64 after 60 moves, 0 moves after"
      const m = log.match(/grab: held at tick (\d+) after (\d+) moves, (\d+) moves after/);
      if (!m) problems.push(`${name} ${theme}: no "grab:" line in the log (the card never held still)`);
      else {
        const [, at, moves, after] = m.map(Number);
        if (at === 0) problems.push(`${name} ${theme}: never held still, though the pointer headed for it`);
        else if (at < 60) problems.push(`${name} ${theme}: held at tick ${at}, while the pointer only moved beside it`);
        if (moves < 30) problems.push(`${name} ${theme}: followed only ${moves} moves before holding`);
        if (after) problems.push(`${name} ${theme}: moved ${after} times after holding still`);
        note += ` followed ${moves} moves, held at tick ${at}`;
      }
    } else if (extra.HOPE_SNAPSHOT_FOLLOW === "1") {
      // "follow: 148 moves, 3 side changes, 0 on the pointer, 0 off the screen, held for a card 140 ticks with 0 moves"
      const m = log.match(/follow: (\d+) moves, (\d+) side changes, (\d+) on the pointer, (\d+) off the screen, held for a card (\d+) ticks with (\d+) moves/);
      if (!m) problems.push(`${name} ${theme}: no "follow:" line in the log`);
      else {
        const [, moves, , under, outside, held, movedHeld] = m.map(Number);
        if (moves < 50) problems.push(`${name} ${theme}: the card moved only ${moves} times`);
        if (under) problems.push(`${name} ${theme}: the card was on the pointer ${under} times`);
        if (outside) problems.push(`${name} ${theme}: the card was off the screen ${outside} times`);
        if (held < 20) problems.push(`${name} ${theme}: never held still for the waiting card (${held} ticks)`);
        if (movedHeld) problems.push(`${name} ${theme}: moved ${movedHeld} times while a card waited`);
        note += ` ${moves} moves, held ${held} ticks`;
      }
    }
    if (name.startsWith("chat") && !as && process.platform !== "darwin") {
      // Windows/Linux: the system's window buttons are drawn over the chat's top right. They must be
      // there, and no header button may sit under them.
      const m = JSON.parse(fs.readFileSync(file.replace(/\.png$/, ".json"), "utf8"));
      if (!m.controls?.visible) problems.push(`chat ${theme}: the window buttons overlay isn't on (${JSON.stringify(m.controls)})`);
      else {
        const [fx, fw] = m.controls.free;
        for (const b of m.parts.filter((p) => p.sel === "button" && p.y < 56 && p.x + p.w > fx + fw))
          problems.push(`chat ${theme}: "${b.text}" sits under the window buttons (ends at ${b.x + b.w}, free up to ${fx + fw})`);
        note += ` window buttons from x ${fx + fw}`;
      }
    }
    if (name === "log-file") {
      let text = "";
      try {
        text = fs.readFileSync(path.join(env.HOPE_LOG_DIR, "main.log"), "utf8");
      } catch {}
      fs.rmSync(env.HOPE_LOG_DIR, { recursive: true, force: true });
      const kept = new Set(text.split(/\r?\n/));
      const printed = log.split(/\r?\n/).filter((l) => /^\d\d:\d\d:\d\d\.\d{3} hope: |^hope-core: /.test(l));
      const missing = printed.filter((l) => !kept.has(l));
      const why = [];
      if (!/^=== Hope \S+ started /m.test(text)) why.push("no start line in the file");
      if (!/^\d\d:\d\d:\d\d\.\d{3} hope: turn started: chat [0-9a-f]{8} on echo$/m.test(text)) why.push("no app line (turn started: its chat and engine) in the file");
      if (!/^hope-core: a turn crashed/m.test(text)) why.push("no core line (a turn crashed) in the file");
      if (!/hope-core: a turn crashed/.test(log)) why.push("the core's line no longer reaches the app's output");
      let res = null;
      try {
        res = JSON.parse(fs.readFileSync(file.replace(/\.png$/, "") + ".script.json", "utf8"));
      } catch {}
      if (!res?.shown) why.push(`the card never showed the agent's last words, "About to crash." (${JSON.stringify(res)})`);
      else if (!res.held) why.push(`the card didn't stay under the pointer, so the picture depends on when it's taken (${JSON.stringify(res)})`);
      if (missing.length) why.push(`${missing.length} of ${printed.length} printed lines not in the file, first: ${missing[0]}`);
      if (why.length) problems.push(`${name} ${theme}: ${why.join("; ")}`);
      else note += ` log file holds all ${printed.length} lines, the core's too`;
    }
    // A check failed: the core's own complaints (a crash prints "panicked"), and the end of the log
    // as it was, whatever the check looked for.
    if (problems.length > problemsBefore) {
      // The whole log beside the picture (CI keeps both), for what the last lines don't show.
      fs.writeFileSync(file.replace(/\.png$/, ".log"), log);
      const lines = log.split("\n");
      const said = lines.filter((l) => /panicked|hope-core:/.test(l)).slice(-8);
      if (said.length) problems[problems.length - 1] += `\n  core said:\n  ${said.join("\n  ")}`;
      problems[problems.length - 1] += `\n  log's last lines:\n  ${lines.filter((l) => l.trim()).slice(-20).join("\n  ")}`;
    }
    console.log(`ok  ${path.basename(file)}${note}`);
  }

if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nall pictures in ${out}`);
