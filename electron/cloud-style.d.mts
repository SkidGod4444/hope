export type Theme = "auto" | "light" | "dark" | "blue" | "warm";
export type Colours = { paper: string; ink: string; muted: string };
export type CloudStyle = {
  /** The cloud's words, in px (15: as it always was). */
  size: number;
  /** size / 15: how much the cloud's card is enlarged. */
  scale: number;
  theme: Theme;
  /** The cloud's card at its widest and tallest, in px. */
  card: { w: number; h: number };
  /** Whether the cloud wears colours of its own (a named look), not the window's. */
  own: boolean;
  /** A note's words in px, their line height, and how wide a note may get. */
  note: { font: number; line: number; maxW: number };
};
export const SIZES: Record<string, number>;
export const SIZE_MIN: number;
export const SIZE_MAX: number;
export const THEMES: Theme[];
export const FLOOR: number;
export const INK_FLOOR: number;
export const CARD: { w: number; h: number };
export function sizeOf(value: unknown): number;
export function themeOf(value: unknown): Theme;
export function contrast(a: string, b: string): number;
export function colours(theme: Theme, dark: boolean): Colours | null;
export function solidWash(theme: unknown): boolean;
export function cloudStyle(prefs: Record<string, string | null | undefined>): CloudStyle;
export function fitCard(card: { w: number; h: number }, wa: { x: number; y: number; width: number; height: number }): { w: number; h: number };
