import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormField, Input, Textarea } from "@/components/ui/form/ResponsiveForm";
import { FormModal } from "@/components/ui/modal/FormModal";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useToast } from "@/components/ui/toast/Toast";
import { RequiredPeopleDialog } from "@/features/training-activities/matrices/RequiredPeopleDialog";
import { when } from "@/features/training-activities/shared/trainingLabels";
import { dictionaryApi } from "@/services/api/dictionary";
import { distributionApi, type DistributionLine, type DistributionList } from "@/services/api/distribution";
import { tr } from "@/i18n";

const STAGE_LABEL: Record<string, string> = {
  ASSESSMENT_PENDING: "Pending Impact Assessment",
  LIST_PENDING: "Pending List of People",
  MATRIX_PENDING: "Pending Matrix Update",
  DONE: "Done",
};

type Department = { id: string; name: string; head?: string | null };

/** What the server said, in its own words when it has them (the refusals of the Distribution List are sentences), else a general sentence. */
function serverMessage(error: unknown): string {
  const message = (error as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
  return message && message.trim() ? message : tr("The action could not be completed. Check the data and try again.");
}

/**
 * The departments to tick, one row each: the person ticks the departments the document is distributed to. The department that owns the document is always ticked and cannot be unticked;
 * `fixed` are departments that are already on the list of a revision whose approval is complete (they can no longer be taken off).
 */
function DepartmentPicker({ departments, selected, ownerId, ownerFixed = true, fixed, disabled, onChange }: {
  departments: Department[]; selected: Set<string>; ownerId?: string;
  /** false while the document is being created: nothing is ticked for the person, the department of the document included. */
  ownerFixed?: boolean; fixed?: Set<string>; disabled?: boolean; onChange: (ids: string[]) => void;
}) {
  const fixedOwner = ownerFixed ? ownerId : undefined;
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange([...next]);
  };
  const free = departments.filter((d) => d.id !== fixedOwner && !fixed?.has(d.id));
  const allFree = free.length > 0 && free.every((d) => selected.has(d.id));
  const toggleAll = () => {
    const next = new Set(selected);
    for (const d of free) { if (allFree) next.delete(d.id); else next.add(d.id); }
    onChange([...next]);
  };
  const ROW = "grid grid-cols-[2rem_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-3 px-3 py-2";
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="max-h-[340px] overflow-auto">
        <div className={`${ROW} sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500`}>
          <label aria-label={tr("Select all departments")} className="flex"><Checkbox checked={allFree} onChange={toggleAll} disabled={disabled || free.length === 0} /></label>
          <span>{tr("Department")}{departments.length > 0 ? ` (${departments.length})` : ""}</span>
          <span>{tr("Department Head")}</span>
        </div>
        <div className="divide-y divide-slate-100">
          {departments.map((d) => {
            const locked = d.id === fixedOwner || !!fixed?.has(d.id);
            return (
              <label key={d.id} className={`${ROW} text-sm ${locked || disabled ? "cursor-default" : "cursor-pointer hover:bg-emerald-50/50"}`}>
                <Checkbox checked={selected.has(d.id) || d.id === fixedOwner} onChange={() => toggle(d.id)} disabled={disabled || locked} aria-label={`${tr("Select")} ${d.name}`} />
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-slate-900">{d.name}</span>
                  {d.id === ownerId && <Badge color="slate">{tr("Owns the document")}</Badge>}
                </span>
                <span className={`truncate ${d.head ? "text-slate-600" : "text-amber-700"}`}>{d.head || tr("No Department Head")}</span>
              </label>
            );
          })}
          {departments.length === 0 && <p className="p-4 text-sm text-slate-500">{tr("Loading…")}</p>}
        </div>
      </div>
      <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{new Set([...selected, ...(fixedOwner ? [fixedOwner] : [])]).size} {tr("selected")}</div>
    </div>
  );
}

/** The departments of the active dictionary, with their heads (read once). */
function useDepartments(): { departments: Department[] } {
  const [departments, setDepartments] = useState<Department[]>([]);
  useEffect(() => {
    let alive = true;
    dictionaryApi.getDepartments()
      .then((items) => alive && setDepartments(items.filter((d) => d.isActive !== false).map((d) => ({ id: d.id, name: d.name, head: d.departmentHeadName ?? null }))))
      .catch(() => alive && setDepartments([]));
    return () => { alive = false; };
  }, []);
  return { departments };
}

/**
 * The dialog that edits the Distribution List: the departments to tick and, once the approval is complete, the reason. It saves by itself and hands the saved list to `onSaved`. Only a person
 * who holds the permission to manage the Distribution List is offered it (the server says so with `canAdd`).
 */
function DistributionEditDialog({ isOpen, data, departments, ownerId, documentId, onClose, onSaved }: {
  isOpen: boolean; data: DistributionList | null; departments: Department[]; ownerId?: string; documentId?: string | null; onClose: () => void; onSaved: (result: DistributionList) => void;
}) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = data?.lines ?? [];
  useEffect(() => {
    if (!isOpen) return;
    setDraft((data?.lines ?? []).map((l) => l.departmentId));
    setReason("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);
  const addOnly = data?.mode === "ADD_ONLY";
  const fixed = new Set(addOnly ? lines.map((l) => l.departmentId) : lines.filter((l) => l.stage && l.stage !== "ASSESSMENT_PENDING").map((l) => l.departmentId));
  const save = async () => {
    setBusy(true);
    try {
      const ids = [...new Set([...draft, ...(ownerId ? [ownerId] : [])])];
      const result = data?.revisionId ? await distributionApi.saveForRevision(data.revisionId, ids, addOnly ? reason.trim() : undefined) : await distributionApi.saveForDocument(documentId as string, ids);
      onSaved(result);
      showToast({ type: "success", title: tr("Distribution List saved"), message: tr("The departments that were added are told that the document waits for their assessment.") });
    } catch (e) {
      showToast({ type: "error", title: tr("The Distribution List was not saved"), message: serverMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={tr("Edit Distribution List")}
      confirmText={tr("Save")}
      size="2xl"
      isLoading={busy}
      confirmDisabled={addOnly && !reason.trim()}
      onConfirm={() => void save()}
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-500">
          {addOnly
            ? tr("The approval is complete: a department can be added, with a reason that stays in the Audit Trail. A department cannot be taken off.")
            : tr("Until the approval is complete the list can be changed. A department that has assessed cannot be taken off.")}
        </p>
        <DepartmentPicker departments={departments} selected={new Set(draft)} ownerId={ownerId} fixed={fixed} onChange={setDraft} />
        {addOnly && <FormField label={tr("Reason")} required><Textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>}
      </div>
    </FormModal>
  );
}

/** The number of days of the training: the Document Control Officer chooses it (SOP.0001 5.3.1), or leaves the default of Training Properties. */
function TrainingDaysDialog({ isOpen, data, documentId, onClose, onSaved }: {
  isOpen: boolean; data: DistributionList | null; documentId?: string | null; onClose: () => void; onSaved: (result: DistributionList) => void;
}) {
  const { showToast } = useToast();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (isOpen) setValue(data?.trainingDaysOverride != null ? String(data.trainingDaysOverride) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);
  const number = value.trim() === "" ? null : Number(value);
  const invalid = number !== null && (!Number.isInteger(number) || number < 1 || number > 365);
  const save = async () => {
    setBusy(true);
    try {
      onSaved(await distributionApi.saveTrainingDays({ documentId: data?.documentId ?? documentId, revisionId: data?.revisionId }, number));
      showToast({ type: "success", title: tr("Training period saved"), message: "" });
    } catch (e) {
      showToast({ type: "error", title: tr("The training period was not saved"), message: serverMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormModal isOpen={isOpen} onClose={onClose} title={tr("Training Period (Days)")} confirmText={tr("Save")} size="md" isLoading={busy} confirmDisabled={invalid} onConfirm={() => void save()}>
      <div className="space-y-3">
        <p className="text-xs text-slate-500">{tr("The number of days the departments have to train the people, counted from the day the revision is approved. Leave it empty to use the default of Training Properties.")}</p>
        <FormField label={tr("Training Period (Days)")} hint={`${tr("Default")}: ${data?.trainingDaysDefault ?? 10}`} error={invalid ? tr("Enter a whole number from 1 to 365.") : undefined}>
          <Input type="number" inputMode="numeric" min={1} max={365} step={1} value={value} placeholder={String(data?.trainingDaysDefault ?? 10)} onChange={(e) => setValue(e.target.value)} />
        </FormField>
      </div>
    </FormModal>
  );
}

export interface DistributionListTabProps {
  /** The document (its draft, or the next revision) and/or the revision whose list is shown. */
  documentId?: string | null;
  revisionId?: string | null;
  /** A controlled-document template is not distributed. */
  isTemplate?: boolean;
  /**
   * The form that keeps the selection (a document being created or edited, the next revision being configured): the ids ticked, and what to do when they change. The list is saved with
   * the form, not by this tab.
   */
  selectedIds?: string[];
  onSelectedChange?: (ids: string[], names: string[]) => void;
  /** The department chosen in General Information: always on the list. */
  ownerDepartmentId?: string;
  /** Tells the form what the server holds, once it was read (the ids and names of the departments on the saved list). */
  onLoaded?: (ids: string[], names: string[]) => void;
  readOnly?: boolean;
  /** false for a document that is being created and was not saved yet: nothing is ticked beforehand, the person ticks the departments (the department of the document included). Default true. */
  ownerFixed?: boolean;
}

/**
 * The Distribution List of a document or revision. The Document Control Officer ticks the departments the document is distributed to instead of ticking "Requires Training": the head of each
 * department assesses the impact of the document on the training matrix (SOP.0003 5.3.1) and, when training is needed, sends Document Control the list of the people to be trained (5.3.4). The
 * table shows where each department stands; the approval of the revision is completed when every department is done.
 */
export function DistributionListTab({ documentId, revisionId, isTemplate = false, selectedIds, onSelectedChange, ownerDepartmentId, onLoaded, readOnly = false, ownerFixed = true }: DistributionListTabProps) {
  const [data, setData] = useState<DistributionList | null>(null);
  const { departments } = useDepartments();
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [editingDays, setEditingDays] = useState(false);
  const [viewingPeople, setViewingPeople] = useState<DistributionLine>();
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const formMode = !!onSelectedChange;

  const load = useCallback(async () => {
    if (isTemplate || (!documentId && !revisionId)) { setData(null); return; }
    try {
      const result = revisionId ? await distributionApi.forRevision(revisionId) : await distributionApi.forDocument(documentId as string);
      setData(result);
      setError("");
      loaded.current?.(result.lines.map((l) => l.departmentId), result.lines.map((l) => l.departmentName));
    } catch (e) {
      setError(serverMessage(e));
    }
  }, [documentId, revisionId, isTemplate]);
  useEffect(() => { void load(); }, [load]);

  const owner = ownerDepartmentId || data?.departmentId || undefined;
  const nameOf = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);

  const columns: DataTableColumn<DistributionLine>[] = [
    { id: "rowNo", header: "No.", locked: true, cell: (_r, i) => i + 1 },
    { id: "department", header: tr("Department"), cell: (r) => <span className="flex items-center gap-2 font-medium text-slate-900">{r.departmentName}{r.locked && <Badge color="slate">{tr("Owns the document")}</Badge>}</span> },
    { id: "head", header: tr("Department Head"), cell: (r) => (r.headName ? (r.headActive ? r.headName : `${r.headName} (${tr("inactive")})`) : <span className="text-amber-700">{tr("No Department Head")}</span>) },
    { id: "assessment", header: tr("Impact Assessment"), cell: (r) => (r.stage ? <Badge color={statusColor(r.stage)}>{tr(STAGE_LABEL[r.stage] ?? r.stage)}</Badge> : "—") },
    { id: "training", header: tr("Training"), cell: (r) => (r.impactStatus === undefined || (r.impactStatus === "PENDING" && !r.outcome) ? "—" : r.needsTraining ? tr("Training needed") : tr("No training needed")) },
    // the count opens the names (the list the department sent): Document Control sees who must be trained
    { id: "people", header: tr("People to Be Trained"), cell: (r) => (r.needsTraining
      ? (r.requiredCount ?? 0) > 0
        ? <button type="button" className="font-medium text-emerald-600 underline-offset-2 hover:text-emerald-700 hover:underline" onClick={() => setViewingPeople(r)}>{String(r.requiredCount)}</button>
        : "0"
      : "—") },
    { id: "sent", header: tr("List Sent to Document Control"), cell: (r) => (r.listSubmittedAt ? when(r.listSubmittedAt) : r.needsTraining ? tr("Not sent") : "—") },
    { id: "number", header: tr("Training Number"), cell: (r) => r.trainingNumber ?? "—" },
  ];

  const lines = data?.lines ?? [];
  const picked = new Set(selectedIds ?? []);
  // the departments without an active head: those of the saved list, or, while the person is ticking, those ticked
  const noHead = formMode
    ? departments.filter((d) => (picked.has(d.id) || (ownerFixed && d.id === owner)) && !d.head).map((d) => d.name)
    : lines.filter((l) => !l.headName || !l.headActive).map((l) => l.departmentName);
  const intro = tr("The departments this document is distributed to. The head of each department assesses the impact of the document on the training matrix (SOP.0003 5.3.1) and, when training is needed, sends Document Control the list of the people to be trained. The department of the document is always on the list.");

  if (isTemplate) {
    return <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{tr("A controlled document template is not distributed and needs no training.")}</p>;
  }

  const startEdit = () => setEditing(true);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">{tr("Distribution List")}{lines.length ? ` (${lines.length})` : ""}</h3>
          <p className="max-w-3xl text-xs text-slate-500">{intro}</p>
        </div>
        {!formMode && !readOnly && data?.canAdd && <Button size="sm" variant="default" onClick={startEdit}>{tr("Edit Distribution List")}</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!formMode && data?.trainingDays != null && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="text-slate-500">{tr("Training Period (Days)")}</span>
          <span className="font-semibold text-slate-900">{data.trainingDays}</span>
          <span className="text-xs text-slate-500">{data.trainingDaysOverride != null ? tr("Chosen for this document") : tr("Default of Training Properties")}</span>
          {!readOnly && data.canEditTrainingDays && <Button size="sm" variant="outline" onClick={() => setEditingDays(true)}>{tr("Change")}</Button>}
        </div>
      )}
      {formMode ? (
        <DepartmentPicker
          departments={departments}
          selected={picked}
          ownerId={owner}
          ownerFixed={ownerFixed}
          disabled={readOnly}
          onChange={(ids) => onSelectedChange?.(ids, ids.map((id) => nameOf.get(id) ?? id))}
        />
      ) : null}
      {formMode && !ownerFixed && !readOnly && picked.size === 0 && (
        <p role="status" className="text-xs font-medium text-amber-700">{tr("Tick at least one department to go on. Nothing is ticked for you.")}</p>
      )}
      {noHead.length > 0 && (
        <WarningBanner variant="warning" description={`${noHead.join(", ")}: ${tr("has no active Department Head. The notice goes to the people of the department who may assess, and nobody may be told if there is none.")}`} />
      )}
      {lines.length > 0 || !formMode ? (
        <DataTable
          rows={lines}
          getRowKey={(r) => r.id}
          columns={columns}
          emptyState={<TableEmptyState title={tr("No department yet")} description={tr("The department of the document is put on the list when the document is saved.")} />}
        />
      ) : null}
      <TrainingDaysDialog isOpen={editingDays} data={data} documentId={documentId} onClose={() => setEditingDays(false)} onSaved={(result) => { setData(result); setEditingDays(false); }} />
      <DistributionEditDialog
        isOpen={editing}
        data={data}
        departments={departments}
        ownerId={owner}
        documentId={documentId}
        onClose={() => setEditing(false)}
        onSaved={(result) => {
          setData(result);
          loaded.current?.(result.lines.map((l) => l.departmentId), result.lines.map((l) => l.departmentName));
          setEditing(false);
        }}
      />
      {viewingPeople && (
        <RequiredPeopleDialog
          readOnly
          line={{ id: viewingPeople.id, departmentName: viewingPeople.departmentName, documentNumber: null, documentName: null, revisionNumber: null }}
          onClose={() => setViewingPeople(undefined)}
          onChanged={() => undefined}
        />
      )}
    </div>
  );
}
