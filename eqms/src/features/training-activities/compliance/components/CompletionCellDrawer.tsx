import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { Drawer } from "@/components/ui/drawer/Drawer";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { trainingComplianceApi, trainingError, type CompletionCellDetail, type CompletionState } from "@/api/trainingActivities";
import { METHOD_LABEL, STATUS_COLOR, STATUS_LABEL, day } from "@/utils/labels/trainingLabels";
import { tr, trFormat } from "@/i18n";
import { statusColors } from "@/components/ui/badge/statusColors";

const STATE_LABEL: Record<CompletionState, string> = { NOT_REQUIRED: "Not required", REQUIRED: "Required", IN_PROGRESS: "In Progress", QUALIFIED: "Qualified", UPDATE_NEEDED: "Update needed", DUE: "Training due again" };
const STATE_COLOR = statusColors("NOT_REQUIRED", "REQUIRED", "IN_PROGRESS", "QUALIFIED", "UPDATE_NEEDED", "DUE");
const GROUP_LABEL = { FACTORY_GENERAL: "General training of the whole factory", DEPARTMENT_GENERAL: "General training of the department", SOP: "SOP of the Work Position" } as const;
const RESULT_LABEL: Record<string, string> = { PASSED: "Qualified", READ: "Read and understood", ATTENDED: "Attended", TRAINER: "Trainer" };

const CARD = "divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4";
const LINK = "font-medium text-emerald-600 hover:underline";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
      {children}
    </section>
  );
}

/** One fact: the label on the left, the value on the right; on a phone the value goes under its label. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:gap-4">
      <dt className="text-xs font-medium text-slate-500 sm:w-40 sm:shrink-0 sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-sm font-medium text-slate-900">{children}</dd>
    </div>
  );
}

/** Why the cell is in its state, from the facts the server returns. */
function reasonOf(d: CompletionCellDetail): string {
  const date = day(d.lastDoneOn);
  switch (d.state) {
    case "IN_PROGRESS": return tr("A training on this requirement is open and the person is on its list.");
    case "QUALIFIED": {
      const trained = d.lastRevision ? trFormat("Trained on revision {revision} on {date}.", { revision: d.lastRevision, date }) : trFormat("Trained on {date}.", { date });
      return d.nextDueOn ? `${trained} ${trFormat("The annual training falls due on {date}.", { date: day(d.nextDueOn) })}` : trained;
    }
    case "UPDATE_NEEDED": return trFormat("The last training was on revision {last}, but revision {required} needs training.", { last: d.lastRevision ?? "—", required: d.requiredRevision ?? "—" });
    case "DUE": return d.dueRequestNo
      ? trFormat("Training is due again: the periodic training requirement {requestNo} includes this SOP, and the last training was on {date}.", { requestNo: d.dueRequestNo, date })
      : trFormat("The periodic training is due again: the last training was on {date}, more than {months} months ago.", { date, months: d.periodMonths });
    default: return tr("There is no valid training record of this person for this requirement.");
  }
}

/** Everything behind one cell of the matrix completion grid: the requirement, why the cell is in this state, the records of the person for it and the open trainings. */
export function CompletionCellDrawer({ departmentId, personId, rowId, onClose }: { departmentId: string; personId: string; rowId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<CompletionCellDetail>();
  const [error, setError] = useState("");

  useEffect(() => {
    setDetail(undefined);
    setError("");
    trainingComplianceApi.cellDetail({ departmentId: departmentId || undefined, personId, rowId }).then(setDetail).catch((e) => setError(trainingError(e)));
  }, [departmentId, personId, rowId]);

  const open = (id?: string | null) => id && navigate(`/training-management/activities/${id}`);
  const focus = detail?.openTrainings[0]?.id ?? detail?.lastActivityId;
  return (
    <Drawer
      title={detail ? `${detail.requirement.code ? `${detail.requirement.code} — ` : ""}${detail.requirement.title}` : tr("Matrix cell")}
      subtitle={detail?.person.fullName}
      onClose={onClose}
      footer={focus ? <Button size="sm" onClick={() => open(focus)}>{detail?.openTrainings[0] ? tr("Open the running training") : tr("Open the last training")}</Button> : undefined}
    >
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!detail && !error && <SectionLoading text="Loading…" />}
      {detail && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <Badge color={STATE_COLOR[detail.state]}>{tr(STATE_LABEL[detail.state])}</Badge>
            <p className="mt-2 text-sm text-slate-700">{reasonOf(detail)}</p>
          </section>

          <Section title={tr("Employee")}>
            <dl className={CARD}>
              <Fact label={tr("Full Name")}>{detail.person.fullName}</Fact>
              <Fact label={tr("Employee ID")}>{detail.person.employeeCode ?? "—"}</Fact>
              <Fact label={tr("Department")}>{detail.person.department ?? "—"}</Fact>
              <Fact label={tr("Work Positions")}>{detail.person.positions ?? "—"}</Fact>
            </dl>
          </Section>

          <Section title={tr("Requirement")}>
            <dl className={CARD}>
              <Fact label={tr("Kind")}>{tr(GROUP_LABEL[detail.requirement.group])}</Fact>
              <Fact label={detail.requirement.sop ? "SOP" : tr("Training Topic code")}>{detail.requirement.code ?? "—"}</Fact>
              {detail.requirement.sop && <Fact label={tr("Revision in force")}>{detail.requirement.currentRevision ?? "—"}</Fact>}
              <Fact label={tr("Annual training")}>{detail.requirement.annual ? tr("Required every year") : tr("Not required")}</Fact>
            </dl>
          </Section>

          {detail.lastDoneOn && (
            <Section title={tr("Last training")}>
              <dl className={CARD}>
                <Fact label={tr("Date")}>{day(detail.lastDoneOn)}</Fact>
                <Fact label={tr("Training Number")}>
                  {detail.lastTrainingNumber ? (detail.lastActivityId ? <button type="button" className={LINK} onClick={() => open(detail.lastActivityId)}>{detail.lastTrainingNumber}</button> : detail.lastTrainingNumber) : "—"}
                </Fact>
                {detail.requirement.sop && <Fact label={tr("Revision trained")}>{detail.lastRevision ?? "—"}</Fact>}
                {detail.requirement.annual && <Fact label={tr("Next due date")}>{day(detail.nextDueOn) || "—"}</Fact>}
              </dl>
            </Section>
          )}

          {detail.openTrainings.length > 0 && (
            <Section title={tr("Open trainings the employee is on")}>
              <ul className={CARD}>
                {detail.openTrainings.map((a) => (
                  <li key={a.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button type="button" className={LINK} onClick={() => open(a.id)}>{a.trainingNumber}</button>
                      <Badge color={STATUS_COLOR[a.status as keyof typeof STATUS_COLOR] ?? "slate"}>{tr(STATUS_LABEL[a.status] ?? a.status)}</Badge>
                    </div>
                    <div className="mt-1 text-slate-700">{a.trainingTopics}</div>
                    <div className="mt-1 text-xs text-slate-500">{a.scheduledOn ? trFormat("Session on {date}", { date: day(a.scheduledOn) }) : tr("No date yet")}{a.dueDate ? ` · ${trFormat("due {date}", { date: day(a.dueDate) })}` : ""}</div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title={trFormat("Training records for this requirement ({count})", { count: detail.records.length })}>
            {detail.records.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">{tr("No record yet.")}</p>
            ) : (
              <ul className={CARD}>
                {detail.records.map((r) => (
                  <li key={r.id} className={`py-3 text-sm ${r.voided ? "text-slate-500" : ""}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {r.activityId ? <button type="button" className={`font-medium hover:underline ${r.voided ? "text-slate-500 line-through" : "text-emerald-600"}`} onClick={() => open(r.activityId)}>{r.trainingNumber}</button> : <span className="font-medium">{r.trainingNumber}</span>}
                      {r.voided ? <Badge color="red">{tr("Voided")}</Badge> : <Badge color="emerald">{tr(RESULT_LABEL[r.result] ?? r.result)}</Badge>}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{day(r.completedOn)} · {METHOD_LABEL[r.method] ?? r.method}{r.documentRevision ? ` · ${tr("revision")} ${r.documentRevision}` : ""} · {tr("record")} {r.recordNo}</div>
                    {r.voided && r.voidReason && <div className="mt-1 text-xs">{tr("Voided:")} {r.voidReason}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </Drawer>
  );
}
