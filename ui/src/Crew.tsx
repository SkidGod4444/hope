import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import "./crew.css";
import { crewOf, type Member } from "./crew-list";
import { JOBS } from "./jobs";
import { drawHope } from "./mascot/art";
import { lookOf } from "./mascot/mascot";
import { liveFace, type LiveFace } from "./mascot/live";
import { savedLook } from "./mascot/saved";
import "./mascot/mascot.css";
import { STATE_TEXT, useStore, type AgentState } from "./store";

/**
 * The crew: Hope and his two helpers as little characters on the screen's edge (electron/crew.mjs
 * makes the window and keeps it out of pictures of the screen). Hope, the main agent, is always there;
 * the Work helper and the Your day helper (jobs.ts) each while any chat of theirs works, waits for
 * you, or has news, with how many. A character shows only names (on hover: its own, and each of its
 * chats') and what they're doing, never their answers (a name starts as the user's first words to it).
 * Clicking one opens its chat in Agents, or Agents itself when it has several.
 */
type Edge = "left" | "right";
type Bridge = {
  /** The pointer is on a character: the window takes clicks (else they go to what's under it). */
  mouse: (on: boolean) => void;
  /** How many characters, a "+N" or not (never, now), a name shown, and the first resting (the main
   * agent, idle, drawn small): the window's size, and where a character is (electron/crew-place.mjs). */
  size: (n: number, more: boolean, wide: boolean, rest: boolean) => void;
  /** Opens an agent in Agents (null: the list). */
  open: (id: string | null) => void;
  onEdge: (fn: (edge: Edge) => void) => () => void;
};
const bridge = (window.hope as unknown as { crew?: Bridge }).crew;

/** The main agent with nothing going on: small and faded at the edge, full size when pointed at. */
const resting = (m?: Member) => !!m?.main && m.state === "idle";

const SAID: Record<AgentState, string> = { ...STATE_TEXT, idle: "Ready" };
/** Chats named beside a helper at most (the window is only as tall as its characters). */
const NAMED = 3;
// crew.css and electron/crew-place.mjs: the room around the column, a character, the gap between two
const PAD = 8, SIZE = 48, GAP = 8;

/** What a screen reader hears for a character. */
function spoken(m: Member) {
  if (m.main) return `${m.title} (main agent): ${SAID[m.state]}`;
  const n = m.chats.length;
  return `${m.title}: ${n} ${n === 1 ? "chat" : "chats"}. ${m.chats.map((c) => `${c.title}: ${SAID[c.state]}`).join(". ")}`;
}

export function Crew() {
  const ready = useStore((s) => s.ready);
  const threads = useStore((s) => s.threads);
  const busy = useStore((s) => s.busy);
  const waiting = useStore((s) => s.waiting);
  const [edge, setEdge] = useState<Edge>("right");
  const [hover, setHover] = useState<string | null>(null);
  const { shown } = useMemo(() => crewOf(threads, busy, waiting), [threads, busy, waiting]);
  const named = shown.find((m) => m.key === hover) ?? null;

  useEffect(() => bridge?.onEdge(setEdge), []);
  const rest = resting(shown[0]); // (said again when the main agent goes idle or gets going)
  useEffect(() => {
    if (ready) bridge?.size(shown.length, false, !!named, rest);
  }, [ready, shown.length, !!named, rest]);
  // The one named left (its chats went idle): the window narrows again.
  useEffect(() => {
    if (hover && !named) leave();
  }, [hover, named]);
  useEffect(() => () => window.clearTimeout(going.current), []);

  // The name goes a moment after the pointer: the window widening under a still pointer can send a
  // leave and an enter at once, and narrowing at once would flicker between the two.
  const going = useRef(0);
  function enter(key: string) {
    window.clearTimeout(going.current);
    setHover(key);
    bridge?.mouse(true);
  }
  function leave() {
    bridge?.mouse(false);
    window.clearTimeout(going.current);
    going.current = window.setTimeout(() => setHover(null), 150);
  }

  return (
    <div className="dm-crew" data-edge={edge} role="list" aria-label="Hope and your chats">
      <div className="dm-crew-col">
        {shown.map((m, i) => (
          <div key={m.key} className="dm-crew-slot" role="listitem" data-rest={resting(m) || undefined} data-who={m.key}>
            <button
              className="dm-crew-mate"
              data-state={m.state}
              aria-label={spoken(m)}
              onPointerEnter={() => enter(m.key)}
              onPointerLeave={leave}
              onClick={() => bridge?.open(m.chats.length === 1 ? m.chats[0].id : null)}
            >
              <Mate m={m} edge={edge} glanceAt={glanceAt(shown, hover, i)} />
              {m.state === "needs-you" && <span className="dm-crew-ring" />}
            </button>
            {(m.state === "needs-you" || m.state === "done" || m.state === "failed") && (
              <span className="dm-crew-badge" data-state={m.state} aria-hidden>
                {m.state === "done" ? "✓" : "!"}
              </span>
            )}
            {!m.main && (
              <span className="dm-crew-count" aria-hidden>
                {m.chats.length > 9 ? "9+" : m.chats.length}
              </span>
            )}
          </div>
        ))}
      </div>
      {named && <Named m={named} at={shown.indexOf(named)} of={shown.length} />}
    </div>
  );
}

/** Beside the character under the pointer (inward from the edge): Hope's name and what he's doing; a
 * helper's label, then each of its chats by name with what it's doing (the most pressing first, a few
 * at most). Kept inside the window, which is only as tall as the characters. */
function Named({ m, at, of }: { m: Member; at: number; of: number }) {
  const tall = 2 * PAD + of * SIZE + (of - 1) * GAP; // the window (electron/crew-place.mjs)
  // The rows there's room for: a few, fewer when a helper stands alone (no main agent yet). More chats
  // than rows: the last row counts the rest, or with one row the most pressing chat stands for all.
  const room = Math.max(1, Math.min(NAMED + 1, Math.floor((tall - 4 - 32) / 17)));
  const names = m.main ? 0 : m.chats.length <= room ? m.chats.length : Math.max(1, room - 1);
  const rest = m.main || room === 1 ? 0 : m.chats.length - names;
  const height = m.main ? 46 : 32 + (names + (rest ? 1 : 0)) * 17;
  const middle = PAD + at * (SIZE + GAP) + SIZE / 2;
  const top = Math.max(2, Math.min(middle - height / 2, tall - height - 2));
  if (m.main)
    return (
      <div className="dm-crew-name" style={{ top }}>
        <b>
          {m.title}
          <i>Main</i>
        </b>
        <span>{SAID[m.state]}</span>
      </div>
    );
  return (
    <div className="dm-crew-name" data-list style={{ top }}>
      <b>
        {m.title}
        <i>{m.chats.length}</i>
      </b>
      {m.chats.slice(0, names).map((c) => (
        <span key={c.id} className="dm-crew-chat" data-state={c.state}>
          <em>{c.title}</em>
          {SAID[c.state]}
        </span>
      ))}
      {rest > 0 && <span className="dm-crew-chat">and {rest} more</span>}
    </div>
  );
}

/** Where a character glances while the pointer is on a crewmate: up (-1) or down (1) at it. */
function glanceAt(shown: Member[], hover: string | null, i: number): number | null {
  const h = shown.findIndex((m) => m.key === hover);
  return h < 0 || h === i ? null : h < i ? -1 : 1;
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const SHUT = [{ transform: "scaleY(1)" }, { transform: "scaleY(0.08)" }];

/** One character: Hope himself in blue (the main agent), or a helper as its own Hope (jobs.ts), with a
 * live face (live.ts): glancing about as its state suggests, blinking, looking at the pointer or at
 * the crewmate under it. A new state blinks through: the old face shuts its eyes, the new one opens
 * them. A helper is no chat, so its look (its blink and resting glance) is grown from its name, not kept. */
function Mate({ m, edge, glanceAt }: { m: Member; edge: Edge; glanceAt: number | null }) {
  const look = useMemo(() => (m.main ? savedLook(m.chats[0].id) : lookOf(`hope-${m.key}`)), [m.main, m.key, m.main && m.chats[0].id]);
  const fur = m.main ? "blue" : JOBS[m.key as keyof typeof JOBS].fur;
  const [state, setState] = useState(m.state);
  const art = useRef<HTMLSpanElement>(null);
  const face = useRef<LiveFace | null>(null);
  const svg = useMemo(() => drawHope(look, state, { size: 48, main: m.main, fur }), [look, state, m.main, fur]);

  useEffect(() => {
    if (m.state === state) return;
    const eyes = art.current?.querySelector<SVGGElement>(".hm-eyes");
    if (!eyes || reduced()) return setState(m.state);
    const shut = eyes.animate(SHUT, { duration: 90, easing: "ease-in", fill: "forwards" });
    shut.onfinish = () => setState(m.state);
    return () => shut.cancel();
  }, [m.state, state]);

  useLayoutEffect(() => {
    const el = art.current?.querySelector<SVGSVGElement>("svg");
    if (!el) return;
    face.current = liveFace(el, state, edge, m.key);
    if (!reduced()) el.querySelector<SVGGElement>(".hm-eyes")?.animate([...SHUT].reverse(), { duration: 140, easing: "ease-out" });
    return () => face.current?.stop();
  }, [svg, edge]);

  useEffect(() => face.current?.look(glanceAt == null ? null : { x: 0, y: glanceAt * 0.9 }), [glanceAt, svg]);

  function follow(e: PointerEvent<HTMLSpanElement>) {
    const b = e.currentTarget.getBoundingClientRect();
    face.current?.look({ x: (e.clientX - b.left) / (b.width / 2) - 1, y: (e.clientY - b.top) / (b.height / 2) - 1 });
  }
  return (
    <span
      ref={art}
      className="dm-crew-art"
      aria-hidden
      onPointerMove={follow}
      onPointerLeave={() => face.current?.look(null)}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
