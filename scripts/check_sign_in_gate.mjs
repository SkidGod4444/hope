// Sign-in comes first (electron/sign-in-gate.mjs): in a build with sign-in, nothing of Hope starts
// (no core, no bar, no keys, no menu bar icon) until someone is signed in. Closing the sign-in
// window without signing in quits Hope; signing out locks Hope at once at the sign-in window.
// Builds without sign-in (no Clerk key: self-built copies) start as they always did.
//   node scripts/check_sign_in_gate.mjs
import { MAX_HOLD_MS, afterAccountChange, gateSignedIn, launchGate } from "../electron/sign-in-gate.mjs";

let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

// At launch: start, the sign-in window first, or refuse (a build with a key whose sign-in can't run).
const launch = [
  // [wantsSignIn, hasSignIn, signedIn, want, what]
  [true, true, false, "sign-in", "sign-in on, nobody signed in: the sign-in window first"],
  [true, true, true, "start", "sign-in on, signed in: Hope starts"],
  [false, false, false, "start", "no key in this build: Hope starts as before"],
  [false, false, true, "start", "no key in this build, a stale sign-in on disk: Hope starts as before"],
  [true, false, false, "broken", "a key in the build but its sign-in can't run: Hope refuses to start"],
  [true, false, true, "broken", "a key in the build, sign-in can't run, a sign-in on disk: still refuses"],
];
for (const [wantsSignIn, hasSignIn, signedIn, want, what] of launch) {
  const got = launchGate({ wantsSignIn, hasSignIn, signedIn });
  ok(got === want, `${what} (${got})`);
}

// Whenever the sign-in changes or its window closes: what Hope does next.
const changes = [
  // [phase, signedIn, windowOpen, started, want, what]
  ["locked", true, true, false, "start", "signed in at the sign-in window: it closes and Hope starts"],
  ["locked", true, false, false, "start", "signed in, then the window closed at once: Hope starts"],
  ["locked", true, true, true, "restart", "signed in again after a sign-out: Hope starts afresh"],
  ["locked", false, true, false, "wait", "the window's first look, nobody signed in yet: keep waiting"],
  ["locked", false, true, true, "wait", "locked after a sign-out, nobody signed in yet: keep waiting"],
  ["locked", false, false, false, "quit", "the sign-in window closed without signing in: Hope quits"],
  ["locked", false, false, true, "quit", "closed without signing in after a sign-out: Hope quits"],
  ["running", true, true, true, "nothing", "Settings › Account opened while signed in: nothing changes"],
  ["running", true, false, true, "nothing", "Settings › Account closed, still signed in: nothing changes"],
  ["running", false, true, true, "lock", "signed out: Hope locks at once, the sign-in window stays"],
  ["running", false, false, true, "lock", "signed out (the window already closed): Hope locks, the sign-in window opens"],
  ["checking", false, false, false, "nothing", "still asking at launch: nothing yet"],
  ["checking", true, true, false, "nothing", "still asking at launch, signed in: nothing yet (launch decides)"],
  ["quitting", true, false, true, "nothing", "already quitting or starting over: nothing more"],
  ["quitting", false, false, true, "nothing", "already quitting or starting over, nobody signed in: nothing more"],
];
for (const [phase, signedIn, windowOpen, started, want, what] of changes) {
  const got = afterAccountChange({ phase, signedIn, windowOpen, started });
  ok(got === want, `${what} (${got})`);
}

// A sign-in that ended on its own (noticed in the background, not signed out at the window): agents
// already working finish first. Nothing new starts meanwhile (Hope's server gate refuses it).
const H = MAX_HOLD_MS;
const expiry = [
  // [phase, signedIn, windowOpen, busy, heldMs, want, what]
  ["running", false, false, true, 0, "hold", "the sign-in ended while agents work: hold, they finish"],
  ["running", false, false, false, 0, "lock", "the sign-in ended, nothing working: lock at once"],
  ["holding", false, true, true, 60_000, "wait", "holding, agents still working: keep waiting"],
  ["holding", false, false, true, 60_000, "wait", "holding, the sign-in window closed: agents still finish (no quit)"],
  ["holding", false, true, false, 60_000, "lock", "holding, the agents finished: lock"],
  ["holding", false, true, true, H, "lock", "holding as long as it may: lock even with agents working"],
  ["holding", true, true, true, 60_000, "resume", "signed in again while holding: carry on, nothing lost"],
  ["holding", true, false, false, 60_000, "resume", "signed in again, the window closed: carry on"],
];
for (const [phase, signedIn, windowOpen, busy, heldMs, want, what] of expiry) {
  const got = afterAccountChange({ phase, signedIn, windowOpen, started: true, expired: true, busy, heldMs });
  ok(got === want, `${what} (${got})`);
}
ok(afterAccountChange({ phase: "running", signedIn: false, windowOpen: true, started: true, expired: false, busy: true }) === "lock", "signed out at the window with agents working: lock at once (your own choice)");
ok(H === 60 * 60_000, "the longest hold: 60 minutes");

// Signed in, for the gate: Clerk's answer when it can be reached (and kept), else the last one kept.
// Offline after signing out must not open Hope (Clerk keeps its client token after a sign-out).
const kept = [];
const ask = async (token, lastKnown) =>
  gateSignedIn({ token, lastKnown: () => lastKnown, remember: (v) => kept.push(v) });
const offline = () => Promise.reject(new Error("offline"));
ok((await ask(async () => "jwt", false)) === true && kept.at(-1) === true, "Clerk says signed in: yes, and kept");
ok((await ask(async () => null, true)) === false && kept.at(-1) === false, "Clerk says signed out: no, and kept");
const before = kept.length;
ok((await ask(offline, true)) === true, "offline, signed in when last asked: yes");
ok((await ask(offline, false)) === false, "offline, signed out when last asked: no");
ok((await ask(offline, undefined)) === false, "offline, never asked before: no");
ok(kept.length === before, "offline: nothing kept");

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log("all passed");
