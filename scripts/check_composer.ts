// The chat box's button (ui/src/composer.ts): a card waiting lets a typed answer be sent.
// Usage: bun scripts/check_composer.ts
import { cardChatFor, composerButton } from "../ui/src/composer";

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (got !== want) {
    failed++;
    console.error(`FAIL ${what}: got ${got}, want ${want}`);
  }
};
eq("idle, empty", composerButton(false, 0, ""), "send");
eq("idle, typed", composerButton(false, 0, "hi"), "send");
eq("working: Stop", composerButton(true, 0, "hi"), "stop");
eq("a card waits, nothing typed: Stop", composerButton(true, 1, "  "), "stop");
eq("a card waits, something typed: Send", composerButton(true, 1, "yes"), "send");
// Where a yes or no said with the talk keys may go: the chat you're in, or the chat whose card is
// showing beside the pointer. Never any other chat with a card waiting.
eq("your chat's card", cardChatFor("a", { a: 1, b: 1 }, "b"), "a");
eq("the card shown beside the pointer", cardChatFor("a", { b: 1 }, "b"), "b");
eq("a card in a chat you can't see: nowhere", cardChatFor("a", { c: 1 }, "b"), null);
eq("a card in a chat you can't see, nothing shown: nowhere", cardChatFor("a", { c: 1 }, null), null);
eq("the shown chat has no card: nowhere", cardChatFor(null, { c: 1 }, "b"), null);
eq("nothing waiting", cardChatFor("a", {}, "a"), null);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("composer: all checks passed");
