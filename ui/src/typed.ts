import { useEffect, useRef, useState } from "react";
import { afterChange, type, wholeWords } from "./cloud";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Hope's words in the cloud beside the pointer, typed out (cloud.ts has the pace). `done`: the text
 * has all arrived. `fresh`: it's new (typed from its first letter); text that was already there when
 * the cloud opened shows whole. With "Reduce motion" nothing is typed: the words show as they come.
 * `typing`: there are letters still to come, so the cloud isn't finished saying it.
 */
export function useTyped(text: string, done: boolean, fresh: boolean): { text: string; typing: boolean } {
  const [shown, setShown] = useState(fresh && !reduced() ? 0 : text.length);
  const s = useRef({ shown, ms: 0, text, done, frame: 0, timer: 0, last: 0 });

  useEffect(() => {
    const st = s.current;
    st.shown = reduced() ? text.length : afterChange(st.text, text, st.shown);
    st.text = text;
    st.done = done;
    if (st.shown !== shown) setShown(st.shown);
    const more = () => st.shown < (st.done ? st.text.length : wholeWords(st.text));
    if (st.frame || !more()) return;
    st.last = performance.now();
    // A frame, or a timer when no frames come (a window nobody can see draws none): the cloud waits
    // for the typing to end before it fades or asks a held question, so it must always end.
    const wait = () => {
      st.frame = requestAnimationFrame(step);
      st.timer = window.setTimeout(step, 150);
    };
    const step = () => {
      cancelAnimationFrame(st.frame);
      window.clearTimeout(st.timer);
      st.frame = st.timer = 0;
      const now = performance.now();
      // Real time, so slow frames catch up instead of lagging.
      const at = type(st.text, st, Math.min(500, now - st.last), st.done);
      st.last = now;
      st.ms = at.ms;
      if (at.shown !== st.shown) {
        st.shown = at.shown;
        setShown(at.shown);
      }
      // Waiting for the rest of a word draws nothing: the next text starts the frames again.
      if (more()) wait();
    };
    wait();
  }, [text, done]);

  useEffect(
    () => () => {
      cancelAnimationFrame(s.current.frame);
      window.clearTimeout(s.current.timer);
      s.current.frame = s.current.timer = 0;
    },
    [],
  );

  const n = Math.min(shown, text.length);
  return { text: text.slice(0, n), typing: n < text.length };
}
