import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button/Button';
import { isApplePlatform } from '@/components/ui/kbd';
import { GlobalSearchDialog } from './GlobalSearchDialog';
import { prefetchQuickPlaces } from './useQuickPlaces';
import { tr, trFormat } from "@/i18n";

/** The magnifier at the left of the bell. It opens the search box in the middle of the screen; Ctrl+K (Cmd+K) opens it from anywhere. */
export const GlobalSearchButton: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setIsOpen(false);
    // Focus goes back to where the person was.
    window.setTimeout(() => buttonRef.current?.focus(), 0);
  }, []);

  // The list that the box opens with is asked for while the page is idle and again when the pointer or the keyboard reaches the magnifier, so the first
  // opening already has it (before, it was drawn a moment after the box had appeared, in the middle of its own motion).
  useEffect(() => {
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => prefetchQuickPlaces(), { timeout: 3000 })
      : window.setTimeout(prefetchQuickPlaces, 1500);
    return () => {
      if (typeof window.requestIdleCallback === "function") window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <Button
        ref={buttonRef}
        variant="ghost"
        size="icon"
        onClick={() => setIsOpen(true)}
        onPointerEnter={prefetchQuickPlaces}
        onFocus={prefetchQuickPlaces}
        aria-label={tr("Search")}
        aria-haspopup="dialog"
        title={trFormat("Search ({shortcut})", { shortcut: isApplePlatform() ? '⌘K' : 'Ctrl+K' })}
        className="text-slate-600 transition-colors hover:bg-transparent hover:text-emerald-600"
      >
        <Search className="h-5 w-5 md:h-6 md:w-6" />
      </Button>
      <GlobalSearchDialog isOpen={isOpen} onClose={close} originRef={buttonRef} />
    </>
  );
};
