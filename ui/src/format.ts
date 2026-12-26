/** How long ago, short: "now", "4m", "2h", "3d", then the date. */
export function ago(ms: number, now: number) {
  const m = Math.floor((now - ms) / 60e3);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h`;
  if (m < 7 * 24 * 60) return `${Math.floor(m / (24 * 60))}d`;
  return new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
}

export function when(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}
