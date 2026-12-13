// Hope, for every agent: the same character (a fuzzy robot head under white headphones, a white face
// plate, a knit sweater with its mark), in the agent's own fur colour, with a face drawn here that
// changes with the agent's state. The main agent is Hope himself, in his own deep blue.
//
// The head is a picture (rendered from Hope's 3D model, once per colour, with no eyes or mouth: the
// files beside art.ts); the face is drawn over its plate, where the model's own eyes and mouth sit.
// Which colour: the family the agent's kept Look already chose (look.colours.hue, palette.ts). The
// Look itself is untouched, and nothing else of it is drawn but its tile, its blink and its glance.
//
// Pure, like mascot.ts: a Look and the pictures' addresses in, an SVG string out. No DOM, no imports
// of pictures (art.ts hands them in), so the checks run it bare. Motion is mascot.css's and live.ts's:
// they find the parts by class (hm-body, hm-eyes, hm-mouth, hm-gaze with how far it may travel) and
// the state on data-state, exactly as they did for the mascots this replaces.
import { hash } from "./rng";
import { r2, STATES, type AgentState } from "./parts";
import type { Look } from "./mascot";

export { STATES };
export type { AgentState };

/** The pictures there are: Hope's own blue, and one per colour family (palette.ts HUES). */
export const FURS = ["hope", "red", "orange", "yellow", "lime", "green", "mint", "sky", "blue", "periwinkle", "violet", "lilac", "hot-pink", "pink", "cream"] as const;
export type Fur = (typeof FURS)[number];
/** Each picture's address, by fur (art.ts, from the bundler). */
export type Art = Partial<Record<Fur, string>>;

// A family's name is looked up here and never written into the markup.
const FUR_OF: Record<string, Fur> = {
  red: "red", orange: "orange", yellow: "yellow", lime: "lime", green: "green", mint: "mint", sky: "sky", blue: "blue",
  periwinkle: "periwinkle", violet: "violet", lilac: "lilac", "hot pink": "hot-pink", pink: "pink", cream: "cream",
};

/** Which fur an agent wears: the main agent Hope's own, whatever its look; the others their look's
 * colour family (one this code doesn't know, from a newer Hope: one of today's, the same every time). */
export function furOf(look: Pick<Look, "seed" | "colours">, main = false): Fur {
  if (main) return "hope";
  const hue: unknown = look.colours?.hue;
  if (typeof hue === "string" && Object.prototype.hasOwnProperty.call(FUR_OF, hue)) return FUR_OF[hue];
  return FURS[1 + (hash(`${look.seed}/fur`) % (FURS.length - 1))];
}

// ---- where things are on the picture ---------------------------------------------------------------
// In hundredths of the (square) picture from its top left, as the 3D model measured them
// (<colour>-noface.json beside each render; the same for every colour).
export const PICTURE = {
  /** The face plate's front. */
  plate: [23.37, 36.03, 76.63, 67.08],
  /** The head's fur, without the headphones. */
  head: [13.17, 24.9, 86.83, 76.4],
  /** Everything drawn: the headphones' cups to each side, the band on top, the sweater off the bottom. */
  all: [5.5, 16.5, 94.5, 100],
  eyes: [{ x: 36.52, y: 49.53 }, { x: 63.48, y: 49.53 }],
  /** Half an eye's width and height. */
  eye: { rx: 3.5, ry: 4 },
  /** The mouth's middle (the model's smile sits a little to its left) and half its width. */
  mouth: { x: 51.32, y: 52.09, hw: 5.26 },
} as const;

/** Hope's own blues (the character sheet's palette), for the main agent's tile and its shadow. */
export const HOPE_BLUES = { tileTop: "#E8ECF6", tileBottom: "#A9BFF3", shade: "#12327A" } as const;

const INK = "#0B0D18";
const SHINE = "#FFFFFF";
const MOUTH_DARK = "#3A1712";
const TONGUE = "#EF6A3C";
const OH = "#C9532F";

export type HopeOptions = {
  /** Pixels across (it is square). 24 and below draws the small face: bigger, bolder, no shine. */
  size?: number;
  /** The main agent: Hope's own blue, and his blues on the tile. */
  main?: boolean;
  /** On a rounded-square tile, head and shoulders, big, running off the bottom: for lists. */
  tile?: boolean;
  /** Read out by screen readers. */
  title?: string;
  /** The pictures' addresses. A missing one: Hope's own; none at all: only the face is drawn. */
  art?: Art;
};

/** Where the picture goes in the 48-unit box: `k` box units per picture unit, and its top left. */
export function placeOf(tile: boolean, small: boolean) {
  if (!tile) {
    // the crew: all of it, the headphones just inside the sides, the band's top just inside the top
    const k = 0.53;
    return { k, tx: 24 - 50 * k, ty: 1.2 - PICTURE.all[1] * k };
  }
  // a tile: the head fills it, the cups reach the sides, the sweater runs off the bottom
  const k = small ? 0.6 : 0.57;
  return { k, tx: 24 - 50 * k, ty: (small ? 2.2 : 3) - PICTURE.all[1] * k };
}

// ---- the face, in picture units ---------------------------------------------------------------------
// Hope's own expressions (his character sheet, as the brand's 2D player draws them): glossy black oval
// eyes with a white shine and a thin smile; happy is closed arches over an open smile; sad is smaller
// eyes looking down under slanted brows, and a frown.
type Face = {
  /** Eye size (1: as the model's). */
  scale: number;
  eyes: "open" | "arch";
  mouth: "smile" | "flat" | "oh" | "open" | "frown";
  brows?: true;
  /** Where the face rests, in picture units. */
  dy?: number;
};
const FACE: Record<AgentState, Face> = {
  idle: { scale: 1, eyes: "open", mouth: "smile" },
  // reading along: the eyes are moved by live.ts; a small mouth, which it makes mumble
  working: { scale: 1, eyes: "open", mouth: "flat" },
  // wide eyes and an "oh": it has something to ask
  "needs-you": { scale: 1.16, eyes: "open", mouth: "oh" },
  done: { scale: 1, eyes: "arch", mouth: "open" },
  failed: { scale: 0.92, eyes: "open", mouth: "frown", brows: true, dy: 1.6 },
};

/** How much bigger than the model's the face is drawn, so it reads at the sizes the app shows. */
const BOLD = { big: 1.22, small: 1.62 };

/** For checks: the face a state draws. */
export const faceIn = (state: AgentState) => FACE[state];

function eyesSvg(f: Face, small: boolean): { eyes: string; brows: string } {
  const b = small ? BOLD.small : BOLD.big;
  const rx = PICTURE.eye.rx * f.scale * b, ry = PICTURE.eye.ry * f.scale * b;
  let eyes = "", brows = "";
  PICTURE.eyes.forEach((e, i) => {
    if (f.eyes === "arch") {
      // a happy closed eye: an arch
      const w = rx * 0.98, h = ry * 0.62, y = e.y + ry * (small ? 0.1 : 0.3);
      eyes += `<path d="M${r2(e.x - w)} ${r2(y)}Q${r2(e.x)} ${r2(y - 2 * h)} ${r2(e.x + w)} ${r2(y)}" fill="none" stroke="${INK}" stroke-width="${r2(small ? 2.6 : 1.7)}" stroke-linecap="round"/>`;
    } else {
      eyes += `<ellipse cx="${e.x}" cy="${e.y}" rx="${r2(rx)}" ry="${r2(ry)}" fill="${INK}"/>`;
      if (!small) {
        eyes +=
          `<circle cx="${r2(e.x - rx * 0.3)}" cy="${r2(e.y - ry * 0.38)}" r="${r2(rx * 0.3)}" fill="${SHINE}"/>` +
          `<circle cx="${r2(e.x + rx * 0.34)}" cy="${r2(e.y + ry * 0.42)}" r="${r2(rx * 0.13)}" fill="${SHINE}" opacity="0.55"/>`;
      }
    }
    if (f.brows) {
      // the inner end up, the outer end down
      const out = i === 0 ? -1 : 1;
      brows += `<path d="M${r2(e.x + out * rx)} ${r2(e.y - ry * (small ? 1.42 : 1.5))}L${r2(e.x - out * rx * 0.75)} ${r2(e.y - ry * (small ? 1.9 : 2.05))}" fill="none" stroke="${INK}" stroke-width="${r2(small ? 1.9 : 1.3)}" stroke-linecap="round"/>`;
    }
  });
  return { eyes, brows };
}

function mouthSvg(f: Face, small: boolean, id: string): string {
  const { x, y } = PICTURE.mouth;
  const hw = PICTURE.mouth.hw * (small ? 1.3 : 1.08);
  const line = small ? 2.5 : 1.45;
  const stroke = `fill="none" stroke="${INK}" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"`;
  switch (f.mouth) {
    case "smile":
      return `<path d="M${r2(x - hw)} ${r2(y - 0.9)}Q${r2(x)} ${r2(y + (small ? 3.6 : 2.9))} ${r2(x + hw)} ${r2(y - 0.9)}" ${stroke}/>`;
    case "frown":
      return `<path d="M${r2(x - hw * 0.8)} ${r2(y + 2.9)}Q${r2(x)} ${r2(y - 0.9)} ${r2(x + hw * 0.8)} ${r2(y + 2.9)}" ${stroke}/>`;
    case "flat": {
      // the sheet's thinking mouth, with a little body so its mumbling shows
      const w = small ? 6.4 : 5, h = small ? 2.8 : 2;
      return `<rect x="${r2(x - w / 2)}" y="${r2(y + 0.4 - h / 2)}" width="${w}" height="${h}" rx="${h / 2}" fill="${INK}" transform="rotate(-5 ${x} ${y})"/>`;
    }
    case "oh":
      return small
        ? `<ellipse cx="${x}" cy="${r2(y + 1.6)}" rx="2.9" ry="3.4" fill="${INK}"/>`
        : `<ellipse cx="${x}" cy="${r2(y + 1.5)}" rx="2.5" ry="3.1" fill="${OH}" stroke="${INK}" stroke-width="0.9"/>`;
    case "open": {
      if (small) return `<path d="M${r2(x - hw * 0.62)} ${r2(y + 2.2)}Q${r2(x)} ${r2(y + 7.4)} ${r2(x + hw * 0.62)} ${r2(y + 2.2)}Z" fill="${INK}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
      // a wide open smile with a tongue
      const a = hw * 1.15, top = y - hw * 0.3;
      const d = `M${r2(x - a)} ${r2(top)}C${r2(x - a * 0.95)} ${r2(y + hw * 1.25)} ${r2(x + a * 0.95)} ${r2(y + hw * 1.25)} ${r2(x + a)} ${r2(top)}Q${r2(x)} ${r2(y - hw * 0.12)} ${r2(x - a)} ${r2(top)}Z`;
      return (
        `<clipPath id="${id}-m"><path d="${d}"/></clipPath>` +
        `<path d="${d}" fill="${MOUTH_DARK}"/>` +
        `<ellipse cx="${x}" cy="${r2(y + hw * 0.92)}" rx="${r2(a * 0.58)}" ry="${r2(hw * 0.42)}" fill="${TONGUE}" clip-path="url(#${id}-m)"/>` +
        `<path d="${d}" fill="none" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`
      );
    }
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HEX = /^#[0-9A-Fa-f]{6}$/;
const hex = (v: unknown, or: string) => (typeof v === "string" && HEX.test(v) ? v : or);

/** Hope as this agent: from its Look (its colour family, tile, blink and glance), in this state. */
export function hopeSvg(look: Look, state: AgentState, opts: HopeOptions = {}): string {
  const size = opts.size ?? 48;
  const main = !!opts.main, tile = !!opts.tile;
  const small = size <= 24;
  const fur = furOf(look, main);
  const src = opts.art?.[fur] ?? opts.art?.hope ?? "";
  const id = `hh${hash(`${look.seed}|${state}|${size}|${main}|${tile}`).toString(36)}`;
  const place = placeOf(tile, small);
  const f = FACE[state];
  const c = look.colours;
  const tileTop = main ? HOPE_BLUES.tileTop : hex(c?.tileTop, HOPE_BLUES.tileTop);
  const tileBottom = main ? HOPE_BLUES.tileBottom : hex(c?.tileBottom, HOPE_BLUES.tileBottom);
  const shade = main ? HOPE_BLUES.shade : hex(c?.shade, HOPE_BLUES.shade);
  const bottom = tile ? 48 : place.ty + 100 * place.k; // the pivot of its hops: where it stands

  // Hope himself looks straight out, as on his sheet; the others rest a little off, each its own way.
  const rest = { x: 0, y: f.dy ?? 0 };
  if (state === "idle" && !main && !small && look.gaze) {
    rest.x += (Number(look.gaze.x) || 0) * 2.4;
    rest.y += (Number(look.gaze.y) || 0) * 1.6;
  }
  const { eyes, brows } = eyesSvg(f, small);
  // how far a glance carries the eyes (live.ts), and the mouth a little way with them
  const tx = small ? 2.2 : 3.1, ty = small ? 1.6 : 2.5;

  const defs =
    `<defs>` +
    (tile
      ? `<clipPath id="${id}-t"><rect width="48" height="48" rx="11"/></clipPath>` +
        `<linearGradient id="${id}-tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0.1" stop-color="${tileTop}"/><stop offset="1" stop-color="${tileBottom}"/></linearGradient>` +
        // the white headphones on the tile's light top: a soft edge in the fur's own shade
        `<filter id="${id}-e" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="0.5" stdDeviation="${small ? 0.9 : 0.7}" flood-color="${shade}" flood-opacity="${small ? 0.7 : 0.55}"/></filter>`
      : // on its own (the crew): the sweater fades out under its mark instead of ending in a cut
        `<linearGradient id="${id}-f" gradientUnits="userSpaceOnUse" x1="0" y1="90" x2="0" y2="100"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>` +
        `<mask id="${id}-k" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="url(#${id}-f)"/></mask>`) +
    `</defs>`;

  const character =
    `<g class="hm-pose"${state === "failed" && !tile ? ` transform="translate(0 ${r2(bottom * 0.035)}) scale(1 0.965)"` : ""}>` +
    `<g class="hm-body">` +
    `<g transform="translate(${r2(place.tx)} ${r2(place.ty)}) scale(${place.k})"${tile ? ` filter="url(#${id}-e)"` : ""}>` +
    (src ? `<image class="hm-fur" href="${esc(src)}" width="100" height="100" preserveAspectRatio="none"${tile ? "" : ` mask="url(#${id}-k)"`}/>` : "") +
    `<g class="hm-face" transform="translate(${r2(rest.x)} ${r2(rest.y)})">` +
    `<g class="hm-gaze" data-tx="${tx}" data-ty="${ty}"><g class="hm-eyes">${eyes}</g>${brows}</g>` +
    `<g class="hm-gaze" data-tx="${r2(tx * 0.45)}" data-ty="${r2(ty * 0.45)}"><g class="hm-mouth">${mouthSvg(f, small, id)}</g></g>` +
    `</g></g></g></g>`;

  const label = esc(opts.title ?? "An agent");
  const blink = Number.isFinite(look.blink) ? look.blink : 0;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}" class="hm-mascot hm-hope" data-state="${state}"` +
    `${tile ? ' data-tile=""' : ""}${main ? ' data-main=""' : ""} role="img" aria-label="${label}"` +
    ` style="--hm-oy:${r2(bottom)}px;--hm-blink:${r2(blink)}s">` +
    defs +
    (tile ? `<g clip-path="url(#${id}-t)"><rect width="48" height="48" fill="url(#${id}-tg)"/>${character}</g>` : character) +
    `</svg>`
  );
}
