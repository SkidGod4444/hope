import "./styles.css";
import "./account.css";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkFailed, ClerkLoaded, ClerkLoading, ClerkProvider, Show, SignIn, SignOutButton, useUser } from "@clerk/electron/react";
import blueHope from "./assets/sign-in/hope-blue.webp";
import creamHope from "./assets/sign-in/hope-cream.webp";
import redHope from "./assets/sign-in/hope-red.webp";

// The Hope account window (electron/account.mjs): Clerk's sign-in, on its own, apart from Hope's
// other pages. Which ways to sign in show (email code, Google) is set on the Clerk instance.
// This page has no window.hope: it can't reach Hope's core, chats or computer controls.
//
// It is the first thing a signed-out person sees, on the whole screen: Hope in his three looks in a
// dark room on the left (account.css; pictures from hope-brand's renders, ui/src/assets/sign-in), the
// form on the right. Always dark, whatever Theme is picked.

// The key (not a secret): written into the page by Hope's page server in packaged builds
// (electron/account.mjs), so Google's sign-in coming back to hope://renderer/ still has it; in
// development, from the address (?pk=).
const publishableKey =
  document.querySelector<HTMLMetaElement>('meta[name="hope-clerk-key"]')?.content || new URLSearchParams(location.search).get("pk") || "";

// Clerk's form in the room's colours. Its "Secured by Clerk" footer and development notice stay.
const clerkLook = {
  variables: {
    colorBackground: "#171c29",
    colorForeground: "#f3f5fa",
    colorMutedForeground: "#aab2c5",
    colorNeutral: "#ffffff",
    colorPrimary: "#3d6bea",
    colorPrimaryForeground: "#ffffff",
    colorInput: "#10141e",
    colorInputForeground: "#f3f5fa",
    colorRing: "#9db8ff",
    colorDanger: "#ff7b72",
    colorSuccess: "#4cc38a",
    fontFamily: '"Geist", ui-sans-serif, system-ui, sans-serif',
    borderRadius: "0.75rem",
  },
  // No logo in Clerk's card: the page shows Hope's own, once, at the top left.
  options: { logoPlacement: "none" as const },
  elements: {
    rootBox: { width: "100%" },
    // No shadow: a hairline edge only.
    cardBox: { width: "100%", maxWidth: "100%", boxShadow: "none", border: "1px solid rgba(255, 255, 255, 0.08)" },
    card: { boxShadow: "none" },
  },
};

// The form's own words: Clerk would name the app as it's spelled on the Clerk instance ("HOPE").
// The page shows the logo instead of the name, so the titles don't name it either.
const clerkWords = {
  signIn: { start: { title: "Sign in", titleCombined: "Sign in" } },
  signUp: { start: { title: "Make your account", titleCombined: "Make your account" } },
};

// One Hope in his three looks (blue with headphones, cream with a beanie, red with a cap).
const LOOKS = [
  { fur: "cream", src: creamHope },
  { fur: "blue", src: blueHope },
  { fur: "red", src: redHope },
];

/** Hope's logo: the H from his sweater, in white on nothing (assets/icon/hope-small.svg; the
 * strokes' ends are the logo's own). Shown wherever the page would otherwise spell the name. */
function Logo() {
  return (
    <svg className="acct-logo" viewBox="-114 -66 228 132" role="img" aria-label="Hope">
      <path d="M-100 0H100M30-52L-40 52M68-52L-2 52" fill="none" stroke="#fff" strokeWidth="26" strokeLinecap="round" />
    </svg>
  );
}

/** A message in the panel, where the form would be. */
function Note({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="acct-note">
      <h1>{title}</h1>
      {children}
    </div>
  );
}

function SignedIn() {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  return (
    <Note title={`Signed in${email ? ` as ${email}` : ""}`}>
      <p>You can close this window.</p>
      <SignOutButton>
        <button className="acct-button">Sign out</button>
      </SignOutButton>
    </Note>
  );
}

/** The room: Hope in his three looks, and a line under them while that line is true (`line`). */
function Room({ line }: { line?: ReactNode }) {
  return (
    <section className="acct-stage" aria-label="Hope">
      <div className="acct-glow" />
      <div className="acct-beam" />
      <div className="acct-ground" />
      <Logo />
      <div className="acct-trio">
        {LOOKS.map((l) => (
          <div key={l.fur} className={`acct-hope is-${l.fur}`}>
            <img className="is-shine" src={l.src} alt="" width={720} height={960} draggable={false} />
            <img className="is-body" src={l.src} alt="" width={720} height={960} draggable={false} />
          </div>
        ))}
        {line}
      </div>
    </section>
  );
}

/** The window: the room, and the panel with what there is to do or know. */
function Frame({ line, children }: { line?: ReactNode; children: ReactNode }) {
  return (
    <div className="acct">
      <div className="acct-drag" />
      <div className="acct-room" />
      <Room line={line} />
      <main className="acct-panel">
        <div className="acct-scroll">
          <div className="acct-slot">{children}</div>
        </div>
      </main>
    </div>
  );
}

function Account() {
  if (!publishableKey) {
    return (
      <Frame>
        <Note title="Sign-in isn't set up in this build">
          <p>This copy was built without its sign-in key, so there is nothing to sign in to here.</p>
        </Note>
      </Frame>
    );
  }
  return (
    <ClerkProvider publishableKey={publishableKey} appearance={clerkLook} localization={clerkWords}>
      <Frame>
        <ClerkLoading>
          <div className="acct-note" role="status">
            <p>Loading sign-in…</p>
          </div>
        </ClerkLoading>
        <ClerkFailed>
          <Note title="Couldn't reach sign-in">
            <p>Check your connection, then close and open this window again.</p>
          </Note>
        </ClerkFailed>
        <ClerkLoaded>
          <Show when="signed-out">
            <SignIn routing="hash" withSignUp />
          </Show>
          <Show when="signed-in">
            <SignedIn />
          </Show>
        </ClerkLoaded>
      </Frame>
    </ClerkProvider>
  );
}

document.documentElement.classList.add("account");
createRoot(document.getElementById("root")!).render(<Account />);
