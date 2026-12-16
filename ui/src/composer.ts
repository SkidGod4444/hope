// The chat box's button (chat.tsx Composer): Stop while the chat works, except when a card waits and
// something is typed: then Send, so a typed "yes" or "no" reaches the card (core/src/yes_no.rs).
// Checked by scripts/check_composer.ts.
export function composerButton(busy: boolean, cardsWaiting: number, text: string): "send" | "stop" {
  return busy && !(cardsWaiting > 0 && text.trim()) ? "stop" : "send";
}
