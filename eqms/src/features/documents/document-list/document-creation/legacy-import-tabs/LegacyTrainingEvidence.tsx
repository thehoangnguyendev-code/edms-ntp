import { useEffect, useState } from "react";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Button } from "@/components/ui/button/Button";
import { IconTrash } from "@tabler/icons-react";
import { dictionaryApi } from "@/services/api/dictionary";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { Select } from "@/components/ui/select/Select";
import { METHOD_LABEL } from "@/features/training-activities/shared/trainingLabels";
import { trainingLegacyApi, type TrainingLegacyNumberInfo } from "@/services/api/trainingActivities";
import { ProposedParticipantsField, type ProposedPerson } from "@/features/training-activities/shared/ProposedParticipantsField";
import { TrainingFileDropzone } from "@/features/training-activities/shared/TrainingFileDropzone";
import { tr } from "@/i18n";

/** What the person enters about the paper training of one revision (besides the Training Number and the completion date, which are fields of the section itself). */
export interface LegacyTrainingEvidenceValue {
  /** What the paper record says the training was: its topic, its trainer (as written) and its mode. */
  topic: string;
  trainer: string;
  method: string;
  trainees: ProposedPerson[];
  /** People named on the paper who have no account (they left the company): name, employee ID and department as written. Kept with the revision; no personal record. */
  paperTrainees: LegacyPaperTrainee[];
  scan: File | null;
  notEvidenced: boolean;
  noEvidenceReason: string;
}

export interface LegacyPaperTrainee { fullName: string; employeeCode: string; departmentId: string }

export const emptyLegacyTrainingEvidence = (): LegacyTrainingEvidenceValue => ({ topic: "", trainer: "", method: "", trainees: [], paperTrainees: [], scan: null, notEvidenced: false, noEvidenceReason: "" });

/** The state of the paper Training Number that the form needs to validate: it joins evidence already on file, or it cannot be used. */
export interface LegacyNumberState {
  joins: boolean;
  problem: string;
}

/**
 * The paper training of one revision, in the Legacy Import form: the persons who were trained (same screen as the training step of a new document) and the scan of the paper record
 * (APD.0108 or APD.0117) or the declaration that it is lost. Nobody else verifies it: the person who imports signs the import. A Training Number that another document already carries (one paper record for several SOPs) joins
 * the evidence that is on file: nothing is attached again.
 */
export function LegacyTrainingEvidence({
  revisionLabel,
  trainingNumber,
  value,
  onChange,
  onNumberState,
  showValidation,
}: {
  revisionLabel: string;
  trainingNumber: string;
  value: LegacyTrainingEvidenceValue;
  onChange: (value: LegacyTrainingEvidenceValue) => void;
  onNumberState: (state: LegacyNumberState) => void;
  showValidation: boolean;
}) {
  const number = trainingNumber.trim();
  const [info, setInfo] = useState<TrainingLegacyNumberInfo | null>(null);

  // What the system knows about the number typed (after the person stops typing).
  useEffect(() => {
    if (!number) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      trainingLegacyApi
        .numberInfo(number)
        .then((result) => {
          if (!cancelled) setInfo(result);
        })
        .catch(() => {
          if (!cancelled) setInfo(null);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [number]);

  const joins = Boolean(info?.exists && info.legacy && info.evidenceStatus);
  const problem = info?.exists && !info.legacy
    ? `Training Number ${number} was issued by Training Management; the number of a paper record cannot be the same.`
    : info?.usedElsewhere
      ? `Training Number ${number} is already used by another record.`
      : "";
  useEffect(() => {
    onNumberState({ joins, problem });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joins, problem]);

  const set = (patch: Partial<LegacyTrainingEvidenceValue>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" data-testid="legacy-training-evidence">
      <div>
        <h4 className="text-sm font-semibold text-slate-800">{tr("Paper training record of revision")} {revisionLabel}</h4>
        <p className="text-xs text-slate-500">
          {tr("The training was done on paper before the system. Attach the scan of the record and say who was trained. The people are taken to have been trained when you sign the import.")}
        </p>
      </div>
      {problem && <WarningBanner variant="error" description={problem} />}
      {joins && info && (
        <WarningBanner
          variant="info"
          description={`Training Number ${number} is already filed with ${(info.documents ?? []).map((d) => `${d.documentNumber} Rev ${d.revisionNumber}`).join(", ") || "another document"} (${
            "filed"
          }${info.traineeCount ? `, ${info.traineeCount} trained` : ""}). This revision is linked to it; the scan and the people are not entered again.`}
        />
      )}
      {!joins && !problem && (
        <>
          {value.notEvidenced ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor={`legacy-lost-reason-${revisionLabel}`}>
                {tr("Why there is no evidence")} <span className="text-red-500">*</span>
              </label>
              <textarea
                id={`legacy-lost-reason-${revisionLabel}`}
                rows={2}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                value={value.noEvidenceReason}
                onChange={(e) => set({ noEvidenceReason: e.target.value })}
              />
              {showValidation && !value.noEvidenceReason.trim() && <p className="mt-1 text-xs text-red-600">{tr("Say why there is no evidence.")}</p>}
            </div>
          ) : (
            <>
              {number && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor={`legacy-topic-${revisionLabel}`}>
                      {tr("Training Topic")} <span className="text-red-500">*</span>
                    </label>
                    <input
                      id={`legacy-topic-${revisionLabel}`}
                      type="text"
                      maxLength={255}
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      value={value.topic}
                      placeholder={tr("What was taught, as written on the paper record")}
                      onChange={(e) => set({ topic: e.target.value })}
                    />
                    {showValidation && !value.topic.trim() && <p className="mt-1 text-xs text-red-600">{tr("Training Topic is required.")}</p>}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor={`legacy-trainer-${revisionLabel}`}>
                      {tr("Trainer")} <span className="text-red-500">*</span>
                    </label>
                    <input
                      id={`legacy-trainer-${revisionLabel}`}
                      type="text"
                      maxLength={255}
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      value={value.trainer}
                      placeholder={tr("Name of the trainer as written on the paper record")}
                      onChange={(e) => set({ trainer: e.target.value })}
                    />
                    {showValidation && !value.trainer.trim() && <p className="mt-1 text-xs text-red-600">{tr("Trainer is required.")}</p>}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      {tr("Mode")} <span className="text-red-500">*</span>
                    </label>
                    <Select
                      value={value.method}
                      onChange={(v) => set({ method: String(v) })}
                      options={Object.entries(METHOD_LABEL).map(([key, label]) => ({ label, value: key }))}
                      placeholder={tr("Select mode...")}
                      enableSearch={false}
                    />
                    {showValidation && !value.method && <p className="mt-1 text-xs text-red-600">{tr("Mode is required.")}</p>}
                  </div>
                </div>
              )}
              <WarningBanner
                variant="warning"
                description={tr("A scan that is stored cannot be deleted or replaced (the record store is locked). Check that it is the right file before you import.")}
              />
              <TrainingFileDropzone
                label={tr("Scan of the paper training record (APD.0108 or APD.0117)")}
                required
                accept=".pdf"
                maxMb={20}
                hint={tr("PDF only (max 20 MB)")}
                file={value.scan}
                onChange={(file) => set({ scan: file })}
              />
              {showValidation && !value.scan && <p className="-mt-2 text-xs text-red-600">{tr("Attach the scan, or declare that the paper record is lost.")}</p>}
              {number && value.trainees.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <p className="font-medium">{tr("Distribution List made from the paper record")}</p>
                  <p className="mt-1">
                    {Array.from(
                      value.trainees.reduce((byDepartment, person) => byDepartment.set(person.department || "—", (byDepartment.get(person.department || "—") ?? 0) + 1), new Map<string, number>()),
                    ).map(([department, count]) => `${department} (${count})`).join(", ")}
                  </p>
                  <p className="mt-1 text-emerald-800">{tr("Each department of the people on the paper is put on the Distribution List of this revision, with its people as the list it sent. The department of the document is always on the list.")}</p>
                </div>
              )}
              {number ? (
                <ProposedParticipantsField
                  pending={value.trainees}
                  onPendingChange={(people) => set({ trainees: people })}
                  labels={{
                    title: tr("Persons who were trained"),
                    description: tr("The people who were at the paper training, chosen among the users of the system. They get their training record when you sign the import."),
                    localNotice: "The people chosen here are kept with the import. A person who is no longer in the system cannot be chosen and gets no record.",
                    emptyTitle: tr("Nobody chosen"),
                    emptyDescription: tr("Use Add Participants to choose the people who were trained."),
                    modalTitle: "Persons who were trained",
                  }}
                />
              ) : (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {tr("The persons who were trained can be named only when the Training Number of the paper record is entered.")}
                </p>
              )}
              {number && (
                <PaperTraineesEditor
                  value={value.paperTrainees}
                  onChange={(paperTrainees) => set({ paperTrainees })}
                  showValidation={showValidation}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** The people named on the paper record who have no account (they left the company): kept with the revision and its department, with no personal training record. */
function PaperTraineesEditor({ value, onChange, showValidation }: { value: LegacyPaperTrainee[]; onChange: (next: LegacyPaperTrainee[]) => void; showValidation: boolean }) {
  const [departments, setDepartments] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    dictionaryApi.getDepartments().then((rows) => setDepartments((rows ?? []).filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name })))).catch(() => setDepartments([]));
  }, []);
  const update = (index: number, patch: Partial<LegacyPaperTrainee>) => onChange(value.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      <p className="text-sm font-medium text-slate-700">{tr("People on the paper record who have no account")}</p>
      <p className="text-xs text-slate-500">{tr("A person who left the company cannot be chosen above. Write the name, the employee ID and the department as they are on the paper: they are kept with this revision and listed on its Distribution List, with no personal training record.")}</p>
      {value.map((person, index) => (
        <div key={index} className="grid grid-cols-1 gap-2 md:grid-cols-[1.4fr_1fr_1.2fr_auto] md:items-start">
          <input className="h-9 rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500" placeholder={tr("Full name")} aria-label={tr("Full name")} value={person.fullName} onChange={(e) => update(index, { fullName: e.target.value })} />
          <input className="h-9 rounded-lg border border-slate-200 px-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500" placeholder={tr("Employee ID")} aria-label={tr("Employee ID")} value={person.employeeCode} onChange={(e) => update(index, { employeeCode: e.target.value })} />
          <Select value={person.departmentId} onChange={(v) => update(index, { departmentId: String(v) })} options={departments} placeholder={tr("Department")} />
          <button type="button" aria-label={`${tr("Remove")} ${index + 1}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-red-600" onClick={() => onChange(value.filter((_, i) => i !== index))}>
            <IconTrash className="h-4 w-4" />
          </button>
          {showValidation && (!person.fullName.trim() || !person.departmentId) && <p className="text-xs text-red-600 md:col-span-4">{tr("A person without an account needs a name and a department.")}</p>}
        </div>
      ))}
      <Button type="button" size="sm" variant="outline-emerald" onClick={() => onChange([...value, { fullName: "", employeeCode: "", departmentId: "" }])}>{tr("Add a person without an account")}</Button>
    </div>
  );
}
