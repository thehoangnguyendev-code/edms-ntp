import { TRAINING_UNIT_LABEL } from "@/features/training-activities/shared/trainingUnits";
import { trFormat as __ariaTrFormat } from "@/i18n";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge/Badge";
import { RadioGroup } from "@/components/ui/radio";
import type { TrainingSession } from "@/api/trainingActivities";
import { ASSESSMENT_LABEL, METHOD_LABEL, day } from "@/utils/labels/trainingLabels";
import { ReadonlyField, ReadonlyGrid } from "@/features/training-activities/shared/TrainingDetailLayout";
import { DATE_HINT } from "@/components/training/TrainingDateField";
import { DELIVERY_LABEL } from "@/features/training-activities/activities/components/trainingPaperBlock";
import { tr } from "@/i18n";
import { statusColors } from "@/components/ui/badge/statusColors";
import type { BadgeColor } from "@/components/ui/badge/Badge";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

const STATUS_COLOR = statusColors("PLANNED", "POSTPONED", "CANCELLED") as Record<string, BadgeColor>;

/**
 * The sessions of an activity as the form that created them, read only: the same fields in the same order as the Sessions tab of New Training Activity (topic, method and
 * assessment, instructor, date, location), one block for each session, instead of a table. What a person may do about a session (the trainer check, the buttons) is given by the page.
 */
export function SessionDetails({ sessions, external, trainerOf, trainerCheck, actions, showDelivery = true, dueDate }: {
  /** The Due Date of the activity: shown on the row of the Scheduled date of the first session. */
  dueDate?: ReactNode;
  sessions: TrainingSession[];
  external: boolean;
  trainerOf: (session: TrainingSession) => string;
  /** What the check of the trainer says and lets the person do, or null when it does not apply. */
  trainerCheck: (session: TrainingSession) => ReactNode;
  /** The buttons that apply to the session. */
  actions: (session: TrainingSession) => ReactNode;
  /** The delivery is left out where the Paper block (which lists and changes it) is shown on the same screen. */
  showDelivery?: boolean;
}) {
  const several = sessions.length > 1;
  return (
    <div className="space-y-6">
      {sessions.map((s, index) => {
        const check = external ? null : trainerCheck(s);
        const buttons = actions(s);
        const hybrid = s.locationType === "HYBRID";
        const online = s.locationType === "ONLINE" || hybrid;
        return (
          <section key={s.id} aria-label={__ariaTrFormat("Session {v1}", { v1: s.sessionNo })} className={several ? "space-y-4 rounded-xl border border-slate-200 p-4" : "space-y-4"}>
            {several && (
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{tr("Session")} {s.sessionNo}</h3>
                {s.trainingUnit && <Badge color="purple">{tr(TRAINING_UNIT_LABEL[s.trainingUnit])}</Badge>}
                {(s.status === "POSTPONED" || s.status === "CANCELLED") && <Badge color={STATUS_COLOR[s.status] ?? "slate"}>{tr(s.status === "POSTPONED" ? "Postponed" : "Cancelled")}</Badge>}
              </div>
            )}
            <ReadonlyGrid>
              <ReadonlyField label={tr("Training Topic")} value={s.topics.map((t) => t.topicText).join("; ")} wide />
              {!external && <ReadonlyField label={tr("Training Mode")} value={s.method ? (METHOD_LABEL[s.method] ?? s.method) : ""} />}
              {!external && <ReadonlyField label={tr("Training Assessment")} value={s.assessmentMethod ? (ASSESSMENT_LABEL[s.assessmentMethod] ?? s.assessmentMethod) : ""} />}
              {external ? (
                <ReadonlyField label={tr("Trainer (outside the company)")} value={trainerOf(s)} wide />
              ) : (
                // the same choice as in New Training Activity (Internal expert or External expert/consultant), shown as it was chosen, with the name beneath
                <div className="space-y-3 md:col-span-2">
                  <RadioGroup label={tr("Instructor")} name={`session-instructor-${s.id}`} layout="horizontal" disabled value={trainerOf(s) === "—" ? "" : s.trainerUserId ? "INTERNAL" : "EXTERNAL"} onChange={() => undefined}
                    options={[{ label: tr("Internal expert"), value: "INTERNAL" }, { label: tr("External expert/consultant"), value: "EXTERNAL" }]} />
                  <ReadonlyField label={tr(s.trainerUserId ? "Internal Expert" : "External Expert/Consultant")} value={trainerOf(s) === "—" ? "" : trainerOf(s)} />
                </div>
              )}
              {check && <div className="md:col-span-2">{check}</div>}
              {index === 0 && dueDate ? dueDate : null}
              <ReadonlyField label={tr("Scheduled date")} value={day(s.scheduledOn)} hint={DATE_HINT.scheduled} />
              {s.scheduledAfterDue && <WarningBanner variant="warning" role="alert" className="md:col-span-2">{tr("This day is after the due date of the training.")}</WarningBanner>}
              <ReadonlyField label={tr("Conducted on")} value={s.heldOn ? day(s.heldOn) : ""} hint={DATE_HINT.conducted} />
              {!several && (s.status === "POSTPONED" || s.status === "CANCELLED") && <ReadonlyField label={tr("Status")} value={s.status === "POSTPONED" ? tr("Postponed") : tr("Cancelled")} />}
              {showDelivery && <ReadonlyField label={tr("Delivery")} value={DELIVERY_LABEL[s.deliveryMode ?? "ELECTRONIC"]} />}
              <div className="space-y-3 md:col-span-2">
                <RadioGroup label={tr("Location Type")} name={`session-location-${s.id}`} layout="horizontal" disabled value={hybrid ? "HYBRID" : online ? "ONLINE" : "ONSITE"} onChange={() => undefined}
                  options={[{ label: tr("On-site (Physical)"), value: "ONSITE" }, { label: tr("Online (Virtual)"), value: "ONLINE" }, { label: tr("Hybrid (On-site and Online)"), value: "HYBRID" }]} />
                {(!online || hybrid) && <ReadonlyField label={tr("Physical Location")} value={tr(s.venue ?? "")} />}
                {online && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-4">
                    <ReadonlyField label={tr("Platform")} value={s.onlinePlatform} />
                    <ReadonlyField label={tr("Meeting Link")}>
                      {s.meetingLink ? <a href={s.meetingLink} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-emerald-600 hover:underline">{s.meetingLink}</a> : undefined}
                    </ReadonlyField>
                  </div>
                )}
              </div>
            </ReadonlyGrid>
            {buttons && <div className="flex flex-wrap gap-2">{buttons}</div>}
          </section>
        );
      })}
    </div>
  );
}
