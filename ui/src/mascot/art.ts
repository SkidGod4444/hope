// The pictures Hope is drawn from (hope.ts): his head, headphones and the top of his sweater, straight
// on, with no eyes or mouth, once per fur colour. Rendered from his 3D model at 512 px and kept here
// at 256 px (WebP): the biggest the app shows one is 48 px, on a 2x or 3x screen.
import { hopeSvg, type AgentState, type Art, type HopeOptions } from "./hope";
import type { Look } from "./mascot";
import hope from "./hope/hope.webp";
import red from "./hope/red.webp";
import orange from "./hope/orange.webp";
import yellow from "./hope/yellow.webp";
import lime from "./hope/lime.webp";
import green from "./hope/green.webp";
import mint from "./hope/mint.webp";
import sky from "./hope/sky.webp";
import blue from "./hope/blue.webp";
import periwinkle from "./hope/periwinkle.webp";
import violet from "./hope/violet.webp";
import lilac from "./hope/lilac.webp";
import hotPink from "./hope/hot-pink.webp";
import pink from "./hope/pink.webp";
import cream from "./hope/cream.webp";

export const HOPE_ART: Required<Art> = { hope, red, orange, yellow, lime, green, mint, sky, blue, periwinkle, violet, lilac, "hot-pink": hotPink, pink, cream };

// Fetched once when a window starts, so a character never shows its face before its head.
if (typeof Image === "function") for (const src of Object.values(HOPE_ART)) new Image().src = src;

/** Hope as this agent (hope.ts), from the bundled pictures. */
export const drawHope = (look: Look, state: AgentState, opts: Omit<HopeOptions, "art"> = {}) => hopeSvg(look, state, { ...opts, art: HOPE_ART });
