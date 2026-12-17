// Where Hope's pill sits: top centre of a screen's work area, just under the menu bar. Pure (no
// Electron), so it can be checked on its own: scripts/check_pill.ts.
//
// Without Apple's glass the window never changes size: it is as wide as the widest pill and the
// pill is drawn in its middle (ui/src/pill.css), so nothing jumps as the words change; it is
// click-through but on the pill. On Apple's glass (macOS 26+) the glass fills its window, so the
// window is the pill itself: as wide as the pill is drawn, and re-centred when its words change.

export const WIDTH = 560; // the window: the widest pill (pill.css max-width) and room for its shadow
export const HEIGHT = 72;
export const TOP = 0; // the window, from the work area's top
export const PILL_TOP = 8; // the pill, from the window's top (pill.css)
export const PILL_H = 40; // the pill's height (pill.css)

/**
 * @param {{x:number,y:number,width:number,height:number}} wa a screen's work area
 * @param {number} [fit] on Apple's glass (which fills a window): the pill's width as drawn; the
 *   window is then the pill itself, where the pill is in the wider window
 * @returns {{x:number,y:number,width:number,height:number}} the window's bounds
 */
export function placePill(wa, fit = 0) {
  const fitted = fit > 0;
  const width = Math.round(Math.min(fitted ? Math.max(fit, PILL_H) : WIDTH, wa.width));
  return { x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + TOP + (fitted ? PILL_TOP : 0)), width, height: fitted ? PILL_H : HEIGHT };
}

/**
 * Whether the pointer is on the pill, from the window's bounds and the pill's width as drawn: for
 * Linux on X11, where a click-through window hears no pointer (Electron's `forward` is macOS and
 * Windows only), so main asks the pointer where it is instead.
 * @param {{x:number,y:number,width:number,height:number}} b the window's bounds
 * @param {{x:number,y:number}} p the pointer
 * @param {number} w the pill's width (0: none drawn)
 */
export function pillAt(b, p, w) {
  if (!(w > 0)) return false;
  const dx = Math.abs(p.x - (b.x + b.width / 2));
  const y = p.y - (b.y + PILL_TOP);
  return dx <= w / 2 && y >= 0 && y <= PILL_H;
}
