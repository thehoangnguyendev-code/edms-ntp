import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import { tr } from "@/i18n";
import { ModalExitMarker } from "@/components/ui/modal/ModalExit";

const ARROW = "absolute top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 md:p-3";

/**
 * Images seen large over the page: previous and next (also with the arrow keys), closed with Escape, the button or a click beside the image. Escape
 * closes this and nothing under it. index is the image shown, or null when closed.
 */
export const ImageLightbox: React.FC<{
  images: { src: string; name: string }[];
  index: number | null;
  onChange: (index: number | null) => void;
}> = ({ images, index, onChange }) => {
  const count = images.length;
  const open = index !== null && index >= 0 && index < count;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onChange(null);
      else if (event.key === "ArrowLeft" && count > 1) onChange((index + count - 1) % count);
      else if (event.key === "ArrowRight" && count > 1) onChange((index + 1) % count);
      else return;
      // taken here, before the panel or the dialog underneath reads it
      event.stopPropagation();
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, index, count, onChange]);

  if (!open) return null;

  return createPortal(
    <div data-assistant-skip="" className="pointer-events-auto"><ModalExitMarker />
      <div className="fixed inset-0 z-[9998] bg-black/90" aria-hidden="true" />
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 md:p-5" onClick={() => onChange(null)}>
        <button type="button" onClick={() => onChange(null)} className="absolute right-3 top-3 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" aria-label={tr("Close image viewer")}>
          <X className="h-5 w-5 md:h-6 md:w-6" />
        </button>
        <img src={images[index].src} alt={images[index].name} onClick={(event) => event.stopPropagation()}
          className="max-h-[calc(100vh-7rem)] max-w-[calc(100vw-4rem)] rounded-lg object-contain shadow-2xl" />
        {count > 1 && (
          <div onClick={(event) => event.stopPropagation()}>
            <button type="button" onClick={() => onChange((index + count - 1) % count)} className={`${ARROW} left-2 md:left-4`} aria-label={tr("Previous image")}><ArrowLeft className="h-5 w-5 md:h-6 md:w-6" /></button>
            <button type="button" onClick={() => onChange((index + 1) % count)} className={`${ARROW} right-2 md:right-4`} aria-label={tr("Next image")}><ArrowLeft className="h-5 w-5 rotate-180 md:h-6 md:w-6" /></button>
          </div>
        )}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium text-white md:bottom-4 md:px-4 md:py-2">{index + 1} / {count}</div>
      </div>
    </div>,
    window.document.body,
  );
};
