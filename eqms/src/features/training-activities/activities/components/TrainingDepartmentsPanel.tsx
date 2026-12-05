import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { ROUTES } from "@/config/routes";
import { trainingActivitiesApi, type TrainingActivityDepartmentLine } from "@/api/trainingActivities";
import { IMPACT_COLOR, IMPACT_LABEL } from "@/features/training-activities/matrices/DocumentImpactAssessmentView";
import { displayDate } from "@/utils/format";
import { tr, trFormat } from "@/i18n";

/** What the list of a department says now: not needed, not sent, changed after it was sent, or the day it was sent. */
function listText(r: TrainingActivityDepartmentLine) {
  if (r.impactStatus === "PENDING") return null;
  if (!r.needsTraining) return <span>{tr("No training needed")}</span>;
  if (r.listPending) return <span className="text-amber-700">{r.listSubmittedAt ? tr("Changed after it was sent") : tr("Not sent")}</span>;
  return (
    <span>
      {trFormat("{count} people", { count: r.requiredCount })}
      {r.listSubmittedAt ? <> · {trFormat("sent {date}", { date: displayDate(r.listSubmittedAt) })}</> : null}
    </span>
  );
}

/**
 * DEC-TRAINING-2026-12-02-01/-02: the training of a new or revised document starts from the departments of its Distribution List (SOP.0003 5.3.1, 5.3.4). Shown on the Participants tab, above the one
 * table of people, as one line per department: whether it assessed the impact, whether it needs training, how many people it listed and when it sent the list. Until the participants are notified
 * the people of the training follow these lists. A department opens in the Document Impact Assessment only when the person may; a training that does not come from a document shows nothing.
 */
export function TrainingDepartmentsPanel({ activityId, refreshKey }: { activityId: string; refreshKey?: unknown }) {
  const navigate = useNavigate();
  const [lines, setLines] = useState<TrainingActivityDepartmentLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    // started inside a promise: a refused or failed call, whatever the way, only shows the warning and never stops the screen
    Promise.resolve().then(() => trainingActivitiesApi.impactLines(activityId)).then((rows) => { if (current) setLines(rows); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [activityId, refreshKey]);
  if (failed) return <p role="alert" className="text-sm text-amber-700">{tr("The departments of this document could not be loaded.")}</p>;
  if (!lines || lines.length === 0) return null;
  return (
    <section aria-label={tr("Departments of the Distribution List")} className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900">{tr("Departments of the Distribution List")}</h3>
      <p className="text-xs text-slate-500">{tr("The participants can be notified once every department has assessed the impact and sent its list; until then the people below follow those lists.")}</p>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {lines.map((r) => (
          <li key={r.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="truncate text-sm font-medium text-slate-900">
                {r.departmentName}
                {r.ownerDepartment ? <span className="ml-1.5 text-xs font-normal text-slate-500">({tr("owner")})</span> : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                <Badge color={IMPACT_COLOR[r.impactStatus]} size="sm">{tr(IMPACT_LABEL[r.impactStatus])}</Badge>
                {listText(r)}
                {r.matrixVersionId ? (
                  <button type="button" className="font-medium text-emerald-700 hover:underline" onClick={() => navigate(`${ROUTES.TRAINING.MATRIX}/${r.matrixVersionId}`)}>{tr("Open Training Matrix")}</button>
                ) : null}
              </div>
            </div>
            {r.canOpen ? (
              <Button size="sm" variant="outline-emerald" onClick={() => navigate(`${ROUTES.TRAINING.DOCUMENT_IMPACT_ASSESSMENT}/${r.id}`)}>{tr("Open")}</Button>
            ) : (
              <span className="shrink-0 text-xs text-slate-400">{tr("Another department")}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
