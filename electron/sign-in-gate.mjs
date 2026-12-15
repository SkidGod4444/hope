// Sign-in comes first. In a build with sign-in (a Clerk key), nothing of Hope starts until someone
// is signed in: no core, no bar, no keys, no menu bar icon, no window but the sign-in window.
// Closing that window without signing in quits Hope; signing out locks Hope at once (everything
// stops, only the sign-in window), and signing in again starts Hope afresh.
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

/**
 * After the sign-in changed or its window closed. `phase`: "checking" (asking at launch),
 * "locked" (waiting at the sign-in window), "running" (Hope started), or "quitting" (quitting or
 * starting over already). `started`: Hope ran in this process before (locked by a sign-out).
 * Returns "start" | "restart" | "wait" | "quit" | "lock" | "nothing".
 */
export function afterAccountChange({ phase, signedIn, windowOpen, started }) {
  if (phase === "locked") return signedIn ? (started ? "restart" : "start") : windowOpen ? "wait" : "quit";
  if (phase === "running") return signedIn ? "nothing" : "lock";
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
