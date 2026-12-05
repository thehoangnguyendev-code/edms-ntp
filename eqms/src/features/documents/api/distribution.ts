import apiClient from "@/lib/api-client";

/**
 * The Distribution List of a document: the departments the document is distributed to. The head of each department assesses the impact of the document on the training matrix and says whether
 * training is needed (SOP.0003 5.3.1); a department that needs training sends Document Control the list of the people to be trained (SOP.0003 5.3.4). Everything is decided by the server.
 */
export type DistributionStage = "ASSESSMENT_PENDING" | "LIST_PENDING" | "MATRIX_PENDING" | "DONE";

export interface DistributionLine {
  id: string;
  departmentId: string;
  departmentName: string;
  headName?: string | null;
  headActive: boolean;
  /** The department that owns the document: always on the list. */
  locked: boolean;
  addedAt?: string | null;
  addedReason?: string | null;
  /** Where the department stands in Training Management (absent when Training has nothing to say). */
  impactStatus?: "PENDING" | "MATRIX_UPDATE_PENDING" | "DONE";
  outcome?: "MATRIX_UPDATE_NEEDED" | "MATRIX_ALREADY_COVERS" | "NO_TRAINING_IMPACT" | null;
  assessedAt?: string | null;
  assessedByName?: string | null;
  needsTraining?: boolean;
  requiredCount?: number;
  listSubmittedAt?: string | null;
  listPending?: boolean;
  activityId?: string | null;
  activityStatus?: string | null;
  trainingNumber?: string | null;
  stage?: DistributionStage;
}

export interface DistributionList {
  documentId: string;
  revisionId?: string | null;
  departmentId?: string | null;
  lines: DistributionLine[];
  /** FREE: every change; ADD_ONLY: departments can be added (with a reason); NONE: read only (also a template). */
  mode: "FREE" | "ADD_ONLY" | "NONE";
  editable: boolean;
  canAdd: boolean;
  /** The days of the training: the number the Document Control Officer chose, else the default of Training Properties. */
  trainingDays?: number;
  trainingDaysDefault?: number;
  trainingDaysOverride?: number | null;
  canEditTrainingDays?: boolean;
}

export const distributionApi = {
  forDocument: async (documentId: string) => (await apiClient.get<DistributionList>(`/documents/${documentId}/distribution`)).data,
  forRevision: async (revisionId: string) => (await apiClient.get<DistributionList>(`/revisions/${revisionId}/distribution`)).data,
  /** Sets the list a document without a revision carries (its first draft, or the next revision). */
  saveForDocument: async (documentId: string, departmentIds: string[]) => (await apiClient.put<DistributionList>(`/documents/${documentId}/distribution`, { departmentIds })).data,
  saveForRevision: async (revisionId: string, departmentIds: string[], reason?: string) =>
    (await apiClient.put<DistributionList>(`/revisions/${revisionId}/distribution`, { departmentIds, reason })).data,
  /** The number of days of the training (null: the default of Training Properties). */
  saveTrainingDays: async (target: { documentId?: string | null; revisionId?: string | null }, days: number | null) =>
    (await apiClient.put<DistributionList>(target.revisionId ? `/revisions/${target.revisionId}/distribution/training-days` : `/documents/${target.documentId}/distribution/training-days`, { days })).data,
};
