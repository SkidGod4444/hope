// Hope, drawn for every agent (ui/src/mascot/hope.ts): each colour family has its picture, the main
// agent is always Hope's own blue, and every state, colour and size carries the parts the motion
// needs (mascot.css, live.ts). Runs bare, with no window, DOM or bundler: the pictures' addresses are
// handed in, which is itself a check.
// `bun scripts/check_hope.ts`
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { faceIn, furOf, FURS, HOPE_BLUES, hopeSvg, PICTURE, placeOf, type Art, type Fur } from "../ui/src/mascot/hope";
import { lookOf, STATES, type Look } from "../ui/src/mascot/mascot";
import { HUES } from "../ui/src/mascot/palette";

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  if (!ok) failed++;
};
const every = <T,>(name: string, cases: T[], fn: (c: T) => string | null) => {
  const bad: string[] = [];
  for (const c of cases) {
    const why = fn(c);
    if (why) bad.push(why);
  }
  check(`${name} (${cases.length})`, bad.slice(0, 3), []);
};

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "..", "ui", "src", "mascot");
const ART = Object.fromEntries(FURS.map((f) => [f, `./pictures/${f}.webp`])) as Required<Art>;

// ---- a picture for every colour --------------------------------------------------------------------
check("one fur for Hope and one for each colour family", FURS.length, HUES.length + 1);
// an agent of each family (ids as the app might make them)
const OF: Record<string, Look> = {};
for (let i = 0; Object.keys(OF).length < HUES.length && i < 5000; i++) {
  const l = lookOf(`agent-${i}`);
  OF[l.colours.hue] ??= l;
}
check("every family turns up among agents", Object.keys(OF).length, HUES.length);
every("every colour family has its own fur", HUES.map((h) => h[0]), (hue) => {
  const fur = furOf(OF[hue]);
  if (fur === "hope") return `${hue}: Hope's own blue`;
  if (fur !== hue.replace(/ /g, "-")) return `${hue}: wears ${fur}`;
  return null;
});
check("no two families share a fur", new Set(HUES.map((h) => furOf(OF[h[0]]))).size, HUES.length);
every("every fur's picture is there: a WebP, bundled by art.ts", [...FURS], (fur) => {
  const file = path.join(dir, "hope", `${fur}.webp`);
  if (!fs.existsSync(file)) return `${fur}: no ui/src/mascot/hope/${fur}.webp`;
  const b = fs.readFileSync(file);
  if (b.subarray(0, 4).toString() !== "RIFF" || b.subarray(8, 12).toString() !== "WEBP") return `${fur}: not a WebP`;
  if (b.length < 4000 || b.length > 60000) return `${fur}: ${b.length} bytes`;
  if (!fs.readFileSync(path.join(dir, "art.ts"), "utf8").includes(`from "./hope/${fur}.webp"`)) return `${fur}: art.ts doesn't bring it in`;
  return null;
});
check("no picture without a fur", fs.readdirSync(path.join(dir, "hope")).filter((f) => f.endsWith(".webp")).sort(), FURS.map((f) => `${f}.webp`).sort());

// ---- the main agent is Hope himself ----------------------------------------------------------------
every("the main agent wears Hope's blue, whatever its look", HUES.map((h) => h[0]), (hue) => {
  if (furOf(OF[hue], true) !== "hope") return `${hue}: ${furOf(OF[hue], true)}`;
  const svg = hopeSvg(OF[hue], "idle", { main: true, tile: true, art: ART });
  if (!svg.includes(`href="${ART.hope}"`)) return `${hue}: not Hope's picture`;
  if (!svg.includes(HOPE_BLUES.tileTop) || !svg.includes(HOPE_BLUES.tileBottom)) return `${hue}: not Hope's blues on the tile`;
  if (hue !== "blue" && (svg.includes(OF[hue].colours.tileTop) || svg.includes(OF[hue].colours.tileBottom))) return `${hue}: its own tile`;
  if (!svg.includes('data-main=""')) return `${hue}: not marked main`;
  return null;
});
check("the sprout is gone: Hope's own blue is the main agent's mark", hopeSvg(OF.red, "idle", { main: true, art: ART }).includes("hm-sprout"), false);
{
  const odd = { ...OF.red, colours: { ...OF.red.colours, hue: "teal" } } as unknown as Look; // a family from a newer Hope
  const fur = furOf(odd);
  check("a family this code doesn't know: one of today's furs, the same every time", [FURS.includes(fur) && fur !== "hope", furOf(odd)], [true, fur]);
  check("a family's name never reaches the SVG", hopeSvg(odd, "idle", { art: ART }).includes("teal"), false);
}

// ---- every state, colour and size: a sound SVG with every part the motion needs --------------------
function svgProblem(svg: string): string | null {
  const stack: string[] = [];
  const ids: string[] = [];
  const tags = [...svg.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z][a-zA-Z0-9:-]*="[^"<>]*")*)\s*(\/?)>/g)];
  if (tags.length !== svg.split("<").length - 1) return "a tag that isn't one";
  for (const m of tags) {
    const [, close, tag, attrs, self] = m;
    if (close) {
      if (stack.pop() !== tag) return `</${tag}> closes nothing`;
    } else if (!self) stack.push(tag);
    for (const a of attrs.matchAll(/\sid="([^"]+)"/g)) ids.push(a[1]);
  }
  if (stack.length) return `unclosed: ${stack.join(",")}`;
  if (svg.replace(/<[^<>]*>/g, "").trim()) return "text outside its tags";
  if (new Set(ids).size !== ids.length) return "an id used twice";
  const missing = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]).filter((r) => !ids.includes(r));
  if (missing.length) return `refers to missing #${missing[0]}`;
  return null;
}
const idsOf = (svg: string) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

type Who = { name: string; look: Look; main: boolean };
const WHO: Who[] = [{ name: "main", look: OF.orange, main: true }, ...HUES.map((h) => ({ name: h[0] as string, look: OF[h[0]], main: false }))];
const SHOWN = [{ size: 48 }, { size: 38, tile: true }, { size: 34, tile: true }, { size: 30, tile: true }, { size: 20, tile: true }];
const cases = WHO.flatMap((w) => STATES.flatMap((st) => SHOWN.map((v) => ({ w, st, v }))));
every("every state, every colour (and the main agent), every size: sound, with every hook", cases, ({ w, st, v }) => {
  const at = `${w.name} ${st} ${JSON.stringify(v)}`;
  const svg = hopeSvg(w.look, st, { ...v, main: w.main, art: ART });
  const p = svgProblem(svg);
  if (p) return `${at}: ${p}`;
  if (!/^<svg [^>]*viewBox="0 0 48 48"/.test(svg)) return `${at}: not the 48-unit box mascot.css moves in`;
  if (!new RegExp(`<svg [^>]*class="hm-mascot[ "]`).test(svg)) return `${at}: not an hm-mascot`;
  if (!svg.includes(`data-state="${st}"`)) return `${at}: no data-state`;
  if (!!v.tile !== svg.includes('data-tile=""')) return `${at}: data-tile is wrong`;
  if (w.main !== svg.includes('data-main=""')) return `${at}: data-main is wrong`;
  if (!/style="--hm-oy:[\d.]+px;--hm-blink:-?[\d.]+s"/.test(svg)) return `${at}: no pivot or blink offset`;
  for (const c of ["hm-pose", "hm-body", "hm-face", "hm-eyes", "hm-mouth"]) if (svg.split(`class="${c}"`).length !== 2) return `${at}: not exactly one ${c}`;
  // live.ts and Crew.tsx set a transform on these from CSS, which would replace one written on them
  for (const c of ["hm-body", "hm-eyes", "hm-mouth"]) if (!svg.includes(`<g class="${c}">`)) return `${at}: ${c} carries more than its class`;
  const gazes = [...svg.matchAll(/<g class="hm-gaze" data-tx="([\d.]+)" data-ty="([\d.]+)">/g)];
  if (gazes.length !== 2 || svg.split('class="hm-gaze"').length !== 3) return `${at}: the eyes and the mouth each need a bare hm-gaze`;
  if (!gazes.every((g) => +g[1] > 0 && +g[2] > 0)) return `${at}: a glance that goes nowhere`;
  if (!/<g class="hm-gaze"[^>]*><g class="hm-eyes">/.test(svg) || !/<g class="hm-gaze"[^>]*><g class="hm-mouth">/.test(svg)) return `${at}: a glance doesn't hold its part`;
  const fur = w.main ? "hope" : (w.name.replace(/ /g, "-") as Fur);
  if (svg.split("<image ").length !== 2 || !svg.includes(`href="${ART[fur]}"`)) return `${at}: not its fur's picture`;
  if (!v.tile && svg.includes("<filter")) return `${at}: a filter on the screen's edge`;
  if (v.tile && !(svg.includes(w.main ? HOPE_BLUES.tileTop : w.look.colours.tileTop) && svg.includes("<clipPath"))) return `${at}: no tile`;
  if (svg.length > 4000) return `${at}: ${svg.length} bytes`;
  return null;
});
check("the same agent, the same drawing", hopeSvg(OF.mint, "working", { art: ART }), hopeSvg(OF.mint, "working", { art: ART }));
{
  // a list shows many at once: ids are per agent, state, size and place
  const all = cases.map(({ w, st, v }) => idsOf(hopeSvg(w.look, st, { ...v, main: w.main, art: ART }))).flat();
  check("on one page, no two drawings share an id", new Set(all).size, all.length);
  const twice = [...idsOf(hopeSvg(OF.red, "done", { size: 48, art: ART })), ...idsOf(hopeSvg(OF.red, "done", { size: 38, tile: true, art: ART })), ...idsOf(hopeSvg(OF.red, "done", { size: 38, tile: true, main: true, art: ART }))];
  check("…nor one agent on the edge, in the list and as the main agent", new Set(twice).size, twice.length);
}
{
  const svg = hopeSvg(OF.red, "idle", { title: `Bob's <b>"bot"</b> & co`, art: { ...ART, red: `x" onload="alert(1)` } });
  check("a title is escaped", svg.includes('aria-label="Bob&#39;s &#60;b&#62;&#34;bot&#34;&#60;/b&#62; &#38; co"'), true);
  check("a picture's address can't break out of its attribute", [svg.includes('onload="'), svgProblem(svg)], [false, null]);
  const bare = hopeSvg(OF.red, "idle", {});
  check("with no pictures: still a face, and sound", [bare.includes("<image"), bare.includes('class="hm-eyes"'), svgProblem(bare)], [false, true, null]);
  check("a missing picture: Hope's own", hopeSvg(OF.red, "idle", { art: { hope: ART.hope } }).includes(`href="${ART.hope}"`), true);
  const broken = { ...OF.red, colours: { ...OF.red.colours, tileTop: `"><script>`, shade: "red" }, blink: NaN } as unknown as Look;
  const drawn = hopeSvg(broken, "idle", { tile: true, art: ART });
  check("a look's colours go in only as colours", [drawn.includes("script"), svgProblem(drawn)], [false, null]);
}

// ---- the face: Hope's own, on the plate ------------------------------------------------------------
check("happy is closed arches (live.ts doesn't blink them); the rest are open eyes", STATES.map((st) => faceIn(st).eyes), ["open", "open", "open", "arch", "open"]);
check("each state has its own mouth", new Set(STATES.map((st) => faceIn(st).mouth)).size, STATES.length);
check("didn't finish: brows, smaller eyes, a frown", [faceIn("failed").brows, faceIn("failed").scale < 1, faceIn("failed").mouth], [true, true, "frown"]);
every("the face stays on the plate, wherever it glances", cases, ({ w, st, v }) => {
  const svg = hopeSvg(w.look, st, { ...v, main: w.main, art: ART });
  const [x0, y0, x1, y1] = PICTURE.plate;
  const rest = svg.match(/class="hm-face" transform="translate\((-?[\d.]+) (-?[\d.]+)\)"/)!;
  const [tx, ty] = svg.match(/class="hm-gaze" data-tx="([\d.]+)" data-ty="([\d.]+)"/)!.slice(1).map(Number);
  const dx = Math.abs(+rest[1]) + tx, top = +rest[2] - ty, down = +rest[2] + ty;
  const face = svg.slice(svg.indexOf('class="hm-face"'));
  for (const e of face.matchAll(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)"/g)) {
    const [cx, cy, rx, ry] = e.slice(1).map(Number);
    if (cx - rx - dx < x0 + 2 || cx + rx + dx > x1 - 2 || cy - ry + top < y0 + 2 || cy + ry + down > y1 - 2) return `${w.name} ${st} ${JSON.stringify(v)}: an eye or mouth at ${cx}, ${cy} leaves the plate`;
  }
  for (const d of face.matchAll(/ d="([^"]+)"/g)) {
    const n = d[1].match(/-?[\d.]+/g)!.map(Number);
    for (let i = 0; i + 1 < n.length; i += 2) {
      if (n[i] - dx < x0 + 2 || n[i] + dx > x1 - 2 || n[i + 1] + top < y0 + 2 || n[i + 1] + down > y1 - 2) return `${w.name} ${st} ${JSON.stringify(v)}: a line at ${n[i]}, ${n[i + 1]} leaves the plate`;
    }
  }
  return null;
});
every("small (24 px and under): a bolder face with no shine", STATES.map((st) => st), (st) => {
  const big = hopeSvg(OF.pink, st, { size: 38, tile: true, art: ART }), small = hopeSvg(OF.pink, st, { size: 20, tile: true, art: ART });
  const widest = (s: string) => Math.max(0, ...[...s.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => +m[1]));
  const eye = (s: string) => +(s.match(/<ellipse cx="[\d.]+" cy="[\d.]+" rx="([\d.]+)"/)?.[1] ?? 0);
  if (small.includes('fill="#FFFFFF"')) return `${st}: a shine at 20 px`;
  if (st !== "done" && !(eye(small) > eye(big))) return `${st}: its eyes are no bigger`;
  if (widest(small) && !(widest(small) > widest(big))) return `${st}: its lines are no thicker`;
  return null;
});

// ---- where it sits ---------------------------------------------------------------------------------
{
  // electron/crew-place.mjs gives a character 48 px and 8 px around it to hop in
  const { k, tx, ty } = placeOf(false, false);
  const [l, t, r] = PICTURE.all.map((v, i) => (i % 2 ? ty : tx) + v * k);
  check("on the edge: the headphones and the band's top are inside its 48 px", [l >= 0, r <= 48, t >= 0, ty + 100 * k <= 48], [true, true, true, true]);
  for (const small of [false, true]) {
    const p = placeOf(true, small);
    const head = PICTURE.head.map((v, i) => (i % 2 ? p.ty : p.tx) + v * p.k);
    check(`on a${small ? " small" : ""} tile: the whole head shows, the sweater runs off the bottom`, [head[0] > 0, head[1] > 0, head[2] < 48, head[3] < 44, p.ty + 100 * p.k > 48], [true, true, true, true, true]);
  }
}

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
