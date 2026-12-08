import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { EXPAND_ROW_TRANSITION } from "@/components/ui/table/expandMotion";

/**
 * While a group is closed the frame keeps the height it had (owner 2026-12-05, option A: animating the height of the frame laid the whole page out again on every frame
 * and stuttered). The room the closed rows leave is taken by an empty filler row, so the totals stay at the bottom of the frame. With every group open again the frame
 * is let go.
 */
export function keepFrame(box: HTMLElement) {
  const table = box.querySelector("table");
  const filler = box.querySelector<HTMLElement>("tr[data-matrix-fill] > *");
  if (!table || !filler) return;
  if (!box.querySelector('tr[data-matrix-heading] [aria-expanded="false"]')) {
    box.style.minHeight = "";
    box.style.overflowY = "";
    filler.style.height = "";
    return;
  }
  // While what is left fits the frame there is no vertical scroll bar at all, and the filler stays one pixel short. Otherwise the scroll bar came and went on its own:
  // it narrowed the frame, the table and the filler were worked out again, it left, and so on, and the pinned right column shook (some window sizes and zoom levels).
  const content = table.offsetHeight - filler.offsetHeight;
  const fits = content < box.clientHeight;
  box.style.overflowY = fits ? "hidden" : "";
  const height = fits ? `${Math.max(0, box.clientHeight - content - 1)}px` : "";
  // a difference of a pixel is rounding, not a change: writing it would start another round
  if (Math.abs(parseFloat(height || "0") - parseFloat(filler.style.height || "0")) > 1 || !height) filler.style.height = height;
}

/** The longest group whose rows also fade while it is opened or closed. */
const FADE_UP_TO = 12;

/**
 * Opening and closing a group of the matrix with the timing of the other expandable rows (0.4 s, ease-in-out): the rows below close up or part while the rows of the
 * group fade. A group can hold dozens of rows of dozens of cells, so their heights are not animated one by one (that stuttered): the rows below slide as a whole, which only
 * moves what is already drawn, and cover or uncover the group. Rows are marked `data-matrix-group="<group>"`, the heading of a group `data-matrix-heading="<group>"`.
 */
export function useGroupMotion(scroller: RefObject<HTMLElement | null>) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [closing, setClosing] = useState<string>();
  const busy = useRef(false);

  const toggle = (group: string) => {
    if (busy.current) return;
    const box = scroller.current;
    const close = !collapsed.includes(group);
    const apply = () => setCollapsed((now) => (close ? [...now, group] : now.filter((x) => x !== group)));
    // the frame keeps its height from the first group that is closed; never more than the share of the window it may take
    const keep = () => { if (box && close && !box.style.minHeight && box.offsetHeight) box.style.minHeight = `min(${box.offsetHeight}px, 70vh)`; };
    if (!box || typeof box.animate !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      keep();
      apply();
      return;
    }
    // a heading that is stuck under the head of the table is closed from the start of its group: that is where the person is brought, so nothing jumps afterwards
    if (close) {
      const heading = box.querySelector(`tr[data-matrix-heading="${group}"] > *`);
      const first = box.querySelector(`tr[data-matrix-group="${group}"]`);
      const hidden = heading && first ? heading.getBoundingClientRect().bottom - first.getBoundingClientRect().top : 0;
      if (hidden > 1) box.scrollTop -= hidden;
    }
    keep();
    if (!close) {
      flushSync(apply);
      keepFrame(box);
    }

    const rows = Array.from(box.querySelectorAll<HTMLElement>(`tr[data-matrix-group="${group}"]`));
    const height = rows.reduce((sum, row) => sum + row.offsetHeight, 0);
    const table = box.querySelector("table");
    const below: HTMLElement[] = [];
    let next = (close ? rows[rows.length - 1] : (rows[rows.length - 1] ?? box.querySelector(`tr[data-matrix-heading="${group}"]`)))?.nextElementSibling as HTMLElement | null;
    for (; next; next = next.nextElementSibling as HTMLElement | null) below.push(next);
    // Only the part that can be seen is travelled (sliding thousands of pixels in the same time would only be a flash): the rows below go between the place they have when
    // the group is closed and the bottom edge of the frame, where a group longer than the frame pushes them out of sight.
    const room = rows[0] ? box.getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top : 0;
    const distance = Math.max(0, Math.min(height, room));
    // The empty filler row at the end moves with the rows below and is made tall enough to cover the group by itself: the last group (nothing but the filler under it)
    // closes and opens the same way as the others, instead of just vanishing. The frame is held at its height while the filler is stretched.
    const filler = box.querySelector<HTMLElement>("tr[data-matrix-fill] > *");
    const held = box.style.height;
    box.style.height = `${box.offsetHeight}px`;
    if (filler) filler.style.height = `${filler.offsetHeight + distance}px`;
    const timing: KeyframeAnimationOptions = { duration: EXPAND_ROW_TRANSITION.duration * 1000, easing: `cubic-bezier(${EXPAND_ROW_TRANSITION.ease.join(",")})`, fill: close ? "forwards" : "none" };

    // the moving rows are drawn over the group, also over its pinned cells
    below.forEach((row) => Object.assign(row.style, { position: "relative", zIndex: "25", background: "#fff" }));
    // measured from where the rows below are now (the group is still drawn): shut = right under the heading, out = pushed to where they leave the view
    const shut = `translateY(-${height}px)`;
    const out = `translateY(-${height - distance}px)`;
    const running: Animation[] = [
      ...below.map((row) => row.animate(close ? [{ transform: out }, { transform: shut }] : [{ transform: shut }, { transform: out }], timing)),
      // Fading is repainted on every frame, cell by cell: a long group is only covered and uncovered by the rows below. A short one, or one with nothing below it, fades.
      ...(rows.length <= FADE_UP_TO || below.length === 0 ? rows : []).map((row) => row.animate(close ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], timing)),
    ];

    busy.current = true;
    if (close) setClosing(group);
    void Promise.all(running.map((animation) => animation.finished.catch(() => undefined))).then(() => {
      if (close) flushSync(() => { apply(); setClosing(undefined); });
      if (filler) filler.style.height = "";
      box.style.height = held;
      keepFrame(box);
      running.forEach((animation) => animation.cancel());
      below.forEach((row) => Object.assign(row.style, { position: "", zIndex: "", background: "" }));
      busy.current = false;
    });
  };

  return { collapsed, closing, toggle };
}

/**
 * Keeps what a matrix frame needs to know about itself (the head height and the shaded sides).
 */
export function useMatrixFrame(scrollerRef: RefObject<HTMLElement | null>) {
  // The headings of the groups stick right under the head of the table. The head changes height (names that wrap differently, a font that arrives late, another set of
  // columns), so it is measured after every drawing, when it is resized, and again while scrolling: a remembered height that is too large leaves a slit where rows show.
  // One pixel less than measured, so that the heading always tucks under the head.
  useLayoutEffect(() => {
    const box = scrollerRef.current;
    const head = box?.querySelector("thead");
    if (!box || !head) return;
    const measure = () => {
      const top = `${Math.max(0, Math.floor(head.getBoundingClientRect().height) - 1)}px`;
      if (box.style.getPropertyValue("--matrix-head") !== top) box.style.setProperty("--matrix-head", top);
      // which sides have cells running under the pinned columns: only there is the shade of their edge shown (utilities.css)
      box.toggleAttribute("data-under-left", box.scrollLeft > 1);
      box.toggleAttribute("data-under-right", box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
      keepFrame(box);
    };
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    void document.fonts?.ready.then(measure);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(head);
    // the head and the frame are watched, not the table: its height follows the filler that is set from here
    observer?.observe(box);
    return () => { box.removeEventListener("scroll", measure); observer?.disconnect(); };
  });
}
