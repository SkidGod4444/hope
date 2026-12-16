// The short sound a silent Hope makes when a card starts waiting (cloud.ts chimeFor): two soft notes,
// made here (no sound file), so a task isn't left stuck on a card nobody saw.
let ctx: AudioContext | null = null;
/** How many times it played (for the snapshot checks: window.__dm.chimes()). */
export const chimes = { count: 0 };

export function playChime() {
  chimes.count++;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime + 0.02;
    [660, 990].forEach((hz, i) => {
      const at = t0 + i * 0.12;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = "sine";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.12, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(at);
      osc.stop(at + 0.4);
    });
  } catch {
    // No sound device: the card is still typed in the cloud.
  }
}
