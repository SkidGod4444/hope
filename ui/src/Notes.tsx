import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import "./notes.css";
import "./mascot/mascot.css";
import { Mascot } from "./parts";
import { cloudStyle, colours, solidWash } from "../../electron/cloud-style.mjs";

/**
 * Hope's notes beside things on the screen (the core's note_show; electron/notes.mjs keeps a small
 * window for each and says where it goes): a few words on the cloud's paper, blue Hope's face to
 * say whose they are, a tail toward the thing the note is about, and a close button, the only part
 * that takes a click. No store: the page draws what the app sends.
 *
 * A note is as big as its words, so the app can't place it until it's been measured: a note with no
 * place yet is drawn hidden and its size reported; once it has a place it's drawn there, and "drawn"
 * is said (the window is shown only then). When the size of Hope's words changes, each note is a
 * new size: reported again, and the app places them again.
 */
type Side = "right" | "left" | "below" | "above" | "over";
type Note = { id: string; text: string; pinned: boolean; at: { x: number; y: number } | null; side: Side | null; tail: number | null };
type Sent = { notes: Note[]; style: Record<string, string | null> };
type Bridge = {
  onSet: (fn: (s: Sent) => void) => () => void;
  size: (id: string, width: number, height: number) => void;
  drawn: (id: string) => void;
  close: (id: string) => void;
  mouse: (id: string, on: boolean) => void;
};

const bridge = (window.hope as unknown as { notes?: Bridge }).notes;

// See-through from the first frame: the page sits over other apps.
if (location.hash === "#notes") document.documentElement.classList.add("notes");

function useDark() {
  const query = useMemo(() => window.matchMedia("(prefers-color-scheme: dark)"), []);
  const [dark, setDark] = useState(query.matches);
  useEffect(() => {
    const on = () => setDark(query.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, [query]);
  return dark;
}

export function Notes() {
  const [sent, setSent] = useState<Sent>({ notes: [], style: {} });
  // The words' font has loaded: a note measured before that would be measured in another font.
  const [fonts, setFonts] = useState(false);
  const dark = useDark();
  const els = useRef(new Map<string, HTMLDivElement>());
  const told = useRef(new Map<string, string>()); // the size last reported for each note
  const drawn = useRef(new Map<string, string>()); // the place last said drawn for each note

  useEffect(() => bridge?.onSet(setSent), []);
  useEffect(() => {
    let live = true;
    // Asking for the font makes the page fetch it, whether or not a note is drawn yet.
    Promise.all([document.fonts.load('500 13px "Geist"').catch(() => null), document.fonts.ready]).then(() => live && setFonts(true));
    return () => {
      live = false;
    };
  }, []);

  const style = cloudStyle(sent.style);
  // A named paper's colours; none for Hope's wash (notes.css takes them from wash.css, as the pill does).
  const c = colours(style.theme, dark);
  // The paper itself says whether the note is dark (a dark look under a light system is).
  const darkPaper = c ? parseInt(c.paper.slice(1, 3), 16) < 128 : dark;
  // "blue": Hope's wash drawn solid, on glass too (wash.css), as the cloud has it.
  const solid = solidWash(style.theme);
  useEffect(() => {
    if (solid) document.documentElement.dataset.wash = "solid";
    else delete document.documentElement.dataset.wash;
  }, [solid]);
  const vars = {
    ...(c ? { "--note-paper": c.paper, "--note-ink": c.ink, "--note-muted": c.muted } : {}),
    "--note-font": `${style.note.font}px`,
    "--note-line": `${style.note.line}px`,
    "--note-max": `${style.note.maxW}px`,
  } as React.CSSProperties;

  // Each note's size, said whenever it's new: first so it can be placed, later when the look changes.
  useLayoutEffect(() => {
    if (!fonts) return;
    for (const id of [...told.current.keys()]) if (!sent.notes.some((n) => n.id === id)) told.current.delete(id), drawn.current.delete(id);
    for (const n of sent.notes) {
      const el = els.current.get(n.id);
      if (!el) continue;
      const size = `${el.offsetWidth}x${el.offsetHeight}`;
      if (told.current.get(n.id) === size) continue;
      told.current.set(n.id, size);
      bridge?.size(n.id, el.offsetWidth, el.offsetHeight);
    }
  }, [sent, fonts, style.note.font, style.note.maxW]);
  // Drawn where it goes: the app shows its window only now.
  useEffect(() => {
    if (!fonts) return;
    for (const n of sent.notes) {
      if (!n.at) continue;
      const place = `${n.at.x},${n.at.y},${n.side},${n.tail}`;
      if (drawn.current.get(n.id) === place) continue;
      drawn.current.set(n.id, place);
      bridge?.drawn(n.id);
    }
  }, [sent, fonts]);

  return (
    <div className="dm-notes" style={vars}>
      {sent.notes.map((n) => (
        <div
          key={n.id}
          ref={(el) => void (el ? els.current.set(n.id, el) : els.current.delete(n.id))}
          role="note"
          className="dm-note"
          data-note={n.id}
          data-side={n.side ?? undefined}
          data-dark={darkPaper ? "" : undefined}
          data-placed={n.at ? "" : undefined}
          style={{ left: n.at?.x ?? 0, top: n.at?.y ?? 0, visibility: n.at && fonts ? undefined : "hidden", ...(n.tail === null ? {} : ({ "--tail": `${n.tail}px` } as React.CSSProperties)) }}
        >
          <span aria-hidden className="dm-note-face">
            <Mascot size={style.note.line} />
          </span>
          <p className="dm-note-text">{n.text}</p>
          <button
            type="button"
            title="Close this note"
            aria-label="Close this note"
            className="dm-note-close"
            onMouseEnter={() => bridge?.mouse(n.id, true)}
            onMouseLeave={() => bridge?.mouse(n.id, false)}
            onClick={() => bridge?.close(n.id)}
          >
            <X size={13} strokeWidth={2.25} />
          </button>
          {n.at && n.tail !== null && n.side !== "over" && <span aria-hidden className="dm-note-tail" />}
        </div>
      ))}
    </div>
  );
}
