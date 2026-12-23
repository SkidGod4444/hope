// The chat box's button (chat.tsx Composer): Stop while the chat works, except when a card waits and
// something is typed: then Send, so a typed "yes" or "no" reaches the card (core/src/yes_no.rs).
// Checked by scripts/check_composer.ts.
export function composerButton(busy: boolean, cardsWaiting: number, text: string): "send" | "stop" {
  return busy && !(cardsWaiting > 0 && text.trim()) ? "stop" : "send";
}

/** Where a yes or no said with the talk keys goes (Bar.tsx): the card in the chat you're in, else
 * the card showing beside the pointer (`shownChat`), else nowhere. Never another chat's card you
 * can't see: a "yes" meant for a question in your chat mustn't approve it. */
export function cardChatFor(activeId: string | null, waiting: Record<string, number>, shownChat: string | null): string | null {
  for (const chat of [activeId, shownChat]) if (chat && (waiting[chat] ?? 0) > 0) return chat;
  return null;
}
