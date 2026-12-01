import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { gsap, prefersReducedMotion } from "@/lib/gsap";

/** Shared VisibilityOptions motion; selection is read only, never changed here. */
export function useRadioCardFrame(
  group: RefObject<HTMLDivElement | null>, frame: RefObject<HTMLDivElement | null>, value: unknown, count: number,
) {
  /** The box the frame was last put on (null while it has not been placed). */
  const placed = useRef<{ x: number; y: number; width: number; height: number; borderRadius: string } | null>(null);

  /** Where the frame belongs: the box of the chosen card inside the group. */
  const boxOf = useCallback(() => {
    const root = group.current;
    const card = Array.from(root?.querySelectorAll<HTMLElement>('[data-radio-card][data-selected="true"]') ?? [])
      .find((element) => element.closest('[data-radio-card-group]') === root);
    if (!card || !root) return null;
    // Layout measures (offset*), not getBoundingClientRect: inside a dialog that is still scaling in, or any transformed parent, the rectangle on screen is scaled and shifted,
    // and the frame (which lives in the group's own coordinates) would be put on the wrong box. The group is the cards' offsetParent (it is "relative").
    return { x: card.offsetLeft, y: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight, borderRadius: getComputedStyle(card).borderRadius };
  }, []);

  /** Puts the frame on the chosen card: at once, or (when it was already on another card) by running there and a little past it. */
  const place = useCallback((travel: boolean) => {
    const el = frame.current;
    if (!el) return;
    const box = boxOf();
    gsap.killTweensOf(el);
    if (!box) {
      gsap.set(el, { autoAlpha: 0 });
      placed.current = null;
      return;
    }
    const before = placed.current;
    placed.current = box;
    if (!travel || !before || prefersReducedMotion()) {
      gsap.set(el, { ...box, autoAlpha: 1 });
      return;
    }
    // The frame only moves: its size is the size of the card, which it takes at once (the cards of a group are alike), so it never swells or shrinks on the way.
    // It runs a little past the card, in the direction it was travelling, and comes back to it: the distance past is small (3 to 6.6 px) and about the same for a short move and a long one.
    gsap.set(el, { width: box.width, height: box.height, borderRadius: box.borderRadius, autoAlpha: 1 });
    const fromX = Number(gsap.getProperty(el, "x"));
    const fromY = Number(gsap.getProperty(el, "y"));
    const dx = box.x - fromX;
    const dy = box.y - fromY;
    const distance = Math.hypot(dx, dy) || 1;
    const past = Math.min(6.6, Math.max(3, distance * 0.018));
    gsap.timeline()
      .to(el, { x: box.x + (dx / distance) * past, y: box.y + (dy / distance) * past, duration: 0.34, ease: "power3.out" })
      .to(el, { x: box.x, y: box.y, duration: 0.36, ease: "power2.inOut" });
  }, [boxOf]);

  // A new choice moves the frame; the first drawing puts it on the chosen card at once.
  useLayoutEffect(() => {
    place(true);
  }, [value, place]);

  // The cards can change size or place after they are drawn (the style of the columns arrives a moment later, the window or the sidebar changes size, a font arrives late): the frame follows at once,
  // without the swing, so it is never left on the box of an earlier layout. An observer also reports once when it starts, so only a real change is followed.
  useLayoutEffect(() => {
    const root = group.current;
    if (!root || typeof ResizeObserver === "undefined") return undefined;
    const follow = () => {
      const box = boxOf();
      const el = frame.current;
      if (!box || !el || !placed.current) return;
      // Compared with where the frame really is, not with where it was last put: the first drawing can happen before the page's styles have reached the cards (the cards are then
      // stacked and wide), and the frame must not stay on that early box.
      const sizeOff = Math.abs(box.width - el.offsetWidth) + Math.abs(box.height - el.offsetHeight) > 1;
      if (gsap.isTweening(el) && !sizeOff) return; // the swing only moves the frame; a wrong size is never part of it
      const placeOff = Math.abs(box.x - Number(gsap.getProperty(el, "x"))) + Math.abs(box.y - Number(gsap.getProperty(el, "y"))) > 1;
      if (sizeOff || placeOff) place(false);
    };
    // Styles that arrive a moment after the first drawing do not always resize anything the observer sees, so the first second is also checked frame by frame.
    let frames = 0;
    let raf = 0;
    const settle = () => {
      follow();
      if (++frames < 60) raf = requestAnimationFrame(settle);
    };
    raf = requestAnimationFrame(settle);
    const observer = new ResizeObserver(follow);
    observer.observe(root);
    root.querySelectorAll<HTMLElement>('[data-radio-card]').forEach((card) => {
      if (card.closest('[data-radio-card-group]') === root) observer.observe(card);
    });
    window.addEventListener("resize", follow);
    void document.fonts?.ready.then(follow);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", follow);
    };
  }, [boxOf, place, count]);

  useLayoutEffect(() => () => { if (frame.current) gsap.killTweensOf(frame.current); }, [frame]);
}
