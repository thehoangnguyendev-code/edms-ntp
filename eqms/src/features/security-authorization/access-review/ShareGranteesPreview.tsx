import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge/Badge";
import { Drawer } from "@/components/ui/drawer";
import { FilterSearchInput } from "@/components/ui/filter/FilterSearchInput";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useDebounce } from "@/hooks/useDebounce";
import { knowledgeSharesApi, type KnowledgeShareRow } from "@/features/security-authorization/api/knowledgeShares";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr, trFormat } from "@/i18n";

const LIMIT = 4;

/** The People of one share in the table: the first few, and "+N" opens a drawer with all of them. It works like the Work Positions drawer of Job Assignments. */
export function ShareGranteesPreview({ share }: { share: KnowledgeShareRow }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    if (!open || search !== debouncedSearch) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    knowledgeSharesApi.grantees(share.ruleId, debouncedSearch, page).then((response) => {
      if (!cancelled) {
        setResults((previous) => page === 1 ? response.data : [...previous, ...response.data]);
        setHasMore(response.pagination.page < response.pagination.totalPages);
      }
    }).catch(() => { if (!cancelled) setError(true); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [share.ruleId, search, debouncedSearch, open, page, retry]);

  useEffect(() => {
    if (!open || loading || error || !hasMore || !sentinelRef.current || !listRef.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); setPage((previous) => previous + 1); }
    }, { root: listRef.current, rootMargin: "120px" });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [open, loading, error, hasMore, results]);

  const remaining = Math.max(0, share.grantees.length - LIMIT);
  return (
    <>
      <div className="flex max-w-[24rem] flex-wrap items-center gap-1">
        {share.grantees.slice(0, LIMIT).map((name) => <Badge key={name} color={name === "Everyone" ? "amber" : "slate"} size="xs">{name}</Badge>)}
        {remaining > 0 && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); setSearch(""); setPage(1); setResults([]); setHasMore(false); setOpen(true); }}
            className="rounded-md px-1 py-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
            aria-label={trFormat("View all people of the share of {scope}", { scope: share.scopeLabel })}
          >
            +{remaining}
          </button>
        )}
      </div>
      <Drawer open={open} onClose={() => setOpen(false)} title={tr("People")} subtitle={`${share.departmentName} · ${share.scopeLabel}`} bodyClassName="flex flex-col overflow-hidden p-0 md:p-0">
        <div className="shrink-0 border-b border-slate-200 bg-white p-4">
          <FilterSearchInput aria-label={tr("Search people")} value={search} onChange={(value) => { setSearch(value); setPage(1); setResults([]); setHasMore(false); }} placeholder={tr("Search people…")} />
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4" aria-busy={loading}>
          {results.length > 0 && (
            <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {results.map((name, index) => (
                <li key={`${name}-${index}`} className="flex items-start gap-3 px-3 py-3">
                  <span className="w-7 shrink-0 text-right text-sm font-medium leading-5 tabular-nums text-slate-500">{index + 1}.</span>
                  <p className="min-w-0 flex-1 break-words text-sm font-medium leading-5 text-slate-800">{name}</p>
                </li>
              ))}
            </ol>
          )}
          {loading && <SectionLoading text="Loading people…" />}
          {error && <p role="alert" className="py-3 text-sm text-red-700">{tr("Unable to load the people.")} <button type="button" className="underline" onClick={() => setRetry((value) => value + 1)}>{tr("Try again")}</button></p>}
          {!loading && !error && results.length === 0 && search === debouncedSearch && <p className="text-sm text-slate-500">{tr("No one found.")}</p>}
          {hasMore && !loading && !error && <div ref={sentinelRef} className="py-3 text-center"><button type="button" onClick={() => setPage((previous) => previous + 1)} className="text-sm font-medium text-emerald-700 underline">{tr("Load more")}</button></div>}
        </div>
      </Drawer>
    </>
  );
}
