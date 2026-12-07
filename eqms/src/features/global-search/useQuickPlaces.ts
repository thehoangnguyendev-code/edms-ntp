import { useEffect, useMemo, useState } from 'react';
import { ROUTES } from '@/config/routes';
import { documentApi } from '@/api/documents';
import { navigationApi } from '@/api/navigation';
import { notificationApi } from '@/api/notifications';
import type { NavItem } from "@/types/app";
import { tr, getCatalogLanguage } from '@/i18n';

export interface QuickPlace {
  id: string;
  title: string;
  path: string;
  /** How many are waiting (attention list only). */
  count?: number;
}

export interface QuickPlaces {
  /** What waits for the person: only what is more than zero. */
  attention: QuickPlace[];
  /** A few pages of their own menu to jump to. */
  goTo: QuickPlace[];
}

/** The pages offered first, in this order, when the person has them in their menu (the menu already holds only what the server lets them open). */
const PREFERRED_PAGES = ['doc-all', 'doc-owned-me', 'rev-owned-me', 'my-tasks', 'training-activities', 'report-templates', 'knowledge-base', 'sec-user-management'];
const GO_TO_MAX = 5;

/** What the three calls answered, kept so the box opens with its list already in place instead of drawing it a moment after the box has appeared. */
interface Raw {
  pending: { pendingReview: number; pendingApproval: number } | null;
  unread: number;
  menu: NavItem[] | null;
}

const FRESH_MS = 15_000;
let cached: { at: number; raw: Raw } | null = null;
let inFlight: Promise<Raw> | null = null;
const listeners = new Set<(raw: Raw) => void>();

const leaves = (items: NavItem[] | undefined, into: Map<string, NavItem>): void => {
  for (const item of items ?? []) {
    if (item.path) into.set(item.id, item);
    leaves(item.children, into);
  }
};

/** Asks the three calls once at a time; a part that cannot be loaded is simply left out. */
const load = (): Promise<Raw> => {
  inFlight ??= Promise.allSettled([documentApi.getPendingCounts(), notificationApi.getSummary(), navigationApi.getNavigation()])
    .then(([pending, summary, menu]): Raw => {
      const raw: Raw = {
        pending: pending.status === 'fulfilled' ? pending.value : null,
        unread: summary.status === 'fulfilled' ? summary.value.unread : 0,
        menu: menu.status === 'fulfilled' ? menu.value : null,
      };
      cached = { at: Date.now(), raw };
      listeners.forEach((listener) => listener(raw));
      return raw;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
};

/** Warms the list before the box is opened (the pointer is over the magnifier, or the page is idle), so the first opening is as smooth as the later ones. */
export function prefetchQuickPlaces(): void {
  if (cached && Date.now() - cached.at < FRESH_MS) return;
  void load();
}

/** For the tests: forgets what was kept. */
export function resetQuickPlacesCache(): void {
  cached = null;
  inFlight = null;
}

const placesOf = (raw: Raw | null): QuickPlaces => {
  if (!raw) return { attention: [], goTo: [] };
  const attention: QuickPlace[] = [];
  if (raw.pending) {
    if (raw.pending.pendingReview > 0) attention.push({ id: 'pending-review', title: tr('Pending my review'), path: ROUTES.DOCUMENTS.REVISIONS.PENDING_REVIEW, count: raw.pending.pendingReview });
    if (raw.pending.pendingApproval > 0) attention.push({ id: 'pending-approval', title: tr('Pending my approval'), path: ROUTES.DOCUMENTS.REVISIONS.PENDING_APPROVAL, count: raw.pending.pendingApproval });
  }
  if (raw.unread > 0) attention.push({ id: 'unread-notifications', title: tr('Unread notifications'), path: `${ROUTES.NOTIFICATIONS}?status=unread`, count: raw.unread });
  const pages = new Map<string, NavItem>();
  leaves(raw.menu ?? undefined, pages);
  const goTo = PREFERRED_PAGES.flatMap((id) => {
    const item = pages.get(id);
    return item?.path ? [{ id, title: tr(item.label), path: item.path }] : [];
  }).slice(0, GO_TO_MAX);
  return { attention, goTo };
};

/**
 * What the box shows before anything is typed besides the recent results: the work that waits (reviews, approvals, unread notifications) and a few
 * pages to jump to. Each part comes from a call the app already makes for its own screens, so nothing is searched and nothing new is exposed; a part that
 * cannot be loaded is simply left out. The last answer is shown at once when the box opens and renewed in the background when it is older than a few seconds.
 */
export function useQuickPlaces(enabled: boolean): QuickPlaces {
  const [raw, setRaw] = useState<Raw | null>(() => cached?.raw ?? null);

  useEffect(() => {
    if (!enabled) return undefined;
    const listener = (next: Raw) => setRaw(next);
    listeners.add(listener);
    if (cached) setRaw(cached.raw);
    if (!cached || Date.now() - cached.at >= FRESH_MS) void load();
    return () => {
      listeners.delete(listener);
    };
  }, [enabled]);

  // Titles are written in the language of the moment, so a change of language is read again from the same answers.
  return useMemo(() => placesOf(raw), [raw, getCatalogLanguage()]);
}
