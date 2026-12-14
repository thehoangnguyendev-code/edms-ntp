import { dataText } from "@/components/ui/dataText";
import { useCallback, useEffect, useMemo, useState } from "react";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { Drawer } from "@/components/ui/drawer";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormField } from "@/components/ui/form/responsiveForm";
import { FormModal } from "@/components/ui/modal/FormModal";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useToast } from "@/components/ui/toast/Toast";
import { trainingError, trainingFollowUpApi, type TrainingImpactRow, type TrainingPerson, type TrainingRequiredList, type TrainingRequiredPerson, type TrainingWorkPosition } from "@/api/trainingActivities";
import { ProposedParticipantsPicker, type PeopleSource } from "@/components/training/ProposedParticipantsPicker";
import { Input, Textarea } from "@/components/training/trainingFields";
import { statusChange, when } from "@/utils/labels/trainingLabels";
import { tr, trFormat, trPlural } from "@/i18n";

/** The Work Positions of a person, the named ones first (the server sends them as JSON text). */
export function workPositionsOf(person: Pick<TrainingRequiredPerson, "workPositions">): TrainingWorkPosition[] {
  let list: unknown = person.workPositions;
  if (typeof list === "string") { try { list = JSON.parse(list); } catch { list = []; } }
  return (Array.isArray(list) ? (list as TrainingWorkPosition[]) : []).slice().sort((a, b) => Number(b.named) - Number(a.named) || a.name.localeCompare(b.name));
}

/**
 * The Work Positions the assessment named that the person holds (green: they are why the person is on the list); the other positions the person holds are only counted ("+N", the names on hover),
 * because a person may hold many. The job title is another column.
 */
export function WorkPositionBadges({ person }: { person: Pick<TrainingRequiredPerson, "workPositions" | "fullName" | "email"> }) {
  const [open, setOpen] = useState(false);
  const positions = workPositionsOf(person);
  const named = positions.filter((w) => w.named);
  const others = positions.filter((w) => !w.named);
  if (positions.length === 0) return <span className="text-slate-500">—</span>;
  return (
    <div className="flex max-w-64 flex-wrap items-center gap-1 whitespace-normal">
      {named.map((w) => <Badge key={w.name} color="emerald">{w.name}</Badge>)}
      {others.length > 0 && (
        <button type="button" className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500" aria-label={trFormat("Show the {count} Work Positions of {name}", { count: positions.length, name: person.fullName })} onClick={() => setOpen(true)}>
          <Badge color="slate">{named.length === 0 ? others.length : `+${others.length}`}</Badge>
        </button>
      )}
      {open && <WorkPositionsDrawer person={person} positions={positions} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Every Work Position a person holds, in a drawer: the ones the assessment named first, then the others, searchable when the person holds many. */
function WorkPositionsDrawer({ person, positions, onClose }: { person: Pick<TrainingRequiredPerson, "fullName" | "email">; positions: TrainingWorkPosition[]; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const shown = query ? positions.filter((w) => w.name.toLowerCase().includes(query)) : positions;
  const named = shown.filter((w) => w.named);
  const others = shown.filter((w) => !w.named);
  return (
    <Drawer title={tr("Work Positions")} subtitle={[person.fullName, person.email].filter(Boolean).join(" · ")} onClose={onClose}>
      <div className="space-y-4 text-sm">
        {positions.length > 10 && <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Search Work Positions…")} aria-label={tr("Search Work Positions…")} />}
        <p className="text-slate-600">{trFormat("{count} Work Positions", { count: positions.length })}</p>
        {named.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase text-slate-500">{tr("Named in the assessment")}</h3>
            <div className="flex flex-wrap gap-1.5">{named.map((w) => <Badge key={w.name} color="emerald">{w.name}</Badge>)}</div>
          </section>
        )}
        {others.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase text-slate-500">{tr("Other Work Positions of the person")}</h3>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{others.map((w) => <li key={w.name} className="px-3 py-2 text-slate-800">{w.name}</li>)}</ul>
          </section>
        )}
        {shown.length === 0 && <p className="text-slate-500">{tr("No Work Position matches the search.")}</p>}
      </div>
    </Drawer>
  );
}

type Line = Pick<TrainingImpactRow, "id" | "documentNumber" | "documentName" | "departmentName" | "revisionNumber">;

type EditorProps = {
  line: Line;
  list?: TrainingRequiredList;
  error?: string;
  /** The list as the server returns it after a change. */
  onList: (list: TrainingRequiredList) => void;
  onChanged: () => void;
  /** Document Control looks at the list the department sent: nothing can be changed or sent. */
  readOnly?: boolean;
  onSent?: () => void;
  /** The signing of the list, when the command to send it sits outside the list (the actions of the page). */
  signing?: boolean;
  onSigning?: (signing: boolean) => void;
};

/** The list in a tab of a page: changed where it is shown, every change at once in the list; it is sent by the actions of the page (signing). */
export function RequiredPeopleEditor(props: EditorProps) {
  const { body, windows } = useRequiredPeopleEditor(props);
  return <>{body}{windows}</>;
}

/**
 * The list of the people the department must have trained on a document (SOP.0003 5.3.4: every employee within the training scope, those who are away included). It starts from the people who
 * hold the Work Positions named in the assessment; the head adds or takes off people with a reason, then sends the list, signed, to Document Control. The approval of the revision is completed
 * when every department that needs training has sent its list, and the training starts from it. The list (body) and its own windows (add, take off, sign) come apart, so that a window around the
 * list can step aside while one of them is open (windowOpen).
 */
function useRequiredPeopleEditor({ line, list, error, onList, onChanged, readOnly = false, onSent, signing: signingFromPage, onSigning }: EditorProps) {
  const { showToast } = useToast();
  // only the people of the department of the line (Quality Assurance also the Head of its Business Unit); there is no other department or unit to choose from
  const peopleOfTheDepartment = useMemo<PeopleSource>(() => ({
    groups: async () => [],
    query: (params) => trainingFollowUpApi.eligiblePeople(line.id, { search: params.search, page: params.page, limit: params.limit }),
  }), [line.id]);
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [removing, setRemoving] = useState<TrainingRequiredPerson>();
  const [ownSigning, setOwnSigning] = useState(false);
  const signing = signingFromPage ?? ownSigning;
  const setSigning = onSigning ?? setOwnSigning;
  const [busy, setBusy] = useState(false);

  const act = async (work: () => Promise<TrainingRequiredList>, done: string) => {
    setBusy(true);
    try {
      onList(await work());
      onChanged();
      showToast({ type: "success", title: tr("Training list updated"), message: done });
      return true;
    } catch (e) {
      showToast({ type: "error", title: tr("Action failed"), message: trainingError(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // the words of the toasts: who, on which document, for which department
  const where = { document: line.documentNumber ?? list?.documentNumber ?? "", department: line.departmentName ?? list?.departmentName ?? "" };
  const editable = !!list?.canEdit && !readOnly;
  const columns: DataTableColumn<TrainingRequiredPerson>[] = [
    { id: "no", header: "No.", locked: true, cell: (_p, i) => i + 1 },
    { id: "code", header: tr("Employee ID"), cell: (p) => p.employeeCode ?? "—" },
    { id: "name", header: tr("Full Name"), cell: (p) => <span className="font-medium text-slate-900">{p.fullName}</span> },
    { id: "email", header: tr("Email"), cell: (p) => p.email ?? "—" },
    // the Work Positions the assessment named that the person holds (green: they are why the person is on the list); the other positions the person holds are only counted ("+N", the names on hover), because
    // a person may hold many. The job title is another column.
    { id: "workPosition", header: tr("Work Position"), cell: (p) => <WorkPositionBadges person={p} /> },
    { id: "department", header: tr("Department"), cell: (p) => p.department ?? "—" },
    { id: "position", header: tr("Job Title"), cell: (p) => p.position ?? "—" },
    { id: "source", header: tr("Why on the list"), cell: (p) => (p.source === "POSITION" ? <Badge color="slate">{tr("By position")}</Badge> : <div className="max-w-64 whitespace-normal"><Badge color="blue">{tr("Added by hand")}</Badge>{p.reason ? <div className="text-xs text-slate-500">{p.reason}</div> : null}</div>) },
    { id: "away", header: tr("Account"), cell: (p) => (p.accountStatus === "Suspended" ? <Badge color="amber">{tr("Away")}</Badge> : "—") },
  ];
  const action = editable
    ? { cell: (p: TrainingRequiredPerson) => <button type="button" aria-label={`${tr("Take off")} ${p.fullName}`} title={tr("Take off")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200" onClick={() => setRemoving(p)}><IconTrash className="h-4 w-4" /></button> }
    : undefined;

  const sent = list?.submission;
  const body = (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {editable && <p className="text-xs text-slate-500">{tr("The list starts from the people who hold the Work Positions named in the assessment. Add the people who must be trained although they do not hold them, and take off the people who must not. Adding a person needs a reason; taking one off needs only a confirmation. Every change stays in the Audit Trail.")}</p>}
      {sent && (
        <WarningBanner variant={list?.pending ? "warning" : "success"} description={list?.pending
          ? readOnly
            ? trFormat("The department changed the list after sending it on {when} ({count} people were sent). The new list is not sent yet.", { when: when(sent.submittedAt), count: sent.peopleCount })
            : trFormat("The list was sent on {when} by {name} ({count} people). It was changed afterwards: send it again.", { when: when(sent.submittedAt), name: sent.submittedByName, count: sent.peopleCount })
          : trFormat("Sent to Document Control on {when} by {name} ({count} people).", { when: when(sent.submittedAt), name: sent.submittedByName, count: sent.peopleCount })} />
      )}
      {editable && (
        <div className="flex justify-end">
          <Button size="sm" variant="default" onClick={() => { setAdding(true); setChosen([]); setReason(""); }}>
            <IconPlus className="mr-1.5 h-4 w-4" />{tr("Add People")}
          </Button>
        </div>
      )}
      <DataTable
        rows={list?.people ?? []}
        getRowKey={(p) => p.personId}
        columns={columns}
        action={action}
        isLoading={!list && !error}
        emptyState={<TableEmptyState title={tr("Nobody on the list")} description={tr("Nobody holds the Work Positions named in the assessment. Add the people who must be trained, or assess the impact again.")} />}
      />
      <p className="text-xs text-slate-500">{trFormat("{count} people", { count: list?.people.length ?? 0 })}</p>
      {(list?.paperTrainees?.length ?? 0) > 0 && (
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-700">{tr("Also on the paper record, with no account")}</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("They left the company: kept for the history, with no personal training record.")}</p>
          <ul className="mt-2 space-y-1 text-sm text-slate-800">
            {list?.paperTrainees?.map((p, i) => <li key={`${p.fullName}-${i}`}>{p.fullName}{p.employeeCode ? ` (${p.employeeCode})` : ""} · {p.department}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
  const windows = (
    <>
      <FormModal
        isOpen={adding}
        onClose={() => setAdding(false)}
        title={tr("Add People to the List")}
        confirmText={`${tr("Add")} (${chosen.length})`}
        size="3xl"
        isLoading={busy}
        confirmDisabled={chosen.length === 0 || !reason.trim()}
        onConfirm={async () => { if (await act(() => trainingFollowUpApi.addRequiredPeople(line.id, chosen, reason.trim()), trPlural(chosen.length, "{count} person was added to the list of the people to be trained on {document} ({department}).", "{count} people were added to the list of the people to be trained on {document} ({department}).", where))) setAdding(false); }}
      >
        <div className="space-y-4">
          <ProposedParticipantsPicker initialIds={[]} source={peopleOfTheDepartment} onChange={(ids: string[], _people: TrainingPerson[]) => setChosen(ids)} />
          <FormField label={tr("Reason")} required><Textarea rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
        </div>
      </FormModal>
      <FormModal
        isOpen={!!removing}
        onClose={() => setRemoving(undefined)}
        title={trFormat("Take {name} off the list", { name: removing?.fullName ?? "" })}
        confirmText={tr("Take off")}
        size="md"
        isLoading={busy}
        onConfirm={async () => { if (removing && await act(() => trainingFollowUpApi.removeRequiredPerson(line.id, removing.personId), trFormat("{name} was taken off the list of the people to be trained on {document} ({department}).", { ...where, name: removing.fullName }))) setRemoving(undefined); }}
      >
        <p className="text-sm text-slate-700">{trFormat("Take {name} off the list of the people to be trained? The change stays in the Audit Trail.", { name: removing?.fullName ?? "" })}</p>
      </FormModal>
      <ESignatureModal
        isOpen={signing}
        onClose={() => setSigning(false)}
        onConfirm={async (d: { signatureToken: string }) => { if (await act(() => trainingFollowUpApi.submitRequiredPeople(line.id, d.signatureToken), trPlural(list?.people.length ?? 0, "The list of the {count} person to be trained on {document} ({department}) was sent to Document Control.", "The list of the {count} people to be trained on {document} ({department}) was sent to Document Control.", where))) { setSigning(false); onSent?.(); } }}
        actionTitle="Send the List of the People to Be Trained to Document Control"
        changes={statusChange("Not sent", `${list?.people.length ?? 0} people`, "List of the people to be trained")}
        meaningDisplayName="Training List Submitted"
        meaningCode="TRAINING_LIST_SUBMITTED"
        targetDetails={{ code: line.documentNumber ?? "", title: line.documentName ?? "", revision: line.revisionNumber ?? "" }}
      />
    </>
  );
  return { body, windows, windowOpen: adding || !!removing || signing, editable, canSend: editable && !!list?.canSubmit && !busy, send: () => setSigning(true) };
}

/** The list in a window, for the screens that only list the lines (Document Impact Assessment, the Distribution List of a document). */
export function RequiredPeopleDialog({ line, onClose, onChanged, readOnly = false }: { line: Line; onClose: () => void; onChanged: () => void; /** Document Control looks at the list the department sent: nothing can be changed or sent. */ readOnly?: boolean }) {
  const [list, setList] = useState<TrainingRequiredList>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setList(await trainingFollowUpApi.requiredPeople(line.id)); setError(""); } catch (e) { setError(trainingError(e)); }
  }, [line.id]);
  useEffect(() => { void load(); }, [load]);
  const editor = useRequiredPeopleEditor({ line, list, error, readOnly, onList: (l) => { setList(l); setError(""); }, onChanged, onSent: onClose });
  return (
    <>
      <FormModal
        isOpen={!editor.windowOpen}
        onClose={onClose}
        title={trFormat("People to be trained on {document}", { document: line.documentNumber ?? list?.documentNumber ?? tr("the document") })}
        description={dataText(`${line.departmentName ?? list?.departmentName ?? ""}${(line.revisionNumber ?? list?.revisionNumber) ? ` · ${trFormat("revision {number}", { number: line.revisionNumber ?? list?.revisionNumber ?? "" })}` : ""}`)}
        // the list is sent from the actions of the window, as from the actions of a page
        confirmText={editor.editable ? tr("Send the list to DCO") : tr("Close")}
        showCancel={editor.editable}
        cancelText={tr("Close")}
        confirmDisabled={editor.editable && !editor.canSend}
        size="3xl"
        onConfirm={editor.editable ? editor.send : onClose}
      >
        {readOnly && <p className="mb-4 text-xs text-slate-500">{tr("The list the department sent to Document Control. It cannot be changed here.")}</p>}
        {editor.body}
      </FormModal>
      {editor.windows}
    </>
  );
}
