import type { TrainingParticipant } from "@/api/trainingActivities";
import type { ActivityMode } from "@/features/training-activities/activities/TrainingActivityDetailView";
import { TrainingActivityFilesTab } from "@/features/training-activities/activities/components/TrainingActivityFilesTab";

/** Step 3 of the session workspace: the approved material to teach with. Nothing is typed here. */
export function WorkspaceTrainingStep({ activityId, mode, external, participants }: {
  activityId: string;
  mode: ActivityMode;
  external: boolean;
  participants: TrainingParticipant[];
}) {
  return <TrainingActivityFilesTab key="ws-materials" part="materials" reader mode={mode} external={external} activityId={activityId} participants={participants} />;
}
