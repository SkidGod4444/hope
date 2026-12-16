// The chat box's button (ui/src/composer.ts): a card waiting lets a typed answer be sent.
// Usage: bun scripts/check_composer.ts
import { composerButton } from "../ui/src/composer";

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
if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("composer: all checks passed");
