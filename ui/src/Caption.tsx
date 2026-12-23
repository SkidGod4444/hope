import { useEffect, useRef, useState } from "react";
import { AlertCircle, Maximize2, Volume2, VolumeX, X } from "lucide-react";
import { agentName, get, keysLabel, openThread, savePref, set, useStore, type Message } from "./store";
import { ApprovalCard, Mascot, MascotAvatar } from "./parts";
import { furOf } from "./jobs";
import { Reply, Typing, TypingLine } from "./reply";
import { stepLine } from "./steps";
import { cloudQuiet, LINGER_MS, readMs } from "./cloudQuiet";
import { useTyped } from "./typed";
import { chimeFor, speaksAloud } from "./cloud";
import { cloudStyle, colours, fitCard, solidWash } from "../../electron/cloud-style.mjs";
import { playChime } from "./chime";
import { useStickToBottom } from "./stick";
import { Speaker } from "./speak";
import { createApprovalVoice } from "./approvalVoice";
import { useDictation } from "./dictation";
import { Level } from "./ui";

/**
 * The text cloud beside the pointer: no chat, just what Hope is doing now and its answer, typed out
 * in a cloud of glass with Hope's face at the corner by the pointer (cloud.ts; the user, 2026-12-16: "a text
 * cloud floating on screen and hope can type on it what it wants to say instead of always
 * speaking"). It's silent unless reading aloud was turned on (the speaker button under the words).
 * The window is see-through, click-through and a fixed size; the card sits in the
 * corner nearest the pointer and grows away from it, so the window itself never moves while a reply
 * arrives. It carries everything a turn can need from you: listening, working (thinking dots, and
 * beside them one plain line for the step the agent is on, so a quiet voice doesn't look stopped:
 * 2026-11-18; never a card per step), the answer, an error, and approval cards (clickable: the card
 * takes the mouse while the pointer is on it).
 */
// n: main's number for this card (closing it says which card closed); none when a test opens it.
export type CaptionShow = { threadId: string | null; side: "below" | "above"; align: "left" | "right"; speak: boolean; n?: number };

const linux = window.hope.platform === "linux";

/** From the last thing you asked onward. */
function exchange(list: Message[]) {
  let i = list.length - 1;
  while (i >= 0 && list[i].role !== "user") i--;
  return list.slice(Math.max(0, i));
}

export function Caption() {
  const [show, setShow] = useState<CaptionShow | null>(null);
  const [hover, setHover] = useState(false);
  const [scrolled, setScrolled] = useState(false); // a long answer scrolled down: its top fades (styles.css)
  const [speaking, setSpeakingState] = useState(false);
  // Also as a ref: the reading effect hands a sentence over and the "done" check after it, in the
  // same render, must already see it.
  const speakingNow = useRef(false);
  const setSpeaking = (on: boolean) => {
    speakingNow.current = on;
    setSpeakingState(on);
  };
  // The answer is still being typed out: like `speaking`, the cloud isn't done until it's all there.
  const [writing, setWritingState] = useState(false);
  const writingNow = useRef(false);
  const setWriting = (on: boolean) => {
    writingNow.current = on;
    setWritingState(on);
  };
  const [fading, setFading] = useState(false);
  const [note, setNote] = useState<string | null>(null); // "Didn't catch that", a mic problem
  const typing = useDictation(setNote); // Right ⌥ let go: what you said is being typed (dictation.tsx)
  // What you said has been written down and is on its way to the agent: thinking, not an empty card.
  const [asked, setAsked] = useState(false);
  const [next, setNext] = useState<string | null>(null); // said while this answer was coming: asked after it
  const voice = useStore((s) => s.voice);
  const speakPref = useStore((s) => speaksAloud(s.prefs));
  const toastText = useStore((s) => s.toast);
  // Sarvam reads aloud unless Settings › Voice says this computer (with no key saved, the first try
  // fails at once and the system voice reads that answer).
  const engine = useStore((s) => s.prefs["voice.engine"]);
  useEffect(() => {
    Speaker.sarvam = engine !== "local";
  }, [engine]);
  // How big the words are and what they're written on, when you've asked Hope to change it
  // (cloud_style; electron/cloud-style.mjs says what each choice means). Nothing chosen: nothing set.
  const sizePref = useStore((s) => s.prefs["cloud.size"]);
  const themePref = useStore((s) => s.prefs["cloud.theme"]);
  const look = cloudStyle({ "cloud.size": sizePref, "cloud.theme": themePref });
  // On Apple's glass (macOS 26+) the window is the card itself, as the pill's is: the glass fills a
  // window. The card is laid out as ever, in a box the size of the wider window's, held by its
  // corner by the pointer; main is told how big it's drawn and cuts the window to it.
  const glass = useStore((s) => s.material) === "glass";
  const cardEl = useRef<HTMLDivElement>(null);
  useCloudLook(look.theme);
  const id = show?.threadId ?? null;
  const thread = useStore((s) => s.threads.find((t) => t.id === id));
  const list = useStore((s) => (id ? s.messages[id] : undefined)) ?? [];
  const busy = useStore((s) => (id ? !!s.busy[id] : false));
  const shown = exchange(list);
  const approval = shown.find((m) => m.role === "approval" && m.meta.status === "pending");
  const reply = [...shown].reverse().find((m) => m.role === "assistant");
  // The step since the agent's last words (running, or just done): the line beside the dots.
  let step: Message | undefined;
  for (let i = shown.length - 1; i >= 0 && shown[i].role !== "assistant"; i--)
    if (shown[i].role === "tool") {
      step = shown[i];
      break;
    }
  const listening = voice.state === "listening";
  const transcribing = voice.state === "transcribing";
  const speaker = useRef<Speaker | null>(null);
  // Speech-only Hope (approvalVoice.ts): a waiting card is asked out loud (after any reply being
  // read); the answer is said with the talk keys held (Bar.tsx).
  const cardVoice = useRef<ReturnType<typeof createApprovalVoice> | null>(null);
  if (!cardVoice.current)
    cardVoice.current = createApprovalVoice({
      speak: (text, done) => {
        let stopped = false;
        let wait = 0;
        let s: Speaker | null = null;
        const go = () => {
          if (stopped) return;
          if (speakingNow.current) {
            wait = window.setTimeout(go, 200);
            return;
          }
          s = new Speaker();
          let over = false;
          s.onChange = (on) => {
            if (!on && !over) {
              over = true;
              done();
            }
          };
          s.feed(text, true);
        };
        go();
        return () => {
          stopped = true;
          window.clearTimeout(wait);
          s?.stop();
        };
      },
    });
  const spokenFor = useRef<string | null>(null); // the last answer there when the card opened (not read again)
  const turnFor = useRef<string | null>(null); // the question whose turn is being read
  const scroller = useRef<HTMLDivElement>(null);
  const moving = useRef(false); // following the pointer: it can't be pointed at, so hovering is ignored
  // Counts the cards opened. A fade or close timer from a card before this one does nothing: it can
  // fire after a new card opened but before the page drew it, and would close the new card unheard.
  const opened = useRef(0);
  const cardN = useRef<number | undefined>(undefined); // main's number for the card open now

  useEffect(() => {
    const open = (s: CaptionShow) => {
      opened.current++;
      cardN.current = s.n;
      speaker.current?.stop();
      speaker.current = null;
      turnFor.current = null;
      setSpeaking(false);
      // The answer already there (to the last question) isn't read again; only what comes next.
      const before = s.threadId ? get().messages[s.threadId] ?? [] : [];
      spokenFor.current = [...before].reverse().find((m) => m.role === "assistant")?.id ?? null;
      setFading(false);
      setNote(null);
      if (!s.threadId) setAsked(false); // a new "Listening…"; the chat it was sent to keeps thinking
      setHover(false); // a card closed under the pointer never heard it leave
      setScrolled(false);
      setShow(s);
      if (s.threadId && s.speak) warmVoice();
      // A chat followed since its turn started is already here; another is fetched.
      if (s.threadId && get().messages[s.threadId]) set({ activeId: s.threadId });
      else if (s.threadId) openThread(s.threadId).catch(() => {});
    };
    showCaption.current = open;
    const offShow = window.hope.caption.onShow(open);
    const offHush = window.hope.caption.onHush(() => {
      speaker.current?.stop();
      setSpeaking(false);
    });
    const held = (t: string | null) => {
      setNext(typeof t === "string" && t ? t : null);
      if (t) setAsked(false); // the question waits; the answer still coming stays in view
    };
    const offNext = window.hope.caption.onNext(held);
    showNext.current = held;
    const offPlace = window.hope.caption.onPlace((p) => setShow((s) => (s ? { ...s, side: p.side, align: p.align } : s)));
    const offMoving = window.hope.caption.onMoving((on) => {
      moving.current = on;
      if (on) setHover(false);
    });
    const offEvent = window.hope.onEvent((m) => {
      if (m.event === "voice.transcript" && !String(m.text ?? "").trim()) setNote(heardNothing(m.note));
      else if (m.event === "voice.transcript") {
        // The bar holds what you said while its chat is still working (asked after it): no dots then.
        const s = get();
        const chat = s.prefs["bar.thread"];
        if (!(chat && (s.busy[chat] || (s.waiting[chat] ?? 0) > 0))) setAsked(true);
      }
      if (m.event === "voice.state" && m.state === "transcribing") warmVoice();
      if (m.event === "voice.state" && m.state === "listening") setAsked(false);
      if (m.event === "voice.state" && m.state === "error" && m.message) setNote(m.message);
      if (m.event === "core.exit") setNext(null);
    });
    return () => {
      offShow();
      offHush();
      offNext();
      offPlace();
      offMoving();
      offEvent();
    };
  }, []);

  // With reading aloud turned on, reads the turn aloud as it arrives (only answers to what you
  // asked from the bar), all of it in order with one voice: a first line like "Sure, checking the weather now" the moment it's
  // written, while the work goes on, then the answer after it (never cutting the first line off).
  // What was already there when the card opened isn't read again.
  const replyIsLast = !!reply && shown[shown.length - 1]?.id === reply.id;
  const question = shown[0]?.role === "user" ? shown[0].id : null;
  let said = shown.filter((m) => m.role === "assistant" && m.meta.status !== "error");
  const seen = said.findIndex((m) => m.id === spokenFor.current);
  if (seen >= 0) said = said.slice(seen + 1);
  let turnText = "";
  const starts: number[] = [];
  for (const m of said) {
    starts.push(turnText.length);
    turnText += m.text;
    // The one still arriving is the last so far. A line a step follows has ended, though the core
    // only marks it done when the next words come: read it now, while the step runs.
    if (m.meta.status === "streaming" && shown[shown.length - 1]?.id === m.id) break;
    turnText += "\n\n"; // a finished part ends its last sentence
  }
  const turnOver = !busy && !said.some((m) => m.meta.status === "streaming");
  useEffect(() => {
    if (!show?.speak || !speakPref || !question || !turnText.trim()) return;
    if (turnFor.current !== question) {
      speaker.current?.stop();
      speaker.current = new Speaker();
      speaker.current.onChange = setSpeaking;
      turnFor.current = question;
    }
    speaker.current?.feed(turnText, turnOver, starts);
  }, [show, speakPref, question, turnText, turnOver]);

  // A question waits for this answer: once it has ended and nothing more of it is being typed or
  // read, the bar asks it (held.ts). Once per question.
  const doneFor = useRef<string | null>(null);
  useEffect(() => {
    if (!next) {
      doneFor.current = null;
      return;
    }
    if (!id || busy || speakingNow.current || writingNow.current || reply?.meta.status === "streaming" || doneFor.current === next) return;
    doneFor.current = next;
    window.hope.caption.nextDone();
  }, [next, id, busy, speaking, writing, reply?.meta.status]);

  // Thinking until the agent's turn starts (then `busy` says so); a send that never happened lets go.
  useEffect(() => {
    if (busy) setAsked(false);
  }, [busy]);
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => setAsked(false), 15000);
    return () => window.clearTimeout(t);
  }, [asked]);

  // The card waiting for an OK, asked out loud while the card is on screen and reading aloud is on
  // (the cloud asks it in words either way: Ask, below).
  const cardId = show && speakPref && approval ? String(approval.meta.approvalId ?? "") : "";
  const cardFor = useRef("");
  useEffect(() => {
    if (cardFor.current && cardFor.current !== cardId) cardVoice.current?.closed(cardFor.current);
    cardFor.current = cardId;
    if (!cardId || !id || !approval) return;
    const m = approval.meta;
    cardVoice.current?.card({ approvalId: cardId, threadId: id, action: String(m.action ?? ""), label: String(m.label ?? ""), target: String(m.target ?? "") });
  }, [cardId, id]);

  // Silent, a card that starts waiting still makes a short sound (cloud.ts chimeFor), once per card:
  // the same card shown again after the cloud hid doesn't chime twice.
  const shownCard = show && approval ? String(approval.meta.approvalId ?? "") : "";
  const chimedFor = useRef("");
  useEffect(() => {
    if (chimeFor(chimedFor.current, shownCard, speakPref)) playChime();
    if (shownCard) chimedFor.current = shownCard;
  }, [shownCard]);

  // Turned off on the card: quiet at once.
  useEffect(() => {
    if (!speakPref) speaker.current?.stop();
  }, [speakPref]);

  // It follows the pointer until there's nothing left to do or say (main also stops it for a card).
  const settled = !(busy || asked || !!next || !!approval || listening || transcribing || typing || speaking || writing);
  useEffect(() => {
    if (show) window.hope.caption.settled(settled);
  }, [show, settled]);

  // Hidden while Hope only works: shown when it has words, a card waits or you're talking
  // (cloudQuiet.ts). Words stay up a short moment once they're all out, then it hides.
  const [wordsDone, setWordsDone] = useState<{ key: string; at: number } | null>(null);
  const [, tick] = useState(0);
  const wordsKey = reply?.text ? `${reply.id}:${reply.text.length}` : null;
  const streaming = reply?.meta.status === "streaming";
  useEffect(() => {
    if (!wordsKey || writing || streaming) return setWordsDone(null);
    setWordsDone((w) => (w?.key === wordsKey ? w : { key: wordsKey, at: Date.now() }));
    const t = window.setTimeout(() => tick((n) => n + 1), LINGER_MS + 50);
    return () => window.clearTimeout(t);
  }, [wordsKey, writing, streaming]);
  const quiet = cloudQuiet({
    busy, asked, approval: !!approval, listening, transcribing, typing, note: !!note, next: !!next, hover, speaking, writing,
    replyText: !!reply?.text, sinceWordsMs: wordsDone ? Date.now() - wordsDone.at : null,
  });
  useEffect(() => {
    if (show) window.hope.caption.quiet(quiet);
  }, [show, quiet]);

  // Fades once there is nothing left to do, type or hear, after time to read what it says.
  const active = busy || asked || !!next || !!approval || listening || transcribing || typing || speaking || writing || hover;
  const empty = !id && !note && !listening && !transcribing && !typing && !asked; // a hold that ended without anything to say
  useEffect(() => {
    if (!show) return;
    setFading(false);
    if (active) return;
    const read = empty ? 0 : readMs(reply?.text.length ?? note?.length ?? 0);
    const card = opened.current;
    const t = window.setTimeout(() => opened.current === card && setFading(true), read);
    return () => window.clearTimeout(t);
  }, [show, active, empty, reply?.text.length]);
  useEffect(() => {
    if (!fading) return;
    const card = opened.current;
    const t = window.setTimeout(() => {
      if (opened.current !== card) return; // a newer card opened while this one faded
      speaker.current?.stop();
      setHover(false);
      setShow(null);
      window.hope.caption.hide(cardN.current);
      // (On glass it goes at once: the glass is the window's, and a fading page would leave it bare.)
    }, glass ? 0 : 320);
    return () => window.clearTimeout(t);
  }, [fading]);

  // The card as drawn, said whenever it changes and for each card shown (main: caption:size).
  useEffect(() => {
    const el = cardEl.current;
    if (!el) return;
    const say = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) window.hope.caption.size(r.width, r.height);
    };
    say();
    const seen = new ResizeObserver(say);
    seen.observe(el);
    return () => seen.disconnect();
  }, [show, glass, look.scale]);

  // The card takes the mouse only while the pointer is on it (Linux can't tell: while a card waits for you).
  const interactive = hover || (linux && !!approval);
  useEffect(() => window.hope.caption.mouse(interactive), [interactive]);

  useStickToBottom(scroller, [reply?.id, id]);

  if (!show) return null;
  const close = () => {
    speaker.current?.stop();
    setHover(false);
    setShow(null);
    window.hope.caption.hide(cardN.current);
  };
  // Short states (listening, working, a step) hug their words; an answer or a card takes the full
  // width at once, so its lines don't reflow as it grows.
  const wide = !!approval || !!note || !!(reply && reply.text);
  // On glass: the card at its largest on this screen (as main's wider window has it: cloud-style.mjs).
  const most = fitCard(look.card, { x: 0, y: 0, width: window.screen.availWidth, height: window.screen.availHeight });
  // Hope's face at the cloud's corner: asking, at work, stuck, or at rest.
  const face = approval ? "needs-you" : busy || asked ? "working" : reply?.meta.status === "error" ? "failed" : "idle";

  return (
    <div
      className={`flex ${glass ? "fixed" : "relative h-full p-4"} ${show.side === "above" ? "items-end" : "items-start"} ${show.align === "right" ? "justify-end" : "justify-start"}`}
      style={glass ? { width: most.w, height: most.h, [show.side === "above" ? "bottom" : "top"]: 0, [show.align === "right" ? "right" : "left"]: 0 } : undefined}
    >
      {/* Whose words these are: Hope's face on the cloud's corner by the pointer, which is squarer
          than the other three, so the cloud reads as said from there (styles.css). Its face shows
          what Hope is doing. It replaced two beads of glass that read as specks. Outside the card,
          which clips what's in it; never takes the mouse. */}
      <span aria-hidden data-side={show.side} data-align={show.align} className={`dm-cloud-face ${fading ? "opacity-0" : "opacity-100"}`}>
        {thread ? <MascotAvatar id={thread.id} fur={furOf(thread)} main={thread.main} state={face} size={24} /> : <Mascot size={24} />}
      </span>
      <div
        ref={cardEl}
        data-side={show.side}
        data-align={show.align}
        className={`dm-caption group relative flex max-h-full flex-col overflow-hidden ${wide ? "w-[360px]" : "w-fit max-w-[360px]"} ${fading ? "opacity-0" : "opacity-100"}`}
        // Bigger words: the whole card is enlarged (its words, its buttons, the room round them), and
        // main makes the window bigger by as much. Its height is the window's, less the shadow's room.
        style={look.scale === 1 ? undefined : { zoom: look.scale, maxHeight: glass ? most.h / look.scale : `calc((100vh - 32px) / ${look.scale})` }}
        onMouseEnter={() => !moving.current && setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        <div
          ref={scroller}
          data-scrolled={scrolled || undefined}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 1)}
          className="dm-caption-scroll flex min-h-0 flex-col gap-3 overflow-y-auto px-4 py-3"
        >
          {listening ? (
            <div className="flex h-[22.5px] items-center gap-2.5 text-[15px]">
              <Level level={voice.level} />
              <span className="text-muted">Listening…</span>
            </div>
          ) : transcribing ? (
            // Let go: straight to the thinking dots (no note while what you said is written down).
            <div className="text-[15px] leading-[1.5]">
              <TypingLine />
            </div>
          ) : !id ? (
            typing ? (
              <div className="flex h-[22.5px] items-center text-[15px]">
                <span className="text-muted">Typing…</span>
              </div>
            ) : note ? (
              <p className="text-[14px] leading-[1.45] text-muted">{note}</p>
            ) : (
              asked && (
                <div className="text-[15px] leading-[1.5]">
                  <TypingLine />
                </div>
              )
            )
          ) : (
            <>
              {reply && !asked && (reply.text || reply.meta.status === "streaming") ? (
                <Answer key={reply.id} m={reply} last={replyIsLast && busy} fresh={reply.id !== spokenFor.current} onTyping={setWriting} />
              ) : (busy || asked) && !approval ? (
                <Working step={busy ? step : undefined} />
              ) : null}
              {/* A line like "On it." with work after it: the dots again, and the step beside them. */}
              {reply && !asked && reply.text && busy && !approval && !replyIsLast && <Working step={step} />}
              {approval && <ApprovalCard key={approval.id} m={approval} agent={thread?.agent ?? "claude"} bar />}
              {/* What a button here answered with ("Take a second to read the card first."). */}
              {toastText && !approval && (
                <p role="status" className="text-[12.5px] leading-[1.45] font-medium text-ink">
                  {toastText}
                </p>
              )}
              {next && (
                <p className="flex min-w-0 items-baseline gap-1.5 text-[12.5px] leading-[1.45] text-muted">
                  {/* Talking never answers a card: the question waits until you click it. */}
                  <span className="shrink-0 font-medium">{approval ? "Next, once you answer this:" : "Next:"}</span>
                  <span className="min-w-0 truncate">{next}</span>
                </p>
              )}
            </>
          )}
        </div>
        {/* The card's buttons live in this row, under the words, so they never cover the answer
            (they sat over its first line). It shows on hover, and while an answer is read aloud.
            While a card waits it is always there, so nothing under the pointer moves when the
            pointer arrives or a refused click says why (both moved Allow once, 2026-12-16): it
            says how to answer by voice, or what the click answered. */}
        {(speaking || (approval && !listening && !transcribing) || (hover && !listening && !transcribing)) && (
          <div data-caption-row className="dm-caption-row flex h-9 shrink-0 items-center gap-1.5 pr-2 pl-4 text-[12px] text-muted">
            {approval && (toastText || !hover) && !speaking ? (
              <span role="status" className={`min-w-0 flex-1 truncate ${toastText ? "font-medium text-ink" : ""}`} title={toastText || undefined}>
                {toastText || <VoiceAnswerHint />}
              </span>
            ) : speaking ? (
              <button title="Stop reading this answer" aria-label="Stop reading this answer" onClick={() => (speaker.current?.stop(), setSpeaking(false))} className="dm-caption-chip">
                <Volume2 size={13} className="shrink-0 text-brand" /> Speaking · stop
              </button>
            ) : thread ? (
              <button
                title={speakPref ? "Stop reading answers aloud" : "Read answers aloud"}
                aria-label="Read answers aloud"
                aria-pressed={speakPref}
                onClick={() => savePref("voice.speak", speakPref ? "0" : "1")}
                className="dm-caption-chip"
              >
                {speakPref ? <Volume2 size={13} className="shrink-0" /> : <VolumeX size={13} className="shrink-0" />}
                {speakPref ? "Read aloud" : "Silent"}
              </button>
            ) : null}
            <span className="ml-auto min-w-0 truncate pr-1">{thread ? agentName(thread.agent) : ""}</span>
            {id && (
              <button title="Open in Agents" aria-label="Open in Agents" onClick={() => window.hope.openMain(`thread:${id}`)} className="grid size-6 shrink-0 place-items-center rounded-full text-muted hover:bg-bubble hover:text-ink">
                <Maximize2 size={12.5} />
              </button>
            )}
            <button title="Close" aria-label="Close" onClick={close} className="grid size-6 shrink-0 place-items-center rounded-full text-muted hover:bg-bubble hover:text-ink">
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** A named look (light, dark, blue, warm) is worn by the whole page: the cloud's paper, its words and
 * everything drawn from them (its buttons, a card's box, code). "auto" sets nothing: the cloud in
 * Hope's wash, as the pill is (wash.css), on glass on a Mac. A named paper is solid, so the look's contrast holds over any app. */
function useCloudLook(theme: ReturnType<typeof cloudStyle>["theme"]) {
  useEffect(() => {
    const root = document.documentElement;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const VARS = ["--dm-ink", "--dm-strong", "--dm-paper", "--dm-glass", "--dm-fill-overlay", "--dm-muted", "--dm-line", "--dm-bubble", "--dm-surface", "--dm-side", "--dm-ask-card", "--dm-ask-line"];
    const clear = () => {
      for (const v of VARS) root.style.removeProperty(v);
      root.style.removeProperty("color-scheme");
      delete root.dataset.cloud;
      delete root.dataset.wash;
    };
    // Hope's wash (wash.css; styles.css gives the cloud its colours from it): "blue" is it drawn solid.
    if (!colours(theme, false)) {
      clear();
      if (solidWash(theme)) root.dataset.wash = "solid";
      return clear;
    }
    const apply = () => {
      const c = colours(theme, query.matches)!;
      const mix = (pct: number) => `color-mix(in srgb, ${c.ink} ${pct}%, transparent)`;
      const set: Record<string, string> = {
        "--dm-ink": c.ink, "--dm-strong": c.ink, "--dm-paper": c.paper, "--dm-glass": c.paper, "--dm-fill-overlay": c.paper, "--dm-muted": c.muted,
        "--dm-line": mix(14), "--dm-bubble": mix(9), "--dm-surface": mix(6), "--dm-side": mix(6), "--dm-ask-card": mix(7), "--dm-ask-line": mix(36),
      };
      for (const v of VARS) root.style.setProperty(v, set[v]);
      // Whether the paper is dark, whatever the system's theme: code is coloured for it (styles.css).
      const dark = parseInt(c.paper.slice(1, 3), 16) < 128;
      root.style.setProperty("color-scheme", dark ? "dark" : "light");
      root.dataset.cloud = dark ? "dark" : "light";
    };
    apply();
    query.addEventListener("change", apply);
    return () => {
      query.removeEventListener("change", apply);
      clear();
    };
  }, [theme]);
}

/** Under a waiting card: how to answer it without a click (core/src/yes_no.rs). The keys are drawn
 * as a key, so they stand out of the sentence; it reads the same. */
function VoiceAnswerHint() {
  if (window.hope.platform !== "darwin") return <>Or hold the mic button and say yes or no.</>;
  return (
    <>
      Or hold <kbd className="dm-key">{keysLabel(get().prefs)}</kbd> and say yes or no.
    </>
  );
}

/** What to say when a hold heard nothing. Off the Mac the bar talks only through its mic button
 * (there are no keys to hold), so the core's "Hold the keys…" is said as the button. */
function heardNothing(note?: string) {
  const mac = window.hope.platform === "darwin";
  if (!mac && (!note || note === "Hold the keys while you talk.")) return note ? "Hold the mic button while you talk." : "Didn't catch that. Hold the mic button and try again.";
  return note || `Didn't catch that. Hold ${keysLabel(get().prefs)} and try again.`;
}

/** The reply, typed out as it arrives (the same safe renderer as the chats window), or its error.
 * `last`: nothing has come after it and the turn still runs, so more of it may come. `fresh`: it
 * wasn't there when the cloud opened. */
function Answer({ m, last, fresh, onTyping }: { m: Message; last: boolean; fresh: boolean; onTyping: (on: boolean) => void }) {
  const streaming = m.meta.status === "streaming";
  const error = m.meta.status === "error";
  // A line a step follows has ended, though the core only marks it done when the next words come:
  // its last word is typed now. So is a stopped turn's, which may never be marked done.
  const { text, typing } = useTyped(m.text, !streaming || !last, fresh);
  const live = typing || (streaming && last); // more of it to come: the dot leads the words
  useEffect(() => onTyping(typing && !error), [typing, error]);
  useEffect(() => () => onTyping(false), []);
  if (error)
    return (
      <div className="flex gap-2 text-[14px] leading-[1.45] text-ink">
        <AlertCircle size={16} className="mt-0.5 shrink-0" />
        <span className="min-w-0 break-words">{m.text || "Something went wrong."}</span>
      </div>
    );
  return (
    <div data-typing={typing || undefined} className="md text-[15px] leading-[1.5] select-text">
      {text ? <Reply text={text} streaming={live} caret /> : <TypingLine />}
    </div>
  );
}

/** The working dots, with the step the agent is on beside them when there is one. */
function Working({ step }: { step?: Message }) {
  const line = stepLine(step, window.hope.platform);
  return (
    <div className="flex h-[1.5em] min-w-0 items-center gap-2 text-[15px] leading-[1.5]">
      <Typing />
      {line && (
        <span data-step className="min-w-0 truncate text-[13.5px] text-muted">
          {line}
        </span>
      )}
    </div>
  );
}

/** For snapshot scripts (window.__dm.caption): show a chat as if it had just been asked from the bar. */
export const showCaption: { current: ((s: CaptionShow) => void) | null } = { current: null };
/** For snapshot scripts (window.__dm.next): what the bar holds to ask next. */
export const showNext: { current: ((t: string | null) => void) | null } = { current: null };

// One line per spoken answer in the app's log (numbers only): whether the voice really started.
/** The voice that will read the answer opens while you're still being written down (or as the card
 * opens for a typed question), so its first sentence doesn't wait for a connection. Once per question. */
function warmVoice() {
  if (Speaker.sarvam && speaksAloud(get().prefs)) Speaker.prewarm();
}

Speaker.onStats = (s) =>
  window.hope.note?.(
    `speech: ${s.queued} queued, ${s.started} started, ${s.ended} ended, ${s.timedOut} timed out, errors ${s.errors.join(" ") || "none"}, ${s.voices} voices; sarvam read ${s.sarvam}, ${s.fallbacks} to the system voice; streamed ${s.streamed}, first sound ${s.firstSoundMs < 0 ? "-" : `${s.firstSoundMs} ms`}, ran dry ${s.dry}`,
  );
