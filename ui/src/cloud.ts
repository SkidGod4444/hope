// The text cloud (the user, 2026-12-16: "a text cloud floating on screen and hope can type on it
// what it wants to say instead of always speaking"; text first, voice off unless turned on). The
// card beside the pointer (Caption.tsx) types Hope's words out; this is how fast, and whether they
// are also read aloud. Pure (no page, no clock), checked by scripts/check_cloud.ts.

/** Reading aloud is off until it's turned on (the cloud's speaker button saves "1"). */
export function speaksAloud(prefs: Record<string, string | null | undefined>): boolean {
  return prefs["voice.speak"] === "1";
}

/** Letters a second. Faster than anyone reads (~25), so the typing never holds your eyes back, and
 * slow enough that each letter is seen to land. */
export const PACE = 48;
// The pauses that make it read as typed, not scrolled: a breath after a sentence, less after a
// comma, and before a new line.
const AFTER_SENTENCE = 180;
const AFTER_COMMA = 70;
const NEW_LINE = 120;
// How far behind the newest words the typing may fall before it hurries (seconds of typing): a
// little while the answer still arrives, less once it has all arrived, so a long answer is on
// screen within a few seconds instead of a minute.
const BEHIND = 3;
const BEHIND_DONE = 1.2;

/** Where the typing is: `shown` characters are on screen, `ms` is time not yet spent on a letter. */
export type Typed = { shown: number; ms: number };

/** How much of a text still arriving can be typed: up to its last whole word. Agents send text in
 * pieces that end anywhere ("the down" + "load"), and half a word on screen reads as a typo. A word
 * that ends a sentence or a line is whole. */
export function wholeWords(text: string): number {
  let n = text.length;
  if (/[.!?…:;,)\]]$/.test(text)) return n;
  while (n > 0 && !/\s/.test(text[n - 1])) n--;
  return n;
}

function pause(text: string, i: number): number {
  const c = text[i];
  if (c === "\n") return i > 0 && text[i - 1] !== "\n" ? NEW_LINE : 0;
  if (c !== " " || i === 0) return 0;
  const before = text[i - 1];
  return /[.!?…:]/.test(before) ? AFTER_SENTENCE : /[,;]/.test(before) ? AFTER_COMMA : 0;
}

/**
 * `dtMs` later: how much is typed now. A letter at a time at PACE; far behind, faster (the further,
 * the faster, easing back to PACE as it catches up), and then without the pauses. `done`: the
 * answer has all arrived, so its last word is typed too. Never takes back what is shown, and saves
 * no time while it waits for words (they don't burst out when they come).
 */
export function type(text: string, at: Typed, dtMs: number, done: boolean): Typed {
  const end = done ? text.length : wholeWords(text);
  let shown = Math.min(at.shown, text.length);
  if (shown >= end) return { shown, ms: 0 };
  let ms = at.ms + dtMs;
  while (shown < end) {
    const rate = Math.max(PACE, (end - shown) / (done ? BEHIND_DONE : BEHIND));
    const cost = 1000 / rate + (rate === PACE ? pause(text, shown) : 0);
    if (ms < cost) break;
    ms -= cost;
    shown++;
    const c = text.charCodeAt(shown - 1);
    if (c >= 0xd800 && c <= 0xdbff && shown < text.length) shown++; // keep emoji whole
  }
  return { shown, ms: shown >= end ? 0 : ms };
}

/** The text changed. More of the same answer: typing goes on from where it was. Another text
 * altogether (replaced, not added to): it's shown as it is. */
export function afterChange(before: string, text: string, shown: number): number {
  return text.startsWith(before.slice(0, shown)) ? Math.min(shown, text.length) : text.length;
}

/** True when a card has just started waiting (`card` is new) and Hope is silent, so a short sound
 * stands in for the spoken question. Once per card; a card read aloud doesn't also chime. */
export function chimeFor(before: string, card: string, aloud: boolean): boolean {
  return !aloud && !!card && card !== before;
}
