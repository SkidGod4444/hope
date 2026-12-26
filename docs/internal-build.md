# Internal build: every feature, end to end, on the test server

An internal build signs in to Clerk's **Development** instance and talks to the **test** hope-server
(Dodo in test mode). No real money moves: pay with Dodo's test cards only. It's for the team's Macs,
not for publishing.

## Make it

```sh
HOPE_CLERK_PUBLISHABLE_KEY=pk_test_… \
HOPE_SERVER_URL=https://<test server address> \
HOPE_NOTARY_PROFILE=<notarytool profile> HOPE_ARCHIVE=1 bun run package
```

`HOPE_SERVER_URL` needs the key (the server only answers signed-in users); the build stops if
either can't be used. Without both, a build has no sign-in and no plans, as before.

The app has the same id as an installed Hope, so it shares Hope's settings folder. Quit any other
Hope first.

## Test cards (Dodo, test mode)

| Card | What happens |
|---|---|
| `4242 4242 4242 4242` | Succeeds |
| `4000 0000 0000 0002` | Declined |
| `4000 0000 0000 0341` | Succeeds now, declines at the next charge (renewal or top-up) |

Any future expiry date, any CVC.

## The list

Tick each line. Write down anything that differs, with the time (the server's logs are by time).

### 1. Sign-in comes first

- [ ] First launch, signed out: only the "Sign in to Hope" window opens. No menu bar icon, no bar, the keys do nothing.
- [ ] Close that window without signing in: Hope quits.
- [ ] Open Hope again and sign in with an email code: the window closes by itself, then setup (first launch) or the menu bar icon appears.
- [ ] Quit and reopen Hope: it starts straight away, no sign-in window.
- [ ] Settings › Account › sign out: within about 2 s everything of Hope stops (menu bar icon, bar, keys) and only the sign-in window is left, with no restart.
- [ ] Sign in again there: the window closes and Hope starts afresh.
- [ ] The sign-in ends on its own while an agent works (set Clerk's session lifetime to a few minutes to try it): a notice and the sign-in window; nothing new starts, the agent finishes, then Hope locks (at most 60 minutes). Signing in before then carries on with nothing lost.
- [ ] Sign in with Google (packaged builds only).

### 2. No plan yet

- [ ] Signed in, no plan: asking Hope is refused with a message pointing at Settings › Account.
- [ ] No voice: Talk and Dictate don't start.
- [ ] A scheduled task or a bot handoff is refused and leaves no chat behind.

### 3. Hope's AI ($20 start)

- [ ] Pick Hope's AI. Checkout opens in the browser; pay with `4242…`.
- [ ] Hope's page updates by itself when the payment arrives: 25 credits.
- [ ] Hope's AI is the selected engine in Settings.
- [ ] The receipt: is tax added on top of $20?

### 4. Asking on Hope's AI

- [ ] Ask a question by typing: the answer streams, the answer card works.
- [ ] Ask again mid-answer.
- [ ] Each answer takes a fraction of a credit off (watch the balance).
- [ ] An agent task (agents & activity, Hope at the top of the screen) runs on Hope's AI.
- [ ] Settings › AI: pick your own Claude Code or Codex. It runs, no credits taken.

### 5. Voice on Hope's AI (credits, 3x)

- [ ] Talk: hold the key, speak, get an answer read aloud (streamed).
- [ ] Dictate into another app: the text is typed where the cursor is.
- [ ] Read-aloud on each voice: Sarvam, then Deepgram.
- [ ] Credits drop by about what the provider's usage page shows × 3.

### 6. Top-ups ($10 for 10 credits)

- [ ] Use credits until fewer than about 5 are left: a $10 top-up fires, and 10 credits arrive.
- [ ] The top-up receipt: is tax on top?
- [ ] Switch the card to `…0341` (billing page), force another top-up: refused. Hope says the card
      was refused; **Update card** fixes it and use goes on.
- [ ] No more than 5 top-ups in 24 hours.

### 7. Your own agent ($5.99 a month)

Use a second account so the plans don't mix.

- [ ] On a computer with none of the AI tools (Claude Code, Codex, …), Hope Basic says to install one
  and has **Check again**, not **Start**.
- [ ] Pick Your own agent, pay with `4242…`. Hope runs with your own Claude or ChatGPT subscription.
- [ ] Hope runs on Claude Code (or the first AI on this Mac) without picking anything.
- [ ] Hope's AI and all voice stay off on this plan.
- [ ] Cancel in the billing portal: Hope keeps working until the paid month ends.
- [ ] A failed renewal (card `…0341`, renewal simulated in Dodo): Hope stops (or keeps going for
      the grace period, if it's on); **Update card** brings it back.

### 8. When things break

- [ ] Wi-Fi off: Hope stops and says it can't reach its server; Wi-Fi on: it goes on by itself.
- [ ] Sign out mid-use: the next request is refused; signing in again carries on.

### 9. Everything else (as in the guide)

Each section of `docs/guide.md`, on Hope's AI: Ask, Talk, Dictate, answers at once, the answer
card, ask again, where the bar opens, light or dark, agents & activity, Hope at the top of the screen,
Settings, what agents may do, connectors (Google, Microsoft, Mail, Calendar, Notes), clipboard,
selection, PDF and Word.

## Before a real release

Test mode proves the app and server. Going live is a separate step: Clerk's **Production**
instance (with your own Google OAuth client), Dodo live products and keys, and a fresh live
database. Then a live build, its own short check, and only then publish.
