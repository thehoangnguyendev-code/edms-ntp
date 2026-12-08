import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { IconArrowNarrowRight } from '@tabler/icons-react';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { Badge } from '@/components/ui/badge/Badge';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/components/ui/utils';
import { useAuth } from '@/contexts/AuthContext';
import { gsap, prefersReducedMotion, useGSAP } from '@/lib/gsap';
import type { GlobalSearchItem } from '@/features/global-search/api/search';
import { badgeLabel } from './badgeLabel';
import { getStatusBadgeColor } from '@/utils/status';
import {
  GLOBAL_SEARCH_ICONS,
  MIN_GLOBAL_SEARCH_LENGTH,
  clearRecentSearches,
  completionFor,
  globalSearchRoute,
  matchRanges,
  readRecentSearches,
  rememberSearchResult,
  showsAllWords,
  type RecentSearchItem,
} from './globalSearchModel';
import { useGlobalSearch } from './useGlobalSearch';
import { useQuickPlaces } from './useQuickPlaces';
import noResultImage from '@/assets/images/image-file/no_result.svg';
import { menuIconById } from './menuIcon';
import { tr, trFormat, getCatalogLanguage } from "@/i18n";

gsap.registerPlugin(ScrollToPlugin);

/** The rows that arrive in one go are staggered; past this many the later ones would come after the person has started reading. */
const MAX_ANIMATED_ROWS = 10;
/** How many of the results opened before are offered, at once, to words that they show. */
const RECENT_HITS_MAX = 3;

/** The text with the parts that match the words typed in bold. */
const Highlighted: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([start, end], i) => {
    if (start > at) parts.push(text.slice(at, start));
    // the band behind the word, as tall as the letters, is a background image, so the row can draw it in from the left (backgroundSize) when it arrives
    parts.push(<mark key={i} className="rounded-[3px] bg-transparent bg-[linear-gradient(rgb(167,243,208),rgb(167,243,208))] bg-left-bottom bg-no-repeat font-bold text-emerald-900 [background-size:100%_100%]">{text.slice(start, end)}</mark>);
    at = end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
};

interface Row {
  /** Which heading the row sits under. */
  sectionKey: string;
  sectionLabel: string;
  /** The kind of record (or of quick place): decides the icon and where a result opens. */
  groupKey: string;
  groupLabel: string;
  item: GlobalSearchItem;
  /** Set for a quick place, which opens a page of the menu directly. */
  path?: string;
  /** What a quick place shows on the right instead of a status. */
  count?: number;
  /** A result of a search, as opposed to a quick place: only these are remembered. */
  remember: boolean;
  /** The id of the option in the list, for the screen readers. */
  optionId: string;
}

const rowElement = (id: string | undefined) => (id ? (document.getElementById(id) as HTMLElement | null) : null);

/**
 * The search box in the middle of the screen. With nothing typed it offers what waits for the person, the results they opened last and a few pages;
 * from two characters on it shows what the server found, a few of each kind they may open. Arrow keys move, Enter opens, Esc closes.
 *
 * Motion (GSAP, off with "reduce motion"): the box rises and settles (no blur: a filter on a box this size is repainted on every frame, which is what made the first opening stutter), and leaves quicker; the rows that are new rise in one after the other;
 * the highlight is one block that slides from row to row while the list scrolls to it with the same ease.
 */
export const GlobalSearchDialog: React.FC<{ isOpen: boolean; onClose: () => void; /** The magnifier that opened the box: the box grows out of it and shrinks back into it. */ originRef?: React.RefObject<HTMLElement | null> }> = ({ isOpen, onClose, originRef }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const seenRows = useRef<Set<string>>(new Set());
  const highlightPlaced = useRef(false);
  const ghostRef = useRef<HTMLSpanElement>(null);
  const exitLayerRef = useRef<HTMLDivElement>(null);
  /** Where each row and heading was after the last change of the list, and a copy of it for the moment it leaves. */
  const flipPrev = useRef<Map<string, { top: number; clone: HTMLElement }>>(new Map());
  const heightPlaced = useRef(false);
  const prevCompletion = useRef('');
  const accepting = useRef(false);
  const opening = useRef(false);
  const [query, setQuery] = useState('');
  const queryRef = useRef(query);
  queryRef.current = query;
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<RecentSearchItem[]>([]);
  /** The box stays in the page while it plays its closing motion, when `isOpen` already says it is closed. */
  const [present, setPresent] = useState(false);
  const { groups, loading, answered, failed } = useGlobalSearch(query, isOpen);
  const quick = useQuickPlaces(isOpen);

  const searching = query.trim().length >= MIN_GLOBAL_SEARCH_LENGTH;
  useLayoutEffect(() => {
    if (isOpen) setPresent(true);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActive(0);
    setRecent(readRecentSearches(user?.id));
    const focus = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(focus);
  }, [isOpen, user?.id]);

  const rows = useMemo<Row[]>(() => {
    if (searching) {
      // What the person opened before and that shows the words is offered at once, before the server has answered; the same record is not drawn twice.
      const recentHits = recent
        .filter((entry) => showsAllWords(query, entry.item.code, tr(entry.item.title), entry.item.subtitle))
        .slice(0, RECENT_HITS_MAX);
      const recentKeys = new Set(recentHits.map((entry) => `${entry.groupKey}${entry.item.id}`));
      const recentRows: Row[] = recentHits.map((entry) => ({
        sectionKey: 'recent', sectionLabel: tr('Recent'), groupKey: entry.groupKey, groupLabel: tr(entry.groupLabel), item: entry.item,
        remember: true, optionId: `${listId}-recent-${entry.groupKey}-${entry.item.id}`,
      }));
      const found = groups.flatMap((group) => group.items
        .filter((item) => !recentKeys.has(`${group.key}${item.id}`))
        .map((item) => ({
          sectionKey: group.key,
          sectionLabel: tr(group.label),
          groupKey: group.key,
          groupLabel: tr(group.label),
          item,
          remember: true,
          optionId: `${listId}-${group.key}-${item.id}`,
        })));
      return [...recentRows, ...found];
    }
    const recentRows: Row[] = recent.map((entry) => ({
      sectionKey: 'recent', sectionLabel: tr('Recent'), groupKey: entry.groupKey, groupLabel: tr(entry.groupLabel), item: entry.item,
      remember: true, optionId: `${listId}-recent-${entry.groupKey}-${entry.item.id}`,
    }));
    const attentionRows: Row[] = quick.attention.map((place) => ({
      sectionKey: 'attention', sectionLabel: tr('Needs attention'), groupKey: 'attention', groupLabel: tr('Needs attention'),
      item: { id: place.id, title: place.title }, path: place.path, count: place.count, remember: false, optionId: `${listId}-attention-${place.id}`,
    }));
    const goToRows: Row[] = quick.goTo.map((place) => ({
      sectionKey: 'goto', sectionLabel: tr('Go to'), groupKey: 'goto', groupLabel: tr('Go to'),
      item: { id: place.id, title: place.title }, path: place.path, remember: false, optionId: `${listId}-goto-${place.id}`,
    }));
    return [...attentionRows, ...recentRows, ...goToRows];
  }, [searching, query, groups, recent, quick, listId, getCatalogLanguage()]);

  useEffect(() => setActive(0), [rows.length, searching]);

  const open = useCallback((row: Row) => {
    const route = row.path ?? globalSearchRoute(row.groupKey, row.item);
    if (!route) return;
    const go = () => {
      if (row.remember) rememberSearchResult(user?.id, { groupKey: row.groupKey, groupLabel: row.groupLabel, item: row.item });
      onClose();
      navigate(route);
    };
    const element = rowElement(row.optionId);
    const highlight = highlightRef.current;
    if (!element || !highlight || prefersReducedMotion()) {
      go();
      return;
    }
    // A short flash of the chosen row says "this one" before the box leaves; a second click during it changes nothing.
    if (opening.current) return;
    opening.current = true;
    const tile = element.firstElementChild;
    gsap.timeline({ onComplete: () => { opening.current = false; go(); } })
      .to(highlight, { backgroundColor: 'rgb(209,250,229)', duration: 0.07, ease: 'power1.out' }, 0)
      .to(element, { scale: 0.985, duration: 0.07, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 0)
      .to(tile ?? [], { scale: 1.14, duration: 0.07, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 0);
  }, [navigate, onClose, user?.id]);

  /** Tab (or the right arrow at the end) takes the grey rest of the word: it darkens to the colour of the typed text, then becomes typed text. */
  const acceptCompletion = () => {
    const full = query + completion;
    const ghost = ghostRef.current;
    if (!ghost || prefersReducedMotion()) {
      setQuery(full);
      return;
    }
    if (accepting.current) return;
    accepting.current = true;
    const typed = query;
    gsap.to(ghost, {
      color: 'rgb(15,23,42)', duration: 0.14, ease: 'power1.out', clearProps: 'color',
      onComplete: () => {
        accepting.current = false;
        if (queryRef.current === typed) setQuery(full);
      },
    });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (rows.length > 0) setActive((index) => (index + 1) % rows.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (rows.length > 0) setActive((index) => (index - 1 + rows.length) % rows.length);
    } else if ((event.key === 'Tab' || event.key === 'ArrowRight') && completion && !event.nativeEvent.isComposing && !event.shiftKey
      && event.target === inputRef.current && inputRef.current.selectionStart === query.length && inputRef.current.selectionEnd === query.length) {
      event.preventDefault();
      acceptCompletion();
    } else if (event.key === 'Enter' && rows[active]) {
      event.preventDefault();
      open(rows[active]);
    }
  };

  // The highlight slides from row to row and the list scrolls to the active row with the same ease, so the arrow keys move smoothly.
  useLayoutEffect(() => {
    const list = listRef.current;
    const inner = innerRef.current;
    const highlight = highlightRef.current;
    const row = rowElement(rows[active]?.optionId);
    if (!isOpen || !list || !inner || !highlight || !row) {
      if (highlight) {
        gsap.killTweensOf(highlight); // a slide still running would bring the block back over the loading rows
        gsap.set(highlight, { opacity: 0 });
      }
      highlightPlaced.current = false;
      return;
    }
    const rowBox = row.getBoundingClientRect();
    // where the row belongs, not where a move of the list has it for the next 0.3 s
    const top = rowBox.top - inner.getBoundingClientRect().top - (Number(gsap.getProperty(row, 'y')) || 0);
    const target = { y: top, height: rowBox.height, opacity: 1 };
    if (!highlightPlaced.current || prefersReducedMotion()) {
      gsap.set(highlight, target);
      highlightPlaced.current = true;
    } else {
      gsap.to(highlight, { ...target, duration: 0.18, ease: 'power2.out', overwrite: 'auto' });
    }
    // keep the active row in view, with a little air around it (and the heading of its section when it is the first of it)
    const margin = 10;
    const viewTop = list.scrollTop;
    const viewBottom = viewTop + list.clientHeight;
    let scrollTo: number | null = null;
    if (top < viewTop + margin) scrollTo = Math.max(0, top - (row.previousElementSibling ? margin : 40));
    else if (top + rowBox.height > viewBottom - margin) scrollTo = top + rowBox.height - list.clientHeight + margin;
    if (scrollTo !== null) {
      if (prefersReducedMotion()) list.scrollTop = scrollTo;
      else gsap.to(list, { scrollTo: { y: scrollTo, autoKill: true }, duration: 0.28, ease: 'power2.out', overwrite: 'auto' });
    }
  }, [active, rows, isOpen]);

  // The rest of the first code or name that begins with what was typed, drawn in grey after the cursor; Tab (or the right arrow at the end) accepts it.
  const completion = useMemo(
    () => (searching ? completionFor(query, rows.map((row) => ({ code: row.item.code, title: tr(row.item.title) }))) : ''),
    [searching, query, rows, getCatalogLanguage()],
  );

  // The list is as tall as its rows (up to the screen) and grows or shrinks to the new height instead of jumping.
  const fitHeight = useCallback((immediate: boolean) => {
    const list = listRef.current;
    const inner = innerRef.current;
    const panel = panelRef.current;
    if (!list || !inner || !panel) return;
    const chrome = panel.offsetHeight - list.offsetHeight;
    const cap = Math.max(0, window.innerHeight * 0.76 - chrome);
    const height = Math.round(Math.max(0, Math.min(inner.offsetHeight + 16, cap)));
    if (immediate || !heightPlaced.current || prefersReducedMotion()) {
      gsap.killTweensOf(list, 'height');
      gsap.set(list, { height, flex: 'none' });
      heightPlaced.current = true;
      return;
    }
    if (Math.abs(height - list.offsetHeight) < 2) return;
    gsap.to(list, { height, flex: 'none', duration: 0.32, ease: 'power3.out', overwrite: 'auto', onStart: () => { list.style.overflowY = 'hidden'; }, onComplete: () => { list.style.overflowY = ''; } });
  }, []);

  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!isOpen || !inner) return;
    heightPlaced.current = false;
    fitHeight(true);
    // what is there at the opening (recent results, quick places) arrives in the first moments: the box takes that height at once and only later changes are animated
    const openedAt = performance.now();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => fitHeight(performance.now() - openedAt < 150));
    observer?.observe(inner);
    const onResize = () => fitHeight(true);
    window.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, fitHeight]);

  // Rows and headings that stay slide to their new place; the ones that go fade out where they were (a copy of them, as the real ones are already gone).
  const flipSignature = rows.map((row) => row.optionId).join('\u0001');
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!isOpen || !inner) {
      flipPrev.current = new Map();
      return;
    }
    const reduced = prefersReducedMotion();
    const innerTop = inner.getBoundingClientRect().top;
    const next = new Map<string, { top: number; clone: HTMLElement }>();
    inner.querySelectorAll<HTMLElement>('[data-flip]').forEach((element) => {
      const key = element.dataset.flip as string;
      const top = element.getBoundingClientRect().top - innerTop - (Number(gsap.getProperty(element, 'y')) || 0);
      const before = flipPrev.current.get(key);
      if (before && !reduced && Math.abs(before.top - top) > 1) {
        gsap.fromTo(element, { y: before.top - top }, { y: 0, duration: 0.3, ease: 'power2.out', clearProps: 'transform', overwrite: 'auto' });
      }
      next.set(key, { top, clone: element.cloneNode(true) as HTMLElement });
    });
    const layer = exitLayerRef.current;
    // only between two lists: over the loading rows or "nothing found" the leaving copies would be a second picture on top of the first
    if (layer && !reduced && next.size > 0) {
      flipPrev.current.forEach((before, key) => {
        if (next.has(key)) return;
        const copy = before.clone;
        copy.removeAttribute('id');
        copy.removeAttribute('role');
        copy.removeAttribute('data-flip');
        copy.removeAttribute('aria-selected');
        copy.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
        Object.assign(copy.style, { position: 'absolute', top: `${before.top}px`, left: '0', right: '0', pointerEvents: 'none', transform: '', opacity: '' });
        layer.appendChild(copy);
        gsap.to(copy, { opacity: 0, y: -6, duration: 0.16, ease: 'power1.out', onComplete: () => copy.remove() });
      });
    }
    flipPrev.current = next;
  }, [flipSignature, isOpen]);

  // The grey rest of the word fades in when it first appears (not on every letter typed).
  useLayoutEffect(() => {
    const had = prevCompletion.current;
    prevCompletion.current = completion;
    const ghost = ghostRef.current;
    if (!completion || had || !ghost || prefersReducedMotion()) return;
    gsap.fromTo(ghost, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out', clearProps: 'opacity' });
  }, [completion]);

  // New words bring a new list: it starts again from the top, smoothly.
  const wordsKey = query.trim().toLowerCase();
  useEffect(() => {
    const list = listRef.current;
    if (!isOpen || !list || list.scrollTop === 0) return;
    if (prefersReducedMotion()) list.scrollTop = 0;
    else gsap.to(list, { scrollTo: { y: 0, autoKill: true }, duration: 0.25, ease: 'power2.out', overwrite: 'auto' });
  }, [wordsKey, isOpen]);

  // Opening and closing: the veil fades, the box rises out of a soft blur and settles; closing is the same, quicker, and only then the box leaves the page.
  useGSAP(() => {
    const backdrop = backdropRef.current;
    const panel = panelRef.current;
    if (!backdrop || !panel) {
      if (!isOpen) setPresent(false);
      return;
    }
    timeline.current?.kill();
    if (isOpen) {
      seenRows.current = new Set();
      highlightPlaced.current = false;
    }
    if (prefersReducedMotion()) {
      gsap.set([backdrop, panel], { clearProps: 'all' });
      if (!isOpen) setPresent(false);
      return;
    }
    // the box grows out of the magnifier and goes back into it
    let transformOrigin = '50% 0%';
    const origin = originRef?.current;
    if (origin) {
      const box = panel.getBoundingClientRect();
      const from = origin.getBoundingClientRect();
      transformOrigin = `${from.left + from.width / 2 - box.left}px ${from.top + from.height / 2 - box.top}px`;
    }
    if (isOpen) {
      timeline.current = gsap.timeline()
        .fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.28, ease: 'power1.out' }, 0)
        .fromTo(panel, { opacity: 0, y: -8, scale: 0.82, transformOrigin }, { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: 'power3.out' }, 0.02);
    } else {
      timeline.current = gsap.timeline({ onComplete: () => setPresent(false) })
        .to(panel, { opacity: 0, y: -8, scale: 0.9, transformOrigin, duration: 0.2, ease: 'power2.in' }, 0)
        .to(backdrop, { opacity: 0, duration: 0.22, ease: 'power1.in' }, 0.02);
    }
  }, { dependencies: [isOpen], scope: rootRef, revertOnUpdate: false });

  // The rows that were not there a moment ago rise in one after the other; a move of the highlight or a refresh of the same rows moves nothing.
  const rowSignature = rows.map((row) => row.optionId).join('\u0001');
  useGSAP(() => {
    if (!isOpen || rows.length === 0) return;
    const fresh = rows.map((row) => row.optionId).filter((id) => !seenRows.current.has(id));
    rows.forEach((row) => seenRows.current.add(row.optionId));
    if (fresh.length === 0 || prefersReducedMotion()) return;
    const elements = fresh.slice(0, MAX_ANIMATED_ROWS).map((id) => rowElement(id)).filter((el): el is HTMLElement => !!el);
    if (elements.length === 0) return;
    gsap.fromTo(elements, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.32, ease: 'power2.out', stagger: { each: 0.03, amount: 0.24 }, clearProps: 'opacity,transform', delay: 0.1 });
    // the band behind each word that matched is drawn in from the left once its row is there
    const marks = elements.flatMap((el) => Array.from(el.querySelectorAll('mark')));
    if (marks.length > 0) {
      gsap.fromTo(marks, { backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%', duration: 0.45, ease: 'power2.out', delay: 0.3, stagger: 0.04, clearProps: 'backgroundSize' });
    }
  }, { dependencies: [rowSignature, isOpen], scope: rootRef });

  const unavailable = searching ? groups.filter((group) => group.unavailable) : [];
  const emptyAnswer = searching && answered && !loading && rows.length === 0 && unavailable.length === 0;
  const skeleton = searching && loading && rows.length === 0 && !failed;
  const showEmpty = emptyAnswer && !failed;
  const showHint = !searching && rows.length === 0;

  // Loading: a bar of light runs along the bottom of the input and a sheen runs over the placeholder rows, for as long as the server has not answered.
  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const bar = root.querySelector('[data-gs-sweep="bar"]');
    const sheen = root.querySelectorAll('[data-gs-sweep="sheen"]');
    if (!bar && sheen.length === 0) return;
    if (prefersReducedMotion()) {
      if (bar) gsap.set(bar, { width: '100%' });
      return;
    }
    const context = gsap.context(() => {
      if (bar) gsap.fromTo(bar, { xPercent: -120 }, { xPercent: 320, duration: 1, ease: 'power1.inOut', repeat: -1 });
      if (sheen.length > 0) gsap.fromTo(sheen, { xPercent: -100 }, { xPercent: 100, duration: 1.2, ease: 'none', repeat: -1 });
    }, root);
    return () => context.revert();
  }, [isOpen, loading, skeleton]);

  // "Nothing found" and the first hint come in softly, the icon with a little spring.
  useGSAP(() => {
    if (!isOpen || !(showEmpty || showHint) || prefersReducedMotion()) return;
    gsap.fromTo('[data-gs-empty]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out', clearProps: 'opacity,transform' });
    gsap.fromTo('[data-gs-empty-icon]', { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.4, delay: 0.05, ease: 'back.out(2)', clearProps: 'opacity,transform' });
  }, { dependencies: [showEmpty, showHint, isOpen], scope: rootRef });

  // Consecutive rows of one section are drawn under one heading; the same order drives the arrow keys.
  const sections: { key: string; label: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const last = sections[sections.length - 1];
    if (last && last.key === row.sectionKey) last.rows.push(row);
    else sections.push({ key: row.sectionKey, label: row.sectionLabel, rows: [row] });
  }

  if (!isOpen && !present) return null;

  return createPortal(
    // The box is centred by this flex row, not by a translate: GSAP animates `transform`, which would replace one.
    <div ref={rootRef} className="fixed inset-0 z-[60] flex items-start justify-center px-3 pt-[10vh] md:pt-[16vh]" onKeyDown={onKeyDown}>
      <div ref={backdropRef} className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={tr("Search")}
        className="relative flex max-h-[76vh] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_24px_64px_-12px_rgba(15,23,42,0.45),0_6px_16px_-4px_rgba(15,23,42,0.15)] will-change-transform"
      >
        <div className="relative flex shrink-0 items-center gap-3 border-b border-slate-200 px-4">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          {/* One font size for the typed text and the grey completion: the global style of inputs sets its own, so the input takes the size of this box instead of its own. */}
          <div className="relative min-w-0 flex-1 text-sm">
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr("Search documents, users, trainings, pages…")}
            aria-label={tr("Search")}
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-controls={listId}
            aria-activedescendant={rows[active]?.optionId}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            className="relative h-14 w-full bg-transparent text-slate-900 outline-none [font-size:inherit] placeholder:text-slate-400"
          />
          {completion && (
            <div aria-hidden="true" data-testid="search-completion" className="pointer-events-none absolute inset-0 flex translate-y-px items-center overflow-hidden whitespace-pre">
              <span className="invisible">{query}</span>
              <span ref={ghostRef} className="text-slate-400">{completion}</span>
            </div>
          )}
          </div>
          {/* Always drawn so it can turn and fade in and out; while nothing is typed it is hidden from the keyboard and the screen readers. */}
          <button
            type="button"
            tabIndex={query ? 0 : -1}
            aria-hidden={query ? undefined : true}
            onClick={() => { setQuery(''); inputRef.current?.focus(); }}
            className={cn('grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition-all duration-200 ease-out hover:bg-slate-100 hover:text-slate-600 motion-reduce:transition-none', query ? 'rotate-0 scale-100 opacity-100' : 'pointer-events-none rotate-90 scale-75 opacity-0')}
            aria-label={tr("Clear search")}
          >
            <X className="h-4 w-4" />
          </button>
          <Kbd keys={['escape']} className="hidden md:inline-flex" />
          {loading && (
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
              <span data-gs-sweep="bar" className="absolute inset-y-0 left-0 w-1/3 bg-emerald-500" />
            </span>
          )}
        </div>

        <div ref={listRef} id={listId} role="listbox" aria-label={tr("Results")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 [scrollbar-gutter:stable] scrollbar-thin scrollbar-thumb-slate-200 hover:scrollbar-thumb-slate-300">
          <div ref={innerRef} className="relative">
            <div ref={highlightRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 rounded-xl bg-slate-100 opacity-0" />
            {sections.map((section) => (
              <div key={section.key} role="group" aria-label={section.label} className="relative mb-1">
                <div data-flip={`h:${section.key}`} className="flex items-center justify-between px-3 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wider text-slate-500">
                  <span>{section.label}</span>
                  {section.key === 'recent' && (
                    <button type="button" onClick={() => { clearRecentSearches(user?.id); setRecent([]); }} className="font-medium normal-case tracking-normal text-slate-500 hover:text-emerald-700 hover:underline">
                      {tr("Clear")}
                    </button>
                  )}
                </div>
                {section.rows.map((row) => {
                  // a page shows the icon the sidebar gives it; a record shows the icon of its kind
                  const Icon = (row.groupKey === 'pages' || row.groupKey === 'goto' ? menuIconById(row.item.id) : undefined) ?? GLOBAL_SEARCH_ICONS[row.groupKey] ?? Search;
                  const index = rows.indexOf(row);
                  const isActive = index === active;
                  const badge = row.item.badge ? badgeLabel(row.groupKey, row.item.badge) : null;
                  // the colour comes from the value the server sent, never from the translated word, so it is the colour of that status on its own screen
                  const color = row.item.badge ? getStatusBadgeColor(row.item.badge) : undefined;
                  // the server writes a way through the menu as "A > B"; each name is translated on its own and an arrow is drawn for each step
                  const steps = row.item.subtitle?.split(' > ').map((part) => tr(part.replace(/^(\d+) days$/, '$1 ngày'))) ?? [];
                  // a recent result also says what kind it is, before the first name of the way
                  const subtitle = row.sectionKey !== 'recent' ? steps : steps.length > 0 ? [`${row.groupLabel} · ${steps[0]}`, ...steps.slice(1)] : [row.groupLabel];
                  return (
                    <div
                      key={row.optionId}
                      id={row.optionId}
                      data-flip={row.optionId}
                      role="option"
                      aria-selected={isActive}
                      onMouseMove={() => { if (!isActive) setActive(index); }}
                      onClick={() => open(row)}
                      className="relative flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5"
                    >
                      <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors duration-150', isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-50 text-emerald-700')}>
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          {row.item.code && <code className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-800">{searching ? <Highlighted text={row.item.code} query={query} /> : row.item.code}</code>}
                          <span className="block min-w-0 truncate text-sm font-semibold text-slate-900">{searching ? <Highlighted text={tr(row.item.title)} query={query} /> : tr(row.item.title)}</span>
                        </span>
                        {subtitle.length > 0 && (
                          <span className="mt-0.5 block truncate text-xs text-slate-500">
                            {subtitle.map((part, step) => (
                              <React.Fragment key={step}>
                                {step > 0 && <IconArrowNarrowRight aria-hidden="true" className="mx-1 inline-block h-3.5 w-3.5 align-[-2px] text-slate-400" />}
                                {searching ? <Highlighted text={part} query={query} /> : part}
                              </React.Fragment>
                            ))}
                          </span>
                        )}
                      </span>
                      {typeof row.count === 'number' && <Badge color="amber" size="xs">{row.count}</Badge>}
                      {badge && <Badge color={color ?? 'slate'} size="xs">{badge}</Badge>}
                      <CornerDownLeft className={cn('hidden h-4 w-4 shrink-0 text-slate-400 transition-opacity duration-150 md:block', isActive ? 'opacity-100' : 'opacity-0')} />
                    </div>
                  );
                })}
              </div>
            ))}

            {unavailable.map((group) => (
              <p key={group.key} className="relative px-3 py-2 text-xs text-amber-700">{tr(group.label)} {tr("could not be searched just now. Try again.")}</p>
            ))}

            {failed && !loading && rows.length === 0 && (
              <p className="px-3 py-8 text-center text-sm text-slate-500">{tr("The search is not available right now. Try again in a moment.")}</p>
            )}
            {showEmpty && (
              <div data-gs-empty className="px-3 pb-8 pt-2 text-center">
                {/* the drawing has wide empty margins of its own: a fixed size, pulled closer to the text */}
                <img data-gs-empty-icon src={noResultImage} alt="" className="mx-auto -mb-5 h-52 w-52 select-none" draggable={false} />
                <p className="text-sm font-medium text-slate-700">{trFormat("No results for “{query}”", { query: query.trim() })}</p>
                <p className="mt-1 text-xs text-slate-500">{tr("Check the spelling, or try a number, a name or part of a title.")}</p>
              </div>
            )}
            {showHint && (
              <div data-gs-empty className="px-3 py-10 text-center">
                <span data-gs-empty-icon aria-hidden="true" className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-slate-400"><Search className="h-5 w-5" /></span>
                <p className="text-sm font-medium text-slate-700">{tr("Search everything you can open")}</p>
                <p className="mt-1 text-xs text-slate-500">{trFormat("Type at least {count} characters: a document number, a name, a training number or a page.", { count: MIN_GLOBAL_SEARCH_LENGTH })}</p>
              </div>
            )}
            {skeleton && (
              <div className="space-y-2 p-3" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="relative h-9 overflow-hidden rounded-lg bg-slate-100">
                    <div data-gs-sweep="sheen" className="absolute inset-0 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
                  </div>
                ))}
              </div>
            )}
            <div ref={exitLayerRef} aria-hidden="true" className="pointer-events-none absolute inset-0" />
          </div>
        </div>

        <div className="hidden shrink-0 items-center gap-4 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-2xs text-slate-500 md:flex">
          <span className="inline-flex items-center gap-1.5"><span className="inline-flex gap-0.5"><Kbd keys={['up']} size="sm" className="bg-slate-200/70" /><Kbd keys={['down']} size="sm" className="bg-slate-200/70" /></span>{tr("to move")}</span>
          <span className="inline-flex items-center gap-1.5"><Kbd keys={['enter']} size="sm" className="bg-slate-200/70" />{tr("to open")}</span>
          {completion && <span className="inline-flex items-center gap-1.5"><Kbd keys={['tab']} size="sm" className="bg-slate-200/70" />{tr("to complete")}</span>}
          <span className="inline-flex items-center gap-1.5"><Kbd keys={['escape']} size="sm" className="bg-slate-200/70" />{tr("to close")}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
};
