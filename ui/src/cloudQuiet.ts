/** The cloud beside the pointer stays hidden while Hope only works: it shows when Hope has words for
 * you, a card waits, or you're talking (the user, 2026-12-17). The pill at the top says it's working.
 * Checked by scripts/check_cloud_quiet.ts. */

/** How long words stay up once they're all out while Hope keeps working, so they can be read. */
export const LINGER_MS = 2500;

export type CloudState = {
  busy: boolean; // the chat's turn is running
  asked: boolean; // what you said is on its way, no answer yet
  approval: boolean; // a card waits for you
  listening: boolean;
  transcribing: boolean;
  typing: boolean; // dictation is typing what you said
  note: boolean; // "Didn't catch that", a mic problem
  next: boolean; // what you said while the answer was coming
  hover: boolean; // the pointer is on the cloud
  speaking: boolean; // words read aloud
  writing: boolean; // words still being typed out on the cloud
  replyText: boolean; // Hope has words in this exchange
  sinceWordsMs: number | null; // how long since its last words were all out (null: not known yet)
};

export function cloudQuiet(s: CloudState): boolean {
  if (!(s.busy || s.asked)) return false;
  if (s.approval || s.listening || s.transcribing || s.typing || s.note || s.next || s.hover) return false;
  if (!s.replyText || s.asked) return true;
  if (s.speaking || s.writing) return false;
  return s.sinceWordsMs !== null && s.sinceWordsMs > LINGER_MS;
}

/** How long an answer stays up once the task is done: short (the user, 2026-12-17), longer for
 * more words. */
export function readMs(chars: number): number {
  return Math.min(8000, Math.max(3000, 1500 + chars * 30));
}
