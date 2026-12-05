import { TRAINING_UNITS, TRAINING_UNIT_LABEL, type TrainingUnit } from "@/features/training-activities/shared/trainingUnits";
import { trFormat as __ariaTrFormat } from "@/i18n";
import { getCatalogLanguage } from "@/i18n/catalog";
import { keepFrame, useGroupMotion } from "@/features/training-activities/matrices/components/useGroupMotion";
import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { flagColor } from "@/utils/status";
import { useTableDragScroll } from "@/hooks/useTableDragScroll";
import { Fragment, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, MoreVertical, Search, X } from "lucide-react";
import { IconBriefcase, IconCheck, IconShieldCheck, IconTrash, IconUsersGroup } from "@tabler/icons-react";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { ReportListToolbar, type ReportSelectFilter } from "@/components/table/ReportListToolbar";
import type { TrainingMatrixRow, TrainingPosition } from "@/api/trainingActivities";
import { tr, trFormat } from "@/i18n";
import { removeRow } from "@/lib/rowRemoval";

type Line = { row: TrainingMatrixRow; index: number };
type Change = { kind: "added" | "changed"; positions: Set<string>; annual: boolean };

const keyOf = (r: TrainingMatrixRow) => (r.topicText ? `T${r.topicText.trim().replace(/\s+/g, " ").toLowerCase()}` : `D${r.documentId}`);

/** The three groups of rows of APD.0011 (SOP.0003 5.3.1): the training of the whole factory, of the department, and the SOP for each Work Position. */
const GROUPS: { id: TrainingMatrixRow["rowGroup"]; title: string; heading: string; bar: string; ink: string }[] = [
  { id: "FACTORY_GENERAL", get title() { return tr("General training of the whole factory"); }, heading: "bg-emerald-50", bar: "bg-emerald-500", ink: "text-emerald-900" },
  { id: "DEPARTMENT_GENERAL", get title() { return tr("General training of the department"); }, heading: "bg-blue-50", bar: "bg-blue-500", ink: "text-blue-900" },
  { id: "SOP", get title() { return tr("SOP for each Work Position"); }, heading: "bg-violet-50", bar: "bg-violet-500", ink: "text-violet-900" },
];

/** The icon of each training unit in the row menu: HR (people, company rules and safety), QA (quality), the related department (the job). */
const UNIT_ICON: Record<TrainingUnit, ReactNode> = {
  HR: <IconUsersGroup className="h-4 w-4" />,
  QA: <IconShieldCheck className="h-4 w-4" />,
  RELATED: <IconBriefcase className="h-4 w-4" />,
};
const rowCode = (r: TrainingMatrixRow) => (r.topicText ? "" : r.documentNumber) ?? "";
const rowName = (r: TrainingMatrixRow) => (r.topicText ? r.topicText : r.documentName) ?? "";

// Widths of the three columns that stay in view while the positions scroll; the offsets keep them side by side.
const W_NO = 48;
const W_CODE = 120;
// Below md the first columns and the annual column do not stay in view: three pinned columns would fill a phone screen and leave no room for the Work Positions.
const STICKY_NO = { left: 0 };
const STICKY_CODE = { left: W_NO };
const W_REMOVE = 40;
const W_ANNUAL = 84;
// The annual column stays at the right edge (left of the remove button while editing) so it is seen without scrolling to the end.
const stickyAnnual = (editing: boolean) => ({ right: editing ? W_REMOVE : 0 });
const STICKY_REMOVE = { right: 0 };
const STICKY_TITLE = { left: W_NO + W_CODE };
// Widths: narrower on a phone (the numbers of md are W_NO, W_CODE, 260 and W_ANNUAL, W_REMOVE).

/**
 * The matrix of a department laid out as the form APD.0011 shows it: No, Code, Subject / Title, the work positions side by side under one
 * heading, and "Annual training required (Yes / No)". Rows are in the three groups of SOP.0003 5.3.1. The first three columns and the headings stay in
 * view while the table scrolls; pointing at a cell lights its row and its position so that the crossing is easy to read.
 */
export function TrainingMatrixGrid({ rows, positions: allPositions, editing, onToggle, onAnnual, onRemove, onAllEmployees, onUnit, lockedPositionIds, baseline, baselineNo, unitFilter }: {
  /** Training Unit filter applied by the server (a version that is read, never a DRAFT); shown with the other filters. */
  unitFilter?: { value: string; onChange: (value: string) => void };
  rows: TrainingMatrixRow[];
  positions: TrainingPosition[];
  editing: boolean;
  onToggle: (index: number, positionId: string) => void;
  onAnnual: (index: number, annual: boolean) => void;
  onRemove: (index: number) => void;
  /** Quality Assurance marks a row as the GMP training a trainer must have had. */
  /** Who teaches the topic in the initial training: the button of a row goes through none, HR, QA and the related department. */
  onUnit?: (index: number, unit: TrainingUnit | null) => void;
  /** Ticks or unticks the column All employees of a row (a row that Quality Assurance requires cannot be unticked). */
  onAllEmployees?: (index: number, value: boolean) => void;
  /** The Work Positions whose column the person cannot change (senior management: built by QA, SOP.0003 5.3.1). */
  lockedPositionIds?: string[];
  /** The rows of the version this one replaces. When given, what was added, removed or changed since then is marked. */
  baseline?: TrainingMatrixRow[];
  baselineNo?: number;
}) {
  /** The menu at the end of a row while the version is edited (the same row menu as the other tables): whoever edits the draft sets the training unit (any of the three, chosen by the content, SOP.0003 5.1.1) and removes the row. */
  const menu = usePortalDropdown();
  const { scrollerRef, isDragging, dragEvents } = useTableDragScroll();
  const [search, setSearch] = useState("");
  const [hotCol, setHotCol] = useState<string>();
  const { collapsed, closing, toggle: toggleGroup } = useGroupMotion(scrollerRef);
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
  const [onlyPosition, setOnlyPosition] = useState("");
  const [onlyAnnual, setOnlyAnnual] = useState("");
  // "Only the Work Positions with a requirement": on while a version is read, off while it is edited, until the person chooses.
  const [requiredChoice, setRequiredChoice] = useState<boolean>();
  const requiredOnly = requiredChoice ?? !editing;
  const [onlyChanged, setOnlyChanged] = useState("");
  const diff = useMemo(() => {
    if (!baseline) return undefined;
    const before = new Map(baseline.map((r) => [keyOf(r), r]));
    const changes = new Map<string, Change>();
    for (const r of rows) {
      const old = before.get(keyOf(r));
      if (!old) { changes.set(keyOf(r), { kind: "added", positions: new Set(r.positionIds), annual: false }); continue; }
      const moved = new Set([...r.positionIds.filter((x) => !old.positionIds.includes(x)), ...old.positionIds.filter((x) => !r.positionIds.includes(x))]);
      const annual = old.annualRequired !== r.annualRequired;
      if (moved.size > 0 || annual) changes.set(keyOf(r), { kind: "changed", positions: moved, annual });
    }
    const now = new Set(rows.map(keyOf));
    return { changes, removed: baseline.filter((r) => !now.has(keyOf(r))) };
  }, [baseline, rows]);
  // Choosing a Work Position shows the rows of that Work Position and only its column. A position whose cells changed since the previous version stays in view with
  // "only with a requirement" (a requirement that was taken away must be seen by the reviewer); a matrix with no requirement at all shows every position.
  const positions = useMemo(() => {
    if (onlyPosition) return allPositions.filter((p) => p.id === onlyPosition);
    if (!requiredOnly) return allPositions;
    const used = new Set(rows.flatMap((r) => r.positionIds));
    diff?.changes.forEach((change) => change.positions.forEach((id) => used.add(id)));
    const shown = allPositions.filter((p) => used.has(p.id));
    return shown.length > 0 ? shown : allPositions;
  }, [allPositions, onlyPosition, requiredOnly, rows, diff]);
  const lines = useMemo<Line[]>(() => rows.map((row, index) => ({ row, index })), [rows]);
  const menuLine = menu.openId == null ? undefined : lines.find((x) => keyOf(x.row) === menu.openId);
  const needle = search.trim().toLowerCase();
  const visible = lines.filter((x) =>
    (!needle || `${rowCode(x.row)} ${rowName(x.row)}`.toLowerCase().includes(needle))
    && (!onlyPosition || x.row.positionIds.includes(onlyPosition))
    && (!onlyAnnual || x.row.annualRequired)
    && (!onlyChanged || diff?.changes.has(keyOf(x.row))));
  const filters: ReportSelectFilter[] = [
    { id: "jobRole", label: tr("Work Position"), value: onlyPosition, options: [{ label: "All", value: "" }, ...allPositions.map((p) => ({ raw: true, label: p.name, value: p.id }))], onChange: setOnlyPosition },
    { id: "annual", label: tr("Annual Training"), value: onlyAnnual, options: [{ label: "All", value: "" }, { label: tr("Annual only"), value: "yes" }], onChange: setOnlyAnnual },
    ...(unitFilter ? [{ id: "unit", label: tr("Training Unit"), value: unitFilter.value, options: [{ label: "All", value: "" }, ...TRAINING_UNITS.map((u) => ({ label: TRAINING_UNIT_LABEL[u], value: u })), { label: "No training unit", value: "NONE" }], onChange: unitFilter.onChange }] : []),
    ...(diff ? [{ id: "changes", label: "Changes", value: onlyChanged, options: [{ label: "All", value: "" }, { label: tr("Changed since the previous version"), value: "yes" }], onChange: setOnlyChanged }] : []),
  ];
  const filtered = Boolean(needle || onlyPosition || onlyAnnual || onlyChanged || unitFilter?.value);
  const shownNo = new Map(GROUPS.flatMap((g) => visible.filter((x) => x.row.rowGroup === g.id)).map((x, i) => [x.index, i + 1]));
  const perPosition = useMemo(() => Object.fromEntries(positions.map((p) => [p.id, rows.filter((r) => r.positionIds.includes(p.id)).length])), [rows, positions]);
  const span = 5 + positions.length + (editing ? 1 : 0);
  const colTint = (id: string) => (hotCol === id ? "bg-slate-100" : "");

  // The rows of each group, built once and reused while a group is only opened or closed: drawing a thousand cells again on every press made the motion start late.
  const language = getCatalogLanguage();
  const groupRows = useMemo(() => Object.fromEntries(GROUPS.map((g) => [g.id, visible.filter((x) => x.row.rowGroup === g.id).map((x) => {
                    const change = diff?.changes.get(keyOf(x.row));
                    return (
                    <TableMarkup.Row key={keyOf(x.row)} data-table-row={keyOf(x.row)} data-matrix-group={g.id} className="group">
                      <TableMarkup.Cell style={STICKY_NO} className="w-8 min-w-8 md:w-12 md:min-w-12 md:sticky z-20 border-b border-r border-slate-200 bg-white px-2 text-center text-xs tabular-nums text-slate-500 group-hover:bg-slate-50"><div className="py-1.5">{shownNo.get(x.index)}</div></TableMarkup.Cell>
                      <TableMarkup.Cell style={STICKY_CODE} className="w-[84px] min-w-[84px] md:w-[120px] md:min-w-[120px] md:sticky z-20 border-b border-r border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 md:px-3 md:text-xs group-hover:bg-slate-50"><div className="py-1.5">{rowCode(x.row) || <span aria-hidden="true" className="text-slate-400">—</span>}</div></TableMarkup.Cell>
                      <TableMarkup.Cell style={STICKY_TITLE} className="w-36 min-w-36 md:w-[260px] md:min-w-[260px] md:sticky matrix-edge-left z-20 border-b border-r border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-900 md:px-3 md:text-xs group-hover:bg-slate-50"><div className="whitespace-normal py-1.5 leading-snug">{x.row.trainingUnit && <span className="mb-0.5 mr-1.5 inline-block max-w-full rounded-lg bg-violet-100 px-2 py-0.5 text-left align-middle text-[10px] font-semibold leading-snug text-violet-800">{tr(TRAINING_UNIT_LABEL[x.row.trainingUnit])}</span>}{change?.kind === "added" && <span className="mr-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">{tr("New")}</span>}{rowName(x.row)}</div></TableMarkup.Cell>
                      <TableMarkup.Cell className="border-b border-r border-slate-200 bg-white p-0 text-center group-hover:bg-slate-50">
                        {editing ? (
                          <button type="button" role="checkbox" aria-checked={Boolean(x.row.allEmployees)} aria-label={trFormat("All employees: {code} {name}", { code: rowCode(x.row), name: rowName(x.row) })} onClick={() => onAllEmployees?.(x.index, !x.row.allEmployees)}
                            className="mx-auto flex h-8 w-9 md:h-9 md:w-11 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                            <span className={`flex h-5 w-5 items-center justify-center rounded-full border transition-all ${x.row.allEmployees ? "border-emerald-600 bg-emerald-500 text-white shadow-sm" : "border-slate-300 bg-white text-transparent hover:border-emerald-400"}`}><Check className="h-3 w-3" strokeWidth={3} /></span>
                          </button>
                        ) : (
                          <span className="mx-auto flex h-8 w-9 md:h-9 md:w-11 items-center justify-center" aria-label={x.row.allEmployees ? tr("All employees") : tr("Not for all employees")}>
                            {x.row.allEmployees ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-3 w-3" strokeWidth={3} /></span> : <span className="h-1 w-1 rounded-full bg-slate-300" />}
                          </span>
                        )}
                      </TableMarkup.Cell>
                      {positions.map((p) => {
                        const on = x.row.positionIds.includes(p.id);
                        return (
                          <TableMarkup.Cell key={p.id} onMouseEnter={() => setHotCol(p.id)} className={`border-b border-r border-slate-200 p-0 text-center group-hover:bg-slate-50 ${colTint(p.id)} ${change?.kind === "changed" && change.positions.has(p.id) ? "outline outline-2 -outline-offset-2 outline-amber-400" : ""}`}>
                            {editing && !x.row.allEmployees && !lockedPositionIds?.includes(p.id) ? (
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={on}
                                aria-label={`${rowCode(x.row)} ${rowName(x.row)} — ${p.name}`}
                                onClick={() => onToggle(x.index, p.id)}
                                className="mx-auto flex h-8 w-9 md:h-9 md:w-11 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                              >
                                <span className={`flex h-5 w-5 items-center justify-center rounded-full border transition-all ${on ? "scale-100 border-emerald-600 bg-emerald-500 text-white shadow-sm" : "border-slate-300 bg-white text-transparent hover:border-emerald-400"}`}><Check className="h-3 w-3" strokeWidth={3} /></span>
                              </button>
                            ) : (
                              <span className="mx-auto flex h-8 w-9 md:h-9 md:w-11 items-center justify-center" aria-label={on ? "Required" : tr("Not required")}>
                                {on ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-3 w-3" strokeWidth={3} /></span> : <span className="h-1 w-1 rounded-full bg-slate-300" />}
                              </span>
                            )}
                          </TableMarkup.Cell>
                        );
                      })}
                      <TableMarkup.Cell style={stickyAnnual(editing)} className={`w-16 min-w-16 md:w-[84px] md:min-w-[84px] md:sticky md:shadow-[inset_1px_0_0_0_#e2e8f0] matrix-edge-right z-20 border-b border-r border-slate-200 bg-white px-3 text-center group-hover:bg-slate-50 ${change?.annual ? "outline outline-2 -outline-offset-2 outline-amber-400" : ""}`}>
                        {editing ? (
                          <button type="button" role="switch" aria-checked={x.row.annualRequired} aria-label={__ariaTrFormat("Annual training required: {v1}", { v1: rowName(x.row) })} onClick={() => onAnnual(x.index, !x.row.annualRequired)}
                            className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                            {x.row.annualRequired ? <Badge color={flagColor(true)} className="min-w-10 justify-center">Yes</Badge> : <span className="inline-flex min-w-10 justify-center rounded-full py-0.5 text-slate-400 hover:bg-slate-100">—</span>}
                          </button>
                        ) : (
                          x.row.annualRequired ? <Badge color={flagColor(true)} className="min-w-10 justify-center">Yes</Badge> : <span className="text-slate-400" title={tr("No")}><span aria-hidden="true">—</span><span className="sr-only">{tr("No")}</span></span>
                        )}
                      </TableMarkup.Cell>
                      {editing && <TableMarkup.Cell style={STICKY_REMOVE} className="w-10 min-w-10 md:sticky md:shadow-[inset_1px_0_0_0_#e2e8f0] z-20 border-b border-r border-slate-200 bg-white px-2 text-center group-hover:bg-slate-50"><div className="py-1"><button type="button" ref={menu.getRef(keyOf(x.row))} aria-label={tr("More actions")} className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200 md:h-8 md:w-8" onClick={(event) => menu.toggle(keyOf(x.row), event)}><MoreVertical className="h-4 w-4" /></button></div></TableMarkup.Cell>}
                    </TableMarkup.Row>
                    );
  })])) as Record<string, ReactNode>,
  // eslint-disable-next-line react-hooks/exhaustive-deps -- everything a row is drawn from; `visible` and `shownNo` follow from rows and the filters listed here
  [rows, positions, diff, editing, hotCol, needle, onlyPosition, onlyAnnual, onlyChanged, lockedPositionIds, onToggle, onAnnual, onAllEmployees, menu.openId, menu.toggle, menu.getRef, language]);

  return (
    <ReportListToolbar
      framed={false}
      flush
      bare
      searchPlaceholder={tr("Search a Training Topic or an SOP…")}
      search={search}
      onSearch={setSearch}
      filters={filters}
      hasActiveFilters={Boolean(needle || onlyPosition || onlyAnnual || onlyChanged || unitFilter?.value)}
      onClear={() => { setSearch(""); setOnlyPosition(""); setOnlyAnnual(""); setOnlyChanged(""); unitFilter?.onChange(""); }}
    >
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2 text-xs text-slate-500">
        <div className="min-w-0 flex-1">
          {diff && (
            <>
              <p>{trFormat("Compared with version {version}: {added} added, {removed} removed, {changed} changed. Changed cells have an amber ring.", { version: baselineNo, added: [...diff.changes.values()].filter((c) => c.kind === "added").length, removed: diff.removed.length, changed: [...diff.changes.values()].filter((c) => c.kind === "changed").length })}</p>
              {diff.removed.length > 0 && <p className="mt-1">{trFormat("Removed: {list}", { list: diff.removed.map((r) => `${rowCode(r)} ${rowName(r)}`.trim()).join("; ") })}</p>}
            </>
          )}
        </div>
        <label className="flex shrink-0 items-center gap-2 text-slate-700">
          <Checkbox checked={requiredOnly} onChange={setRequiredChoice} />
          {tr("Only Work Positions with a requirement")}
        </label>
      </div>

      <div ref={scrollerRef} {...dragEvents} className={`max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm [container-type:inline-size] ${isDragging ? "cursor-grabbing select-none" : "cursor-grab"}`} onMouseLeave={() => { dragEvents.onMouseLeave(); setHotCol(undefined); }}>
        <TableMarkup.Root className={`w-max min-w-full border-separate border-spacing-0 text-sm ${editing ? "[--matrix-fixed-width:460px] md:[--matrix-fixed-width:648px]" : "[--matrix-fixed-width:420px] md:[--matrix-fixed-width:608px]"}`} style={{ "--matrix-role-count": Math.max(positions.length, 1) } as React.CSSProperties}>
          <TableMarkup.ColumnGroup>
            <TableMarkup.Column /><TableMarkup.Column /><TableMarkup.Column /><TableMarkup.Column />
            {Array.from({ length: Math.max(positions.length, 1) }, (_, index) => (
              <TableMarkup.Column key={index} className="w-[max(80px,calc((100cqw-var(--matrix-fixed-width))/var(--matrix-role-count)))] md:w-[max(112px,calc((100cqw-var(--matrix-fixed-width))/var(--matrix-role-count)))]" />
            ))}
            <TableMarkup.Column />
            {editing && <TableMarkup.Column />}
          </TableMarkup.ColumnGroup>
          <TableMarkup.Head className="sticky top-0 z-30">
            <TableMarkup.Row>
              <TableMarkup.HeaderCell rowSpan={2} style={STICKY_NO} className="w-8 min-w-8 md:w-12 md:min-w-12 md:sticky z-40 border-b border-r border-slate-200 bg-slate-50 px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-wide md:px-2 md:text-xs text-slate-600">{tr("No.")}</TableMarkup.HeaderCell>
              <TableMarkup.HeaderCell rowSpan={2} style={STICKY_CODE} className="w-[84px] min-w-[84px] md:w-[120px] md:min-w-[120px] md:sticky z-40 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide md:px-3 md:text-xs text-slate-600">{tr("Code")}</TableMarkup.HeaderCell>
              <TableMarkup.HeaderCell rowSpan={2} style={STICKY_TITLE} className="w-36 min-w-36 md:w-[260px] md:min-w-[260px] md:sticky matrix-edge-left z-40 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wide md:px-3 md:text-xs text-slate-600">{tr("Subject / Title")}</TableMarkup.HeaderCell>
              <TableMarkup.HeaderCell rowSpan={2} title={tr("Every employee of the department, with or without a Work Position")} className="w-24 min-w-24 max-w-24 border-b border-r border-slate-200 bg-blue-50 px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-normal text-blue-900 md:text-xs">{tr("All")}<br />{tr("employees")}</TableMarkup.HeaderCell>
              <TableMarkup.HeaderCell colSpan={Math.max(positions.length, 1)} className="border-b border-r border-slate-200 bg-emerald-100 py-1.5 text-center text-xs font-semibold uppercase tracking-wide text-emerald-900"><span className={`sticky left-0 block w-[min(100%,100cqw)] whitespace-nowrap text-center md:left-[428px] ${editing ? "md:w-[min(100%,calc(100cqw-580px))]" : "md:w-[min(100%,calc(100cqw-540px))]"}`}>{tr("Work Position")}</span></TableMarkup.HeaderCell>
              <TableMarkup.HeaderCell rowSpan={2} style={stickyAnnual(editing)} className="w-16 min-w-16 md:w-[84px] md:min-w-[84px] md:sticky md:shadow-[inset_1px_0_0_0_#e2e8f0] matrix-edge-right z-40 border-b border-r border-slate-200 bg-amber-50 px-0.5 py-2 text-center text-[10px] font-semibold uppercase tracking-wide md:px-1 md:text-xs text-amber-900">{tr("Annual training required")}</TableMarkup.HeaderCell>
              {editing && <TableMarkup.HeaderCell rowSpan={2} style={STICKY_REMOVE} className="w-10 min-w-10 md:sticky md:shadow-[inset_1px_0_0_0_#e2e8f0] z-40 border-b border-r border-slate-200 bg-slate-50 px-2"><span className="sr-only">{tr("Actions")}</span></TableMarkup.HeaderCell>}
            </TableMarkup.Row>
            <TableMarkup.Row>
              {positions.map((p) => (
                <TableMarkup.HeaderCell key={p.id} onMouseEnter={() => setHotCol(p.id)} title={p.name} className={`w-20 min-w-20 border-b border-r border-slate-200 px-1 py-2 align-middle md:w-28 md:min-w-28 md:px-2 ${hotCol === p.id ? "bg-emerald-100" : "bg-emerald-50"}`}>
                  <div className="flex min-h-12 w-full md:min-h-14 items-center justify-center">
                    <span className="whitespace-normal break-words text-center text-[10px] font-semibold leading-4 text-emerald-900 md:text-[11px] [overflow-wrap:anywhere]">{p.name}{p.seniorManagement ? " (QA)" : ""}</span>
                  </div>
                </TableMarkup.HeaderCell>
              ))}
            </TableMarkup.Row>
          </TableMarkup.Head>
          <TableMarkup.Body>
            {GROUPS.map((g) => {
              const part = visible.filter((x) => x.row.rowGroup === g.id);
              if (part.length === 0 && (filtered || rows.length > 0)) return null;
              const closed = collapsed.includes(g.id);
              return (
                <Fragment key={g.id}>
                  <TableMarkup.Row data-matrix-heading={g.id}>
                    {/* the heading of a group stays under the head of the table while its rows scroll; the next heading takes its place */}
                    <TableMarkup.Cell colSpan={span} className={`sticky top-[var(--matrix-head,0px)] z-[28] border-b border-slate-200 px-3 py-2 ${g.heading}`}>
                      <div className="sticky left-3 flex w-[min(100%,56rem)] flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <span aria-hidden="true" className="matrix-edge-left pointer-events-none absolute -bottom-2 -top-2 left-[416px] hidden w-0 md:block" />
                        <span aria-hidden="true" className={`h-4 w-1 self-center rounded-full ${g.bar}`} />
                        <button type="button" aria-expanded={!closed && closing !== g.id} aria-label={`${closed ? tr("Expand") : tr("Collapse")} ${tr(g.title)}`} onClick={() => toggleGroup(g.id)} className={`self-center ${g.ink}`}><span className={`block transition-transform duration-[400ms] ease-in-out motion-reduce:transition-none ${closed || closing === g.id ? "-rotate-90" : ""}`}><ChevronDown className="h-4 w-4" /></span></button>
                        <span className={`text-xs font-semibold ${g.ink}`}>{tr(g.title)}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-2xs font-medium text-slate-700">{part.length}</span>
                      </div>
                    </TableMarkup.Cell>
                  </TableMarkup.Row>
                  {part.length === 0 && !closed && <TableMarkup.Row key="empty" data-matrix-group={g.id}><TableMarkup.Cell colSpan={span} className="px-4 text-xs text-slate-400"><div className="py-3">{tr("No row in this group.")}</div></TableMarkup.Cell></TableMarkup.Row>}
                  {!closed && groupRows[g.id]}
                </Fragment>
              );
            })}
            <TableMarkup.Row data-matrix-fill aria-hidden="true">
              <TableMarkup.Cell colSpan={span} className="h-0 p-0" />
            </TableMarkup.Row>
          </TableMarkup.Body>
          <TableMarkup.Foot className="sticky bottom-0 z-30">
            <TableMarkup.Row>
              <TableMarkup.Cell colSpan={3} style={{ left: 0 }} className="md:sticky matrix-edge-left z-40 border-r border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">{tr("Rows required of the Work Position")}</TableMarkup.Cell>
              <TableMarkup.Cell aria-hidden="true" className="border-r border-slate-200 bg-slate-50" />
              {positions.map((p) => <TableMarkup.Cell key={p.id} className={`border-r border-slate-200 py-2 text-center text-xs font-semibold tabular-nums text-slate-700 ${hotCol === p.id ? "bg-slate-200" : "bg-slate-50"}`}>{perPosition[p.id]}</TableMarkup.Cell>)}
              <TableMarkup.Cell style={stickyAnnual(editing)} className="w-16 min-w-16 md:w-[84px] md:min-w-[84px] md:sticky md:shadow-[inset_1px_0_0_0_#e2e8f0] matrix-edge-right z-20 border-r border-slate-200 bg-slate-50 px-3 py-2 text-center text-xs font-semibold tabular-nums text-slate-600">{rows.filter((r) => r.annualRequired).length}</TableMarkup.Cell>
              {editing && <TableMarkup.Cell style={STICKY_REMOVE} className="w-10 min-w-10 md:sticky md:shadow-[inset_1px_0_0_0_#e2e8f0] z-20 border-r border-slate-200 bg-slate-50" />}
            </TableMarkup.Row>
          </TableMarkup.Foot>
        </TableMarkup.Root>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
        <p>{rows.length === 1 ? trFormat("{count} row", { count: rows.length }) : trFormat("{count} rows", { count: rows.length })} × {positions.length < allPositions.length ? trFormat("{shown} of {total} work positions shown", { shown: positions.length, total: allPositions.length }) : allPositions.length === 1 ? trFormat("{count} work position", { count: allPositions.length }) : trFormat("{count} work positions", { count: allPositions.length })}</p>
        <span className="inline-flex items-center gap-1.5 text-slate-600"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>{tr("The Work Position must be trained on this row")}</span>
      </div>
      {filtered && visible.length === 0 && <p className="text-sm text-slate-500">{tr("Nothing matches the search or the filters.")}</p>}
      <PortalDropdownMenu isOpen={editing && !!menuLine} onClose={menu.close} position={menu.position} minWidth={260}>
        {menuLine && (
          <div className="py-1">
            {onUnit && TRAINING_UNITS.map((unit) => (
              <DropdownMenuItem key={unit} icon={UNIT_ICON[unit]} onClick={() => { onUnit(menuLine.index, menuLine.row.trainingUnit === unit ? null : unit); menu.close(); }}>
                <span className="flex items-center gap-2">
                  {trFormat("Training unit: {unit}", { unit: tr(TRAINING_UNIT_LABEL[unit]) })}
                  {menuLine.row.trainingUnit === unit && <IconCheck className="h-4 w-4 text-emerald-600" aria-label={tr("Selected")} />}
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem icon={<IconTrash className="h-4 w-4" />} onClick={() => { const { index, row } = menuLine; menu.close(); removeRow(keyOf(row), () => onRemove(index)); }}>
              {tr("Remove row")}
            </DropdownMenuItem>
          </div>
        )}
      </PortalDropdownMenu>
    </div>
    </ReportListToolbar>
  );
}
