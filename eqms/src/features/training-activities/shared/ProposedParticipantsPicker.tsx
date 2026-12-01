import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { Avatar } from "@/components/ui/avatar";
import { Select } from "@/components/ui/select/Select";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { trainingProposalApi, type TrainingGroup, type TrainingPerson } from "@/services/api/trainingActivities";
import { SEARCH_DEBOUNCE_MS } from "@/constants/search";
import { fetchAllPages, useAllMatching } from "@/hooks/useAllMatching";
import { tr } from "@/i18n";

const ALL = "";
/** One grid for the header and every row, so the columns line up: tick, name, employee ID, position. */
const ROW = "grid grid-cols-[28px_minmax(0,1fr)_110px] items-center gap-3 px-3 py-2 sm:grid-cols-[28px_minmax(0,1.3fr)_110px_minmax(0,1fr)_minmax(0,1fr)]";

/**
 * One screen to choose the people: type a name or an employee ID, or narrow the list to a Business Unit and/or a Department, tick the people (or the header box, which ticks everybody who matches, on all the pages),
 * and confirm. It edits the whole list: the people already proposed are ticked, unticking one takes the person off, ticking adds. `onChange` gets everyone who is ticked.
 */
/** Where the people come from: the people of a Training by default; another screen (the recipients of a scheduled report) gives its own, with the same shape. */
export interface PeopleSource {
  groups: (by: "BUSINESS_UNIT" | "DEPARTMENT") => Promise<TrainingGroup[]>;
  query: (params: { search?: string; businessUnit?: string; department?: string; page: number; limit: number }) => ReturnType<typeof trainingProposalApi.queryPeople>;
}

export function ProposedParticipantsPicker({ initialIds, initialPeople = [], onChange, source }: { initialIds: string[]; /** Who the first ids are, when they are not on the server yet. */ initialPeople?: TrainingPerson[]; onChange: (personIds: string[], people: TrainingPerson[]) => void; source?: PeopleSource }) {
  const groupsOf = (by: "BUSINESS_UNIT" | "DEPARTMENT") => (source ? source.groups(by) : trainingProposalApi.peopleGroups(by));
  const queryOf = (params: Parameters<PeopleSource["query"]>[0]) => (source ? source.query(params) : trainingProposalApi.queryPeople(params));
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const fieldId = useId();
  const [units, setUnits] = useState<TrainingGroup[]>([]);
  const [departments, setDepartments] = useState<TrainingGroup[]>([]);
  const [unit, setUnit] = useState(ALL);
  const [department, setDepartment] = useState(ALL);
  const [search, setSearch] = useState("");
  const [people, setPeople] = useState<TrainingPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(initialIds));
  // Everyone seen in the lists so far, to give the names of the people ticked when the dialog is confirmed.
  const known = useRef<Map<string, TrainingPerson>>(new Map(initialPeople.map((p) => [p.id, p])));

  useEffect(() => {
    groupsOf("BUSINESS_UNIT").then(setUnits).catch(() => setUnits([]));
    groupsOf("DEPARTMENT").then(setDepartments).catch(() => setDepartments([]));
  }, []);

  // A Business Unit or a Department narrows the list to its people; the search then narrows it further. With neither, the search asks the server.
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await queryOf({ search: search || undefined, businessUnit: unit || undefined, department: department || undefined, page, limit: 20 });
        const rows = result.data;
        if (alive) { rows.forEach((p) => known.current.set(p.id, p)); setPeople(rows); setTotal(result.pagination.total); setTotalPages(Math.max(1, result.pagination.totalPages)); }
      } catch {
        if (alive) { setPeople([]); setTotal(0); setTotalPages(1); }
      } finally {
        if (alive) setLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [unit, department, search, page]);

  // The header box acts on everybody who matches the search, the Business Unit and the Department, on all the pages (the server pages the list): they are read when the box is ticked.
  const matching = useAllMatching<TrainingPerson>(`${search}|${unit}|${department}`, () => fetchAllPages(async (pageNo) => {
    const result = await queryOf({ search: search || undefined, businessUnit: unit || undefined, department: department || undefined, page: pageNo, limit: 50 });
    return { items: result.data, totalPages: result.pagination.totalPages };
  }));
  // everybody that matches is known when the list fits one page, or after the box was ticked once for this search and these filters
  const everyone = matching.known ?? (total <= people.length ? people : undefined);
  const allSelected = !!everyone && everyone.length > 0 && everyone.every((p) => chosen.has(p.id));

  const update = (next: Set<string>) => { setChosen(next); const ids = Array.from(next); onChange(ids, ids.map((id) => known.current.get(id)).filter((p): p is TrainingPerson => !!p)); };
  const toggle = (person: TrainingPerson) => {
    const next = new Set(chosen);
    if (!next.delete(person.id)) next.add(person.id);
    update(next);
  };
  const toggleAll = async () => {
    if (matching.busy) return;
    const next = new Set(chosen);
    if (allSelected && everyone) {
      for (const p of everyone) next.delete(p.id);
    } else {
      const all = await matching.loadAll();
      all.forEach((p) => known.current.set(p.id, p));
      for (const p of all) next.add(p.id);
    }
    update(next);
  };
  const options = (groups: TrainingGroup[], all: string) => [{ label: all, value: ALL }, ...groups.map((g) => ({ label: `${g.name} (${g.total})`, value: g.name }))];

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={`${fieldId}-search`} className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm">{tr("Search people")}</label>
        <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={`${fieldId}-search`}
          value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={tr("Search by name or employee ID…")} aria-label={tr("Search people")}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-10 text-sm text-slate-700 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
        {search && <button type="button" onClick={() => { setSearch(""); setPage(1); }} aria-label={tr("Clear search")} className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Select label={tr("Business Unit")} value={unit} onChange={(value) => { setUnit(value); setPage(1); }} options={options(units, tr("All Business Units"))} enableSearch />
        <Select label={tr("Department")} value={department} onChange={(value) => { setDepartment(value); setPage(1); }} options={options(departments, tr("All Departments"))} enableSearch />
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div ref={scrollerRef} {...dragEvents} className={`max-h-[340px] overflow-auto ${isDragging ? "cursor-grabbing select-none" : "cursor-grab"}`}>
          <div className="min-w-[640px] sm:min-w-0">
          <div className={`${ROW} sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500`}>
            <label aria-label={tr("Select all the people")} className="flex"><Checkbox checked={allSelected} onChange={() => void toggleAll()} disabled={people.length === 0 || matching.busy} /></label>
            <span>{tr("Full Name")}{total > 0 ? ` (${total})` : ""}</span>
            <span>{tr("Employee ID")}</span>
            <span className="hidden sm:block">{tr("Department")}</span>
            <span className="hidden sm:block">{tr("Position")}</span>
          </div>
          <div className="divide-y divide-slate-100">
          {loading && people.length === 0 && <p className="p-4 text-sm text-slate-500">{tr("Loading…")}</p>}
          {!loading && people.length === 0 && <p className="p-4 text-sm text-slate-500">{tr("Nobody matches. Change the Business Unit, the Department or the search.")}</p>}
          {people.map((p) => {
            return (
              <label key={p.id} className={`${ROW} cursor-pointer text-sm hover:bg-emerald-50/50`}>
                <Checkbox checked={chosen.has(p.id)} onChange={() => toggle(p)} />
                <span className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={p.fullName || "User"} src={p.avatar} tone="brand" className="h-7 w-7 shrink-0" />
                  <span className="truncate font-medium text-slate-900">{p.fullName}</span>
                </span>
                <span className="truncate text-slate-600">{p.employeeCode ?? "\u2014"}</span>
                <span className="hidden truncate text-slate-600 sm:block">{p.department ?? "\u2014"}</span>
                <span className="hidden truncate text-slate-600 sm:block">{p.position ?? "\u2014"}</span>
              </label>
            );
          })}
          </div>
          </div>
        </div>
        <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{chosen.size} {tr("selected")}</div>
        <TablePagination currentPage={page} totalPages={Math.max(1, totalPages)} totalItems={total} itemsPerPage={20} onPageChange={setPage} />
      </div>
    </div>
  );
}
