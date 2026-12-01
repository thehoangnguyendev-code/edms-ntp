import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap, prefersReducedMotion } from "@/lib/gsap";

interface GsapRevealProps {
  /** Whether the content is shown. Changing it plays the entrance or the exit; the content stays mounted until the exit has finished. */
  show: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * A block that opens (height, fade and a small rise) when it appears and closes the same way before it leaves the page, instead of popping in and out.
 * With "reduce motion" it appears and disappears at once. It leaves no inline style behind, so the block lays out normally once the motion is done.
 */
export const GsapReveal: React.FC<GsapRevealProps> = ({ show, children, className }) => {
  const root = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(show);
  const skipEntrance = useRef(show);

  useEffect(() => {
    if (show) setMounted(true);
  }, [show]);

  // Entrance: runs when the block has just been mounted for a `show` that turned true (not for the one that was shown from the start).
  useLayoutEffect(() => {
    const element = root.current;
    if (!element || !show) return;
    // shown from the start (the modal opened with it): no entrance
    if (skipEntrance.current) {
      skipEntrance.current = false;
      return;
    }
    if (prefersReducedMotion()) return;
    gsap.killTweensOf(element);
    gsap.set(element, { overflow: "hidden" });
    gsap.fromTo(
      element,
      { height: 0, opacity: 0, y: 10 },
      { height: "auto", opacity: 1, y: 0, duration: 0.42, ease: "power3.out", onComplete: () => { gsap.set(element, { clearProps: "height,opacity,transform,overflow" }); } },
    );
    return () => { gsap.killTweensOf(element); };
  }, [show, mounted]);

  // Exit: close, then unmount.
  useLayoutEffect(() => {
    const element = root.current;
    if (show || !mounted) return;
    if (!element || prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    gsap.killTweensOf(element);
    gsap.set(element, { overflow: "hidden" });
    gsap.to(element, { height: 0, opacity: 0, y: -6, duration: 0.3, ease: "power2.in", onComplete: () => setMounted(false) });
    return () => { gsap.killTweensOf(element); };
  }, [show, mounted]);

  if (!mounted) return null;
  return <div ref={root} className={className}>{children}</div>;
};
