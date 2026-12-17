import type { TrainingActivityDetail, TrainingCapabilities, TrainingSession } from "@/api/trainingActivities";
import { TrainingPreparationBlock } from "@/features/training-activities/activities/components/TrainingPreparationBlock";

/** Step 1 of the session workspace: tick what is ready; the training starts with the first attendance. */
export function WorkspacePrepareStep({ activityId, scoped, session, caps, onChanged, onPending }: {
  activityId: string;
  scoped: TrainingActivityDetail;
  session: TrainingSession;
  caps?: TrainingCapabilities;
  onChanged: () => void;
  onPending: (pending: number) => void;
}) {
  return (
    <TrainingPreparationBlock activityId={activityId} sessionId={session.id} canManage={Boolean(caps?.adjustPlan)} paper={{ activity: scoped, canPrint: Boolean(caps?.printPaper), onChanged }} onPending={onPending} />
  );
}
