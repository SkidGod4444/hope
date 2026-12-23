// One at a time, in the order asked: Hope's steps on the screen (clicks, typing, keys, pictures). An
// agent can ask for several at once (parallel tool calls); run together, a click's glide moved the
// pointer under typing, which read as the user taking the mouse (seen live, 2026-12-17). Checked by
// scripts/check_serial.mjs.

/** A line to run tasks through: `serial(fn)` runs `fn` after every task asked before it has ended
 * (done or failed), and answers what `fn` answers. */
export function createSerial() {
  let last = Promise.resolve();
  return (fn) => {
    const run = last.then(fn, fn);
    last = run.catch(() => {});
    return run;
  };
}
