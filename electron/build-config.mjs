// What a build writes into dist/account/config.json (scripts/package.mjs), from the builder's
// environment: HOPE_CLERK_PUBLISHABLE_KEY (the Clerk instance it signs in to) and HOPE_SERVER_URL
// (Hope's server). Neither is a secret: every copy of the app carries both. The server only answers
// signed-in users, so an address without a key is refused rather than built into an app that can't
// use it.
import { fapiHostOf } from "./account-config.mjs";
import { serverUrlOf } from "./hope-server.mjs";

/** The file's text, or null (no file: no sign-in, no server). Throws on a setting it can't use. */
export function buildAccountFile(env) {
  const publishableKey = (env.HOPE_CLERK_PUBLISHABLE_KEY ?? "").trim();
  const rawServer = (env.HOPE_SERVER_URL ?? "").trim();
  if (publishableKey && !fapiHostOf(publishableKey))
    throw new Error("HOPE_CLERK_PUBLISHABLE_KEY isn't a Clerk publishable key (pk_test_… or pk_live_…)");
  if (rawServer && !publishableKey)
    throw new Error("HOPE_SERVER_URL needs HOPE_CLERK_PUBLISHABLE_KEY: the server only answers signed-in users");
  const serverUrl = rawServer ? serverUrlOf({ HOPE_SERVER_URL: rawServer }, "") : null;
  if (rawServer && !serverUrl)
    throw new Error("HOPE_SERVER_URL isn't usable: https, or http to this computer, with no user, query or #");
  if (!publishableKey) return null;
  return JSON.stringify(serverUrl ? { publishableKey, serverUrl } : { publishableKey });
}
