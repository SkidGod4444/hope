// Hope's steps on the screen (clicks, typing, keys, pictures) run one at a time, in the order the
// agent asked for them (electron/serial.mjs). Seen live 2026-12-17: an agent asked for a click and
// for typing at once; the click's glide moved the pointer while the typing ran, which read as the
// user taking the mouse, and the task stopped.
// Usage: node scripts/check_serial.mjs
import { createSerial } from "../electron/serial.mjs";

let failed = 0;
const eq = (what, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    failed++;
    console.error(`FAIL ${what}: got ${g}, want ${w}`);
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const serial = createSerial();
const seen = [];
let running = 0;
let most = 0;
const step = (name, ms, fail = false) =>
  serial(async () => {
    running++;
    most = Math.max(most, running);
    seen.push(`${name} starts`);
    await wait(ms);
    seen.push(`${name} ends`);
    running--;
    if (fail) throw new Error(`${name} failed`);
    return name;
  });

// Asked at once, as an agent's parallel tool calls arrive: a slow click, then typing, then a look.
const results = await Promise.allSettled([step("click", 40), step("type", 5, true), step("look", 5)]);
eq("never two at once", most, 1);
eq("in the order asked", seen, ["click starts", "click ends", "type starts", "type ends", "look starts", "look ends"]);
eq("each gets its own answer", results.map((r) => r.status === "fulfilled" ? r.value : r.reason.message), ["click", "type failed", "look"]);
// A failed step doesn't hold up later ones (above: the look ran after the typing failed), and the
// line is free again afterwards.
eq("free again", await step("later", 1), "later");

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("serial: all checks passed");
