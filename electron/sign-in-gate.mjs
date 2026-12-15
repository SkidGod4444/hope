// Sign-in comes first. In a build with sign-in (a Clerk key), nothing of Hope starts until someone
// is signed in: no core, no bar, no keys, no menu bar icon, no window but the sign-in window.
// Closing that window without signing in quits Hope; signing out locks Hope at once (everything
// stops, only the sign-in window), and signing in again starts Hope afresh.
// A sign-in that ends on its own (Clerk's session lifetime, noticed in the background) holds
// instead: nothing new starts, agents already working finish (at most MAX_HOLD_MS), then Hope locks;
// signing in again meanwhile carries on with nothing lost.
// A build with a key whose sign-in can't run refuses to start (never open without sign-in).
// Builds with no key (self-built copies) start as they always did.
// Checked by scripts/check_sign_in_gate.mjs.

/**
 * At launch. `wantsSignIn`: the build (or the environment) carries a Clerk key. `hasSignIn`: the
 * sign-in window can run. Returns "start" | "sign-in" | "broken".
 */
export function launchGate({ wantsSignIn, hasSignIn, signedIn }) {
  if (!wantsSignIn) return "start";
  if (!hasSignIn) return "broken";
  return signedIn ? "start" : "sign-in";
}

/** The longest an ended sign-in waits for working agents before Hope locks anyway. */
export const MAX_HOLD_MS = 60 * 60_000;

/**
 * After the sign-in changed or its window closed. `phase`: "checking" (asking at launch),
 * "locked" (waiting at the sign-in window), "running" (Hope started), "holding" (the sign-in ended
 * on its own; agents finishing), or "quitting" (quitting or starting over already). `started`:
 * Hope ran in this process before (locked by a sign-out). `expired`: noticed in the background, not
 * signed out at the window. `busy`: agents are working. `heldMs`: how long it has been holding.
 * Returns "start" | "restart" | "wait" | "quit" | "lock" | "hold" | "resume" | "nothing".
 */
export function afterAccountChange({ phase, signedIn, windowOpen, started, expired = false, busy = false, heldMs = 0 }) {
  if (phase === "locked") return signedIn ? (started ? "restart" : "start") : windowOpen ? "wait" : "quit";
  if (phase === "running") return signedIn ? "nothing" : expired && busy ? "hold" : "lock";
  if (phase === "holding") return signedIn ? "resume" : busy && heldMs < MAX_HOLD_MS ? "wait" : "lock";
  return "nothing";
}

/**
 * Whether someone is signed in, for the gate. Clerk's answer when it can be reached, kept with
 * `remember`; offline, the last answer kept (`lastKnown`). Not "a client token is stored": Clerk
 * keeps that after a sign-out too. `token`: a session token, null when signed out; throws offline.
 */
export async function gateSignedIn({ token, lastKnown, remember }) {
  let t;
  try {
    t = await token();
  } catch {
    return lastKnown() === true;
  }
  remember(!!t);
  return !!t;
}
