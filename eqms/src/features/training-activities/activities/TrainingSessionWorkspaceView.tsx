import { useParams } from "react-router-dom";
import { TrainingActivityDetailView } from "@/features/training-activities/activities/TrainingActivityDetailView";

/** The workspace of one training session, opened in its own tab: the steps of the day (prepare, attendance, training, assessment, results) for that session only. */
export function TrainingSessionWorkspaceView() {
  const { sessionId = "" } = useParams();
  return <TrainingActivityDetailView mode="conduct" workspaceSessionId={sessionId} key={sessionId} />;
}
