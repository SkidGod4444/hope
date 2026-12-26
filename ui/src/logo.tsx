/** Hope's logo: the H from his sweater (the strokes' ends are the logo's own, assets/icon/hope.svg),
 * in the text's colour unless told another. Shown wherever a page would otherwise spell the name. */
export function Logo({ className, stroke = "currentColor" }: { className: string; stroke?: string }) {
  return (
    <svg className={className} viewBox="-114 -66 228 132" role="img" aria-label="Hope">
      <path d="M-100 0H100M30-52L-40 52M68-52L-2 52" fill="none" stroke={stroke} strokeWidth="26" strokeLinecap="round" />
    </svg>
  );
}
