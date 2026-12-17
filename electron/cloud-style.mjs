// How Hope's words look on the screen: the text cloud beside the pointer (ui/src/Caption.tsx) and
// the notes Hope puts beside things (ui/src/Notes.tsx). The user can ask Hope to change it ("make the
// text bigger", "darker background"): the agent's cloud_style tool (core/src/tools/notes.rs) saves
// two preferences, and this says what they mean. Pure, shared by the app (the cloud's window grows
// with its words) and the pages (which draw it), and checked on its own: scripts/check_notes.ts.
//
//   "cloud.size":  "small" | "normal" | "large" | "x-large", or a whole number of pixels, 12 to 24
//   "cloud.theme": "auto" | "light" | "dark" | "blue" | "warm"
//
// It's a small safe set on purpose. Every look is solid paper (nothing behind it shows through, so
// its contrast holds over any app), with the words at 7:1 or more on it and the quiet words at
// 4.5:1 or more. Anything unknown or out of range is the default, so a bad value can't make the
// words unreadable or the cloud larger than a small screen.

/** The cloud's words in px, by name. "normal" is the cloud as it always was. */
export const SIZES = { small: 13, normal: 15, large: 18, "x-large": 21 };
export const SIZE_MIN = 12;
export const SIZE_MAX = 24;
const NORMAL = SIZES.normal;
export const THEMES = ["auto", "light", "dark", "blue", "warm"];
/** WCAG AA for text: the least any words here have against their paper. */
export const FLOOR = 4.5;
/** The words themselves (not the quiet ones) have this or more. */
export const INK_FLOOR = 7;
/** The cloud's card at "normal": its width, and the tallest it gets (electron/caption-place.mjs). */
export const CARD = { w: 360, h: 320 };
/** A note's words at "normal" (the pill's size), and how wide a note may get then. */
const NOTE_FONT = 13;
const NOTE_FONT_MIN = 12;
const NOTE_W = 264;

/** The size in px for a saved value: a name, or a whole number of px from 12 to 24. Else normal. */
export function sizeOf(value) {
  if (typeof value === "string" && Object.hasOwn(SIZES, value)) return SIZES[value];
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= SIZE_MIN && n <= SIZE_MAX ? n : NORMAL;
}

/** The look for a saved value: one of THEMES. Else auto. */
export const themeOf = (value) => (typeof value === "string" && THEMES.includes(value) ? value : "auto");

// Paper, the words on it, and the quiet words (a note's close button, the cloud's small print).
// "auto" is Hope's blue wash, the pill's own (ui/src/wash.css: over Apple's glass where there is
// some), and "blue" is that wash drawn solid, so neither has colours here: the page takes them from
// wash.css, the one place they're written (scripts/check_wash.ts). "light" and "dark" are plain
// paper, whatever the system's theme is.
const PAPER = { paper: "#f5f5f7", ink: "#121212", muted: "#5c5c61" };
const NIGHT = { paper: "#1c1c1e", ink: "#f2f2f2", muted: "#a3a3a8" };
const LOOKS = {
  light: { light: PAPER, dark: PAPER },
  dark: { light: NIGHT, dark: NIGHT },
  warm: { light: { paper: "#f7efdc", ink: "#2a2112", muted: "#655535" }, dark: { paper: "#2b2418", ink: "#f5ecd9", muted: "#b8a988" } },
};

/** A look's own colours where the system's theme is light or dark. Null: it has none of its own,
 * it's Hope's wash ("auto", and "blue": the wash drawn solid). */
export function colours(theme, dark) {
  const look = LOOKS[themeOf(theme)];
  return look ? { ...(dark ? look.dark : look.light) } : null;
}
/** Whether a look is Hope's wash drawn solid, never see-through ("blue"). */
export const solidWash = (theme) => themeOf(theme) === "blue";

/** WCAG contrast of two solid colours ("#rrggbb"), 1 to 21. */
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * What the preferences mean. The cloud's card is enlarged as a whole (its words, its buttons, the
 * room round them), so `card` is today's 360 x 320 times `scale`.
 * @param {Record<string, string | null | undefined>} prefs
 */
export function cloudStyle(prefs) {
  const size = sizeOf(prefs?.["cloud.size"]);
  const theme = themeOf(prefs?.["cloud.theme"]);
  const scale = size / NORMAL;
  const font = Math.max(NOTE_FONT_MIN, Math.round(NOTE_FONT * scale));
  return {
    size,
    scale,
    theme,
    card: { w: Math.round(CARD.w * scale), h: Math.round(CARD.h * scale) },
    own: colours(theme, false) !== null,
    note: { font, line: Math.round(font * 1.4), maxW: Math.round((NOTE_W * font) / NOTE_FONT) },
  };
}

/**
 * The cloud's card on one screen: as asked for, but never so tall that it couldn't go either under
 * or over the pointer wherever the pointer is (electron/caption-place.mjs: 24 px under it or 16 px
 * over it, 8 px from the screen's edge), and never wider than the screen. The words stay as big;
 * a shorter card scrolls sooner.
 * @param {{w:number,h:number}} card
 * @param {{x:number,y:number,width:number,height:number}} wa the screen's work area
 */
export function fitCard(card, wa) {
  return { w: Math.max(1, Math.min(card.w, wa.width - 16)), h: Math.max(1, Math.min(card.h, Math.floor((wa.height - 56) / 2))) };
}
