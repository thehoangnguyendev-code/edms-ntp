import { gsap } from "@/lib/gsapScrollTo";
import { prefersReducedMotion } from "@/lib/gsap";
import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/utils";
import { IconChevronUp } from "@tabler/icons-react";
import { tr } from "@/i18n";

interface ScrollToTopProps {
  /** Ref to the scrollable container element. Defaults to window if not provided. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Threshold in pixels to show the button. Default: 300 */
  threshold?: number;
  /** Hide button when mobile sidebar is open */
  isMobileMenuOpen?: boolean;
}

export const ScrollToTop: React.FC<ScrollToTopProps> = ({
  scrollContainerRef,
  threshold = 300,
  isMobileMenuOpen = false,
}) => {
  const [visible, setVisible] = useState(false);
  const scrollTween = useRef<ReturnType<typeof gsap.to> | null>(null);

  const restoreScrollStyle = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    scrollTween.current?.kill();
    restoreScrollStyle.current?.();
  }, []);

  useEffect(() => {
    // We need to wait for the ref to be populated
    const container = scrollContainerRef?.current ?? window;

    const handleScroll = () => {
      const scrollTop =
        container === window
          ? window.scrollY
          : (container as HTMLElement).scrollTop;
      setVisible(scrollTop > threshold);
    };

    // Attach listener
    container.addEventListener("scroll", handleScroll, { passive: true });
    
    // Trigger initial check
    handleScroll();

    return () => container.removeEventListener("scroll", handleScroll);
  }, [scrollContainerRef?.current, threshold]);

  const scrollToTop = () => {
    const container = scrollContainerRef?.current ?? window;
    scrollTween.current?.kill();
    restoreScrollStyle.current?.();
    if (prefersReducedMotion()) {
      container.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    const distance = container === window ? window.scrollY : (container as HTMLElement).scrollTop;
    const scroller = container === window
      ? (document.scrollingElement ?? document.documentElement) as HTMLElement
      : container as HTMLElement;
    const previousBehavior = scroller.style.getPropertyValue("scroll-behavior");
    const previousPriority = scroller.style.getPropertyPriority("scroll-behavior");
    scroller.style.setProperty("scroll-behavior", "auto", "important");
    const restore = () => {
      if (previousBehavior) scroller.style.setProperty("scroll-behavior", previousBehavior, previousPriority);
      else scroller.style.removeProperty("scroll-behavior");
    };
    restoreScrollStyle.current = restore;
    const finish = () => {
      restore();
      restoreScrollStyle.current = null;
      scrollTween.current = null;
    };
    scrollTween.current = gsap.to(container, {
      scrollTo: { y: 0, autoKill: true },
      duration: Math.min(1.35, Math.max(0.65, 0.5 + distance / 5000)),
      ease: "power3.inOut",
      overwrite: "auto",
      onComplete: finish,
      onInterrupt: finish,
    });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label={tr("Scroll to top")}
      className={cn(
        "fixed bottom-20 right-6 z-50 flex items-center justify-center",
        "h-10 w-10 rounded-full bg-emerald-600 text-white border border-emerald-500/50",
        "hover:bg-emerald-700 active:scale-95",
        "transition-all duration-300 ease-in-out",
        visible && !isMobileMenuOpen
          ? "opacity-100 translate-y-0 pointer-events-auto"
          : "opacity-0 translate-y-4 pointer-events-none",
        isMobileMenuOpen && "md:opacity-100 md:translate-y-0 md:pointer-events-auto"
      )}
    >
      <IconChevronUp className="h-5 w-5" />
    </button>
  );
};
