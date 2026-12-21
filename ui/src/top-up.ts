/** What a user may pick for their own top-up, as Hope's server sends it (GET /billing/prices). */
export type TopUpLimits = { min: number; max: number };

/**
 * The top-up a user typed in Settings › Account: whole dollars within the server's limits, or the
 * words to show. "$40" and spaces are fine; cents aren't. The server checks again when it's saved.
 */
export function topUpPick(text: string, limits: TopUpLimits): { dollars: number } | { error: string } {
  const plain = text.trim().replace(/^\$\s*/, "");
  const dollars = /^\d{1,4}$/.test(plain) ? Number(plain) : NaN;
  if (Number.isInteger(dollars) && dollars >= limits.min && dollars <= limits.max) return { dollars };
  return { error: `Choose a top-up of $${limits.min} to $${limits.max}, in whole dollars.` };
}
