import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { tr } from "@/i18n";

const CANDIDATES = "h2, h3, h4, label, legend, p, span, button, th, dt";
const GIVE_UP_MS = 8000; // the page may still be loading its settings
const STILL_FRAMES = 8; // the page counts as settled when the setting has not moved for this many frames
const SETTLE_MS = 700;

const plain = (text: string | null) => (text ?? "").replace(/[*:]\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase();
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const scrollerOf = (element: HTMLElement): Element | null => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
};

/** Where the scroller has to be for the block to sit in the middle of what is visible. */
const middleOf = (block: HTMLElement, scroller: Element) => {
  const frameTop = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
  const box = block.getBoundingClientRect();
  const wanted = scroller.scrollTop + box.top - frameTop - Math.max(0, (scroller.clientHeight - box.height) / 2);
  return Math.max(0, Math.min(wanted, scroller.scrollHeight - scroller.clientHeight));
};

const GLOW_MS = 2400;
const ZOOM_PX = 5; // how far the frame breathes out on each side, whatever the size of the setting

/**
 * A thin frame around the setting that gently grows and shrinks twice, then goes. It is a layer of its own, so the setting itself never moves.
 */
const glow = (block: HTMLElement) => {
  const frame = document.createElement("span");
  frame.setAttribute("aria-hidden", "true");
  frame.dataset.findFrame = "";
  frame.style.cssText = "position:absolute;inset:-4px;border-radius:10px;pointer-events:none;z-index:1;opacity:0;"
    + "box-shadow:0 0 0 1.5px rgb(16 185 129 / 80%);";
  const wasStatic = window.getComputedStyle(block).position === "static";
  if (wasStatic) block.style.position = "relative";
  block.appendChild(frame);
  const out = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ? "none"
    : `scale(${1 + (2 * ZOOM_PX) / (frame.offsetWidth || 200)}, ${1 + (2 * ZOOM_PX) / (frame.offsetHeight || 60)})`;
  frame.animate?.(
    [
      { opacity: 0, transform: out, offset: 0 },
      { opacity: 1, transform: "none", offset: 0.18 },
      { opacity: 1, transform: out, offset: 0.4 },
      { opacity: 1, transform: "none", offset: 0.6 },
      { opacity: 1, transform: out, offset: 0.8 },
      { opacity: 0, transform: "none", offset: 1 },
    ],
    { duration: GLOW_MS, easing: "ease-in-out" },
  );
  window.setTimeout(() => {
    frame.remove();
    if (wasStatic) block.style.position = "";
  }, GLOW_MS);
};

/** Waits for the page to stop moving, glides to the block, then lights it. The person's own scrolling or click takes over at once. */
function glideTo(block: HTMLElement): () => void {
  const scroller = scrollerOf(block);
  if (!scroller || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    block.scrollIntoView?.({ block: "center" });
    glow(block);
    return () => {};
  }
  let frame = 0;
  const hands = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = () => {
    window.cancelAnimationFrame(frame);
    hands.forEach((name) => window.removeEventListener(name, stop));
  };
  hands.forEach((name) => window.addEventListener(name, stop, { passive: true }));

  const began = performance.now();
  let last = Number.NaN;
  let stillFor = 0;
  const glide = () => {
    const from = scroller.scrollTop;
    const distance = Math.abs(middleOf(block, scroller) - from);
    const duration = distance < 2 ? 0 : Math.min(1000, 450 + distance * 0.35); // further takes a little longer, never long
    const start = performance.now();
    const step = (now: number) => {
      const done = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      // the destination is read again on every frame: content above may still be arriving
      if (duration) scroller.scrollTo({ top: from + (middleOf(block, scroller) - from) * easeInOut(done), behavior: "instant" });
      if (done < 1) frame = window.requestAnimationFrame(step);
      else {
        stop();
        glow(block);
      }
    };
    step(start);
  };
  const settle = () => {
    const top = block.getBoundingClientRect().top + scroller.scrollTop;
    stillFor = Math.abs(top - last) < 1 ? stillFor + 1 : 0;
    last = top;
    if (stillFor >= STILL_FRAMES || performance.now() - began > SETTLE_MS) glide();
    else frame = window.requestAnimationFrame(settle);
  };
  frame = window.requestAnimationFrame(settle);
  return stop;
}

/**
 * Brings the setting named by ?find=... into view and lights it up, for a result of the global search. The setting is looked for by the words
 * on the screen, in either language, so no screen has to mark its fields. A setting that is not shown (switched off, no permission) is left alone.
 */
export function useFindOnPage() {
  const { search, key } = useLocation();
  useEffect(() => {
    const find = new URLSearchParams(search).get("find");
    if (!find) return;
    const wanted = new Set([plain(find), plain(tr(find))]);
    let observer: MutationObserver | null = null;
    let stopGliding = () => {};
    let found = false;
    const look = () => {
      if (found) return;
      const target = Array.from(document.querySelector("main")?.querySelectorAll<HTMLElement>(CANDIDATES) ?? []).find(
        (element) => wanted.has(plain(element.textContent)) && !element.closest('[hidden], [role="tablist"], nav') && (element.checkVisibility?.() ?? true),
      );
      if (!target) return;
      found = true;
      observer?.disconnect();
      // the label with its control, unless that would light up a whole section
      stopGliding = glideTo(target.parentElement && target.parentElement.offsetHeight < 160 ? target.parentElement : target);
    };
    const start = window.setTimeout(() => {
      observer = new MutationObserver(look);
      observer.observe(document.body, { childList: true, subtree: true });
      look();
    }, 250);
    const stop = window.setTimeout(() => observer?.disconnect(), GIVE_UP_MS);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(stop);
      observer?.disconnect();
      stopGliding();
    };
  }, [search, key]);
}
