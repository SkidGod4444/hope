// The pictures Hope is drawn from (hope.ts): his head, what he wears on it and the top of his sweater,
// straight on, with no eyes or mouth, once for each of the three Hopes. Rendered from his 3D model at
// 512 px and kept here at 256 px (WebP): the biggest the app shows one is 48 px, on a 2x or 3x screen.
import { hopeSvg, type AgentState, type Art, type HopeOptions } from "./hope";
import type { Look } from "./mascot";
import blue from "./hope/blue.webp";
import red from "./hope/red.webp";
import cream from "./hope/cream.webp";

export const HOPE_ART: Required<Art> = { blue, red, cream };

// Fetched once when a window starts, so a character never shows its face before its head.
if (typeof Image === "function") for (const src of Object.values(HOPE_ART)) new Image().src = src;

/** Hope as this agent (hope.ts), from the bundled pictures. */
export const drawHope = (look: Look, state: AgentState, opts: Omit<HopeOptions, "art"> = {}) => hopeSvg(look, state, { ...opts, art: HOPE_ART });
