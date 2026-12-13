import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconChevronDown, IconChevronUp, IconX } from "@tabler/icons-react";
import { tr } from "@/i18n";

/** The names under which utilities.css colours the places found. */
const ALL = "assistant-find";
const CURRENT = "assistant-find-current";

/** Every place the words stand in the questions and the answers that are on the screen. */
const placesOf = (root: HTMLElement, words: string) => {
  const needle = words.trim().normalize("NFC").toLocaleLowerCase();
  const places: Range[] = [];
  if (!needle) return places;
  root.querySelectorAll("[data-turn] [data-bubble]").forEach((bubble) => {
    const walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? "").toLocaleLowerCase();
      for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + needle.length);
        places.push(range);
      }
    }
  });
  return places;
};

// colouring without touching the page's own elements; a browser without it still counts and scrolls
const paint = (name: string, ranges: Range[]) => {
  if (typeof Highlight === "undefined" || !CSS.highlights) return;
  if (ranges.length > 0) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
};

const STEP = "grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40";

/** The search box of the conversation, held at its top. Enter goes to the next place, Shift+Enter to the one before, Escape ends the search. */
export const AssistantFind: React.FC<{
  container: React.RefObject<HTMLDivElement | null>;
  /** Changes when the conversation does, so that it is searched again. */
  version: unknown;
  onClose: () => void;
}> = ({ container, version, onClose }) => {
  const [words, setWords] = useState("");
  const [places, setPlaces] = useState<Range[]>([]);
  const [current, setCurrent] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    setPlaces(container.current ? placesOf(container.current, words) : []);
    setCurrent(0);
  }, [words, version, container]);

  useEffect(() => {
    paint(ALL, places);
    const place = places[current];
    paint(CURRENT, place ? [place] : []);
    place?.startContainer.parentElement?.scrollIntoView?.({ block: "center" });
  }, [places, current]);
  useEffect(() => () => { paint(ALL, []); paint(CURRENT, []); }, []);

  const step = useCallback((by: number) => setCurrent((at) => (places.length ? (at + by + places.length) % places.length : 0)), [places.length]);

  return (
    <div role="search" className="sticky -top-3 z-20 -mx-3 flex items-center gap-1 border-b border-slate-200 bg-white px-3 py-2">
      <input ref={input} value={words} aria-label={tr("Search in conversation")} placeholder={tr("Search in conversation")}
        onChange={(event) => setWords(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
          // Escape ends the search only, not the assistant
          if (event.key === "Escape") { event.stopPropagation(); onClose(); }
        }}
        className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none" />
      <span role="status" className="min-w-10 text-center text-2xs tabular-nums text-slate-500">{words.trim() ? `${places.length ? current + 1 : 0}/${places.length}` : ""}</span>
      <button type="button" aria-label={tr("Previous match")} disabled={places.length === 0} onClick={() => step(-1)} className={STEP}><IconChevronUp className="h-4 w-4" /></button>
      <button type="button" aria-label={tr("Next match")} disabled={places.length === 0} onClick={() => step(1)} className={STEP}><IconChevronDown className="h-4 w-4" /></button>
      <button type="button" aria-label={tr("Close search")} onClick={onClose} className={STEP}><IconX className="h-4 w-4" /></button>
    </div>
  );
};
