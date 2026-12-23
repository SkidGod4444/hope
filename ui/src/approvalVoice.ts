// Speech-only Hope (the user's choice, 2026-12-16): a card waiting for an OK is asked out loud, and
// answered by holding the talk keys and saying "yes" or "no" (Bar.tsx sends it to the card's chat;
// core/src/yes_no.rs reads it). The microphone never opens by itself: it "heard" a no when nobody
// spoke, and any voice nearby could say yes ("make it push to talk not auto listen"). Runs in the
// card beside the pointer (Caption.tsx). Checked by scripts/check_approval_voice.ts.

export type Card = { approvalId: string; threadId: string; action: string; label: string; target: string };

export type ApprovalVoiceDeps = {
  /** Says `text`; calls `done` once it has been said (or couldn't be). Returns a stop. */
  speak: (text: string, done: () => void) => () => void;
};

/** The question, out loud: what the card asks in a few words, then how to answer. */
export function askAloud(label: string, target: string): string {
  const what = label ? label[0].toLowerCase() + label.slice(1) : "do this";
  const t = target.trim();
  let said: string | null = null;
  if (label !== "Run a command" && t && !/^[a-z]+:\/\//i.test(t)) {
    // A path: its last part. Anything else only when it's short.
    said = /^[~/]/.test(t) ? (t.split(/[\\/]/).filter(Boolean).at(-1) ?? null) : t.length <= 60 ? t : null;
  }
  const how = "Hold your talk keys and say yes or no.";
  return said ? `Okay to ${what}, ${said}? ${how}` : `Okay to ${what}? It's on the card. ${how}`;
}

export function createApprovalVoice(d: ApprovalVoiceDeps) {
  const asked = new Set<string>();
  let now: string | null = null;
  let hush: (() => void) | null = null;
  return {
    /** A card waiting for an OK is on screen: asked out loud, once. */
    card(c: Card) {
      if (asked.has(c.approvalId)) return;
      asked.add(c.approvalId);
      if (now) this.closed(now);
      now = c.approvalId;
      hush = d.speak(askAloud(c.label, c.target), () => {
        hush = null;
      });
    },
    /** That card was answered (a click, a key, a spoken yes or no) or went away: quiet. */
    closed(approvalId: string) {
      if (now !== approvalId) return;
      hush?.();
      hush = null;
      now = null;
    },
  };
}
