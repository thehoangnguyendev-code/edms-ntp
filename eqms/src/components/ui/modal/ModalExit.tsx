import { useLayoutEffect, useRef, type ReactNode } from "react";

const DURATION = 200;

/**
 * Closing animation for an overlay (modal, drawer, sheet, lightbox) that its screen takes away at once, by not rendering it any more (`{open && <SomeModal …/>}`).
 * The AnimatePresence inside such a component goes away with it, so its exit never plays. Here the last picture of the overlay is kept for a moment, as a still copy
 * that cannot be touched or read by a screen reader, and faded out. An overlay that has already played its own exit is invisible by then and is left alone.
 *
 * Put `<ModalExitMarker />` as a child of the outermost element of the overlay. It is only a marker inside it: nothing is added around the overlay, so the order of
 * the overlays on the page (which one lies on top) stays as it is.
 */
export function ModalExitMarker() {
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const mark = marker.current;
    const overlay = mark?.parentElement;
    if (!overlay) return;
    return () => {
      if (typeof overlay.animate !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !visible(overlay)) return;
      const { copy, restore } = still(overlay);
      // asked again once React has finished: an effect that is only re-run (Strict Mode) still has its overlay on the page, and then there is nothing to play
      queueMicrotask(() => {
        if (overlay.isConnected) return;
        document.body.appendChild(copy);
        restore();
        play(copy);
      });
    };
  }, []);

  return <span ref={marker} hidden data-modal-exit-marker="" />;
}

/** Something of the overlay can still be seen (its own exit has not already faded it all away). */
function visible(overlay: HTMLElement) {
  const parts = Array.from(overlay.children).filter((part) => !part.hasAttribute("data-modal-exit-marker"));
  return getComputedStyle(overlay).opacity !== "0" && parts.some((part) => Number(getComputedStyle(part).opacity || 1) > 0.05);
}

/** A copy of what is on screen: typed values come with cloneNode; scroll positions and drawings are put back here; frames are left out (they would load again). */
function still(original: HTMLElement) {
  const copy = original.cloneNode(true) as HTMLElement;
  const before = [original, ...Array.from(original.querySelectorAll<HTMLElement>("*"))];
  const after = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>("*"))];
  const scrolled: [HTMLElement, number, number][] = [];
  before.forEach((element, i) => {
    const twin = after[i];
    if (element.scrollTop || element.scrollLeft) scrolled.push([twin, element.scrollTop, element.scrollLeft]);
    if (element instanceof HTMLCanvasElement && element.width && element.height) (twin as HTMLCanvasElement).getContext("2d")?.drawImage(element, 0, 0);
    // nothing in the copy may be found as the real thing: no ids, no form names (a radio would be taken from the page), no dialog role
    for (const name of ["id", "name", "data-testid", "data-drawer-overlay", "autofocus"]) twin.removeAttribute(name);
  });
  copy.querySelectorAll("[data-modal-exit-marker]").forEach((element) => element.remove());
  copy.querySelectorAll("iframe, video, audio, object, embed, script").forEach((element) => element.replaceWith(document.createElement("div")));
  copy.setAttribute("inert", "");
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute("data-modal-leaving", original.hasAttribute("data-drawer-overlay") ? "drawer" : "modal");
  copy.style.pointerEvents = "none";
  return { copy, restore: () => scrolled.forEach(([element, top, left]) => { element.scrollTop = top; element.scrollLeft = left; }) };
}

/** The backdrop fades; the panel also sinks a little (a drawer slides back where it came from). The copy is removed when the fading is over. */
function play(copy: HTMLElement) {
  const parts = copy.children.length > 1 ? (Array.from(copy.children) as HTMLElement[]) : [copy];
  const panel = parts.length > 1 ? (parts.find((part) => part.getAttribute("role") === "dialog" || part.querySelector("[role='dialog']")) ?? parts[parts.length - 1]) : null;
  const bottomSheet = window.innerWidth < 768;
  const away = copy.getAttribute("data-modal-leaving") === "drawer" ? (bottomSheet ? "translateY(100%)" : "translateX(calc(100% + 16px))") : "translateY(12px) scale(0.96)";
  const options: KeyframeAnimationOptions = { duration: DURATION, easing: "ease-in", fill: "forwards" };
  for (const part of parts) {
    part.removeAttribute("role");
    part.querySelectorAll("[role='dialog'], [role='alertdialog']").forEach((element) => element.removeAttribute("role"));
    part.animate(part === panel ? [{ transform: away, opacity: 0 }] : [{ opacity: 0 }], options);
  }
  window.setTimeout(() => copy.remove(), DURATION);
}
