// The top-up a user picks in Settings › Account (ui/src/top-up.ts): whole dollars within the
// limits Hope's server sends, read from what they typed, refused before anything is sent.
// Usage: bun scripts/check_top_up.ts
import { topUpPick } from "../ui/src/top-up";

let failed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.error(`FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const limits = { min: 5, max: 100 };
const refused = { error: "Choose a top-up of $5 to $100, in whole dollars." };
eq("25", topUpPick("25", limits), { dollars: 25 });
eq("$40 with spaces", topUpPick("  $40 ", limits), { dollars: 40 });
eq("the least", topUpPick("5", limits), { dollars: 5 });
eq("the most", topUpPick("100", limits), { dollars: 100 });
eq("under the least", topUpPick("4", limits), refused);
eq("over the most", topUpPick("101", limits), refused);
eq("cents", topUpPick("25.50", limits), refused);
eq("empty", topUpPick("", limits), refused);
eq("not a number", topUpPick("ten", limits), refused);
eq("other limits from the server", topUpPick("150", { min: 10, max: 200 }), { dollars: 150 });
eq("...and their words", topUpPick("5", { min: 10, max: 200 }), { error: "Choose a top-up of $10 to $200, in whole dollars." });
if (failed) process.exit(1);
console.log("all passed");
