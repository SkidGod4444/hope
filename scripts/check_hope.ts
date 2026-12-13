// Hope, drawn for every agent (ui/src/mascot/hope.ts): the three Hopes each have their picture, the
// main agent is always the blue one and a chat its job's (ui/src/jobs.ts), and every state, Hope and
// size carries the parts the motion needs (mascot.css, live.ts). Runs bare, with no window, DOM or
// bundler: the pictures' addresses are handed in, which is itself a check.
// `bun scripts/check_hope.ts`
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { faceIn, FURS, HOPES, hopeSvg, PICTURE, placeOf, type Art, type Fur } from "../ui/src/mascot/hope";
import { lookOf, STATES, type Look } from "../ui/src/mascot/mascot";
import { furOf, JOB_ORDER, JOBS, jobOf, otherJob } from "../ui/src/jobs";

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

// ---- three Hopes, a picture each -------------------------------------------------------------------
check("there are three Hopes", [...FURS], ["blue", "red", "cream"]);
every("every Hope's picture is there: a WebP, bundled by art.ts", [...FURS], (fur) => {
  const file = path.join(dir, "hope", `${fur}.webp`);
  if (!fs.existsSync(file)) return `${fur}: no ui/src/mascot/hope/${fur}.webp`;
  const b = fs.readFileSync(file);
  if (b.subarray(0, 4).toString() !== "RIFF" || b.subarray(8, 12).toString() !== "WEBP") return `${fur}: not a WebP`;
  if (b.length < 4000 || b.length > 60000) return `${fur}: ${b.length} bytes`;
  if (!fs.readFileSync(path.join(dir, "art.ts"), "utf8").includes(`from "./hope/${fur}.webp"`)) return `${fur}: art.ts doesn't bring it in`;
  return null;
});
check("no picture without a Hope", fs.readdirSync(path.join(dir, "hope")).filter((f) => f.endsWith(".webp")).sort(), FURS.map((f) => `${f}.webp`).sort());

// ---- which Hope a chat is (ui/src/jobs.ts) ---------------------------------------------------------
check("two jobs, each its own Hope, neither the main agent's blue", [JOB_ORDER, JOB_ORDER.map((j) => JOBS[j].fur)], [["work", "day"], ["red", "cream"]]);
check("a chat is its job's Hope; one with no job said is Work", [furOf({ job: "work" }), furOf({ job: "day" }), furOf({}), furOf({ job: "boss" })], ["red", "cream", "red", "red"]);
check("the main agent is blue Hope, whatever its job", [furOf({ main: true }), furOf({ main: true, job: "day" }), furOf({ main: true, job: "work" })], ["blue", "blue", "blue"]);
check("moving goes to the other job", [otherJob("work"), otherJob("day"), jobOf({ job: "day" }), jobOf({})], ["day", "work", "day", "work"]);
check("each job has a name of its own to show", [new Set(JOB_ORDER.map((j) => JOBS[j].label)).size, JOB_ORDER.every((j) => JOBS[j].label.trim() && JOBS[j].about.trim())], [2, true]);
{
  // The names live in jobs.ts and nowhere else, so they can change in one place.
  const src = path.join(here, "..", "ui", "src");
  const files = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => /\.(tsx?|css)$/.test(f) && f !== "jobs.ts");
  const said = files.filter((f) => JOB_ORDER.some((j) => fs.readFileSync(path.join(src, f), "utf8").includes(`"${JOBS[j].label}"`) || fs.readFileSync(path.join(src, f), "utf8").includes(`>${JOBS[j].label}<`)));
  check("a job's name is written only in jobs.ts", said, []);
}
const OF: Record<Fur, Look> = { blue: lookOf("the-main-agent"), red: lookOf("a-work-chat"), cream: lookOf("a-day-chat") };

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

type Who = { name: Fur; look: Look; main: boolean };
const WHO: Who[] = FURS.map((fur) => ({ name: fur, look: OF[fur], main: fur === "blue" }));
const SHOWN = [{ size: 48 }, { size: 38, tile: true }, { size: 34, tile: true }, { size: 30, tile: true }, { size: 20, tile: true }];
const cases = WHO.flatMap((w) => STATES.flatMap((st) => SHOWN.map((v) => ({ w, st, v }))));
every("every state, every Hope, every size: sound, with every hook", cases, ({ w, st, v }) => {
  const at = `${w.name} ${st} ${JSON.stringify(v)}`;
  const svg = hopeSvg(w.look, st, { ...v, main: w.main, fur: w.name, art: ART });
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
  if (svg.split("<image ").length !== 2 || !svg.includes(`href="${ART[w.name]}"`) || !svg.includes(`data-fur="${w.name}"`)) return `${at}: not its Hope's picture`;
  if (!v.tile && svg.includes("<filter")) return `${at}: a filter on the screen's edge`;
  if (v.tile && !(svg.includes(HOPES[w.name].tileTop) && svg.includes(HOPES[w.name].tileBottom) && svg.includes("<clipPath"))) return `${at}: not its Hope's tile`;
  if (svg.length > 4000) return `${at}: ${svg.length} bytes`;
  return null;
});
check("the same agent, the same drawing", hopeSvg(OF.red, "working", { fur: "red", art: ART }), hopeSvg(OF.red, "working", { fur: "red", art: ART }));
check("no fur said: blue Hope", hopeSvg(OF.red, "idle", { art: ART }).includes(`href="${ART.blue}"`), true);
check("a fur there isn't: blue Hope", hopeSvg(OF.red, "idle", { fur: "teal" as Fur, art: ART }).includes("teal"), false);
check("a look's own colours are not drawn any more (three Hopes, three tiles)", Object.values(OF.red.colours).filter((c) => typeof c === "string" && c.startsWith("#")).some((c) => hopeSvg(OF.red, "idle", { fur: "red", tile: true, art: ART }).includes(c as string)), false);
{
  // a list shows many at once: ids are per agent, state, size and place
  const all = cases.map(({ w, st, v }) => idsOf(hopeSvg(w.look, st, { ...v, main: w.main, fur: w.name, art: ART }))).flat();
  check("on one page, no two drawings share an id", new Set(all).size, all.length);
  // a chat that moves job, or becomes the main agent, while both drawings are on the page
  const twice = [{ size: 48, fur: "red" }, { size: 38, tile: true, fur: "red" }, { size: 38, tile: true, fur: "cream" }, { size: 38, tile: true, main: true, fur: "blue" }].flatMap((v) => idsOf(hopeSvg(OF.red, "done", { ...(v as object), art: ART })));
  check("…nor one agent on the edge, in the list, moved and as the main agent", new Set(twice).size, twice.length);
}
{
  const svg = hopeSvg(OF.red, "idle", { title: `Bob's <b>"bot"</b> & co`, fur: "red", art: { ...ART, red: `x" onload="alert(1)` } });
  check("a title is escaped", svg.includes('aria-label="Bob&#39;s &#60;b&#62;&#34;bot&#34;&#60;/b&#62; &#38; co"'), true);
  check("a picture's address can't break out of its attribute", [svg.includes('onload="'), svgProblem(svg)], [false, null]);
  const bare = hopeSvg(OF.red, "idle", { fur: "red" });
  check("with no pictures: still a face, and sound", [bare.includes("<image"), bare.includes('class="hm-eyes"'), svgProblem(bare)], [false, true, null]);
  const broken = { ...OF.red, seed: `"><script>`, colours: { ...OF.red.colours, tileTop: `"><script>` }, gaze: { x: "<b>", y: NaN }, blink: NaN } as unknown as Look;
  const drawn = hopeSvg(broken, "idle", { tile: true, fur: "cream", art: ART });
  check("nothing of a look reaches the SVG as markup", [drawn.includes("script"), drawn.includes("<b>"), svgProblem(drawn)], [false, false, null]);
}

// ---- the face: Hope's own, on the plate ------------------------------------------------------------
check("happy is closed arches (live.ts doesn't blink them); the rest are open eyes", STATES.map((st) => faceIn(st).eyes), ["open", "open", "open", "arch", "open"]);
check("each state has its own mouth", new Set(STATES.map((st) => faceIn(st).mouth)).size, STATES.length);
check("didn't finish: brows, smaller eyes, a frown", [faceIn("failed").brows, faceIn("failed").scale < 1, faceIn("failed").mouth], [true, true, "frown"]);
every("the face stays on the plate, wherever it glances", cases, ({ w, st, v }) => {
  const svg = hopeSvg(w.look, st, { ...v, main: w.main, fur: w.name, art: ART });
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
  const big = hopeSvg(OF.cream, st, { size: 38, tile: true, fur: "cream", art: ART }), small = hopeSvg(OF.cream, st, { size: 20, tile: true, fur: "cream", art: ART });
  const widest = (s: string) => Math.max(0, ...[...s.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => +m[1]));
  const eye = (s: string) => +(s.match(/<ellipse cx="[\d.]+" cy="[\d.]+" rx="([\d.]+)"/)?.[1] ?? 0);
  if (small.includes('fill="#FFFFFF"')) return `${st}: a shine at 20 px`;
  if (st !== "done" && !(eye(small) > eye(big))) return `${st}: its eyes are no bigger`;
  if (widest(small) && !(widest(small) > widest(big))) return `${st}: its lines are no thicker`;
  return null;
});

// ---- where it sits ---------------------------------------------------------------------------------
// `all` is where each picture's paint ends (measured from its alpha): hats reach higher than headphones.
every("on the edge: all of each Hope is inside its 48 px, and stands on its bottom", [...FURS], (fur) => {
  // electron/crew-place.mjs gives a character 48 px and 8 px around it to hop in
  const { k, tx, ty } = placeOf(fur, false, false);
  const [l, t, r] = HOPES[fur].all.map((v, i) => (i % 2 ? ty : tx) + v * k);
  const bottom = ty + 100 * k;
  return l >= 0 && r <= 48 && t >= 0 && bottom <= 48 && bottom > 45 ? null : `${fur}: ${[l, t, r, bottom].map((v) => v.toFixed(1))}`;
});
check("on the edge: the three heads are near enough one size", Math.min(...FURS.map((f) => placeOf(f, false, false).k)) / Math.max(...FURS.map((f) => placeOf(f, false, false).k)) > 0.9, true);
every("on a tile: the whole head and what it wears on top show, the sweater runs off the bottom", FURS.flatMap((fur) => [false, true].map((small) => ({ fur, small }))), ({ fur, small }) => {
  const p = placeOf(fur, true, small);
  const head = PICTURE.head.map((v, i) => (i % 2 ? p.ty : p.tx) + v * p.k);
  const top = p.ty + HOPES[fur].all[1] * p.k;
  return head[0] > 0 && head[2] < 48 && head[3] < 44 && top >= -0.6 && p.ty + 100 * p.k > 48 ? null : `${fur}${small ? " small" : ""}: head ${head.map((v) => v.toFixed(1))}, top ${top.toFixed(1)}`;
});
every("the plate is clear of what each Hope wears", [...FURS], (fur) => (HOPES[fur].all[1] < PICTURE.head[1] && PICTURE.head[1] < PICTURE.plate[1] ? null : fur));

console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
