// Speech-only Hope (the user's choice, 2026-12-16): a card waiting for an OK is asked out loud. For a
// low-risk ask the microphone then listens by itself for a while for "yes" or "no" (core/src/yes_no.rs
// reads it); a send, a post, a Shortcut or a command waits for the talk keys instead, since any voice
// nearby (a call, a video) could say "yes" (the user's choice too). Runs in the card beside the
// pointer (Caption.tsx). Checked by scripts/check_approval_voice.ts.

/** How long the microphone stays open after the question (the user: "for a certain time only"). */
export const LISTEN_MS = 8000;

export type Card = { approvalId: string; threadId: string; action: string; label: string; target: string };

export type ApprovalVoiceDeps = {
  /** Says `text`; calls `done` once it has been said (or couldn't be). Returns a stop. */
  speak: (text: string, done: () => void) => () => void;
  /** Opens the microphone for an answer (voice.start, source "approval"). */
  listen: () => Promise<unknown>;
  /** Ends it and turns what was said into text (voice.stop). */
  stopListening: () => void;
  /** Ends it, throwing away what was said (voice.cancel). */
  cancelListening: () => void;
  /** Sends what was said to the card's chat (threads.send): the core answers the card with it. */
  answer: (threadId: string, text: string) => Promise<{ answered?: string } | null | undefined>;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
};

/** Asks whose worst case is a changed file (kept for undo), a draft, a note, a reminder, an event
 * with nobody invited, or a file read: the mic may open by itself for these. Keys from
 * core/src/policy.rs (Action::key). Anything else waits for the talk keys. */
const LOW_RISK = new Set(["write-file", "documents-read", "notes-write", "mail-draft", "reminders-write", "apple-calendar-write"]);

export function listensByItself(action: string): boolean {
  return LOW_RISK.has(action);
}

/** The question, out loud: what the card asks in a few words, then how to answer. */
export function askAloud(label: string, target: string, listens: boolean): string {
  const what = label ? label[0].toLowerCase() + label.slice(1) : "do this";
  const t = target.trim();
  let said: string | null = null;
  if (label !== "Run a command" && t && !/^[a-z]+:\/\//i.test(t)) {
    // A path: its last part. Anything else only when it's short.
    said = /^[~/]/.test(t) ? (t.split(/[\\/]/).filter(Boolean).at(-1) ?? null) : t.length <= 60 ? t : null;
  }
  const how = listens ? "Say yes or no." : "Hold your talk keys and say yes or no.";
  return said ? `Okay to ${what}, ${said}? ${how}` : `Okay to ${what}? It's on the card. ${how}`;
}

export function createApprovalVoice(d: ApprovalVoiceDeps) {
  const asked = new Set<string>();
  let now: Card | null = null;
  let hush: (() => void) | null = null;
  let timer: unknown = null;
  let listening = false;
  let waitingForAnswer = false; // the mic opened for this card and hasn't been answered yet

  const quiet = () => {
    hush?.();
    hush = null;
    if (timer !== null) d.clearTimer(timer);
    timer = null;
  };

  return {
    /** A card waiting for an OK is on screen. */
    card(c: Card) {
      if (asked.has(c.approvalId)) return;
      asked.add(c.approvalId);
      if (now) this.closed(now.approvalId);
      now = c;
      const listens = listensByItself(c.action);
      waitingForAnswer = false;
      hush = d.speak(askAloud(c.label, c.target, listens), () => {
        hush = null;
        if (now !== c || !listens) return;
        listening = true;
        waitingForAnswer = true;
        void d.listen().catch(() => {
          listening = false;
          waitingForAnswer = false;
        });
        timer = d.setTimer(() => {
          timer = null;
          if (listening) d.stopListening();
          listening = false;
        }, LISTEN_MS);
      });
    },
    /** That card was answered (a click, a key) or went away. */
    closed(approvalId: string) {
      if (now?.approvalId !== approvalId) return;
      quiet();
      if (listening) d.cancelListening();
      listening = false;
      waitingForAnswer = false;
      now = null;
    },
    /** What the microphone heard (voice.transcript with source "approval"). */
    heard(text: string) {
      const c = now;
      if (!c || !waitingForAnswer) return;
      waitingForAnswer = false;
      listening = false;
      if (timer !== null) d.clearTimer(timer);
      timer = null;
      const said = text.trim();
      if (!said) return;
      void d
        .answer(c.threadId, said)
        .catch(() => null)
        .then((r) => {
          if (r?.answered || now !== c) return;
          hush = d.speak("I didn't catch a yes or no. The card is still waiting.", () => {
            hush = null;
          });
        });
    },
  };
}
