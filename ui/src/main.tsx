import "./styles.css";
import "./wash.css";
import { chimes } from "./chime";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Bar } from "./Bar";
import { Setup } from "./Setup";
import { Caption, showCaption, showNext } from "./Caption";
import { Pointer } from "./Pointer";
import { Pill } from "./Pill";
import { Notes } from "./Notes";
import { Speaker } from "./speak";
import { boot, bootBar, bootCaption, bootPill, get, openThread, send, sendFromBar, set, startChat } from "./store";

const isBar = location.hash === "#bar";
const isSetup = location.hash.startsWith("#setup");
const isCaption = location.hash === "#caption";
// Hope's pill at the top of the screen: a pill in a see-through window, no glass behind it (on a
// Mac the pill itself is drawn as glass, as the cloud by the pointer is).
const isPill = location.hash === "#pill";
if (isPill) {
  document.documentElement.classList.add("pill", "floating");
  document.documentElement.dataset.material = "none";
}
// The bar and setup float over the desktop; the history window is a normal window.
document.documentElement.dataset.os = window.hope.platform;
if (isBar) document.documentElement.classList.add("bar", "floating");
if (isSetup) document.documentElement.classList.add("setup", "floating");
// The caption is a card in a see-through window: no glass behind it (on a Mac the card itself is
// drawn as glass: main says so with the look's `frost`).
if (isCaption) {
  document.documentElement.classList.add("caption", "floating");
  document.documentElement.dataset.material = "none";
}
window.hope.onLook((look) => {
  const html = document.documentElement;
  html.dataset.material = look.material;
  // On a Mac: "clear" (see-through glass) or "solid" (macOS's Reduce transparency); styles.css.
  if (look.frost && look.frost !== "none") html.dataset.frost = look.frost;
  else delete html.dataset.frost;
  if (look.standin) html.dataset.standin = look.standin === true ? "" : look.standin;
  set({ material: look.material });
});
// The highlight an agent points with when it teaches: drawn from what the app sends, no store.
const isPointer = location.hash === "#pointer";
// Hope's notes beside things on the screen: the same, a card each in a see-through window.
const isNotes = location.hash === "#notes";
if (isNotes) {
  document.documentElement.classList.add("floating");
  document.documentElement.dataset.material = "none";
}
createRoot(document.getElementById("root")!).render(isPointer ? <Pointer /> : isNotes ? <Notes /> : isPill ? <Pill /> : isBar ? <Bar /> : isSetup ? <Setup /> : isCaption ? <Caption /> : <App />);
if (!isSetup && !isPointer && !isNotes) (isPill ? bootPill() : isBar ? bootBar() : isCaption ? bootCaption() : boot()).catch(() => set({ coreDown: true }));
else if (isSetup) window.hope.onEvent((m) => m.event === "core.exit" && set({ coreDown: true }));

// for snapshot scripts
/** Once the cloud beside the pointer has typed out all it has (Caption.tsx marks what's being typed). */
async function typed() {
  const end = Date.now() + 10000;
  await new Promise((r) => setTimeout(r, 100));
  while (Date.now() < end && document.querySelector("[data-typing]")) await new Promise((r) => setTimeout(r, 50));
}
(window as any).__dm = { get, set, openThread, send, sendFromBar, startChat, caption: (s: any) => showCaption.current?.(s), next: (t: string | null) => showNext.current?.(t), speechVolume: (v: number) => (Speaker.volume = v), Speaker, typed, chimes: () => chimes.count };
