import apiClient from "@/lib/api-client";
import { tr } from "@/i18n";
import { getBrowserReachableApiBaseUrl } from "@/api/documents";
import type { TrainingActivityStatus } from "@/api/trainingLinks";
import type { WorkflowProgress } from "@/types/document";

/** Training Management: activities, sessions, people and approval steps (SDS-TR-001 section 7). Everything is decided by the server; the screens only show it. */

export type TrainingKind = "INITIAL" | "PERIODIC" | "UNPLANNED" | "RETRAINING" | "EXTERNAL" | "LEGACY";
export type TrainingApprovalStep = "CONTENT_REVIEW" | "CONTENT_APPROVE_FIRST" | "CONTENT_APPROVE" | "ACTIVITY_COMPLETE";

export interface TrainingActivitySummary {
  id: string;
  trainingNumber: string;
  /** What the training is about: its topics, or its document. */
  trainingTopics?: string | null;
  kind: TrainingKind;
  kindReason?: string | null;
  externalType?: "ACTIVE" | "PASSIVE" | null;
  trainingUnitName?: string | null;
  /** A historical activity (Legacy Import): what the paper record says about the training. */
  paperTopic?: string | null;
  paperTrainer?: string | null;
  paperMethod?: string | null;
  vendorRef?: string | null;
  status: TrainingActivityStatus;
  /** Both approvers have signed the content: a Pending Approval activity is then waiting only for Notify. */
  contentApproved?: boolean;
  dueDate?: string | null;
  documentNumber?: string | null; documentLabel?: string | null;
  revisionNumber?: string | null;
  year: number;
  createdAt: string;
  departmentName: string;
  /** The sessions of the activity that are not cancelled. */
  sessionCount?: number;
  participantCount: number;
  attendedCount?: number;
  passedCount?: number;
  topics?: string | null;
  trainers?: string | null;
  methods?: string | null;
  scheduledFrom?: string | null;
  scheduledTo?: string | null;
  onPaper?: boolean | null;
  createdByName?: string | null;
  revisionId?: string | null;
  /** What the person may do with the row, worked out by the server (one menu entry each). */
  actions?: { edit: boolean; prepare?: boolean; conduct: boolean; approve: boolean; confirm: boolean; supplementary?: boolean };
}

/** A session has no "held" state: it has started when it has the day it was conducted (its first action in the workspace). */
export const sessionStarted = (s: { status: string; heldOn?: string | null }) => s.status === "PLANNED" && !!s.heldOn;
/** Planned and nothing was done in it yet: it can still be changed, postponed or given a trainer exception. */
export const sessionNotStarted = (s: { status: string; heldOn?: string | null }) => s.status === "PLANNED" && !s.heldOn;
export interface TrainingTopic { id: string; topicText: string; documentNumber?: string | null; revisionNumber?: string | null }
export interface TrainingSession {
  id: string;
  sessionNo: number;
  deliveryMode?: "ELECTRONIC" | "PAPER" | "MIXED";
  method?: "SELF_READING" | "CLASSROOM" | "HYBRID" | "PRACTICAL" | null;
  assessmentMethod?: "TEST" | "CHECKLIST" | "OBSERVATION" | "SELF_READING_CONFIRMATION" | null;
  trainerUserId?: string | null;
  trainerName?: string | null;
  /** Who teaches the session of an initial class (HR, QA or the related department). */
  trainingUnit?: "HR" | "QA" | "RELATED" | null;
  externalTrainerName?: string | null;
  scheduledOn?: string | null;
  /** The session is scheduled after the due date of its activity (a warning; the setting can turn it off). */
  scheduledAfterDue?: boolean;
  heldOn?: string | null;
  venue?: string | null;
  locationType?: "ONSITE" | "ONLINE" | "HYBRID";
  onlinePlatform?: string | null;
  meetingLink?: string | null;
  status: "PLANNED" | "POSTPONED" | "CANCELLED";
  postponeReason?: string | null;
  topics: TrainingTopic[];
  trainerQualification?: TrainerQualification;
  /** What the session has of the content the rules ask for (its own materials and forms and the ones shared by every session). */
  content?: { materialsRequired?: boolean; materialsSatisfied?: boolean; testRequired?: boolean; checklistRequired?: boolean; assessmentFormSatisfied?: boolean; missing?: string[]; materials?: number; forms?: number };
  /** The assessment of the library the session chose; `shared` when it was chosen for every session. Null when there is none. */
  assessment?: TrainingSessionAssessment | null;
}
export interface TrainingSessionAssessment { assessmentDefId?: string; defCode: string; defVersion?: number; defRevision?: string; name: string; kind: string; maxScore?: number | null; chosenAt?: string | null; chosenByName?: string | null; itemCount?: number; shared: boolean; parts?: ChecklistPart[] }
/** A part of a checklist (one for each role): the trainee does one, and is scored out of its lines. */
export interface ChecklistPart { title: string; lines: number }
export interface TrainerQualification {
  applies: boolean; qualified: boolean; gmpTrained?: boolean; reasons: string[]; canDecide?: boolean;
  /** Granted by QA (training.trainer.qualified): every topic counts as met. */
  qualifiedByPermission?: boolean;
  /** The trainer heads a department (SOP.0003 5.1). */
  headOfUnit?: boolean;
  /** Each topic of the session: whether the trainer was trained on it or takes part in its document. */
  topics?: { topic: string; trained: boolean; involved: boolean }[];
  exception?: { id: string; status: "PENDING" | "APPROVED" | "REJECTED"; reason: string; rejectReason?: string | null; /** Approved on the training this supplementary session repeats. */ inheritedFrom?: string | null } | null;
}
export interface TrainingSuggestedParticipant { personId: string; fullName: string; employeeCode?: string | null; department?: string | null; positionName?: string | null; topicText: string; reason: "MISSING" | "UPDATE_NEEDED" | "DUE"; lastDone?: string | null }
export type ParticipationRole = "TRAINEE" | "ATTENDEE" | "NAME_ONLY";
export interface TrainingParticipant {
  avatar?: string | null;
  /** Why the person was added by hand after the list was made (the list normally comes from the matrix). */
  addedReason?: string | null;
  /** The department whose list put the person on the training (server side); null for a person the organizer added by hand. */
  listDepartment?: string | null;
  /** null: no test is written; READY, OPEN (started), USED (the one try is spent, the trainer may release another), DONE (submitted). */
  examState?: "READY" | "OPEN" | "USED" | "DONE" | null;
  id: string;
  sessionId: string;
  personUserId?: string | null;
  fullName: string;
  employeeCode?: string | null;
  department?: string | null;
  position?: string | null;
  externalOrg?: string | null;
  state: "INVITED" | "ATTENDED" | "ONLINE" | "ABSENT" | "READ_CONFIRMED";
  result: "PENDING" | "PASSED" | "FAILED";
  absenceReason?: string | null;
  /** The state of the person's account (Active, Suspended, Terminated...). Only an Active person can sign or be put on a make-up training. */
  accountStatus?: string | null;
  /** Candidates of a supplementary training: false when the account is not Active (the person stays Absent until it is). */
  canOfferSupplementary?: boolean;
  hasSupplementary?: boolean;
  plannedAbsence?: string | null;
  /** How the person takes part: TRAINEE takes the assessment; the others do not (V695). Missing means TRAINEE. */
  participationRole?: ParticipationRole;
  participationReason?: string | null;
  participationSetAt?: string | null;
  participationSetByName?: string | null;
  readConfirmedAt?: string | null;
  /** The last time the trainer reminded this person to read and sign a self-reading. */
  lastReadReminderAt?: string | null;
  signMode?: "ESIGN" | "PAPER_SCAN" | "ONLINE" | "NONE" | "TRAINER_ATTESTED" | "SELF";
  attempts?: number | null;
  lastPercent?: number | null;
  lastScore?: number | null;
  lastMax?: number | null;
  /** The part of the checklist the last result is on. */
  lastPart?: string | null;
  /** The parts of the checklist that are still failed. */
  failedParts?: string | null;
}
export interface TrainingApproverRow {
  id: string;
  stepCode: TrainingApprovalStep;
  assigneeId: string;
  assigneeName: string;
  avatar?: string | null;
  status: "PENDING" | "DONE" | "REASSIGNED" | "CANCELLED";
  assignedAt: string;
  completedAt?: string | null;
}
export interface TrainingCapabilities {
  edit: boolean; planSessions: boolean; adjustPlan: boolean; addParticipants: boolean; confirmList: boolean; designateApprovers: boolean; notify: boolean; hold: boolean; recordAttendance: boolean; setParticipation?: boolean;
  recordAssessment: boolean; confirmCompletion: boolean; cancel: boolean; addSupplementary: boolean;
  /** QA (Training Administration) says whether the activity is GMP training (SOP.0003 5.1, DEC-TRAINING-2026-12-05-01). */
  markGmp?: boolean;
  /** Remarks stay open until the activity is completed; the session can be changed, content reopened and results returned only at the stages the server allows. */
  editRemarks?: boolean;
  editSession?: boolean;
  reopenContent?: boolean;
  /** Submit for Approval is offered once the two approvers are saved. */
  submitForApproval?: boolean;
  setContentExemptions?: boolean;
  /** The attendance list can be sent to QA: everyone is recorded and it was not sent yet. */
  sendAttendanceList?: boolean;
  /** Every result is in and the training is not finished: the trainer finishes it with a signature (the results go into the list APD.0117). */
  finishTraining?: boolean;
  /** The assessment of the library can be chosen or taken off (until the content is reviewed). */
  chooseAssessment?: boolean;
  removeParticipants?: boolean;
  printPaper?: boolean;
  /** The trainer may remind a person who has not signed a self-reading. */
  remindToRead?: boolean;
  /** The trainer records a person who cannot read a self-reading as absent (reason and signature); the person is then offered a supplementary training. */
  excuseReader?: boolean;
  rollCall?: boolean;
  transcribe?: boolean;
  verifyTranscription?: boolean;
  /** Codes of what is still missing before the participants can be notified (empty when ready). */
  notifyBlockers?: string[];
  /** What is still missing before the content can be submitted for approval (stable codes, in the order of the steps); the button is offered when it is empty. */
  submitBlockers?: string[];
  /** Start Training: from Notified, signed, once the preparation is done and the tests are printed. */
  startTraining?: boolean;
  /** Codes of what still stops Start Training (empty when ready). */
  startBlockers?: string[];
  /** Names of the trainers whose account is not Active: Start Training asks why the training goes on. */
  startWarnings?: string[];
  /** The trainer of a notified session may be changed. */
  changeTrainer?: boolean;
  /** Send the invitations again to the people the last batch did not reach. */
  resendNotifications?: boolean;
}
export interface TrainingActivityDetail extends Omit<TrainingActivitySummary, "participantCount"> {
  version: number;
  /** The two approvers the organizer saved (the first one approves first); null before they are chosen. */
  /** How far the invitations to the participants have gone (once the activity is Notified): people, e-mails sent, failed, not sent and still waiting. */
  invitations?: { total: number; sent: number; failed: number; notSent: number; waiting: number; startedAt: string | null } | null;
  approverPlan?: { firstUserId: string; firstName: string; secondUserId: string; secondName: string; savedAt: string; /** False when the two are not the head of the unit concerned and the head of QA or the Quality Manager (SOP.0003 5.3.5): a notice, never a block. */ asSopExpects?: boolean } | null;
  /** SOP.0025: an external training whose unit is not on the register of approved vendors (a warning, not a block). */
  vendorWarning?: "VENDOR_NOT_NAMED" | "VENDOR_NOT_APPROVED" | "VENDOR_APPROVAL_ENDED" | null;
  /** For a cancelled activity: the status it was cancelled from (null for an old one). */
  cancelledFromStatus?: string | null;
  /** The lifecycle stepper of this activity, worked out on the server. */
  workflow?: WorkflowProgress;
  /** SOP.0003 5.3.6: where a new or revised document training stands against "the list goes to QA on the day of the training". Null when the rule does not apply. */
  resultsToQa?: { state: "WAITING" | "DUE" | "DUE_TODAY" | "OVERDUE" | "SENT" | "SENT_LATE"; days: number; dueOn?: string | null; sentOn?: string | null } | null;
  contentRules?: { materialsRequired: boolean; materialsSatisfied: boolean; materialsSource: "DOCUMENT" | "FILES" | "NONE"; testRequired: boolean; checklistRequired: boolean; assessmentFormSatisfied: boolean; onlineTest: boolean; inherited: boolean; missing: string[] } | null;
  materialsExempt?: boolean; materialsExemptReason?: string | null; assessmentExempt?: boolean; assessmentExemptReason?: string | null;
  qaList?: { state: "WAITING" | "DUE" | "DUE_TODAY" | "OVERDUE" | "SENT" | "SENT_LATE"; dueOn?: string | null; sentOn?: string | null } | null;
  departmentName: string;
  organizerDepartmentId: string;
  revisionId?: string | null;
  /** Set for a training opened from a line of a training requirement: what the first session starts with. */
  requirementTopic?: { requestNo: string; topicText: string; documentRevisionId?: string | null } | null;
  remarks?: string | null;
  cancelReason?: string | null;
  completedOn?: string | null;
  approvedOn?: string | null;
  /** When and by whom the attendance list was sent to QA (the revision can then be completed in Document Control). */
  attendanceSentAt?: string | null;
  attendanceSentByName?: string | null;
  resultsFinishedAt?: string | null;
  resultsFinishedByName?: string | null;
  documentApprovedByName?: string | null; documentApprovedAt?: string | null;
  notifiedAt?: string | null; notifiedByName?: string | null; resultsSentAt?: string | null; resultsSentByName?: string | null;
  /** The pass mark in force (percent): the result of a score is worked out by the server with it. */
  passPercent?: number;
  /** The assessment of the library the activity uses (a frozen copy; never the key). */
  assessment?: { assessmentId: string; code: string; revision: string; name: string; kind: AssessmentKind; maxScore: number | null; chosenAt?: string | null; chosenByName?: string | null; itemCount: number; parts?: ChecklistPart[] } | null;
  /** The revisions that go with the Training Number: the document of the activity first, then the documents it lists as related. */
  groupRevisions?: { revisionId: string; documentId: string; documentNumber: string; documentLabel?: string | null; revisionNumber?: string | null; revisionName?: string | null; revisionStatus: string; isMain: boolean }[];
  listPreparedBy?: string | null;
  /** Sent while the list can be confirmed: people the training matrix asks to learn a topic of the activity who are not on it (SOP.0003 5.3.4). */
  listMissing?: { personId: string; fullName: string; employeeCode?: string | null; department?: string | null; topicText: string; accountStatus?: string | null }[];
  documentName?: string | null;
  parentActivityId?: string | null;
  sessions: TrainingSession[];
  participants: TrainingParticipant[];
  participantSummary?: { all: TrainingParticipantStats; sessions: Record<string, TrainingParticipantStats> };
  supplementaryCandidates?: TrainingParticipant[];
  /** Absent or failed people with an Active account whom no supplementary training lists yet, and those who cannot be offered one now. */
  supplementaryPending?: number;
  supplementaryBlocked?: number;
  sessionParticipants?: TrainingParticipant[];
  confirmations: { id: string; kind: string; confirmedAt: string; confirmedByName: string; remark?: string | null; departmentId?: string | null; departmentName?: string | null }[];
  /** APD.0108: one list and one confirmation of the head for each department of the people who read on their own. `mine`: the person is the head of that department. */
  selfReadingDepartments?: { departmentId: string; departmentName: string; people: number; waiting: number; verified: number; invited: number; headName?: string | null; signedByName?: string | null; signedAt?: string | null; mine: boolean; substitute?: boolean }[];
  approvers: TrainingApproverRow[];
  capabilities: TrainingCapabilities;
  /** QA marked the activity as GMP training: its records count as "trained in GMP" for a trainer (SOP.0003 5.1). */
  isGmp?: boolean;
}
export interface TrainingPerson { /** With the training unit of a session: the person belongs to the department of that unit (offered first). */ inUnit?: boolean | null; /** For the approvers of a training: UNIT_HEAD or QUALITY_MANAGER (empty for anybody else who is eligible). */ role?: string | null; id: string; avatar?: string | null; username?: string | null; fullName: string; employeeCode?: string | null; department?: string | null; position?: string | null; email?: string | null; businessUnit?: string | null }
export interface TrainingGroup { name: string; total: number }
export interface TrainingPage<T> { data: T[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
export interface TrainingParticipantStats { total: number; pending: number; attendancePending: number; eligible: number; unscored: number; present: number; absent: number; actualAbsent: number; passed: number; failed: number; readPending: number }
export interface TrainingMyApproval { id: string; stepCode: TrainingApprovalStep | "MATRIX_APPROVE" | "REQUIREMENT_REVIEW" | "REQUIREMENT_APPROVE"; objectType: string; objectId: string; activityId?: string | null; trainingNumber: string; subject: string; status: TrainingActivityStatus; assignedAt: string }

const command = async (path: string, body: unknown) => (await apiClient.post<TrainingActivityDetail>(path, body)).data;

/** The lifecycle stepper of a record that is being created and does not exist yet; the server defines it like every other stepper. */
export const trainingWorkflowApi = {
  newRecord: async (type: "ACTIVITY" | "ASSESSMENT") => (await apiClient.get<WorkflowProgress>(`/training/workflows/new/${type}`)).data,
};

export const trainingActivitiesApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) =>
    (await apiClient.get<TrainingPage<TrainingActivitySummary>>("/training/activities", { params })).data,
  get: async (id: string) => (await apiClient.get<TrainingActivityDetail>(`/training/activities/${id}`)).data,
  /** The departments of the document of the training and where each stands: assessed, matrix, list sent. */
  impactLines: async (id: string) => (await apiClient.get<TrainingActivityDepartmentLine[]>(`/training/activities/${id}/impact-lines`)).data,
  overview: async (id: string, params: { sessionId?: string; participantContext?: boolean } = {}) =>
    (await apiClient.get<TrainingActivityDetail>(`/training/activities/${id}/overview`, { params })).data,
  participantPage: async (id: string, params: { sessionId?: string; group: string; search?: string; attendance?: string; page: number; limit: number; sortBy?: string; sortDirection?: "asc" | "desc" }) =>
    (await apiClient.get<TrainingPage<TrainingParticipant>>(`/training/activities/${id}/participants`, { params })).data,
  create: (body: { departmentId?: string; kind: TrainingKind; kindReason?: string; externalType?: string; dueDate?: string; remarks?: string; trainingUnitName?: string; vendorRef?: string }) =>
    command("/training/activities", body),
  setGmp: async (id: string, gmp: boolean, reason: string) => (await apiClient.put<TrainingActivityDetail>(`/training/activities/${id}/gmp`, { gmp, reason })).data,
  update: async (id: string, body: { version: number; dueDate?: string | null; remarks?: string | null; trainingUnitName?: string | null; vendorRef?: string | null }) =>
    (await apiClient.put<TrainingActivityDetail>(`/training/activities/${id}`, body)).data,
  addSession: (id: string, body: {
    method?: string; assessmentMethod?: string; trainerUserId?: string; externalTrainerName?: string; scheduledOn?: string; venue?: string; locationType?: "ONSITE" | "ONLINE" | "HYBRID"; onlinePlatform?: string; meetingLink?: string; topics: { topicText: string; documentRevisionId?: string }[]; copyPeopleFrom?: string; /** Needed when the day is before today. */ pastDateReason?: string;
  }) => command(`/training/activities/${id}/sessions`, body),
  addParticipants: (id: string, body: { sessionId: string; personUserIds?: string[]; externals?: { name: string; org: string }[]; reason: string }) =>
    command(`/training/activities/${id}/participants`, body),
  confirmList: (id: string, signatureToken: string, reason?: string) => command(`/training/activities/${id}/confirm-list`, { signatureToken, reason }),
  eligibleApprovers: async (id: string, step: "CONTENT_APPROVE" | "CONTENT_APPROVE_FIRST", search?: string, page = 1) =>
    (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/activities/${id}/eligible-approvers`, { params: { step, search, page, limit: 50 } })).data,
  /** Save: the two approvers of the content; the first one approves first. */
  saveApprovers: async (id: string, firstUserId: string, secondUserId: string) =>
    (await apiClient.put<TrainingActivityDetail>(`/training/activities/${id}/approver-pair`, { firstUserId, secondUserId })).data,
  submitForApproval: (id: string, version: number, signatureToken: string) => command(`/training/activities/${id}/submit-for-approval`, { version, signatureToken }),
  rejectContent: (id: string, version: number, reason: string, signatureToken: string) => command(`/training/activities/${id}/reject-content`, { version, reason, signatureToken }),
  reassign: (id: string, assignmentId: string, assigneeUserId: string, reason: string) =>
    command(`/training/activities/${id}/approvers/${assignmentId}/reassign`, { assigneeUserId, reason }),
  confirmContent: (id: string, step: "CONTENT_APPROVE" | "CONTENT_APPROVE_FIRST", signatureToken: string) =>
    command(`/training/activities/${id}/confirm-content`, { step, signatureToken }),
  notify: (id: string, version: number, signatureToken: string) => command(`/training/activities/${id}/notify`, { version, signatureToken }),
  resendNotifications: (id: string) => command(`/training/activities/${id}/resend-notifications`, {}),
  startTraining: (id: string, version: number, signatureToken: string, reason?: string) => command(`/training/activities/${id}/start-training`, { version, signatureToken, reason }),
  changeTrainer: async (sessionId: string, body: { trainerUserId?: string; externalTrainerName?: string; reason: string }) =>
    (await apiClient.post<TrainingActivityDetail>(`/training/sessions/${sessionId}/trainer`, body)).data,
  finishTraining: (id: string, version: number, signatureToken: string) => command(`/training/activities/${id}/finish-training`, { version, signatureToken }),
  sendAttendanceList: (id: string, version: number, signatureToken: string) => command(`/training/activities/${id}/send-attendance-list`, { version, signatureToken }),
  /** `completionDate` (yyyy-MM-dd) and `reason`: Document Control puts another actual completion date than the day of the last session (SOP.0001 5.3.3). */
  confirmCompletion: (id: string, version: number, signatureToken: string, completionDate?: string, reason?: string) => command(`/training/activities/${id}/confirm-completion`, { version, signatureToken, completionDate, reason }),
  cancel: (id: string, version: number, reason: string, signatureToken?: string) => command(`/training/activities/${id}/cancel`, { version, reason, signatureToken }),
  updateSession: async (sessionId: string, body: { trainerUserId?: string; externalTrainerName?: string; scheduledOn?: string; locationType: "ONSITE" | "ONLINE" | "HYBRID"; venue?: string; onlinePlatform?: string; meetingLink?: string; reason: string }) =>
    (await apiClient.put<TrainingActivityDetail>(`/training/sessions/${sessionId}`, body)).data,
  /** One new session for each day (yyyy-MM-dd), with the content of the session; the people are not copied. */
  repeatSession: async (sessionId: string, dates: string[], pastDateReason?: string) =>
    (await apiClient.post<TrainingActivityDetail>(`/training/sessions/${sessionId}/repeat`, { dates, pastDateReason })).data,
  cancelSession: async (sessionId: string, reason: string, signatureToken: string) =>
    (await apiClient.post<TrainingActivityDetail>(`/training/sessions/${sessionId}/cancel`, { reason, signatureToken })).data,
  setContentExemptions: (id: string, body: { materialsExempt?: boolean; assessmentExempt?: boolean; reason?: string }) => command(`/training/activities/${id}/content-exemptions`, body),
  reopenContent: (id: string, version: number, reason: string, signatureToken: string) => command(`/training/activities/${id}/reopen-content`, { version, reason, signatureToken }),
  supplementary: (id: string, participantIds: string[], reason: string) => command(`/training/activities/${id}/supplementary`, { participantIds, reason }),
  removeParticipant: async (participantId: string, reason: string) => (await apiClient.post<TrainingActivityDetail>(`/training/participants/${participantId}/remove`, { reason })).data,
  /** The trainer records Absent for everyone of the session whose absence was announced before it (a planned absence). */
  recordAnnouncedAbsences: async (sessionId: string) => (await apiClient.post<TrainingActivityDetail>(`/training/sessions/${sessionId}/announced-absences`, {})).data,
  setPlannedAbsence: async (participantId: string, reason: string) => (await apiClient.post<TrainingActivityDetail>(`/training/participants/${participantId}/planned-absence`, { reason })).data,
  suggestedParticipants: async (activityId: string, sessionId: string) =>
    (await apiClient.get<{ data: TrainingSuggestedParticipant[] }>(`/training/activities/${activityId}/sessions/${sessionId}/suggested-participants`)).data.data,
  trainerExceptionApprovers: async (sessionId: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/sessions/${sessionId}/trainer-exception/eligible-approvers`, { params: { search, limit: 50 } })).data,
  requestTrainerException: async (sessionId: string, reason: string, approverUserId: string) => (await apiClient.post(`/training/sessions/${sessionId}/trainer-exception`, { reason, approverUserId })).data,
  approveTrainerException: async (exceptionId: string, signatureToken: string) => (await apiClient.post(`/training/trainer-exceptions/${exceptionId}/approve`, { signatureToken })).data,
  rejectTrainerException: async (exceptionId: string, reason: string) => (await apiClient.post(`/training/trainer-exceptions/${exceptionId}/reject`, { reason })).data,
  holdSession: (sessionId: string, signatureToken?: string) => command(`/training/sessions/${sessionId}/hold`, { signatureToken }),
  postponeSession: (sessionId: string, newDate: string, reason: string, moveDueDate = false) => command(`/training/sessions/${sessionId}/postpone`, { newDate, reason, moveDueDate }),
  /** The trainer reminds a person of a self-reading who has not signed yet (e-mail and notice). */
  excuseReader: (participantId: string, signatureToken: string, reason?: string) => command(`/training/participants/${participantId}/cannot-read`, { signatureToken, reason }),
  remindRead: (participantId: string) => command(`/training/participants/${participantId}/remind-read`, {}),
  attendance: (participantId: string, state: "ATTENDED" | "ONLINE" | "ABSENT", absenceReason?: string) =>
    command(`/training/participants/${participantId}/attendance`, { state, absenceReason }),
  setParticipation: (participantId: string, role: ParticipationRole, reason?: string) => command(`/training/participants/${participantId}/participation`, { role, reason }),
  correctAttendance: (participantId: string, state: "ATTENDED" | "ONLINE" | "ABSENT", reason: string) =>
    command(`/training/participants/${participantId}/attendance/correct`, { state, reason }),
  assessment: (participantId: string, scoreObtained: number, scoreMax: number, remarks?: string, part?: string) =>
    command(`/training/participants/${participantId}/assessments`, { scoreObtained, scoreMax, remarks, part }),
  /** `remarks`: the remark of the Head of unit, printed in the box Remarks of APD.0108; empty prints N/A. */
  verifySelfReading: (id: string, signatureToken: string, reason?: string, remarks?: string) => command(`/training/activities/${id}/verify-self-reading`, { signatureToken, reason, remarks }),
  confirmRead: async (participantId: string, signatureToken: string, reason?: string) => (await apiClient.post(`/training/me/participations/${participantId}/confirm-read`, { signatureToken, reason })).data,
  /** `unit` (HR or QA): the people of the department of that training unit are offered too, first. */
  people: async (search: string, limit = 20, unit?: string | null) => (await apiClient.get<{ data: TrainingPerson[] }>("/training/people", { params: { search, limit, unit: unit ?? undefined } })).data.data,
  peopleGroups: async (by: "BUSINESS_UNIT" | "DEPARTMENT") => (await apiClient.get<{ data: TrainingGroup[] }>("/training/people/groups", { params: { by } })).data.data,
  peopleInGroups: async (by: "BUSINESS_UNIT" | "DEPARTMENT", names: string[]) => (await apiClient.get<{ data: TrainingPerson[] }>("/training/people/in-groups", { params: { by, names: names.join(",") } })).data.data,
  myApprovals: async () => (await apiClient.get<{ data: TrainingMyApproval[] }>("/training/me/approvals")).data.data,
};

export interface TrainingRecord {
  id: string; recordNo: number; personUserId: string; fullName: string; avatar?: string | null; employeeCode?: string | null; department?: string | null; position?: string | null;
  trainingNumber: string; topicText: string; documentNumber?: string | null; documentLabel?: string | null; documentRevision?: string | null; completedOn: string; recordedAt?: string | null; method: string;
  result: "PASSED" | "READ" | "ATTENDED" | "TRAINER"; source: string; activityId: string; voidedAt?: string | null; voidReason?: string | null; voidedByName?: string | null;
}
export interface TrainingTask {
  participantId: string; activityId: string; trainingNumber: string; status: TrainingActivityStatus; dueDate?: string | null; method: string;
  scheduledOn?: string | null; state: string; topics?: string | null; examReady?: boolean;
}
/** One of my own invitations (the screen where the employee reads the training and signs the reading): only what the employee needs. */
export interface TrainingMyParticipation {
  participantId: string; activityId: string; trainingNumber: string; status: TrainingActivityStatus; kind?: string | null; dueDate?: string | null; scheduledOn?: string | null;
  state: string; result?: string | null; signMode?: string | null; readConfirmedAt?: string | null; method: string; sessionStatus?: string | null; trainingTopics?: string | null;
  documentNumber?: string | null; documentName?: string | null; revisionNumber?: string | null; revisionId?: string | null;
  materials: { id: string; title: string; linkUrl?: string | null; originalName?: string | null }[]; canConfirmRead: boolean;
}
export interface TrainingNumberAllocationLogRow {
  activityId: string; trainingNumber: string; createdAt: string; kind: TrainingKind; status: TrainingActivityStatus; trainingTopics: string; documentNumber?: string | null; documentLabel?: string | null;
  revisionNumber?: string | null; cancelReason?: string | null; departmentName?: string | null; sessions: number; postponements: number; postponeReasons?: string | null;
}
/** One form and the pattern of the name of its downloaded file; the variables say what each {NAME} means. */
export interface TrainingFileNameForm { form: string; label: string; pattern: string; defaultPattern: string; variables: { name: string; meaning: string }[]; example: string }
export interface TrainingSettings {
  passPercent: number; documentTrainingDaysDefault: number; annualRequirementDueMonth: number; annualRequirementDueDay: number;
  absenceRetrainMonths: number; retentionYearsAfterLeaving: number; reviewReadyReminderDays: number; reviewOpenReminderDays: number; resultsDueDays: number; /** How the days to send the results to QA are counted (SOP.0003 5.3.7). */ resultsDueDayType: "WORKING_MON_FRI" | "WORKING_MON_SAT" | "CALENDAR"; /** The days after the start during which a person counts as a new employee in Training Compliance (SOP.0003 5.1, initial training). */ initialTrainingDays: number; /** Warn when a session is scheduled after the due date of its activity. */ warnScheduledAfterDue: boolean; /** Days before the due date of a self-reading when a person who has not signed is reminded (first, earlier; second, later). */ selfReadingReminderFirstDays: number; selfReadingReminderSecondDays: number; /** Days after the due date of a training before the organizer is reminded of a person still absent without a make-up training. */ makeupReminderDays: number; /** Who gives the Training Number: the system (AUTO) or the person creating the document (MANUAL). */ trainingNumberEntryMode: "AUTO" | "MANUAL"; /** The departments that stand for HR and QA in the initial training (SOP.0003 5.1). */ hrDepartmentId?: string | null; qaDepartmentId?: string | null; /** The month (1 to 12) QA is reminded to print the personal training records, and whether a changed record is e-mailed to the head of the unit (SOP.0003 5.3.10). */ recordPrintReminderMonth: number; recordEmailToHead: boolean; /** How many retrainings after a failed assessment before the head of the department and QA are told (nothing is blocked). */ retrainingLimit: number; version: number; updatedAt?: string;
  /** The people who prepare the training room and are told by e-mail (SOP.0003 5.3.6). */
  venueContacts?: { id: string; fullName: string; employeeCode: string }[];
  /** The pattern of the name of the file downloaded for each form (Training Properties, File Names). */
  downloadFileNames: TrainingFileNameForm[];
}

export const trainingRecordsApi = {
  mine: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingRecord>>("/training/me/records", { params })).data,
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingRecord>>("/training/records", { params })).data,
  tasks: async () => (await apiClient.get<{ data: TrainingTask[] }>("/training/me/tasks")).data.data,
  /** The department of the signed-in person, as the department lists name it; both null when the person has none. */
  myDepartment: async () => (await apiClient.get<{ id: string | null; name: string | null }>("/training/me/department")).data,
  voidRecord: async (id: string, reason: string, signatureToken: string) => (await apiClient.post<TrainingRecord>(`/training/records/${id}/void`, { reason, signatureToken })).data,
  numberAllocationLog: async (params: Record<string, string | number | undefined>) =>
    (await apiClient.get<TrainingPage<TrainingNumberAllocationLogRow> & { year: number }>("/training/number-allocation-log", { params })).data,
};

/** One notice in the log: sent, skipped (and why) or failed. The event is a machine code; the screen writes its own readable name. */
export interface TrainingNotificationLogRow {
  id: string; eventCode: string; channel: "IN_APP" | "EMAIL"; status: "SENT" | "FAILED" | "SKIPPED"; reasonCode?: string | null;
  objectType?: string | null; objectId?: string | null; title?: string | null; createdAt: string; recipientName: string;
}
export interface TrainingNotificationLogPage {
  data: TrainingNotificationLogRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  /** Totals by outcome within the other filters, whatever the status filter says. */
  summary: { SENT: number; FAILED: number; SKIPPED: number };
}
export interface TrainingReminderRun { candidates: number; sent: number; skipped: number; failed: number }
export const trainingNotificationsApi = {
  log: async (params: { search?: string; status?: string; channel?: string; from?: string; to?: string; sortBy?: string; sortDirection?: "asc" | "desc"; page?: number; limit?: number }) =>
    (await apiClient.get<TrainingNotificationLogPage>("/training/notifications/log", { params })).data,
  runReminders: async () => (await apiClient.post<TrainingReminderRun>("/training/notifications/run-reminders")).data,
};

/** The counter of the Training Numbers of a department and year (Training Properties, Number Counters). */
export interface TrainingNumberCounter { departmentId: string; departmentName: string; departmentCode: string; year: number; lastSerial: number; nextNumber: string }
export const trainingSettingsApi = {
  get: async () => (await apiClient.get<TrainingSettings>("/training/settings")).data,
  numberCounters: async (params: { page: number; limit: number }) => (await apiClient.get<TrainingPage<TrainingNumberCounter>>("/training/settings/number-counters", { params })).data,
  raiseNumberCounter: async (body: { departmentId: string; year: number; lastSerial: number; reason: string }) => (await apiClient.post<TrainingPage<TrainingNumberCounter>>("/training/settings/number-counters/raise", body)).data,
  update: async (body: Omit<Partial<TrainingSettings>, "downloadFileNames"> & { downloadFileNames?: Record<string, string>; unitDepartmentsSent?: boolean; venueContactUserIds?: string[]; version: number; reason?: string }) => (await apiClient.put<TrainingSettings>("/training/settings", body)).data,
};

/** The rule of the code of a Training Requirement, a Training Matrix or a Training Assessment (Training Administration, Code Rules). */
export interface TrainingCodeRule { entity: "REQUIREMENT" | "MATRIX" | "ASSESSMENT"; label: string; pattern: string; example: string; version: number; updatedAt?: string | null; updatedByName?: string | null }
export const trainingCodeRulesApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingCodeRule>>("/training/code-rules", { params })).data,
  update: async (entity: string, body: { version: number; pattern: string; reason?: string }) => (await apiClient.put<TrainingCodeRule>(`/training/code-rules/${entity}`, body)).data,
  preview: async (entity: string, pattern: string) => (await apiClient.post<{ example: string }>("/training/code-rules/preview", { entity, pattern })).data,
};

export interface TrainingReviewTemplate { id: string; kind: string; itemCode: string; title: string; titleVi?: string | null; hint?: string | null; checkType: string; locked: boolean; active: boolean; sortOrder: number; version: number; updatedAt: string; updatedByName?: string | null }
export const trainingReviewTemplatesApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingReviewTemplate>>("/training/review-templates", { params })).data,
  create: async (body: Record<string, unknown>) => (await apiClient.post<TrainingReviewTemplate>("/training/review-templates", body)).data,
  update: async (id: string, body: Record<string, unknown>) => (await apiClient.put<TrainingReviewTemplate>(`/training/review-templates/${id}`, body)).data,
};

export interface TrainingMandatoryTopic { id: string; name: string; keyword: string; active: boolean }
export const trainingMandatoryTopicsApi = {
  list: async () => (await apiClient.get<{ data: TrainingMandatoryTopic[] }>("/training/mandatory-topics")).data.data,
  save: async (id: string | undefined, body: Record<string, unknown>) => (id ? await apiClient.put<TrainingMandatoryTopic>(`/training/mandatory-topics/${id}`, body) : await apiClient.post<TrainingMandatoryTopic>("/training/mandatory-topics", body)).data,
};

export interface TrainingMatrixSummary {
  scope?: "DEPARTMENT" | "FACTORY" | "POSITION"; id: string; code: string; departmentId: string; departmentName: string; positionId?: string | null; positionName?: string | null; holderName?: string | null; /** The latest version: the one to open when none is in use or being prepared. */ lastVersionId?: string | null; effectiveVersionId?: string | null; effectiveVersionNo?: number | null; effectiveAt?: string | null;
  openVersionId?: string | null; openVersionNo?: number | null; openStatus?: string | null;
  /** What the signed-in person may do on the row. */ actions?: { edit?: boolean; upgrade?: boolean; review?: boolean };
}
export interface TrainingMatrixVersionRef {
  id: string; versionNo: number; status: "DRAFT" | "PENDING_REVIEW" | "EFFECTIVE" | "OBSOLETED"; changeReason?: string | null; rejectReason?: string | null;
  effectiveAt?: string | null; approvedAt?: string | null; preparedByName?: string | null; approvedByName?: string | null; previousId?: string | null;
}
export interface TrainingMatrixDetail { id: string; code: string; departmentName: string; positionName?: string | null; holderName?: string | null; versionCount: number; effective?: { id: string; versionNo: number; effectiveAt?: string | null } | null; canManage: boolean }
export interface TrainingPosition { id: string; code: string; name: string; departmentId?: string | null; departmentName?: string | null; seniorManagement?: boolean }
export type TrainingMethodCode = "SELF_READING" | "CLASSROOM" | "HYBRID" | "PRACTICAL";
/** A person who holds a senior management job title now: the one a matrix of senior management is made for. */
export interface TrainingSeniorCandidate { id: string; fullName: string; employeeCode?: string | null; department?: string | null; positionName: string }
export interface TrainingMatrixRow {
  id?: string; rowNo?: number; rowGroup: "FACTORY_GENERAL" | "DEPARTMENT_GENERAL" | "SOP"; /** The training topic as typed (a row of a topic); a row of an SOP has the document. */ topicText?: string | null; documentId?: string | null; annualRequired: boolean; note?: string | null;
  documentNumber?: string | null; documentName?: string | null; positionIds: string[]; /** The row is for all employees of the department (with or without a Work Position); ticked for every Work Position. */ allEmployees?: boolean; /** Marked by Quality Assurance as the GMP training a trainer must have had. */ gmp?: boolean; /** Who teaches the topic in the initial training (SOP.0003 5.1). */ trainingUnit?: "HR" | "QA" | "RELATED" | null; /** How a senior management person is trained on the row; empty on a department matrix. */ trainingMethod?: TrainingMethodCode | null;
}
export interface TrainingMatrixVersion {
  /** The training unit the rows were filtered by; null when every row is shown. */
  unitFilter?: string | null;
  /** FACTORY: the one factory-wide list, required of everybody. POSITION: the matrix of one senior management position. */
  scope?: "DEPARTMENT" | "FACTORY" | "POSITION";
  positionId?: string | null; positionName?: string | null; holderName?: string | null;
  /** Only this person edits and submits the draft. */
  preparedByName?: string | null;
  /** The effective factory-wide list that applies on top of a department matrix. */
  factoryRows?: TrainingMatrixRow[];
  /** The version carries the topics of the factory-wide list as its own rows (DEC-TRAINING-2026-12-05-01). */
  carriesFactoryRows?: boolean;
  /** For the reviewer or the approver only: the topics of the factory-wide list this version does not have. */
  factoryMissing?: string[];
  /** The lifecycle stepper of this record, worked out on the server; the screen only draws it. */
  workflow?: WorkflowProgress;
  id: string; matrixId: string; matrixCode: string; departmentId: string; departmentName: string; versionNo: number; status: TrainingMatrixVersionRef["status"];
  changeReason?: string | null; rejectReason?: string | null; version: number; rows: TrainingMatrixRow[]; positions: TrainingPosition[]; approvers: TrainingApproverRow[];
  capabilities: { edit: boolean; submit: boolean; approve: boolean; reject: boolean; upgrade: boolean; transfer?: boolean };
}
/** One person with the Work Positions they hold for Training now (read only). */
export interface TrainingPersonPosition { personId: string; fullName: string; avatar?: string | null; employeeCode?: string | null; department?: string | null; positionText?: string | null; jobRoleNames?: string | null; jobRoleCount: number; firstPositionName?: string | null; secondPositionName?: string | null; sources?: string | null }
/** A Work Position of Training: a duty under a department and under a title (Position of the Dictionaries); the matrix has one column for each. */
export interface TrainingJobRole { id: string; code: string; name: string; departmentId: string; departmentName: string; titlePositionId?: string | null; titlePositionName?: string | null; description?: string | null; jurisdiction?: string | null; active: boolean; version: number; holders: number; effectiveTopics: number }
export const trainingJobRoleApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingJobRole>>("/training/job-roles", { params })).data,
  options: async (departmentId?: string) => (await apiClient.get<{ data: { id: string; code: string; name: string; departmentId: string; departmentName: string; titlePositionName?: string | null }[] }>("/training/job-roles/options", { params: { departmentId } })).data.data,
  get: async (id: string) => (await apiClient.get<TrainingJobRole>(`/training/job-roles/${id}`)).data,
  /** The training the Work Position requires: the rows of the effective matrix of its department ticked for it (written and approved in the matrix). */
  requirements: async (id: string) => (await apiClient.get<{ effectiveVersionId?: string | null; draftVersionId?: string | null; matrixCode?: string; versionNo?: number; items: { rowNo: number; rowGroup: string; annualRequired: boolean; title: string; code?: string | null; isDocument: boolean }[] }>(`/training/job-roles/${id}/requirements`)).data,
  save: async (id: string | null, body: { code?: string; name: string; departmentId?: string; titlePositionId?: string | null; description?: string; jurisdiction?: string; active?: boolean; version?: number }) =>
    (id ? await apiClient.put<TrainingJobRole>(`/training/job-roles/${id}`, body) : await apiClient.post<TrainingJobRole>("/training/job-roles", body)).data,
};

/**
 * The search for people used by the screens that let a person choose people (the people trained on paper in a Legacy Import, the recipients of a scheduled report). The people of a
 * training are not chosen here: the training matrix says who must be trained, and the organizer adds them on the training activity.
 */
export const trainingProposalApi = {
  queryPeople: async (params: { search?: string; businessUnit?: string; department?: string; page: number; limit: number }) =>
    (await apiClient.get<{ data: TrainingPerson[]; pagination: { total: number; totalPages: number } }>("/training/proposal-people/paged", { params })).data,
  people: async (search: string, limit = 20) => (await apiClient.get<{ data: TrainingPerson[] }>("/training/proposal-people", { params: { search, limit } })).data.data,
  peopleGroups: async (by: "BUSINESS_UNIT" | "DEPARTMENT") => (await apiClient.get<{ data: TrainingGroup[] }>("/training/proposal-people/groups", { params: { by } })).data.data,
  peopleInGroups: async (by: "BUSINESS_UNIT" | "DEPARTMENT", names: string[]) => (await apiClient.get<{ data: TrainingPerson[] }>("/training/proposal-people/in-groups", { params: { by, names: names.join(",") } })).data.data,
};

export const trainingMatrixApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingMatrixSummary>>("/training/matrices", { params })).data,
  create: async (departmentId?: string, factory = false) => (await apiClient.post<TrainingMatrixVersion>("/training/matrices", { departmentId, factory })).data,
  get: async (id: string) => (await apiClient.get<TrainingMatrixDetail>(`/training/matrices/${id}`)).data,
  versions: (id: string) => async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingMatrixVersionRef>>(`/training/matrices/${id}/versions`, { params })).data,
  /** The matrix of one person of senior management, apart from the one of their department. */
  createSenior: async (personId: string) => (await apiClient.post<TrainingMatrixVersion>("/training/matrices", { personId })).data,
  seniorCandidates: async (params: { search?: string; page: number; limit: number }) => (await apiClient.get<TrainingPage<TrainingSeniorCandidate>>("/training/matrices/senior-candidates", { params })).data,
  upgrade: async (id: string) => (await apiClient.post<TrainingMatrixVersion>(`/training/matrices/${id}/upgrade`)).data,
  /** `unit` (HR, QA, RELATED or NONE) keeps only those rows; the server ignores it for a DRAFT, which is edited as a whole. */
  version: async (id: string, unit?: string) => (await apiClient.get<TrainingMatrixVersion>(`/training/matrix-versions/${id}`, { params: unit ? { unit } : undefined })).data,
  /** The matrix version in the form APD.0011, filled in the Word template that Training Administration enabled, as Word or PDF. */
  exportForm: (versionId: string, format: TrainingFormFormat) => trainingForm(`/training/matrix-versions/${versionId}/export`, format),
  save: async (id: string, body: { version: number; changeReason?: string; rows: { group: string; topicText?: string | null; documentId?: string | null; annualRequired: boolean; note?: string | null; positionIds: string[]; allEmployees?: boolean; locked?: boolean; gmp?: boolean; trainingUnit?: string | null; trainingMethod?: TrainingMethodCode | null }[] }) =>
    (await apiClient.put<TrainingMatrixVersion>(`/training/matrix-versions/${id}`, body)).data,
  eligibleApprovers: async (id: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/matrix-versions/${id}/eligible-approvers`, { params: { search, limit: 50 } })).data,
  submit: async (id: string, version: number, signatureToken: string, approverUserId: string) => (await apiClient.post<TrainingMatrixVersion>(`/training/matrix-versions/${id}/submit`, { version, signatureToken, approverUserId })).data,
  approve: async (id: string, version: number, signatureToken: string) => (await apiClient.post<TrainingMatrixVersion>(`/training/matrix-versions/${id}/approve`, { version, signatureToken })).data,
  reject: async (id: string, version: number, reason: string, signatureToken: string) => (await apiClient.post<TrainingMatrixVersion>(`/training/matrix-versions/${id}/reject`, { version, reason, signatureToken })).data,
  eligiblePreparers: async (id: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/matrix-versions/${id}/eligible-preparers`, { params: { search, limit: 50 } })).data,
  transfer: async (id: string, version: number, userId: string, reason: string) => (await apiClient.post<TrainingMatrixVersion>(`/training/matrix-versions/${id}/transfer`, { version, userId, reason })).data,
  compare: async (a: string, b: string) =>
    (await apiClient.get<{ from: number; to: number; added: TrainingMatrixRow[]; removed: TrainingMatrixRow[]; changed: (TrainingMatrixRow & { previousPositionIds: string[]; previousAnnualRequired: boolean; previousTrainingMethod?: TrainingMethodCode | null })[]; positions: { id: string; name: string }[] }>(`/training/matrix-versions/${a}/compare/${b}`)).data,
  /** Paged, searchable, sortable topics for the Training Topics administration screen (same shape as the other paged lists). */
  positions: async () => (await apiClient.get<{ data: TrainingPosition[] }>("/training/positions")).data.data,
  /** One page of the Work Positions that can be given; search, department filter and paging are done by the server. */
  positionsPage: async (params: { search?: string; departmentId?: string; exclude?: string; page: number; limit: number }) =>
    (await apiClient.get<TrainingPage<TrainingPosition> & { departments: { id: string; name: string }[] }>("/training/positions/page", { params })).data,
  personPositions: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingPersonPosition>>("/training/person-positions", { params })).data,
  personPositionDetails: async (personId: string, search?: string, page = 1, limit = 20) => (await apiClient.get<TrainingPage<{ id: string; name: string; department: string; carried: boolean; source: string }>>(`/training/person-positions/${personId}`, { params: { search: search || undefined, page, limit } })).data,
};

export interface TrainingComplianceSummary {
  required: number; ok: number; missing: number; updateNeeded: number; due: number; people: number; percentTrained: number | null; hasEffectiveMatrix: boolean;
  /** The effective matrix the figures are measured against, and the moment the server counted them. */ matrixVersionNo?: number; matrixEffectiveAt?: string | null; generatedAt?: string;
  /** The same figures for each Work Position of the matrix. */ positions?: TrainingComplianceSummaryPosition[];
  peopleWithoutPosition: number; /** People whose account is Suspended: not in the figures, no make-up training until the account is Active. */ suspendedPeople?: number; /** People whose department is not one of the dictionary: they are in no list of a department. */ peopleWithoutDepartment?: number; overdueActivities: number; dueSoonActivities: number; linesBeyondSopWindow?: number; openReviews?: number; /** New employees, and those of them who still miss a training. */ newEmployees?: number; newEmployeesWithGaps?: number;
}
export interface TrainingComplianceSummaryPosition { id: string; /** Given when every department is counted. */ departmentName?: string; name: string; people: number; required: number; ok: number; missing: number; updateNeeded: number; due: number; percentTrained: number | null }
export interface TrainingGapTraining { id: string; code?: string | null; title: string; people: number; missing: number; updateNeeded: number; due: number }
export interface TrainingGapTrainings { data: TrainingGapTraining[]; matrixVersionNo?: number; matrixEffectiveAt?: string | null; generatedAt?: string }
export interface TrainingGap { pid: string; fullName: string; avatar?: string | null; employeeCode?: string | null; positionName?: string | null; title: string; code?: string | null; annualRequired: boolean; lastDone?: string | null; status: "MISSING" | "UPDATE_NEEDED" | "DUE" | "OK"; lastRevision?: string | null; requiredRevision?: string | null; /** Started in the last days that Training Properties allows. */ isNew?: boolean; /** Holds no Work Position: only the rows for all employees apply. */ noRole?: boolean; /** The account is Suspended (away): listed, but not at work. */ suspended?: boolean; allEmployees?: boolean; /** The Department that gives the training. */ unitName?: string | null; tname?: string | null; dnum?: string | null }
/** A session of a planned training activity that covers a training. */
export interface TrainingPlannedSession { activityId: string; trainingNumber: string; trainingTopics: string; kind: string; status: string; sessionId: string; sessionNo: number; scheduledOn?: string | null; canAdd: boolean; participants: number }
export interface TrainingScanBatchResult {
  totalPages: number;
  stored: number;
  files: { packCode: string; person: string | null; pagesFound: number; pagesExpected: number; duplicatePages: number; state: "STORED" | "STORED_INCOMPLETE" | "ALREADY_UPLOADED" }[];
  unrecognisedPages: number[];
}

export interface TrainingPaperPack { id: string; sessionId: string; sessionNo: number; packKind: "ATTENDANCE" | "EXAM" | "SELFREAD"; packCode: string; copyNo: number; pageCount: number; peopleCount: number; sha256: string; reason?: string | null; printedAt: string; printedByName: string; scanCount: number; status: "ISSUED" | "RETURNED" | "LOST" | "VOIDED"; statusAt?: string | null; statusReason?: string | null; statusByName?: string | null }
export interface TrainingCheckInStatus { open: boolean; code?: string; secondsLeft?: number; invited: number; checkedIn: number }
export const trainingCheckInApi = {
  status: async (sessionId: string) => (await apiClient.get<TrainingCheckInStatus>(`/training/sessions/${sessionId}/check-in`)).data,
  open: async (sessionId: string) => (await apiClient.post<TrainingCheckInStatus>(`/training/sessions/${sessionId}/check-in/open`)).data,
  close: async (sessionId: string) => (await apiClient.post<TrainingCheckInStatus>(`/training/sessions/${sessionId}/check-in/close`)).data,
  checkIn: async (body: { code: string; signatureToken: string }) => (await apiClient.post<{ activityId: string; trainingNumber: string; sessionNo: number }>("/training/me/check-in", body)).data,
};

/** A downloaded file under the name the server gave it (for a form: the pattern set in Training Properties, with the copy number of a paper print). A screen never makes up its own. */
function namedFile(response: { data: Blob; headers?: unknown }): File {
  const disposition = String((response.headers as Record<string, unknown> | undefined)?.["content-disposition"] ?? "");
  const name = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? "download";
  return new File([response.data], name, { type: response.data.type });
}

/** The forms of Training written in the Word template of the company (APD.0118, APD.0108, FRM.0044, APD.0024, FRM.0007), as Word or PDF. */
export type TrainingFormFormat = "docx" | "pdf";
async function trainingForm(path: string, format: TrainingFormFormat, params: Record<string, string | number | undefined> = {}) {
  try {
    return namedFile(await apiClient.get<Blob>(path, { params: { ...params, format }, responseType: "blob" }));
  } catch (e) {
    const response = (e as { response?: { data?: unknown } }).response;
    if (response?.data instanceof Blob) {
      try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
    }
    throw e;
  }
}
async function trainingPaperForm(path: string, format: TrainingFormFormat, reason?: string, departmentId?: string) {
  try {
    return namedFile(await apiClient.post<Blob>(path, { format, reason, departmentId }, { responseType: "blob" }));
  } catch (e) {
    const response = (e as { response?: { data?: unknown } }).response;
    if (response?.data instanceof Blob) {
      try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
    }
    throw e;
  }
}
export interface TrainingVendor {
  id: string; name: string; reference?: string | null; validUntil?: string | null; createdAt: string; createdByName: string;
  approvedAt?: string | null; approvedByName?: string | null;
  /** The state as the server works it out: Draft, Active, Approval ended (the validity has passed) or Inactive. */
  status: "DRAFT" | "ACTIVE" | "EXPIRED" | "INACTIVE"; statusLabel: string;
  deactivatedAt?: string | null; deactivatedByName?: string | null; deactivateReason?: string | null;
  /** What the person may do with the row, decided by the server. */
  actions: { view: boolean; edit: boolean; approve: boolean; deactivate: boolean; activate: boolean };
}
/** The register of approved training vendors (SOP.0025): every filter, sort, page, state and action is the work of the server. */
export const trainingVendorsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingVendor>>("/training/vendors", { params })).data,
  get: async (id: string) => (await apiClient.get<TrainingVendor>(`/training/vendors/${id}`)).data,
  approvers: async () => (await apiClient.get<{ label: string; value: string }[]>("/training/vendors/approvers")).data,
  create: async (body: { name: string; reference?: string; validUntil?: string }) => (await apiClient.post<TrainingVendor>("/training/vendors", body)).data,
  update: async (id: string, body: { name: string; reference?: string; validUntil?: string }) => (await apiClient.put<TrainingVendor>(`/training/vendors/${id}`, body)).data,
  approve: async (id: string, signatureToken: string) => (await apiClient.post<TrainingVendor>(`/training/vendors/${id}/approve`, { signatureToken })).data,
  deactivate: async (id: string, reason: string, signatureToken: string) => (await apiClient.post<TrainingVendor>(`/training/vendors/${id}/deactivate`, { reason, signatureToken })).data,
  activate: async (id: string, reason: string, signatureToken: string, validUntil?: string) => (await apiClient.post<TrainingVendor>(`/training/vendors/${id}/activate`, { reason, signatureToken, validUntil })).data,
};
export const trainingFormsApi = {
  /** The paper prints to be signed by hand: a numbered copy; a reprint needs a reason. */
  /** One list for one department of the session; without a department, the list of the only department of the session. */
  selfReading: (sessionId: string, format: TrainingFormFormat, departmentId?: string, departmentName?: string) => trainingForm(`/training/sessions/${sessionId}/self-reading-list`, format, { department: departmentId, departmentName }),
  jobAssignmentPaper: (id: string, format: TrainingFormFormat, reason?: string) => trainingPaperForm(`/training/job-assignments/${id}/paper`, format, reason),
  requirement: (id: string, format: TrainingFormFormat) => trainingForm(`/training/requirements/${id}/export`, format),
  jobAssignment: (id: string, format: TrainingFormFormat) => trainingForm(`/training/job-assignments/${id}/export`, format),
  /** The form to look at in the tab: the final PDF with every signature once the employee has accepted, the form as it stands before; carries the watermark of the preview settings. */
  jobAssignmentView: (id: string) => trainingForm(`/training/job-assignments/${id}/form-view`, "pdf"),
};

export const trainingPaperApi = {
  /** The attendance list of the activity in the form APD.0117, as Word or PDF. */
  attendanceList: async (activityId: string, format: "docx" | "pdf", preview = false) => {
    try {
      return namedFile(await apiClient.get<Blob>(`/training/activities/${activityId}/attendance-list`, { params: { format, preview: preview || undefined }, responseType: "blob" }));
    } catch (e) {
      const response = (e as { response?: { data?: unknown } }).response;
      if (response?.data instanceof Blob) {
        try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
      }
      throw e;
    }
  },
  /** Where a numbered paper copy is: returned and filed, lost, or voided (Lost and Voided need a reason). */
  markCopy: async (packId: string, status: "LOST" | "VOIDED", reason?: string) => (await apiClient.post<TrainingPaperPack>(`/training/paper-packs/${packId}/status`, { status, reason })).data,
  packs: async (activityId: string) => (await apiClient.get<TrainingPaperPack[]>(`/training/activities/${activityId}/paper-packs`)).data,
  /** The test copies of a session: one file for each trainee in a ZIP, as PDF (ready to print) or as Word. */
  printExam: async (sessionId: string, reason?: string, format: "pdf" | "docx" = "pdf") => {
    try {
      return (await apiClient.post<Blob>(`/training/sessions/${sessionId}/exam-pack`, { reason, format }, { responseType: "blob" })).data;
    } catch (e) {
      const response = (e as { response?: { data?: unknown } }).response;
      if (response?.data instanceof Blob) {
        try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
      }
      throw e;
    }
  },
  rollCall: async (sessionId: string, body: { present: string[]; absent: { participantId: string; reason: string }[]; signatureToken: string }) => (await apiClient.post<TrainingActivityDetail>(`/training/sessions/${sessionId}/roll-call`, body)).data,
  setMode: async (sessionId: string, mode: string, reason?: string) => (await apiClient.post(`/training/sessions/${sessionId}/delivery-mode`, { mode, reason })).data,
  print: async (sessionId: string, reason?: string) => {
    try {
      return namedFile(await apiClient.post<Blob>(`/training/sessions/${sessionId}/paper-pack`, { reason }, { responseType: "blob" }));
    } catch (e) {
      // With a blob response the error body is a blob too; read it so that the stable code reaches trainingError.
      const response = (e as { response?: { data?: unknown } }).response;
      if (response?.data instanceof Blob) {
        try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
      }
      throw e;
    }
  },
};

/** The library of Training Assessments (APD.0009): tests (case 1) and checklists (case 2), designed once, approved with a signature, chosen by an activity. */
export type AssessmentKind = "QUESTIONS" | "CHECKLIST";
export type AssessmentItemKind = "SINGLE" | "MULTI" | "TRUE_FALSE" | "ESSAY" | "CHECK";
export interface TrainingAssessmentSummary {
  id: string; /** The Assessment Number. */ code: string; versionNo: number; /** The Assessment Revision: 0.0.1 is a first draft, 1.0.0 the first effective one, 1.0.1 its next draft. */ revisionNumber: string; /** The Assessment Name. */ name: string; kind: AssessmentKind; status: "DRAFT" | "PENDING_APPROVAL" | "EFFECTIVE" | "OBSOLETED";
  itemCount: number; /** What the menu of the row may offer, decided by the server. */ actions?: { view: boolean; continueDraft: boolean; review: boolean; obsolete?: boolean; submit?: boolean }; usedByActivities?: number; obsoletedByName?: string | null; obsoletedAt?: string | null; obsoleteReason?: string | null; createdAt?: string; /** null for a checklist: it has no score. */ maxScore: number | null; updatedAt: string; updatedByName: string; approvedAt?: string | null; approvedByName?: string | null;
}
/** The numbering of the essay questions in the form (Part II): after the multiple-choice questions, or again from 1. */
export type EssayNumbering = "CONTINUE" | "RESTART";
export interface TrainingAssessmentRevision { id: string; revisionNumber: string; name: string; status: TrainingAssessmentSummary["status"]; createdAt: string; createdByName: string; approvedAt?: string | null; current: boolean }
export interface TrainingAssessmentItem { no: number; kind: AssessmentItemKind; prompt: string; options: { id: string; text: string }[]; correct: string[]; points: number; modelAnswer?: string | null; optionLayout?: "VERTICAL" | "TWO_COLUMNS"; answerLines?: number | null; /** A picture under the question, as a data URL (PNG or JPEG); a test only. */ image?: string | null; /** The part of a checklist the line is in. */ section?: string | null }
export interface TrainingAssessmentDetail extends TrainingAssessmentSummary {
  /** The lifecycle stepper of this record, worked out on the server; the screen only draws it. */
  workflow?: WorkflowProgress;
  version: number; durationMinutes?: number | null; essayNumbering?: EssayNumbering; instructions?: string | null; createdByName?: string | null; submittedByName?: string | null; usedByActivities: number; items: TrainingAssessmentItem[];
  capabilities: { edit: boolean; obsolete: boolean; submit: boolean; returnToDraft: boolean; approve: boolean; upgradeRevision: boolean };
  /** Why Approve is not offered to a person who holds the permission (no item yet, or the person last changed the draft). */
  approveBlocker?: string | null;
}
export interface TrainingAssessmentSave {
  version?: number; name: string; kind: AssessmentKind; durationMinutes?: number; essayNumbering?: EssayNumbering; instructions?: string;
  items: { kind: AssessmentItemKind; prompt: string; options: { text: string }[]; correct: string[]; points: number; modelAnswer?: string; optionLayout?: "VERTICAL" | "TWO_COLUMNS"; answerLines?: number; image?: string }[];
}
export interface TrainingAssessmentChoice { id: string; code: string; revisionNumber: string; name: string; kind: AssessmentKind; itemCount: number; maxScore: number | null }
export const trainingAssessmentsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingAssessmentSummary>>("/training/assessments", { params })).data,
  /** The people who changed an assessment (each once), for the Last Changed By filter. */
  editors: async () => (await apiClient.get<string[]>("/training/assessments/editors")).data,
  approved: async (search?: string, kind?: AssessmentKind) => (await apiClient.get<{ data: TrainingAssessmentChoice[] }>("/training/assessments/approved", { params: { search, kind } })).data.data,
  get: async (id: string) => (await apiClient.get<TrainingAssessmentDetail>(`/training/assessments/${id}`)).data,
  /** Every revision of the assessment of {id}: searched, sorted and paged by the server. */
  revisions: async (id: string, params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingAssessmentRevision>>(`/training/assessments/${id}/revisions`, { params })).data,
  create: async (body: TrainingAssessmentSave) => (await apiClient.post<TrainingAssessmentDetail>("/training/assessments", body)).data,
  update: async (id: string, body: TrainingAssessmentSave) => (await apiClient.put<TrainingAssessmentDetail>(`/training/assessments/${id}`, body)).data,
  obsolete: async (id: string, body: { reason: string; signatureToken?: string }) => (await apiClient.post<TrainingAssessmentDetail>(`/training/assessments/${id}/obsolete`, body)).data,
  submit: async (id: string) => (await apiClient.post<TrainingAssessmentDetail>(`/training/assessments/${id}/submit`)).data,
  returnToDraft: async (id: string, reason: string) => (await apiClient.post<TrainingAssessmentDetail>(`/training/assessments/${id}/return`, { reason })).data,
  /** The paper as the trainees (or, with `key`, the trainer) would get it, drawn from what is in the editor, saved or not. A PDF; nothing is stored. */
  preview: async (body: { name: string; kind: AssessmentKind; items: TrainingAssessmentSave["items"]; durationMinutes?: number; essayNumbering?: EssayNumbering; instructions?: string; key: boolean; sideBySide?: boolean; code?: string; revisionNumber?: string }) => {
    try {
      return (await apiClient.post<Blob>("/training/assessments/preview", body, { responseType: "blob" })).data;
    } catch (e) {
      const response = (e as { response?: { data?: unknown } }).response;
      if (response?.data instanceof Blob) {
        try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
      }
      throw e;
    }
  },
  approve: async (id: string, signatureToken: string, reason?: string) => (await apiClient.post<TrainingAssessmentDetail>(`/training/assessments/${id}/approve`, { signatureToken, reason })).data,
  upgradeRevision: async (id: string) => (await apiClient.post<TrainingAssessmentDetail>(`/training/assessments/${id}/upgrade-revision`)).data,
  choose: async (activityId: string, assessmentId: string, sessionId?: string) => (await apiClient.put<TrainingActivityDetail>(`/training/activities/${activityId}/assessment`, { assessmentId, sessionId: sessionId || undefined })).data,
  unchoose: async (activityId: string, sessionId?: string) => (await apiClient.post<TrainingActivityDetail>(`/training/activities/${activityId}/assessment/remove`, undefined, { params: { sessionId: sessionId || undefined } })).data,
};

export interface TrainingTranscriptionLine { participantId: string; fullName: string; state: "ATTENDED" | "ABSENT"; absenceReason?: string | null; scoreObtained?: number | null; scoreMax?: number | null; remarks?: string | null; part?: string | null }
export interface TrainingTranscription {
  id: string; sessionId: string; sessionNo: number; status: "ENTERED" | "VERIFIED" | "REJECTED"; lateReason?: string | null; rejectReason?: string | null; enteredAt: string; verifiedAt?: string | null;
  evidenceId: string; evidenceName: string; enteredBy: string; enteredByName: string; verifiedByName?: string | null; lines: TrainingTranscriptionLine[];
}
export interface TrainingTranscriptionBody { evidenceId: string; idempotencyKey: string; lateReason?: string; lines: { participantId: string; state: string; absenceReason?: string; scoreObtained?: number; scoreMax?: number; remarks?: string; part?: string }[] }
export const trainingTranscriptionApi = {
  list: async (activityId: string) => (await apiClient.get<TrainingTranscription[]>(`/training/activities/${activityId}/transcriptions`)).data,
  listPage: async (activityId: string, page: number, limit: number) => (await apiClient.get<TrainingPage<TrainingTranscription> & { pendingSessionIds: string[] }>(`/training/activities/${activityId}/transcriptions/paged`, { params: { page, limit } })).data,
  enter: async (sessionId: string, body: TrainingTranscriptionBody) => (await apiClient.post<TrainingTranscription>(`/training/sessions/${sessionId}/transcriptions`, body)).data,
  verify: async (id: string, signatureToken: string) => (await apiClient.post<TrainingTranscription>(`/training/transcriptions/${id}/verify`, { signatureToken })).data,
  reject: async (id: string, reason: string) => (await apiClient.post<TrainingTranscription>(`/training/transcriptions/${id}/reject`, { reason })).data,
};

export interface TrainingExportBatch {
  id: string; departmentId: string; departmentName: string; year: number; status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED"; reason: string; rejectReason?: string | null; personCount: number;
  generatedAt?: string | null; sha256?: string | null; sizeBytes?: number | null; createdAt: string; preparedByName: string; approvedByName?: string | null; canApprove: boolean; canDownload: boolean;
}
/** One print or one e-mail of the personal training record of a person (SOP.0003 5.3.10). Dates are written by the server (dd/MM/yyyy HH:mm:ss). */
export interface TrainingRecordDelivery { id: string; personUserId: string; personName: string; employeeCode?: string | null; department?: string | null; kind: "PRINTED" | "EMAILED"; recordYear?: number | null; recordsThrough?: string | null; doneAt: string; note?: string | null; sentToName?: string | null; doneByName?: string | null }
export const trainingRecordDeliveriesApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingRecordDelivery>>("/training/record-deliveries", { params })).data,
  /** Send the changed records to the heads of the units now, without waiting for the morning run. */
  sendNow: async () => (await apiClient.post<{ sent: number }>("/training/record-deliveries/send-now", {})).data,
};
export const trainingBatchExportsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingExportBatch>>("/training/record-exports/batches", { params })).data,
  preview: async (departmentId: string, year: number) => (await apiClient.get<{ people: number; tooMany: boolean; limit: number }>("/training/record-exports/batches/preview", { params: { departmentId, year } })).data,
  eligibleApprovers: async (departmentId: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>("/training/record-exports/batches/eligible-approvers", { params: { departmentId, search, limit: 50 } })).data,
  create: async (body: { departmentId: string; year: number; reason: string; approverUserId: string; signatureToken: string }) => (await apiClient.post<TrainingExportBatch>("/training/record-exports/batches", body)).data,
  approve: async (id: string, signatureToken: string) => (await apiClient.post<TrainingExportBatch>(`/training/record-exports/batches/${id}/approve`, { signatureToken })).data,
  reject: async (id: string, reason: string) => (await apiClient.post<TrainingExportBatch>(`/training/record-exports/batches/${id}/reject`, { reason })).data,
  download: async (id: string) => namedFile(await apiClient.get<Blob>(`/training/record-exports/batches/${id}/download`, { responseType: "blob" })),
};

export interface TrainingPersonnelReviewSummary {
  id: string; reviewNo: number; personUserId: string; fullName: string; avatar?: string | null; employeeCode?: string | null; department?: string | null; kind: "NEW_HIRE" | "ABSENCE_RETURN" | "DEPT_TRANSFER" | "LOCATION_TRANSFER";
  status: "OPEN" | "CLOSED" | "CANCELLED"; eventDate: string; createdAt: string; createdByName: string; openItems: number; closerName?: string | null; closedByName?: string | null;
}
export interface TrainingReviewItem {
  itemCode: string; lastDone?: string | null; requirementStatus?: "MISSING" | "UPDATE_NEEDED" | "DUE" | "OK" | null; label: string; labelVi?: string | null; hint?: string | null; canLink?: boolean; status: "PENDING" | "DONE" | "NOT_NEEDED"; activityId?: string | null; trainingNumber?: string | null; trainingTopics?: string | null;
  /** TRAINING (a line of the matrix), SPECIMEN, JOB_ASSIGNMENT, HANDOVER, JOB_ROLE (the records answer) or MANUAL (a person marks it). */
  checkType?: "TRAINING" | "SPECIMEN" | "JOB_ASSIGNMENT" | "HANDOVER" | "JOB_ROLE" | "MANUAL"; canMarkDone?: boolean; rowGroup?: string | null; topicText?: string | null; documentNumber?: string | null; annual?: boolean;
  note?: string | null; doneAt?: string | null; doneByName?: string | null;
  /** What the system already holds for the item (a specimen signature, a job assignment, an export of the record); it never marks the item done. */
  /** Each part is an English sentence with `{name}` places: the screen translates the sentence and fills the values. */
  systemCheck?: { found: boolean; parts: { template: string; values: Record<string, string | number> }[] } | null;
}
export interface TrainingPersonnelReview extends TrainingPersonnelReviewSummary {
  /** The lifecycle stepper of this record, worked out on the server; the screen only draws it. */
  workflow?: WorkflowProgress;
  absenceFrom?: string | null; absenceTo?: string | null; absenceOverSixMonths?: boolean; departmentFrom?: string | null; departmentTo?: string | null; note?: string | null; closedAt?: string | null; closedByName?: string | null;
  cancelReason?: string | null; items: TrainingReviewItem[]; closerUserId?: string | null; closerName?: string | null; readyToClose?: boolean;
  jobRoleIds?: string[]; jobRoles?: { id: string; name: string }[]; assigneeName?: string | null; matrixDepartmentId?: string | null;
  capabilities: { editItems: boolean; close: boolean; changeCloser?: boolean; cancel: boolean };
}
export interface TrainingReviewRequirement { key: string; title: string; topicText?: string | null; documentNumber?: string | null; annualRequired: boolean; rowGroup: string }
export interface TrainingReviewClass { activityId: string; trainingNumber: string; trainingTopics: string; createdAt: string; covers?: number; listed?: boolean }
export interface TrainingReviewClasses { open: TrainingReviewClass[]; earlier: TrainingReviewClass[]; canCreate: boolean }
export interface TrainingReviewPlan { departmentFrom?: string | null; departmentTo?: string | null; closerUserId?: string | null; closerName?: string | null; absenceRetrainMonths: number; problem?: string | null; departmentId?: string | null }
export const trainingReviewsApi = {
  /** The people of the Closer filter. */
  closers: async () => (await apiClient.get<{ data: { id: string; fullName: string }[] }>("/training/personnel-reviews/closers")).data.data,
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingPersonnelReviewSummary>>("/training/personnel-reviews", { params })).data,
  /** How many reviews are ready and wait for the signed-in person to close them. */
  waitingCount: async () => (await apiClient.get<TrainingPage<TrainingPersonnelReviewSummary>>("/training/personnel-reviews", { params: { waitingForMe: true, page: 1, limit: 1 } })).data.pagination.total,
  get: async (id: string) => (await apiClient.get<TrainingPersonnelReview>(`/training/personnel-reviews/${id}`)).data,
  create: async (body: { personUserId: string; kind: string; eventDate: string; absenceFrom?: string; absenceTo?: string; departmentTo?: string; note?: string; jobRoleIds?: string[]; assigneeUserId?: string }) =>
    (await apiClient.post<TrainingPersonnelReview>("/training/personnel-reviews", body)).data,
  /** What the dialog that opens a review reads from the records: the department of the employee, the head who closes, the months of absence the SOP asks for, and what blocks the review. */
  plan: async (params: { personId: string; kind?: string; departmentTo?: string }) => (await apiClient.get<TrainingReviewPlan>("/training/personnel-reviews/plan", { params })).data,
  eligibleClosers: async (personId: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>("/training/personnel-reviews/eligible-closers", { params: { personId, search, limit: 50 } })).data,
  changeCloser: async (id: string, closerUserId: string, reason: string) => (await apiClient.put<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/closer`, { closerUserId, reason })).data,
  item: async (id: string, itemCode: string, body: { status: string; activityId?: string | null; note?: string | null }) => (await apiClient.put<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/items/${itemCode}`, body)).data,
  close: async (id: string, signatureToken: string) => (await apiClient.post<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/close`, { signatureToken })).data,
  cancel: async (id: string, reason: string) => (await apiClient.post<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/cancel`, { reason })).data,
  setJobRoles: async (id: string, jobRoleIds: string[]) => (await apiClient.put<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/job-roles`, { jobRoleIds })).data,
  requirements: async (id: string) => (await apiClient.get<TrainingReviewRequirement[]>(`/training/personnel-reviews/${id}/requirements`)).data,
  setRetraining: async (id: string, keys: string[]) => (await apiClient.put<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/retraining`, { keys })).data,
  classes: async (id: string) => (await apiClient.get<TrainingReviewClasses>(`/training/personnel-reviews/${id}/classes`)).data,
  addToClass: async (id: string, activityId: string) => (await apiClient.post<TrainingPersonnelReview>(`/training/personnel-reviews/${id}/classes/${activityId}/add`)).data,
  createClass: async (id: string, copyFromActivityId?: string) => (await apiClient.post<TrainingPersonnelReview & { createdActivityId: string }>(`/training/personnel-reviews/${id}/classes`, { copyFromActivityId })).data,
};
export interface TrainingPersonnelEvent {
  id: string; personUserId: string; fullName: string; employeeCode?: string | null; avatar?: string | null; department?: string | null;
  kind: "NEW_HIRE" | "ABSENCE_RETURN" | "DEPT_TRANSFER" | "POSITION_CHANGE" | "START_DATE_MISSING"; eventDate: string; absenceFrom?: string | null; absenceTo?: string | null;
  departmentFrom?: string | null; departmentTo?: string | null; positionFrom?: string | null; positionTo?: string | null; status: "OPEN" | "HANDLED" | "DISMISSED"; reviewId?: string | null; closedReason?: string | null; canAct: boolean;
}
export const trainingPersonnelEventsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingPersonnelEvent>>("/training/personnel-events", { params })).data,
  count: async () => (await apiClient.get<{ open: number }>("/training/personnel-events/count")).data.open,
  dismiss: async (id: string, reason: string, signatureToken: string) => (await apiClient.post(`/training/personnel-events/${id}/dismiss`, { reason, signatureToken })).data,
};

export interface ExamOption { id: string; text: string }
export interface ExamQuestion { id: string; qNo: number; kind: "SINGLE" | "MULTI" | "TRUE_FALSE"; prompt: string; options: ExamOption[]; points: number; correct?: string[]; image?: string | null }
export interface TrainingExamDefinition { minutes?: number | null; questions: ExamQuestion[]; canSeeKey: boolean }
export interface TrainingExamAttemptView { attemptId: string; attemptNo: number; status: "IN_PROGRESS"; startedAt?: string | null; dueAt?: string | null; questions: ExamQuestion[] }
export interface TrainingExamSummary { attemptId: string; attemptNo: number; status: "SUBMITTED" | "EXPIRED"; scoreObtained?: number | null; scoreMax?: number | null; percent?: number | null; submittedAt?: string | null }
export interface TrainingExamMine { result: "PENDING" | "PASSED" | "FAILED"; attempt: TrainingExamAttemptView | TrainingExamSummary | null; canStart: boolean }
export const trainingExamApi = {
  get: async (activityId: string) => (await apiClient.get<TrainingExamDefinition>(`/training/activities/${activityId}/exam`)).data,
  mine: async (participantId: string) => (await apiClient.get<TrainingExamMine>(`/training/me/participations/${participantId}/exam`)).data,
  start: async (participantId: string) => (await apiClient.post<TrainingExamAttemptView>(`/training/me/participations/${participantId}/exam/start`)).data,
  submit: async (attemptId: string, body: { answers: Record<string, string[]>; signatureToken: string }) => (await apiClient.post<TrainingExamMine>(`/training/exam-attempts/${attemptId}/submit`, body)).data,
  release: async (participantId: string, reason: string) => (await apiClient.post(`/training/participants/${participantId}/exam/release`, { reason })).data,
};

export type TrainingPrepItem = "VENUE" | "EQUIPMENT" | "MATERIALS" | "NOTICE";
export interface TrainingPreparationRow { itemCode: TrainingPrepItem; status: "PENDING" | "DONE" | "NOT_NEEDED"; assignedTo?: string | null; assignedToName?: string | null; /** The department asked to prepare the line (SOP.0003 5.3.6). */ assignedDepartmentId?: string | null; assignedDepartmentName?: string | null; note?: string | null; updatedAt?: string | null; updatedByName?: string | null }
export interface TrainingPreparationSession { sessionId: string; sessionNo: number; sessionStatus: string; open: number; items: TrainingPreparationRow[] }
export const trainingPreparationApi = {
  get: async (activityId: string) => (await apiClient.get<TrainingPreparationSession[]>(`/training/activities/${activityId}/preparation`)).data,
  update: async (sessionId: string, item: TrainingPrepItem, body: { status: string; assignedTo?: string | null; note?: string | null; assignedDepartmentId?: string | null }) =>
    (await apiClient.put<TrainingPreparationSession[]>(`/training/sessions/${sessionId}/preparation/${item}`, body)).data,
  /** Fills in what the record already answers (room, materials, notice, equipment not needed); a line a person set is never changed. */
  fillIn: async (activityId: string) => (await apiClient.post<TrainingPreparationSession[]>(`/training/activities/${activityId}/preparation/fill-in`, {})).data,
};

/** A document that a training from Document Control uses as its material: the document itself, one that shares its Training Number, or one it lists as related. */
export interface TrainingDocumentSource { role: "MAIN" | "GROUP" | "RELATED"; documentId: string; revisionId?: string | null; documentNumber: string; documentName?: string | null; revisionNumber?: string | null; revisionStatus?: string | null; /** The revision is approved (Pending Training or later): it can be read as the training material. */ approved?: boolean; /** A related document with no revision in progress: the same as before, read with the others. */ unchanged?: boolean   /** The revision is the one that was read in the training (written down when the training started). */
  frozen?: boolean;
}
/** What the form of the first session starts with for such a training (SOP.0003 5.1.2 and 5.3.6); every value can be changed. */
export interface TrainingSessionDefaults { method: string; assessmentMethod: string; trainerUserId?: string | null; trainerName?: string | null }
export interface TrainingDocumentSources { documents: TrainingDocumentSource[]; sessionDefaults: TrainingSessionDefaults | null }
export const trainingDocumentSourcesApi = {
  get: async (activityId: string) => (await apiClient.get<TrainingDocumentSources>(`/training/activities/${activityId}/document-sources`)).data,
};

export type TrainingCopyType = "requirement" | "job-assignment";
export interface TrainingCopyRow { id: string; departmentId: string; departmentName: string; sentAt: string; sentByName: string; note?: string | null; receivedAt?: string | null; receivedByName?: string | null; canReceive: boolean; canRemind?: boolean; headMissing?: boolean }
/** A department a copy can go to, with its Department Head. `sendable` is false when a head is required and there is none. */
export interface TrainingCopyRecipient { departmentId: string; departmentName: string; headName?: string | null; headUsername?: string | null; headEmail?: string | null; sendable: boolean }
export interface TrainingCopyLog { rows: TrainingCopyRow[]; canSend: boolean; recipients?: TrainingCopyRecipient[] }
export interface TrainingMyCopy { id: string; objectType: "TRAINING_REQUIREMENT" | "TRAINING_JOB_ASSIGNMENT"; objectId: string; objectName: string; fromDepartment?: string | null; sentAt: string; sentByName: string; note?: string | null; receivedAt?: string | null; receivedByName?: string | null; canReceive: boolean }
export const trainingCopyApi = {
  list: async (type: TrainingCopyType, id: string) => (await apiClient.get<TrainingCopyLog>(`/training/copies/${type}/${id}`)).data,
  send: async (type: TrainingCopyType, id: string, departmentIds: string[]) => (await apiClient.post<TrainingCopyLog>(`/training/copies/${type}/${id}`, { departmentIds })).data,
  receive: async (copyId: string) => (await apiClient.post(`/training/copy-distributions/${copyId}/receive`)).data,
  remind: async (copyId: string) => (await apiClient.post<TrainingCopyLog>(`/training/copy-distributions/${copyId}/remind`)).data,
  /** The copies sent to the department of the person: sorted, paged and limited to the kinds the person may read by the server. */
  mine: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingMyCopy>>("/training/copy-distributions/mine", { params })).data,
};

/** Work suspended after a failed assessment (D-12). */
export interface TrainingSuspension {
  id: string; personUserId: string; fullName: string; employeeCode?: string | null; avatar?: string | null; position?: string | null; activityId: string; trainingNumber: string;
  topicText?: string | null; percent?: number | null; status: "OPEN" | "CLEARED"; raisedAt: string; clearedAt?: string | null; clearBasis?: "RETRAINED_PASSED" | "RESUMED_BY_HEAD" | null;
  clearReason?: string | null; clearedByName?: string | null; clearTrainingNumber?: string | null;
}
/** How long the records of a person who has left are kept (SOP.0003 5.3.10). */
export interface TrainingRetentionRow {
  id: string; fullName: string; employeeCode?: string | null; avatar?: string | null; position?: string | null; terminationDate: string; retainedUntil: string; records: number; ended: boolean;
}
/** One line of the queue of Document Impact Assessment: a department of the Distribution List of a document ({@code id} is the id of that line). */
export interface TrainingImpactRow {
  id: string; activityId?: string | null; trainingNumber?: string | null; trainingTopics?: string | null; activityStatus?: TrainingActivityStatus | null; documentId: string; revisionId?: string | null; documentNumber?: string | null; documentName?: string | null; revisionNumber?: string | null;
  departmentName: string; createdAt: string; outcome?: "MATRIX_UPDATE_NEEDED" | "MATRIX_ALREADY_COVERS" | "NO_TRAINING_IMPACT" | null; assessedAt?: string | null; assessedByName?: string | null;
  assessmentReason?: string | null; impactStatus: "PENDING" | "MATRIX_UPDATE_PENDING" | "DONE"; canAssess: boolean;
  /** The person may open the detail of the line (own department, or all departments); another department is only listed. */
  canOpen?: boolean;
  /** The department needs training and what it sent to Document Control (SOP.0003 5.3.4). */
  needsTraining?: boolean; requiredCount?: number; listSubmittedAt?: string | null; listPending?: boolean; canSendList?: boolean;
  /** The training was implemented before the impact was assessed or the matrix updated (SOP.0003 5.3.1): a deviation, handled outside this screen. */
  deviation?: boolean;
  /** What is left to do on the line (a machine value; the screen says it in words). */
  nextAction?: "ASSESS" | "UPDATE_MATRIX" | "SEND_LIST" | "AWAITING_ASSESSMENT" | "AWAITING_LIST" | "DEVIATION" | "NONE";
}
/** The detail of one line of the Document Impact Assessment (own department, or all departments). */
export interface TrainingImpactDetail extends TrainingImpactRow { positionNames: string[]; effectiveMatrixVersion?: number | null; /** The version of the department matrix to open to update it (being prepared, else in use). */ matrixVersionId?: string | null }
/** One department of the Distribution List of the document of a training, and where it stands (DEC-TRAINING-2026-12-02-01). */
export interface TrainingActivityDepartmentLine {
  id: string;
  departmentName: string;
  ownerDepartment: boolean;
  impactStatus: "PENDING" | "MATRIX_UPDATE_PENDING" | "DONE";
  outcome?: "MATRIX_UPDATE_NEEDED" | "MATRIX_ALREADY_COVERS" | "NO_TRAINING_IMPACT" | null;
  needsTraining: boolean;
  requiredCount: number;
  listSubmittedAt?: string | null;
  listPending: boolean;
  stage: "ASSESSMENT_PENDING" | "LIST_PENDING" | "MATRIX_PENDING" | "DONE";
  canOpen: boolean;
  /** While the matrix must be updated: the version of the department matrix to open (being prepared, else in use). */
  matrixVersionId?: string | null;
}

export interface TrainingImpactHistoryRow { id: string; outcome: "MATRIX_UPDATE_NEEDED" | "MATRIX_ALREADY_COVERS" | "NO_TRAINING_IMPACT"; reason?: string | null; assessedAt: string; assessedByName: string; signed: boolean; positionNames?: string | null; hasPreviousList: boolean }
export interface TrainingListSubmissionRow { id: string; submittedAt: string; submittedByName: string; peopleCount: number; signed: boolean }
/** A person on a list kept for the history (a list sent to Document Control, or the list an assessment replaced). */
export interface TrainingListedPerson { fullName: string; email?: string | null; employeeCode?: string | null; department?: string | null; position?: string | null; source: "POSITION" | "ADDED"; reason?: string | null }
export interface TrainingImpactPosition { id: string; code?: string | null; name: string; inMatrix: boolean }
export interface TrainingImpactContext {
  distributionId: string; activityId?: string | null; trainingNumber?: string | null; documentNumber?: string | null; documentName?: string | null; revisionNumber?: string | null;
  /** The department assessing and whether it owns the document. */
  departmentId?: string; departmentName?: string; ownerDepartment?: boolean;
  effectiveMatrix?: { id: string; versionNo: number } | null; inEffectiveMatrix: boolean; positionsInMatrix: string[]; positions: { id: string; name: string }[];
  latest: { outcome: string; reason: string; positions: { id: string; name: string }[] | string; assessedAt: string; assessedByName: string }[];
}
/** The people a department must have trained on a document, and what it sent to Document Control (SOP.0003 5.3.4). */
/** A Work Position a person holds now; `named` says the assessment named it (the reason the person is on the list). The server sends the list as JSON text. */
export interface TrainingWorkPosition { name: string; named: boolean }
export interface TrainingRequiredPerson { personId: string; fullName: string; email?: string | null; workPositions?: string | TrainingWorkPosition[] | null; employeeCode?: string | null; department?: string | null; position?: string | null; accountStatus?: string | null; source: "POSITION" | "ADDED"; reason?: string | null }
export interface TrainingRequiredList {
  distributionId: string; documentNumber?: string | null; documentName?: string | null; revisionNumber?: string | null; departmentName?: string; needsTraining: boolean; pending: boolean;
  people: TrainingRequiredPerson[]; /** People named on a paper training record who have no account (left the company): kept for the history. */ paperTrainees?: { fullName: string; employeeCode?: string | null; department: string }[]; submission?: { submittedAt: string; submittedByName: string; peopleCount: number } | null; canEdit: boolean; canSubmit: boolean;
}
export const trainingFollowUpApi = {
  suspensions: async (params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingSuspension>>("/training/compliance/suspensions", { params })).data,
  retention: async (params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingRetentionRow> & { retentionYears: number }>("/training/compliance/retention", { params })).data,
  documentImpactAssessments: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingImpactRow>>("/training/document-impact-assessments", { params })).data,
  documentImpactAssessmentsSummary: async (departmentId?: string) => (await apiClient.get<{ pending: number; matrixUpdatePending: number }>("/training/document-impact-assessments/summary", { params: { departmentId } })).data,
  impactDetail: async (lineId: string) => (await apiClient.get<TrainingImpactDetail>(`/training/impact-lines/${lineId}/detail`)).data,
  impactAssessments: async (lineId: string, params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingImpactHistoryRow>>(`/training/impact-lines/${lineId}/assessments`, { params })).data,
  impactAssessmentPeople: async (lineId: string, assessmentId: string) => (await apiClient.get<{ people: TrainingListedPerson[] }>(`/training/impact-lines/${lineId}/assessments/${assessmentId}/people`)).data.people,
  impactSubmissions: async (lineId: string, params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingListSubmissionRow>>(`/training/impact-lines/${lineId}/submissions`, { params })).data,
  impactSubmissionPeople: async (lineId: string, submissionId: string) => (await apiClient.get<{ people: TrainingListedPerson[] }>(`/training/impact-lines/${lineId}/submissions/${submissionId}/people`)).data.people,
  impactContext: async (lineId: string) => (await apiClient.get<TrainingImpactContext>(`/training/impact-lines/${lineId}`)).data,
  /** The Work Positions of the department that the assessment can name, one page at a time: search, sort and paging by the server. */
  impactPositions: async (lineId: string, params: Record<string, string | number | boolean | undefined>) =>
    (await apiClient.get<TrainingPage<TrainingImpactPosition>>(`/training/impact-lines/${lineId}/positions`, { params })).data,
  assess: async (lineId: string, body: { outcome: string; reason?: string; positionIds: string[]; /** Only the answer "No training impact" is signed. */ signatureToken?: string }) =>
    (await apiClient.post<TrainingImpactContext>(`/training/impact-lines/${lineId}/assessment`, body)).data,
  /** The list of the people the department must have trained, and what it sent to Document Control. */
  requiredPeople: async (lineId: string) => (await apiClient.get<TrainingRequiredList>(`/training/impact-lines/${lineId}/required-people`)).data,
  /** The people the department may put on its list: its own people, and for Quality Assurance the Head of its Business Unit. */
  eligiblePeople: async (lineId: string, params: { search?: string; page: number; limit: number }) =>
    (await apiClient.get<{ data: TrainingPerson[]; pagination: { total: number; totalPages: number } }>(`/training/impact-lines/${lineId}/eligible-people`, { params })).data,
  addRequiredPeople: async (lineId: string, personIds: string[], reason: string) => (await apiClient.post<TrainingRequiredList>(`/training/impact-lines/${lineId}/required-people`, { personIds, reason })).data,
  removeRequiredPerson: async (lineId: string, personId: string, reason?: string) => (await apiClient.delete<TrainingRequiredList>(`/training/impact-lines/${lineId}/required-people/${personId}`, { params: { reason } })).data,
  submitRequiredPeople: async (lineId: string, signatureToken: string) => (await apiClient.post<TrainingRequiredList>(`/training/impact-lines/${lineId}/required-people/submit`, { signatureToken })).data,
};

/** A compliance print. A refusal comes back as a blob and is read so that its code can be shown. */
async function printedFile(url: string, params: Record<string, string | number | boolean | undefined>) {
  try {
    return namedFile(await apiClient.get<Blob>(url, { params, responseType: "blob" }));
  } catch (e) {
    const response = (e as { response?: { data?: unknown } }).response;
    if (response?.data instanceof Blob) {
      try { response.data = JSON.parse(await response.data.text()); } catch { /* keep the original error */ }
    }
    throw e;
  }
}

export const trainingComplianceApi = {
  /** The training activities planned for a training (a topic by its name, a document by its number), to add people to. */
  plannedTrainings: async (params: { topicName?: string; documentNumber?: string }) => (await apiClient.get<{ data: TrainingPlannedSession[] }>("/training/compliance/planned-trainings", { params })).data.data,
  summary: async (departmentId?: string, search?: string) => (await apiClient.get<TrainingComplianceSummary>("/training/compliance/summary", { params: { departmentId, search } })).data,
  summaryPositions: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingComplianceSummaryPosition>>("/training/compliance/summary/positions", { params })).data,
  coverage: async (params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingGap>>("/training/compliance/coverage", { params })).data,
  gapTrainings: async (departmentId?: string) => (await apiClient.get<TrainingGapTrainings>("/training/compliance/coverage/trainings", { params: { departmentId } })).data,
  /** The Work Positions of the matrix of a department, or with `senior` the senior managers who have a matrix of their own. */
  positions: async (departmentId?: string, senior?: boolean) => (await apiClient.get<CompletionPosition[]>("/training/compliance/positions", { params: { departmentId, senior: senior || undefined } })).data,
  cellDetail: async (params: { departmentId?: string; personId: string; rowId: string }) => (await apiClient.get<CompletionCellDetail>("/training/compliance/matrix-completion/cell", { params })).data,
  printCompletion: (params: Record<string, string | number | boolean | undefined>) => printedFile("/training/compliance/matrix-completion/print", params),
  printSummary: (params: Record<string, string | number | boolean | undefined>) => printedFile("/training/compliance/summary/print", params),
  printGaps: (params: Record<string, string | number | boolean | undefined>) => printedFile("/training/compliance/coverage/print", params),
  matrixCompletion: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<MatrixCompletion>("/training/compliance/matrix-completion", { params })).data,
};

export type CompletionState = "NOT_REQUIRED" | "IN_PROGRESS" | "QUALIFIED" | "UPDATE_NEEDED" | "DUE" | "REQUIRED";
export interface CompletionPosition { id: string; code: string; name: string; rowCount: number; peopleCount: number; /** Sent for a senior manager's own matrix. */ departmentId?: string }
export interface CompletionColumn { rowId: string; group: "FACTORY_GENERAL" | "DEPARTMENT_GENERAL" | "SOP"; code?: string | null; title: string; annual: boolean; currentRevision?: string | null }
export interface CompletionCellDetail {
  person: { id: string; fullName: string; employeeCode?: string | null; department?: string | null; positions?: string | null };
  requirement: { code?: string | null; title: string; group: "FACTORY_GENERAL" | "DEPARTMENT_GENERAL" | "SOP"; annual: boolean; sop: boolean; currentRevision?: string | null };
  state: CompletionState; requiredRevision?: string | null; periodMonths: number; /** The approved periodic requirement that made the SOP due again. */ dueRequestNo?: string | null; lastDoneOn?: string | null; lastRevision?: string | null; lastTrainingNumber?: string | null; lastActivityId?: string | null; nextDueOn?: string | null;
  records: { id: string; recordNo: number; trainingNumber: string; activityId?: string | null; completedOn: string; documentRevision?: string | null; method: string; result: string; voided: boolean; voidReason?: string | null }[];
  openTrainings: { id: string; trainingNumber: string; trainingTopics: string; status: string; dueDate?: string | null; scheduledOn?: string | null }[];
}
export interface CompletionCell { status: CompletionState; lastDoneOn?: string | null; lastRevision?: string | null; activityId?: string | null }
export interface CompletionPerson { openReviews?: string[]; personId: string; fullName: string; employeeCode?: string | null; done: number; required: number; eligibleForAssignment: boolean; cells: Record<string, CompletionCell> }
/** One Work Position column of the matrix. A cell is there only when the row asks the position; its status is the worst of the holders, null when nobody holds it. */
export interface CompletionPositionCell { status: CompletionState | null; done: number; total: number; people: { personId: string; fullName: string; employeeCode?: string | null; status: CompletionState }[] }
export interface CompletionPositionColumn { positionId: string; name: string; /** A row of the matrix ticks this position; the others are there only because someone holds them. */ ticked: boolean; peopleCount: number; done: number; required: number; cells: Record<string, CompletionPositionCell> }
interface PageInfo { page: number; limit: number; total: number; totalPages: number }
/** Totals of the position over everyone who matches the search, before the state filter and the paging; "open" names those still to be trained on a row. */
export interface CompletionSummary {
  people: number; ready: number; withGap: number;
  rows: Record<string, { counts: Partial<Record<CompletionState, number>>; open: { personId: string; fullName: string; employeeCode?: string | null; status: CompletionState }[]; moreOpen: number }>;
}
export interface MatrixCompletion { summary?: CompletionSummary; hasEffectiveMatrix: boolean; matrixVersionNo?: number; matrixEffectiveAt?: string | null; generatedAt?: string; data: CompletionPerson[]; positionColumns: CompletionPositionColumn[]; columns: CompletionColumn[]; pagination: PageInfo; columnPagination: PageInfo }

export interface TrainingJobSummary { id: string; issueNo: number; caseType: "INITIAL" | "CHANGE" | "ADDITIONAL"; status: "DRAFT" | "PENDING_RECEIVER" | "EFFECTIVE" | "OBSOLETED" | "CANCELLED"; createdAt: string; effectiveAt?: string | null; fullName: string; avatar?: string | null; employeeCode?: string | null; positionName: string; positions?: { id: string; name: string; carried: boolean }[]; positionsCount?: number; departmentName: string; actions: { view: boolean; continueDraft: boolean; review: boolean } }
/** One line of part 4 of APD.0024: the Vietnamese text and the English one under it (italic on the form); a box holds several lines. */
export interface TrainingJobDuty { sortOrder?: number; responsibility: string; description?: string | null; responsibilityEn?: string | null; descriptionEn?: string | null }
export interface TrainingEligibilityItem { title: string; code?: string | null; jobRoleName?: string; annualRequired: boolean; lastDone?: string | null; status?: "MISSING" | "UPDATE_NEEDED" | "DUE" | "OK"; lastRevision?: string | null; requiredRevision?: string | null; /** The matrix of the department, or a training ticked for this assignment. */ source?: "MATRIX" | "CHOSEN" | "FACTORY" | "ALL_EMPLOYEES" }
export interface TrainingEligibility { openSuspensions?: number; matrixMissing: boolean; matrixVersionId?: string | null; items: TrainingEligibilityItem[]; complete: boolean; missingCount?: number }
export interface TrainingJobDetail extends Omit<TrainingJobSummary, "fullName" | "employeeCode" | "positionName"> {
  /** The lifecycle stepper of this record, worked out on the server; the screen only draws it. */
  workflow?: WorkflowProgress;
  personUserId: string; personName: string; positionId: string; positionName: string; departmentNames?: string; /** Every Work Position of this issuance; `carried` is a role the person already held. */ roles?: { id: string; name: string; department: string; carried: boolean }[]; previousPositionName?: string | null; directSuperiorTitle?: string | null; subordinateTitles?: string | null;
  substituteTitle?: string | null; changeReason?: string | null; jurisdiction?: string | null; exceptionReason?: string | null; exceptionApprovedBy?: string | null; assignorTitle?: string | null; cancelReason?: string | null; /** Why the person sent it back; empty again once it is sent anew. */ returnReason?: string | null;
  version: number; duties: TrainingJobDuty[]; requiredItems?: { topicText?: string | null; documentId?: string | null; title: string; code?: string | null }[]; approvers: TrainingApproverRow[]; signatures?: { meaning: string; fullName: string; signedAt: string }[]; eligibility?: TrainingEligibility;
  capabilities: { edit: boolean; requestException: boolean; approveException: boolean; submit: boolean; accept: boolean; giveBack: boolean; cancel: boolean };
}
export interface TrainingJobSave { personUserId?: string; positionId?: string; /** The Work Positions this assignment gives, one or several. */ positionIds?: string[]; directSuperiorTitle?: string; subordinateTitles?: string; substituteTitle?: string; changeReason?: string; jurisdiction?: string; duties: TrainingJobDuty[]; version?: number; /** How a later Work Position relates to the ones the person holds: it replaces one (CHANGE) or is added (ADDITIONAL). */ mode?: "CHANGE" | "ADDITIONAL"; replacesPositionId?: string; /** Trainings (topics, SOPs) ticked as a condition, besides the matrix of the Work Position. */ requiredTopics?: string[]; requiredDocumentIds?: string[] }
export const trainingJobsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingJobSummary>>("/training/job-assignments", { params })).data,
  get: async (id: string) => (await apiClient.get<TrainingJobDetail>(`/training/job-assignments/${id}`)).data,
  positions: async (id: string, search?: string, page = 1, limit = 20) => (await apiClient.get<TrainingPage<{ id: string; name: string; department: string; carried: boolean }>>(`/training/job-assignments/${id}/positions`, { params: { search: search || undefined, page, limit } })).data,
  eligibility: async (person: string, positions: string[], topics: string[] = [], documentIds: string[] = []) =>
    (await apiClient.get<TrainingEligibility>("/training/job-assignments/eligibility", { params: { person, position: positions.join(","), topics: topics.length ? topics : undefined, documentIds: documentIds.join(",") || undefined } })).data,
  create: async (body: TrainingJobSave) => (await apiClient.post<TrainingJobDetail>("/training/job-assignments", body)).data,
  update: async (id: string, body: TrainingJobSave) => (await apiClient.put<TrainingJobDetail>(`/training/job-assignments/${id}`, body)).data,
  requestException: async (id: string, reason: string, approverUserId: string) => (await apiClient.post<TrainingJobDetail>(`/training/job-assignments/${id}/exception`, { reason, approverUserId })).data,
  eligibleApprovers: async (id: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/job-assignments/${id}/exception/eligible-approvers`, { params: { search, limit: 50 } })).data,
  approveException: async (id: string, signatureToken: string) => (await apiClient.post<TrainingJobDetail>(`/training/job-assignments/${id}/exception/approve`, { signatureToken })).data,
  submit: async (id: string, version: number, signatureToken: string, assignorTitle?: string) => (await apiClient.post<TrainingJobDetail>(`/training/job-assignments/${id}/submit`, { version, signatureToken, assignorTitle })).data,
  accept: async (id: string, version: number, signatureToken: string) => (await apiClient.post<TrainingJobDetail>(`/training/job-assignments/${id}/accept`, { version, signatureToken })).data,
  cancel: async (id: string, version: number, reason: string) => (await apiClient.post<TrainingJobDetail>(`/training/job-assignments/${id}/cancel`, { version, reason })).data,
  giveBack: async (id: string, version: number, reason: string) => (await apiClient.post<TrainingJobDetail>(`/training/job-assignments/${id}/return`, { version, reason })).data,
};

export interface TrainingSpecimen {
  /** The lifecycle stepper of this record, worked out on the server; the screen only draws it. */
  workflow?: WorkflowProgress;
  hasSecond?: boolean;
  /** True when a watermark was stamped on the pictures: the original can be opened beside the stamped picture the screens show. */
  watermarked?: boolean;
  id: string; personUserId: string; fullName: string; avatar?: string | null; employeeCode?: string | null; department?: string | null; versionNo: number; status: "PENDING_CONFIRMATION" | "APPROVED" | "OBSOLETED";
  effectiveDate?: string | null; contentType: string; sizeBytes: number; changeReason?: string | null; rejectReason?: string | null; createdAt: string; uploadedByName: string; confirmedByName?: string | null;
  capabilities: { viewImage: boolean };
}
/** The work position of a person for Training (read only, for the profile); an empty object when there is none or the person may not see it. */
export const trainingWorkPositionApi = {
  of: async (personId: string) => (await apiClient.get<{ positionName?: string; source?: string; roles?: { jobRoleId: string; positionName: string; departmentName?: string | null; validFrom?: string; source: string }[] }>(`/training/job-assignments/work-position/${personId}`)).data,
};
/** One version of the specimen signature of a person, as the Specimen Signature Revision sub-tab lists it. */
export interface TrainingSpecimenRevision { id: string; versionNo: number; status: TrainingSpecimen["status"]; effectiveDate?: string | null; createdAt: string; changeReason?: string | null; rejectReason?: string | null; uploadedByName: string; confirmedByName?: string | null; current: boolean }
export const trainingSpecimenApi = {
  get: async (id: string) => (await apiClient.get<TrainingSpecimen>(`/training/specimen-signatures/${id}`)).data,
  revisions: async (id: string, params: Record<string, string | number | undefined>) => (await apiClient.get<TrainingPage<TrainingSpecimenRevision>>(`/training/specimen-signatures/${id}/revisions`, { params })).data,
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingSpecimen>>("/training/specimen-signatures", { params })).data,
  upload: async (file: File, file2: File, personId?: string, reason?: string, headSigned?: boolean) => {
    const form = new FormData();
    form.append("file", file);
    form.append("file2", file2);
    const params: Record<string, string> = {};
    if (headSigned) params.headSigned = "true";
    if (personId) params.personId = personId;
    if (reason) params.reason = reason;
    return (await apiClient.post<TrainingSpecimen>("/training/specimen-signatures", form, { params, headers: { "Content-Type": "multipart/form-data" } })).data;
  },
  /** The specimen signature in force of a person (an empty object when there is none), to open it beside a scan. */
  current: async (personId: string) => (await apiClient.get<{ id?: string; versionNo?: number; effectiveDate?: string; hasSecond?: boolean; watermarked?: boolean; fullName?: string }>(`/training/specimen-signatures/person/${personId}/current`)).data,
  /** The picture the screens show (stamped when a watermark was applied), or with variant "original" the picture as it was uploaded (the server writes that opening to the Audit Trail). */
  image: async (id: string, which = 1, variant: "shown" | "original" = "shown") => (await apiClient.get<Blob>(`/training/specimen-signatures/${id}/image`, { params: { which, variant }, responseType: "blob" })).data,
};

export interface TrainingRecordExport {
  id: string; personUserId: string; fullName: string; avatar?: string | null; employeeCode?: string | null; status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED"; reason: string; rejectReason?: string | null;
  recordCount?: number | null; generatedAt?: string | null; sha256?: string | null; createdAt: string; preparedByName: string; approvedByName?: string | null; canApprove?: boolean; canDownload?: boolean;
}
export const trainingExportsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingRecordExport>>("/training/record-exports", { params })).data,
  eligibleApprovers: async (personId: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>("/training/record-exports/eligible-approvers", { params: { personId, search, limit: 50 } })).data,
  create: async (body: { personUserId: string; reason: string; approverUserId: string; signatureToken: string }) => (await apiClient.post<TrainingRecordExport>("/training/record-exports", body)).data,
  approve: async (id: string, signatureToken: string) => (await apiClient.post<TrainingRecordExport>(`/training/record-exports/${id}/approve`, { signatureToken })).data,
  reject: async (id: string, reason: string) => (await apiClient.post<TrainingRecordExport>(`/training/record-exports/${id}/reject`, { reason })).data,
  download: async (id: string) => namedFile(await apiClient.get<Blob>(`/training/record-exports/${id}/download`, { responseType: "blob" })),
};

export interface TrainingRequirementSummary { /** Of the whole plant (SOP.0003 5.3.2); older ones may be of one department. */ plantWide?: boolean; id: string; requestNo: string; year: number; kind: "ANNUAL" | "SOP_PERIODIC"; status: "DRAFT" | "PENDING_REVIEW" | "PENDING_APPROVAL" | "EFFECTIVE"; dueBy: string; departmentName: string; lineCount: number; createdAt: string; createdByName?: string | null; actions?: { edit: boolean; review: boolean; approve: boolean; track: boolean; print: boolean } }
export interface TrainingRequirementLine {
  id: string; lineNo: number; plannedMonth: string; /** The day the training of the line was completed. */ executedOn?: string | null; topicText?: string | null; documentId?: string | null; activityId?: string | null; /** The periodic review a SOP of a periodic requirement was taken from. */ periodicReviewId?: string | null; postponedFrom?: string | null; postponeReason?: string | null; beyondSopWindow?: boolean;
  qaComment?: string | null; qaSignedAt?: string | null; qaSignedByName?: string | null; title: string; code?: string | null; trainingNumber?: string | null; activityStatus?: string | null;
  lineStatus: "PLANNED" | "POSTPONED" | "IN_PROGRESS" | "DONE" | "OVERDUE";
}
export interface TrainingRequirementDetail extends Omit<TrainingRequirementSummary, "lineCount"> {
  /** Read only because a copy was sent to the department of the person: its Audit Trail is not offered. */ copyReader?: boolean;
  /** The contents SOP.0003 5.3.2 names that no line covers yet. */ missingMandatory?: string[];
  /** SOPs reviewed in the month of a periodic requirement that no requirement holds yet ("code — name"). */ reviewedNotIncluded?: string[];
  /** The day the review of the SOPs was completed (periodic requirement). */ reviewCompletedOn?: string | null;
  /** The lifecycle stepper of this record, worked out on the server; the screen only draws it. */
  workflow?: WorkflowProgress;
  departmentId: string; version: number; rejectReason?: string | null; createdByName?: string | null; preparedByName?: string | null; reviewedByName?: string | null; approvedByName?: string | null; preparedAt?: string | null; reviewedAt?: string | null; approvedAt?: string | null; rejectedByName?: string | null; rejectedAt?: string | null;
  /** Chosen while the requirement is a draft; only these two persons may review and approve it. */
  reviewerUser?: TrainingPerson | null; approverUser?: TrainingPerson | null;
  lines: TrainingRequirementLine[]; approvers: TrainingApproverRow[];
  capabilities: { edit: boolean; submit: boolean; review: boolean; approve: boolean; reject: boolean; postpone: boolean; openActivity: boolean; qaSign: boolean; transfer?: boolean };
}
/** A month with reviewed SOPs that no periodic requirement holds yet. */
export interface TrainingReviewMonth { month: string; count: number; lastReviewedOn: string }
/** A SOP whose periodic review was recorded without change and that needs periodic training. */
export interface TrainingReviewedDocument { reviewId: string; documentId: string; code: string; name: string; version?: string | null; reviewedOn: string; validUntil?: string | null }
export interface TrainingSuggestion { topicText?: string | null; documentId?: string | null; title: string; code?: string | null; /** For the plant-wide requirement: the departments that require it. */ departments?: string | null }
export const trainingRequirementsApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingRequirementSummary>>("/training/requirements", { params })).data,
  /** The reviewers and approvers the list can be filtered by, and how many requirements wait for the signed-in person at each step. */
  listPeople: async () => (await apiClient.get<{ reviewers: { id: string; name: string }[]; approvers: { id: string; name: string }[]; pendingReview: number; pendingApproval: number }>("/training/requirements/list-people")).data,
  get: async (id: string) => (await apiClient.get<TrainingRequirementDetail>(`/training/requirements/${id}`)).data,
  create: async (body: { year?: number; kind: string; dueBy?: string; reviewCompletedOn?: string }) => (await apiClient.post<TrainingRequirementDetail>("/training/requirements", body)).data,
  reviewMonths: async () => (await apiClient.get<{ data: TrainingReviewMonth[] }>("/training/requirements/review-months")).data.data,
  reviewedDocuments: async (month: string) => (await apiClient.get<{ data: TrainingReviewedDocument[] }>("/training/requirements/reviewed-documents", { params: { month } })).data.data,
  suggestions: async (year: number, departmentId?: string, plantWide = false) => (await apiClient.get<{ data: TrainingSuggestion[] }>("/training/requirements/suggestions", { params: { year, departmentId, plantWide: plantWide || undefined } })).data.data,
  save: async (id: string, body: { version: number; dueBy?: string; lines: { plannedMonth: string; topicText?: string | null; documentId?: string | null; periodicReviewId?: string | null }[]; reviewerUserId: string | null; approverUserId: string | null }) => (await apiClient.put<TrainingRequirementDetail>(`/training/requirements/${id}`, body)).data,
  eligibleApprovers: async (id: string, step: "REQUIREMENT_REVIEW" | "REQUIREMENT_APPROVE", excludeUserId?: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/requirements/${id}/eligible-approvers`, { params: { step, excludeUserId, search: search || undefined, limit: 50 } })).data,
  eligiblePreparers: async (id: string, search?: string) => (await apiClient.get<TrainingPage<TrainingPerson>>(`/training/requirements/${id}/eligible-preparers`, { params: { search, limit: 50 } })).data,
  transfer: async (id: string, version: number, userId: string, reason: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/${id}/transfer`, { version, userId, reason })).data,
  submit: async (id: string, version: number, signatureToken: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/${id}/submit`, { version, signatureToken })).data,
  review: async (id: string, version: number, signatureToken: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/${id}/review`, { version, signatureToken })).data,
  approve: async (id: string, version: number, signatureToken: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/${id}/approve`, { version, signatureToken })).data,
  reject: async (id: string, version: number, reason: string, signatureToken: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/${id}/reject`, { version, reason, signatureToken })).data,
  postpone: async (lineId: string, reason: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/lines/${lineId}/postpone`, { reason })).data,
  openActivity: async (lineId: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/lines/${lineId}/open-activity`)).data,
  qaSign: async (lineId: string, signatureToken: string, comment?: string) => (await apiClient.post<TrainingRequirementDetail>(`/training/requirements/lines/${lineId}/qa-sign`, { signatureToken, comment })).data,
};

export interface TrainingMaterial { id: string; title: string; sessionId?: string | null; sessionNo?: number | null; linkUrl?: string | null; purpose: "CONTENT" | "EXAM" | "ANSWER_KEY"; originalName?: string | null; contentType?: string | null; sizeBytes?: number | null; sha256?: string | null; createdAt: string; removedAt?: string | null; removeReason?: string | null; uploadedByName: string }

export interface TrainingFormTemplate {
  /** `code` is the Document Number, `title` the Document Name and `versionLabel` the Revision Number of the form. */
  id: string; code: string; title: string; versionLabel: string; originalName: string; sizeBytes: number; sha256: string; remark?: string | null; status: "ENABLED" | "DISABLED";
  uploadedAt: string; uploadedByName: string; enabledAt?: string | null; enabledByName?: string | null; disabledAt?: string | null; disabledByName?: string | null; disableReason?: string | null;
  /** TOKENS: written with tokens and checked against the contract of its form. LEGACY: an earlier template, found by its printed words, tokens not checked. NOT_APPLICABLE: APD.0009. */
  tokenMode?: "TOKENS" | "LEGACY" | "NOT_APPLICABLE" | null;
  /** What the check found (one problem to a line); empty when the template agrees with its contract. */
  checkProblems?: string | null;
  checkedAt?: string | null;
}
/** What the system fixes for a form of the Training Annex. */
export interface TrainingAnnexSlot { name: string; stage: string; meanings: string[] }
export interface TrainingAnnexContract {
  checked: boolean; scalars: string[]; groups: { name: string; fields: string[]; repeatsBlock: boolean }[]; cases: string[]; checks: string[]; blocks: string[]; required: string[]; slots: TrainingAnnexSlot[];
}
export interface TrainingAnnexRow { id: string; code: string; title: string; status: "ACTIVE" | "INACTIVE"; enabledVersion?: string | null; tokenMode?: "TOKENS" | "LEGACY" | "NOT_APPLICABLE" | null; enabledAt?: string | null; templateCount: number; tokenChecked: boolean; actions: { view: boolean; edit: boolean; enable: boolean; disable: boolean } }
export interface TrainingAnnexDetail { code: string; title: string; contract: TrainingAnnexContract; starterAvailable: boolean; templates: TrainingFormTemplate[] }
export const trainingAnnexApi = {
  page: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingAnnexRow>>("/training/annex", { params })).data,
  detail: async (code: string) => (await apiClient.get<TrainingAnnexDetail>(`/training/annex/${code}`)).data,
  starter: async (code: string) => (await apiClient.get<Blob>(`/training/annex/${code}/starter`, { responseType: "blob" })).data,
  preview: async (templateId: string) => (await apiClient.get<Blob>(`/training/annex/templates/${templateId}/preview`, { responseType: "blob" })).data,
};
export interface TrainingFormTemplateRef { id: string; code: string; title: string; versionLabel: string; originalName: string; sha256: string; enabledAt?: string | null }
export const trainingFormTemplatesApi = {
  page: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingFormTemplate>>("/training/form-templates", { params })).data,
  current: async () => (await apiClient.get<{ data: TrainingFormTemplateRef[] }>("/training/form-templates/current")).data.data,
  upload: async (file: File, body: { code: string; title: string; versionLabel: string; remark?: string }) => {
    const form = new FormData();
    form.append("file", file);
    return (await apiClient.post<TrainingFormTemplate>("/training/form-templates", form, { params: body, headers: { "Content-Type": "multipart/form-data" } })).data;
  },
  enable: async (id: string, signatureToken: string, reason: string) => (await apiClient.post<TrainingFormTemplate>(`/training/form-templates/${id}/enable`, { signatureToken, reason })).data,
  disable: async (id: string, reason: string) => (await apiClient.post<TrainingFormTemplate>(`/training/form-templates/${id}/disable`, { reason })).data,
  viewConfig: async (id: string) => (await apiClient.get<Record<string, unknown>>(`/training/form-templates/${id}/view-config`, { params: { logoUrl: `${getBrowserReachableApiBaseUrl()}/branding/logo` } })).data,
  download: async (id: string) => (await apiClient.get<Blob>(`/training/form-templates/${id}/download`, { responseType: "blob" })).data,
};

export interface TrainingPaperEvidence {
  id: string; kind: "ATTENDANCE_SHEET" | "ASSESSMENT" | "OTHER"; originalName: string; sizeBytes: number; sha256: string; remark?: string | null; formUsed?: string | null; uploadedAt: string; receivedAt?: string | null;
  participantId?: string | null; participantName?: string | null; packId?: string | null; packCode?: string | null; uploadedByName: string; receivedByName?: string | null; contentType?: string; wholeSession?: boolean;
}
export interface TrainingPersonEvidence extends TrainingPage<TrainingPaperEvidence> { trainingNumber: string; trainingTopics: string }
export interface TrainingActivityFiles { materials: TrainingMaterial[]; evidence: TrainingPaperEvidence[]; canUploadMaterial: boolean; canSeeAnswerKey: boolean; canUploadEvidence: boolean; canReceive: boolean }
export const trainingFilesApi = {
  list: async (activityId: string) => (await apiClient.get<TrainingActivityFiles>(`/training/activities/${activityId}/files`)).data,
  uploadMaterial: async (activityId: string, file: File, title?: string, purpose: "CONTENT" | "EXAM" | "ANSWER_KEY" = "CONTENT", onProgress?: (percent: number) => void, sessionId?: string) => {
    const form = new FormData();
    form.append("file", file);
    return (await apiClient.post<TrainingActivityFiles>(`/training/activities/${activityId}/materials`, form, { params: { title, purpose, sessionId: sessionId || undefined }, headers: { "Content-Type": "multipart/form-data" }, onUploadProgress: (e) => { if (e.total) onProgress?.(Math.round((e.loaded / e.total) * 100)); } })).data;
  },
  /** The materials of earlier trainings that can be used again; using one copies it into the activity. */
  library: async (search?: string) => (await apiClient.get<{ data: { id: string; title: string; originalName?: string | null; sizeBytes?: number | null; linkUrl?: string | null; createdAt: string; trainingNumber: string; trainingTopics: string }[] }>("/training/materials/library", { params: { search: search || undefined } })).data.data,
  fromLibrary: async (activityId: string, materialId: string, sessionId?: string) => (await apiClient.post<TrainingActivityFiles>(`/training/activities/${activityId}/materials/from-library`, { materialId, sessionId: sessionId || undefined })).data,
  addLink: async (activityId: string, title: string, url: string, sessionId?: string) => (await apiClient.post<TrainingActivityFiles>(`/training/activities/${activityId}/material-links`, { title, url, sessionId: sessionId || undefined })).data,
  removeMaterial: async (id: string, reason: string) => (await apiClient.post<TrainingActivityFiles>(`/training/materials/${id}/remove`, { reason })).data,
  viewConfig: async (id: string) => (await apiClient.get<Record<string, unknown>>(`/training/materials/${id}/view-config`, { params: { logoUrl: `${getBrowserReachableApiBaseUrl()}/branding/logo` } })).data,
  previewMaterial: async (id: string) => (await apiClient.get<Blob>(`/training/materials/${id}/preview`, { responseType: "blob" })).data,
  downloadMaterial: async (id: string) => (await apiClient.get<Blob>(`/training/materials/${id}/download`, { responseType: "blob" })).data,
  uploadEvidence: async (activityId: string, file: File, kind: string, participantId?: string, remark?: string, onProgress?: (percent: number) => void, formUsed?: string, packId?: string) => {
    const form = new FormData();
    form.append("file", file);
    return (await apiClient.post<TrainingActivityFiles>(`/training/activities/${activityId}/paper-evidence`, form, { params: { kind, participantId, remark, formUsed, packId }, headers: { "Content-Type": "multipart/form-data" }, onUploadProgress: (e) => { if (e.total) onProgress?.(Math.round((e.loaded / e.total) * 100)); } })).data;
  },
  /** One scanned PDF with the pages of many people in any order; the server sorts them by the QR code of each page. */
  uploadScanBatch: async (activityId: string, file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData();
    form.append("file", file);
    return (await apiClient.post<TrainingScanBatchResult>(`/training/activities/${activityId}/paper-evidence/batch`, form, { headers: { "Content-Type": "multipart/form-data" }, onUploadProgress: (event) => onProgress?.(event.total ? Math.round((event.loaded / event.total) * 100) : 0) })).data;
  },
  receiveEvidence: async (id: string) => (await apiClient.post<TrainingActivityFiles>(`/training/paper-evidence/${id}/receive`)).data,
  downloadEvidence: async (id: string) => (await apiClient.get<Blob>(`/training/paper-evidence/${id}/download`, { responseType: "blob" })).data,
  /** The scans of one person in one activity, for the records, the reviews and My Training. */
  personEvidence: async (personId: string, activityId: string, params: Record<string, string | number | boolean | undefined> = {}) =>
    (await apiClient.get<TrainingPersonEvidence>(`/training/people/${personId}/activities/${activityId}/evidence`, { params })).data,
  personEvidenceViewConfig: async (personId: string, activityId: string, evidenceId: string) =>
    (await apiClient.get<Record<string, unknown>>(`/training/people/${personId}/activities/${activityId}/evidence/${evidenceId}/view-config`, { params: { logoUrl: `${getBrowserReachableApiBaseUrl()}/branding/logo` } })).data,
  personEvidenceFile: async (personId: string, activityId: string, evidenceId: string, inline: boolean) =>
    (await apiClient.get<Blob>(`/training/people/${personId}/activities/${activityId}/evidence/${evidenceId}/file`, { params: { inline }, responseType: "blob" })).data,
};

export interface TrainingLegacyRow {
  revisionId: string; documentId: string; documentNumber: string; documentLabel?: string | null; documentName: string; revisionNumber: string; completionDate?: string | null; paperTrainingNumber?: string | null;
  activityId?: string | null; traineeCount?: number | null; contentType?: string | null;
  /** FILED: the person who imported (or attached) the evidence signed it. VERIFIED: evidence that a person verified before the second person was dropped (history). */
  evidenceId?: string | null; evidenceStatus?: "FILED" | "VERIFIED" | null; notEvidenced?: boolean | null; notEvidencedReason?: string | null; originalName?: string | null;
  submittedAt?: string | null; verifiedAt?: string | null; submittedByName?: string | null; verifiedByName?: string | null;
}
export interface TrainingLegacyPerson {
  role: "TRAINEE" | "SIGNATORY"; personId: string; fullName: string; employeeCode?: string | null; department?: string | null; position?: string | null;
  documentNumber?: string | null; revisionNumber?: string | null; recordWritten: boolean; recordVoided?: boolean;
}
export interface TrainingLegacyNumberInfo {
  number: string; exists: boolean; usedElsewhere?: boolean; legacy?: boolean; activityId?: string; evidenceStatus?: "FILED" | "VERIFIED" | null; traineeCount?: number;
  documents?: { documentNumber: string; documentName: string; revisionNumber: string }[];
}
export const trainingLegacyApi = {
  queue: async (params: Record<string, string | number | boolean | undefined>) => (await apiClient.get<TrainingPage<TrainingLegacyRow> & { canSubmit: boolean }>("/training/legacy-evidence", { params })).data,
  /** The persons named with the evidence of a historical activity, with whether their training record is written. */
  people: async (activityId: string, params: { page: number; limit: number }) => (await apiClient.get<TrainingPage<TrainingLegacyPerson> & { evidenceStatus?: "FILED" | "VERIFIED" | null }>(`/training/legacy-evidence/activities/${activityId}/people`, { params })).data,
  /** What the import form needs to know about a paper Training Number: new, shared with another document, evidence on file. */
  numberInfo: async (number: string) => (await apiClient.get<TrainingLegacyNumberInfo>("/training/legacy-evidence/number-info", { params: { number } })).data,
  /** Attaches the scan (or declares the paper lost) of a revision imported earlier without it. The person who attaches it signs: there is no second person to verify. */
  submit: async (revisionId: string, signatureToken: string, file: File | null, notEvidenced: boolean, reason?: string, traineeIds: string[] = []) => {
    const form = new FormData();
    if (file) form.append("file", file);
    form.append("signatureToken", signatureToken);
    return (await apiClient.post<TrainingLegacyRow>(`/training/legacy-evidence/revisions/${revisionId}`, form, {
      params: { notEvidenced, reason, traineeIds: traineeIds.length ? traineeIds.join(",") : undefined }, headers: { "Content-Type": "multipart/form-data" } })).data;
  },
  download: async (id: string) => (await apiClient.get<Blob>(`/training/legacy-evidence/${id}/download`, { responseType: "blob" })).data,
  /** The scan for the viewer of the page; the server writes it to the audit trail as a view, not as a download. */
  view: async (id: string) => (await apiClient.get<Blob>(`/training/legacy-evidence/${id}/download`, { params: { inline: true }, responseType: "blob" })).data,
};

/** The stable code the server answered with, mapped to a sentence. The screen never shows the raw code or any internal detail. */
const ERROR_TEXT: Record<string, string> = {
  TRAINING_SCOPE_DENIED: "Your permissions or department do not allow this action.",
  TRAINING_ACTIVITY_VERSION_CHANGED: "Someone else changed this training activity. Reload it and try again.",
  TRAINING_REPEAT_SOURCE_INCOMPLETE: "This session has no place (or no online link). Edit the session first, then repeat it.",
  TRAINING_ACTIVITY_INVALID_STATE: "This action is not available in the current status of the activity (for example, the content is locked once the people have been told; use Edit Content to change it).",
  TRAINING_ACTIVITY_INVALID_TRANSITION:"This action is not available in the current status of the activity.",
  TRAINING_APPROVER_NOT_ELIGIBLE: "This person is not eligible for the step (permission, department or separation of duties).",
  TRAINING_APPROVER_ALREADY_DESIGNATED: "A person is already designated for this step. Use Reassign to change the person.",
  TRAINING_APPROVERS_MUST_DIFFER: "Choose two different people: the first and the second approver.",
  TRAINING_APPROVERS_NOT_SAVED: "Select and save the two approvers first.",
  TRAINING_APPROVERS_SAVED_AS_A_PAIR: "The two approvers are selected together with Select Approver.",
  TRAINING_FIRST_APPROVAL_REQUIRED: "The second approval can be given only after the first approval.",
  TRAINING_SEGREGATION_OF_DUTIES: "The same person cannot do both steps of this process.",
  TRAINING_SIGNATURE_REQUIRED: "An electronic signature is required.",
  TRAINING_REASON_REQUIRED: "A reason is required.",
  TRAINING_PAPER_STATUS: "A paper pack can be printed after the participants are notified and until the training is submitted for confirmation.",
  TRAINING_PAPER_SESSION_STATUS: "A paper pack can be printed only for a session that is planned or held.",
  TRAINING_PAPER_NOT_PAPER: "Set the session to Paper or Mixed first.",
  TRAINING_PAPER_TOO_LARGE: "A paper pack holds at most 500 trainees. Split the session.",
  TRAINING_DELIVERY_MODE_INVALID: "Choose Electronic, Paper or Mixed.",
  TRAINING_TRANSCRIPTION_STATUS: "Results can be typed from paper only while the training is in progress.",
  TRAINING_TRANSCRIPTION_OPEN: "A transcription of this session is already waiting to be checked.",
  TRAINING_TRANSCRIPTION_DECIDED: "This transcription has already been decided.",
  TRAINING_TRANSCRIPTION_LINES_INVALID: "Check the lines: each person once, and only people of this session.",
  TRAINING_TRANSCRIPTION_ALREADY_RECORDED: "Someone in the list already has attendance recorded. Leave that person out.",
  TRAINING_SCAN_REQUIRED: "Attach the scan of the paper first (Training Materials, paper evidence) and choose it.",
  TRAINING_LATE_REASON_REQUIRED: "More than one day has passed since the session. Say why the results are typed late.",
  TRAINING_IDEMPOTENCY_REQUIRED: "The request is incomplete. Close the form and open it again.",
  TRAINING_CHECKIN_CODE_INVALID: "The code is not right or has changed. Ask the trainer for the code on the screen now.",
  TRAINING_CHECKIN_STATUS: "The check-in is not open for this training.",
  TRAINING_CHECKIN_NOT_TODAY: "You can check in only on the day of the session.",
  TRAINING_CHECKIN_ALREADY: "Your attendance is already recorded.",
  TRAINING_ATTENDANCE_ALREADY: "The attendance of this person is already recorded and is not overwritten.",
  TRAINING_RESULT_ALREADY_PASSED: "This person has already passed; the result is not recorded again.",
  TRAINING_ATTENDANCE_NOT_RECORDED: "There is no attendance to correct yet.",
  TRAINING_ATTENDANCE_UNCHANGED: "Choose a different attendance from the one recorded.",
  TRAINING_ATTENDANCE_HAS_RESULT: "This person already has a score, a test or a transcribed result, so the attendance cannot be corrected.",
  TRAINING_PARTICIPATION_INVALID: "Choose how the person takes part.",
  TRAINING_PARTICIPATION_UNCHANGED: "The participation and the reason are the same as before.",
  TRAINING_PARTICIPANT_IS_TRAINER: "This person is the trainer of the session. The trainer is written in the content of the training, not in the list of the people who take part.",
  TRAINING_TRAINER_IS_PARTICIPANT: "This person is on the list of the session. Remove them from the list before they become the trainer.",
  TRAINING_PARTICIPATION_NOT_APPLICABLE: "How a person takes part does not apply to an external training or a self-reading.",
  TRAINING_PARTICIPATION_HAS_RESULT: "This person already has a score, a test or a typed result, so the participation cannot be changed.",
  TRAINING_LIST_LOCKED: "The attendee list is confirmed and is not changed. Train a person who is not on it in a supplementary training or in a new unplanned training.",
  TRAINING_REPEAT_DATES_INVALID: "Choose from 1 to 20 different days.",
  TRAINING_SESSION_CANCELLED: "This session is cancelled and cannot be repeated.",
  TRAINING_TEMPLATE_INVALID: "Check the form code, the title and the version.",
  TRAINING_TEMPLATE_VERSION_EXISTS: "This version of the form is already uploaded.",
  TRAINING_TEMPLATE_REVISION_INVALID: "Write the Revision Number of the document in force in Document Control, for example 1.0.0 or 2.0.0.",
  TRAINING_TEMPLATE_CHECK_FAILED: "The tokens of this template do not agree with the form. See the Template Check tab, fix the Word file and upload it as a new version.",
  TRAINING_ANNEX_PREVIEW_NEEDS_TOKENS: "Only a template written with tokens can be previewed. An earlier template is checked when a form is made from a real record.",
  TRAINING_ANNEX_VERIFY_FAILED: "The form was refused: what was written did not match the record. The template is not usable until it is corrected.",
  TRAINING_TEMPLATE_ALREADY_ENABLED: "This template is already enabled.",
  TRAINING_TEMPLATE_NOT_ENABLED: "This template is not enabled.",
  TRAINING_EDITOR_UNAVAILABLE: "The online editor is not available now. Upload the file from your computer instead.",

  TRAINING_EDIT_SOURCE_MISSING: "There is no Word file to start from. Add the exam template first.",
  TRAINING_EXAM_CONVERT_FAILED: "The Word exam could not be turned into a PDF now. Try again, or upload the exam as a PDF.",
  TRAINING_ROLL_CALL_STATUS: "A roll-call can be made only while the training is in progress.",
  TRAINING_ROLL_CALL_LINES_INVALID: "Mark each person once.",
  TRAINING_ROLL_CALL_ALREADY_RECORDED: "Someone in the list already has attendance recorded. Close the form and open it again.",
  TRAINING_DAY_ALREADY_OFF: "That day is already a day off (Saturday, Sunday or already in the list).",
  TRAINING_DAY_NOT_FOUND: "That day is not in the list.",
  TRAINING_NAME_REQUIRED: "Give the day a short name.",
  TRAINING_PREPARATION_ITEM_INVALID: "Unknown preparation item.",
  TRAINING_PREPARATION_STATUS_INVALID: "Choose Pending, Done or Not needed.",
  TRAINING_PREPARATION_ASSIGNEE_INVALID: "Choose an active person.",
  TRAINING_PREPARATION_SESSION_CLOSED: "The preparation of a session that was postponed or cancelled is not kept.",
  TRAINING_COPY_NOT_APPROVED: "Only an effective requirement or a job assignment in force can be sent.",
  TRAINING_COPY_DEPARTMENTS_INVALID: "Choose at least one department.",
  TRAINING_COPY_ALREADY_RECEIVED: "This copy was already received.",
  TRAINING_COPY_NO_HEAD: "This department has no active Department Head. Add one in Settings > Dictionaries > Departments.",
  TRAINING_NOTE_TOO_LONG: "The note is too long (500 characters).",
  TRAINING_EXPORT_BATCH_EMPTY: "Nobody in this department has records up to that year.",
  TRAINING_EXPORT_BATCH_TOO_LARGE: "A batch holds at most 150 people. Narrow the year.",
  TRAINING_EXPORT_BATCH_CHANGED: "The people of the batch changed since it was prepared. Reject it and prepare it again.",
  TRAINING_SPECIMEN_SECOND_REQUIRED: "The 2nd specimen signature is required (FRM.0007 asks for two).",
  TRAINING_SPECIMEN_NOT_OWN: "A specimen signature is filed by the person who manages the signatures, not by the employee.",
  TRAINING_SPECIMEN_HEAD_SIGNATURE_REQUIRED: "Confirm that the paper FRM.0007 is signed by the Head of department.",
  TRAINING_EXAM_MISSING: "Upload the exam first (Training Materials, purpose Exam).",
  TRAINING_EXAM_NOT_PDF: "The exam file must be a PDF or a Word file.",
  TRAINING_EXAM_NOT_A_TEST: "This session is not assessed by a test, so there is no exam to print.",
  TRAINING_REVIEW_ALREADY_OPEN: "An open review of this kind already exists for this person.",
  TRAINING_REVIEW_CLOSED: "This review is closed and cannot be changed.",
  TRAINING_REVIEW_ITEMS_PENDING: "Every item must be done or marked not needed before the review is closed.",
  TRAINING_MANDATORY_TOPIC_INVALID: "The content needs a name and a keyword (up to 200 and 100 characters).",
  TRAINING_MANDATORY_TOPIC_EXISTS: "A content with this name already exists.",
  TRAINING_PERSONNEL_EVENT_CLOSED: "This alert is already closed.",
  TRAINING_REQUIREMENT_DOCUMENT_NOT_EFFECTIVE: "Only an effective document can be added to a periodic requirement.",
  TRAINING_REQUIREMENT_PLANT_EXISTS: "A requirement for the whole plant already exists for this year.",
  TRAINING_REVIEW_TEMPLATE_INVALID: "The item needs a title of up to 500 characters and a known check.",
  TRAINING_REVIEW_TEMPLATE_LOCKED: "An item that the SOP names cannot be switched off or given another check.",
  TRAINING_REVIEW_TEMPLATE_VERSION_CHANGED: "The item was changed by someone else. Open it again.",
  TRAINING_REVIEW_TEMPLATE_DUPLICATE_CHECK: "This review type already has an item with that check.",
  TRAINING_REVIEW_CLASS_HAS_NOTHING: "The class teaches nothing that this person still has to learn.",
  TRAINING_REVIEW_ASSIGNEE_ONLY: "Only the employee assigned to this review can mark the review of the record done.",
  TRAINING_REVIEW_ASSIGNEE_NOT_ALLOWED: "This person cannot review the record: choose an active employee who may manage job assignments, and not the person reviewed.",
  TRAINING_REVIEW_ASSIGNEE_REQUIRED: "Choose the employee assigned to review the training record of the person.",
  TRAINING_REVIEW_ITEM_NEEDS_RECORD: "This line is answered by a record (a training record, a signature, a job assignment). It cannot be marked done by hand; create the record, or set it aside with a reason.",
  TRAINING_REVIEW_INVALID: "Check the employee, the event and the date.",
  TRAINING_REVIEW_ABSENCE_INVALID: "Enter the period of absence, from a date up to a later date.",
  TRAINING_REVIEW_DATE_FUTURE: "The date cannot be later than today: the event has already happened.",
  TRAINING_REVIEW_RETURN_BEFORE_ABSENCE_END: "The return date cannot be before the last day of the absence.",
  TRAINING_REVIEW_ABSENCE_TOO_SHORT: "A review is needed only when the absence lasts longer than the months set in Training Properties.",
  TRAINING_REVIEW_DEPARTMENT_REQUIRED: "Choose the new department.",
  TRAINING_REVIEW_SAME_DEPARTMENT: "The new department is the department the employee already works in.",
  TRAINING_REVIEW_DEPARTMENT_HEAD_MISSING: "The department has no head. Set the Department Head in Settings, Dictionaries, Departments.",
  TRAINING_REVIEW_HEAD_IS_EMPLOYEE: "The head of the department is the employee: the review needs a person other than the employee to close it.",
  TRAINING_REVIEW_HEAD_NOT_ALLOWED: "The head of the department has no right to close training reviews.",
  TRAINING_REVIEW_ACTIVITY_INVALID: "The employee is not on the list of that training.",
  TRAINING_REVIEW_KIND_INVALID: "Unknown event.",
  TRAINING_REVIEW_ITEM_LINKED: "A training is already linked to this item.",
  TRAINING_REVIEW_ITEM_INVALID: "Unknown checklist item.",
  TRAINING_EXAM_LOCKED: "The test is part of the approved content and cannot be changed now.",
  TRAINING_EXAM_INVALID: "Check the test: each question needs its text, at least two answers for a choice question, and the right answer marked.",
  TRAINING_EXAM_NOT_AVAILABLE: "The test is not open for you now.",
  TRAINING_EXAM_ATTEMPT_USED: "You have already taken the test. Ask your trainer to release it for another try.",
  TRAINING_EXAM_EXPIRED: "The time for this attempt ran out.",
  TRAINING_EXAM_ANSWER_INVALID: "An answer does not match the question.",
  TRAINING_MATRIX_TOO_LARGE: "This matrix or position is too large to show at once. Narrow it with the search.",
  TRAINING_IMPACT_NOT_ASSESSED: "Assess the impact of the document on the training matrix first (Document Impact Assessment).",
  TRAINING_MATRIX_NOT_UPDATED: "Update the training matrix for the document first: no effective matrix of the department has it yet.",
  TRAINING_IMPACT_AFTER_NOTICE: "The impact can no longer be assessed: the participants were already notified.",
  TRAINING_LIST_NOT_CONFIRMED: "Confirm the attendee list first.",
  TRAINING_DEPARTMENT_LIST_NOT_SENT: "Every department that needs the training must first send Document Control the list of its people.",
  TRAINING_CONTENT_NOT_REVIEWED: "The content must be reviewed first.",
  TRAINING_CONTENT_NOT_APPROVED: "The content and the test must be reviewed and approved first.",
  TRAINING_MATERIALS_REQUIRED: "Add the Training Materials first: a file or a link (a training on a document uses the document). If none is needed, say so with a reason in the Training Materials tab.",
  TRAINING_TEST_REQUIRED: "Add the test (APD.0009) in the Assessment tab first: a session is assessed by a test. If none is needed, say so with a reason.",
  TRAINING_CHECKLIST_REQUIRED: "Add the checklist form (APD.0009) in the Assessment tab first: a session is assessed by a checklist. If none is needed, say so with a reason.",
  TRAINING_SUSPENSION_NOT_OPEN: "This suspension is already cleared.",
  TRAINING_IMPACT_OUTCOME_INVALID: "Choose the outcome of the assessment.",
  TRAINING_IMPACT_POSITION_REQUIRED: "Choose the positions that must be trained on the document.",
  TRAINING_IMPACT_POSITION_INVALID: "A position does not belong to the department.",
  TRAINING_IMPACT_NOT_IN_MATRIX: "No effective matrix of the department contains this document yet.",
  TRAINING_LIST_NOT_NEEDED: "This department does not need training on the document, so it has no list of people to send.",
  TRAINING_LIST_EMPTY: "The list is empty: add the people who must be trained, or assess the impact again if nobody needs it.",
  TRAINING_LIST_ALREADY_SENT: "This list was already sent to Document Control and has not changed since.",
  TRAINING_IMPACT_NOT_APPLICABLE: "This training activity is not for a new or revised document.",
  TRAINING_ACTIVITY_FIELD_LOCKED: "The title, the due date and the training unit cannot be changed once the activity is notified. Only the remarks can.",
  TRAINING_LAST_SESSION: "This is the only session left. Cancel the whole activity instead.",
  TRAINING_SESSION_STARTED: "This session has already been held. Its trainer, date and place can no longer be changed.",
  TRAINING_SESSION_UNCHANGED: "Nothing was changed.",
  TRAINING_TRAINER_EXCEPTION_OPEN: "A trainer exception was asked for this session. Deal with it before changing the trainer.",
  TRAINING_SESSION_REQUIRED: "Add at least one session.",
  TRAINING_TRAINER_REQUIRED: "Every session needs a trainer.",
  TRAINING_PARTICIPANT_REQUIRED: "Add at least one participant.",
  TRAINING_PARTICIPANT_DUPLICATE: "The people chosen are already on this session.",
  TRAINING_PARTICIPANT_SUSPENDED: "This account was suspended on or before the day of the session, so the person cannot be recorded as present.",
  TRAINING_PAST_DATE_REASON_REQUIRED: "The scheduled date is in the past. Give the reason.",
  TRAINING_REMINDERS_RUNNING: "The reminders are already running. Wait a moment, then try again.",
  TRAINING_REMINDERS_LOCK_UNAVAILABLE: "The reminders cannot run now: the service that keeps two runs apart is not available. Tell the administrator.",
  TEXT_TOO_LONG: "A text is longer than allowed. Shorten it and try again.",
  TRAINING_ACTIVITY_IN_PROGRESS: "The training has already started, so this cannot be done.",
  TRAINING_ANNEX_CODE_UNKNOWN: "This appendix form does not exist.",
  TRAINING_ANNEX_STARTER_MISSING: "The sample file of this appendix form is not available. Tell the administrator.",
  TRAINING_ASSESSMENT_INVALID: "The stored assessment cannot be read. Tell the administrator.",
  TRAINING_ASSESSMENT_REVISION_INVALID: "The revision of this assessment is not valid. Tell the administrator.",
  TRAINING_COMPLETION_DATE_INVALID: "The completion date is not valid.",
  TRAINING_FILE_NAME_FORM_UNKNOWN: "This file name setting does not exist.",
  TRAINING_LEGACY_NUMBER_IN_USE: "This training number is already used by a training in the system.",
  TRAINING_LEGACY_TRAINEES_NEED_NUMBER: "To record trainees, give a training number and attach the evidence.",
  TRAINING_NUMBER_COUNTER_CAN_ONLY_RISE: "The last number can only be raised, never lowered.",
  TRAINING_NUMBER_COUNTER_INCOMPLETE: "Choose the department and the year, and enter the last number.",
  TRAINING_NUMBER_COUNTER_SERIAL_INVALID: "The last number must be from 1 to 999999.",
  TRAINING_NUMBER_COUNTER_YEAR_INVALID: "The year must be from 2000 to next year.",
  TRAINING_NUMBER_UNAVAILABLE: "A number could not be allocated. Try again.",
  TRAINING_PARTICIPANT_ATTENDANCE_INVALID: "Choose attended, online or absent.",
  TRAINING_PARTICIPANT_GROUP_INVALID: "This group of participants does not exist.",
  TRAINING_PRINT_FAILED: "The file could not be produced. Try again; if it happens again, tell the administrator.",
  TRAINING_SELF_READING_NOT_ALL_SIGNED: "Some people have not confirmed their reading yet.",
  TRAINING_SESSION_NOT_SELF_READING: "This session is not a self-reading.",
  TRAINING_TITLE_REQUIRED: "Enter a title of at most 120 characters.",
  TRAINING_TRANSCRIPTION_ENTERER_MISSING: "The person who entered this record no longer exists. Tell the administrator.",
  TRAINING_LIST_MISSING_REASON_REQUIRED: "Give the reason why people the training matrix asks for are not on the list.",
  TRAINING_SCANS_PENDING: "Upload the scan of the written test of every person (or one scan of the whole session) before finishing the training.",
  TRAINING_NOT_DEPARTMENT_HEAD: "Only the Department Head of a department (Settings, Departments) confirms the self-reading of the people of that department, and no person of your department is waiting.",
  TRAINING_SELF_READING_DEPARTMENT_NOT_FOUND: "This session has no person of that department.",
  TRAINING_PARTICIPANT_NOT_ELIGIBLE: "This person cannot be added or cannot be chosen for this step.",
  TRAINING_PARTICIPANT_NOT_FINAL: "Every participant must be marked as attended or absent.",
  TRAINING_RESULT_PENDING: "Every participant who attended needs a result.",
  TRAINING_SESSION_NOT_HELD: "Start the training first: in the workspace, Prepare, Next (with your signature).",
  TRAINING_PREPARATION_PENDING: "Tick every line of the Preparation checklist first.",
  TRAINING_NOTIFICATIONS_NOTHING_TO_RESEND: "Everybody who can be reached has been sent the invitation.",
  TRAINING_NOTIFICATIONS_IN_PROGRESS: "The invitations are still being sent. Wait a minute, then try again.",
  TRAINING_PREPARATION_NOT_NOTIFIED: "The preparation is filled in once the participants are notified.",
  TRAINING_TESTS_NOT_PRINTED: "Download and print the tests of all the trainees first: the print of each copy is recorded.",
  TRAINING_ATTENDANCE_ALREADY_SENT: "The attendance list was already sent to QA.",
  TRAINING_EXAM_NOT_WORD: "The exam of this activity is a PDF file: only the PDF copies can be made.",
  TRAINING_ASSESSMENT_TITLE_REQUIRED: "Give the assessment a title.",
  TRAINING_NO_ANNOUNCED_ABSENCE: "No one of this session has an announced absence to record.",
  TRAINING_FINAL_FORM_NOT_READY: "The final PDF is made when the employee accepts the job assignment.",
  TRAINING_REMARKS_TOO_LONG: "The remark is longer than 1000 characters. Shorten it.",
  TRAINING_ASSESSMENT_ITEMS_REQUIRED: "Add at least one question or line.",
  TRAINING_ASSESSMENT_PART_INCOMPLETE: "Put every line in a part, or use no part at all.",
  TRAINING_ASSESSMENT_PART_DUPLICATE: "Two parts have the same title. Give each part its own.",
  TRAINING_ASSESSMENT_PART_REQUIRED: "Choose the part of the checklist this person did.",
  TRAINING_ASSESSMENT_ITEM_INVALID: "A question or line is not complete: it needs a text, at least two answers with the right one marked, and points above zero.",
  TRAINING_ASSESSMENT_IMAGE_INVALID: "The picture of a question must be a PNG or a JPEG of up to 1.5 MB, and only a question of a test has one.",
  TRAINING_ASSESSMENT_TOO_LARGE: "An assessment has at most 200 questions or lines.",
  TRAINING_ASSESSMENT_NOT_DRAFT: "Only a draft can be changed or submitted. Make a new version of an effective assessment.",
  TRAINING_ASSESSMENT_CANNOT_OBSOLETE: "This test cannot be obsoleted now: return a pending draft first, or finish or obsolete the open draft of this number.",
  TRAINING_ASSESSMENT_NOT_PENDING: "This assessment is not waiting for approval.",
  TRAINING_ASSESSMENT_NOT_APPROVED: "Only an effective assessment can be used or given a new version.",
  TRAINING_ASSESSMENT_VERSION_CHANGED: "Someone else changed this draft. Reload it and try again.",
  TRAINING_ASSESSMENT_DRAFT_EXISTS: "A new version of this assessment is already a draft.",
  TRAINING_ASSESSMENT_REQUIRED: "Choose an assessment.",
  TRAINING_ASSESSMENT_KIND_MISMATCH: "No session of this activity is assessed in this way: a test needs a session assessed by a Test, a checklist one assessed by a Checklist.",
  TRAINING_ASSESSMENT_NOT_CHOSEN: "This activity has not chosen an assessment from the library.",
  TRAINING_ATTENDANCE_NOT_SENT: "Send the attendance list to QA first.",
  TRAINING_NOT_FINISHED: "Finish the training first: the trainer signs once every result is in.",
  TRAINING_ALREADY_FINISHED: "The training was already finished.",
  TRAINING_ACTIVITY_CLOSED: "The training activity is closed: it cannot be changed.",
  TRAINING_ASSESSMENT_METHOD_INVALID: "This session has no assessment that takes a score.",
  TRAINING_ASSIGNMENT_NOT_FOUND: "The job assignment was not found.",
  TRAINING_ATTENDANCE_INVALID: "Choose attended, online or absent.",
  TRAINING_COMPARE_SAME_MATRIX: "Choose two different versions to compare.",
  TRAINING_COPY_TYPE_INVALID: "This kind of record cannot be sent as a copy.",
  TRAINING_DATE_INVALID: "The date is not valid. Use dd/MM/yyyy.",
  TRAINING_DATE_OUT_OF_RANGE: "The year is out of range. Use a year from 2000 to ten years from now.",
  TRAINING_DATE_RANGE_INVALID: "The first date must not be after the second date.",
  TRAINING_DATE_REQUIRED: "Choose a date.",
  TRAINING_DEPARTMENT_CODE_INVALID: "The department code is not valid.",
  TRAINING_DEPARTMENT_NOT_FOUND: "The department was not found.",
  TRAINING_EXTERNAL_TYPE_REQUIRED: "Choose the type of the external training.",
  TRAINING_FILTER_INVALID: "The filter is not valid.",
  TRAINING_GROUP_INVALID: "The group is not valid.",
  TRAINING_KIND_INVALID: "Choose the type of the training.",
  TRAINING_MATRIX_ROWS_REQUIRED: "Add at least one row to the training matrix.",
  TRAINING_POSITION_REQUIRED: "Choose a position.",
  TRAINING_PROPOSAL_INVALID: "The proposed people are not valid.",
  TRAINING_PROPOSAL_NO_ACTIVITY: "The proposal belongs to no training activity.",
  TRAINING_REASON_TOO_LONG: "The reason is too long (500 characters at most).",
  TRAINING_REQUIREMENT_LINES_REQUIRED: "Add at least one line to the training requirement.",
  TRAINING_SESSION_INVALID: "The session is not complete: check the method, the assessment, the place and the trainer.",
  TRAINING_METHOD_ASSESSMENT_MISMATCH: "A self-reading is confirmed by the head of the department (APD.0108); every other method is assessed by the trainer. Choose the assessment that goes with the method.",
  TRAINING_SORT_NOT_ALLOWED: "This column cannot be sorted.",
  TRAINING_STATUS_INVALID: "The status is not valid.",
  TRAINING_STEP_UNKNOWN: "The step is not known.",
  TRAINING_SUPPLEMENTARY_OF_ROOT_ONLY: "A make-up training can be made only for the original training, not for another make-up.",
  TRAINING_TABLE_NOT_ALLOWED: "This table cannot be exported.",
  TRAINING_TRAINER_NOT_FOUND: "The trainer was not found or is not active.",
  TRAINING_ASSESSMENT_SELF: "You cannot record the result of your own assessment.",
  TRAINING_SCORE_INVALID: "Enter a score between 0 and the maximum score.",
  TRAINING_RELATED_NOT_APPROVED: "A related document of this training has a revision that is not approved yet. Only approved content is used to train: wait for its approval.",
  TRAINING_ACTIVITY_OF_DOCUMENT: "This is the training of a revision in Document Control, so it is not cancelled here: a revision waits for its training and Document Control cancels a revision only while it is a Draft.",
  TRAINING_ACTIVITY_HAS_RESULTS: "An activity with people who passed cannot be cancelled.",
  TRAINING_CODE_RULE_INVALID: "The pattern can only have letters, digits, / . _ - and the parts {YYYY}, {YY}, {DEPT} and {SEQ:n}, each part once.",
  TRAINING_CODE_RULE_NUMBER_REQUIRED: "The pattern needs the number: {SEQ:3}, for example.",
  TRAINING_CODE_RULE_DEPARTMENT_REQUIRED: "The code of a Training Matrix needs the department: {DEPT}.",
  TRAINING_CODE_RULE_DEPARTMENT_NOT_ALLOWED: "A Training Assessment belongs to no department: remove {DEPT}.",
  TRAINING_CODE_RULE_TOO_LONG: "The code would be longer than 40 characters.",
  TRAINING_CODE_RULE_VERSION_CHANGED: "Someone else changed this rule. Reload and try again.",
  TRAINING_CODE_ALREADY_USED: "The code is already used by another record.",
  TRAINING_RECORD_ALREADY_VOIDED: "This record is already voided.",
  TRAINING_SETTINGS_VERSION_CHANGED: "Someone else changed the settings. Reload and try again.",
  TRAINING_SETTINGS_UNCHANGED: "Nothing was changed.",
  TRAINING_SETTINGS_INVALID: "A value is outside the allowed range.",
  TRAINING_RETENTION_TOO_SHORT: "Training records must be kept at least 10 years after the employee leaves.",
  TRAINING_DEPARTMENT_REQUIRED: "Choose a department.",
  TRAINING_MATRIX_EXISTS: "This department or person already has a matrix.",
  TRAINING_MATRIX_PERSON_INVALID: "This user does not hold a job title marked as senior management, or the account is not active.",
  TRAINING_SENIOR_QA_DEPARTMENT_REQUIRED: "This person has no department. Choose the QA department in Training Properties first: the training of senior management without a department is kept under it.",
  TRAINING_SENIOR_HOLDER_CHANGED: "This person no longer holds the job title of this matrix, so it cannot be sent or reviewed.",
  TRAINING_MATRIX_VERSION_CHANGED: "Someone else changed this version. Reload it and try again.",
  TRAINING_MATRIX_INVALID_TRANSITION: "This action is not available in the current status of the version.",
  TRAINING_MATRIX_EMPTY: "Add at least one row before sending the matrix for review.",
  TRAINING_MATRIX_ROW_WITHOUT_POSITION: "Every row needs at least one position.",
  TRAINING_MATRIX_ROW_INVALID: "A row needs a topic or a document, and a valid group.",
  TRAINING_MATRIX_ROW_DUPLICATE: "A topic or document appears twice.",
  TRAINING_ACTIVITY_GMP_REQUIRED: "Say whether the activity is GMP training.",
  TRAINING_MATRIX_POSITION_INVALID: "A position does not belong to this matrix.",
  TRAINING_MATRIX_OPEN_VERSION: "A version is already being prepared or approved.",
  TRAINING_MATRIX_NOT_EFFECTIVE: "There is no effective version to start from.",
  TRAINING_TOPIC_CODE_USED: "This topic code is already used.",
  TRAINING_TOPIC_INVALID: "Check the topic code (letters, digits, . _ -) and scope.",
  TRAINING_TOPIC_VERSION_CHANGED: "Someone else changed this topic. Reload and try again.",
  TRAINING_POSITION_INVALID: "This Work Position or Position is not valid.",
  TRAINING_JOB_ROLE_INVALID: "The code of a Work Position is letters, digits, dot, dash or underscore, up to 40 characters.",
  TRAINING_JOB_ROLE_CODE_USED: "This Work Position code is already used.",
  TRAINING_JOB_ROLE_NAME_USED: "A Work Position with this name already exists in the department.",
  TRAINING_JOB_ROLE_IN_USE: "A person holds this Work Position now, so it cannot be deactivated.",
  TRAINING_JOB_ROLE_VERSION_CHANGED: "This Work Position was changed by someone else. Open it again.",
  TRAINING_JOB_REQUIRED_INVALID: "A training ticked as a condition is not valid.",
  TRAINING_TOPIC_ALL_NEEDS_FACTORY: "A training required of all employees must have the scope General (whole factory).",
  TRAINING_REVIEW_DATE_REQUIRED: "Enter the date the review of the SOPs was completed.",
  TRAINING_NOT_PREPARER: "Only the person who prepares this draft can change or submit it.",
  TRAINING_PREPARER_NOT_ELIGIBLE: "This person may not prepare this record.",
  TRAINING_JOB_MODE_REQUIRED: "The person already holds a Work Position: choose whether this one replaces it or is added to it.",
  TRAINING_JOB_REPLACES_REQUIRED: "Choose which Work Position this one replaces.",
  TRAINING_MATRIX_INCOMPLETE: "The training the matrix requires for this position is not complete. Ask for an exception, or finish the training first.",
  TRAINING_JOB_OPEN_EXISTS: "This person already has a job assignment being prepared.",
  TRAINING_JOB_SAME_POSITION: "The person already holds this position.",
  TRAINING_JOB_INVALID_TRANSITION: "This action is not available in the current status of the assignment.",
  TRAINING_JOB_VERSION_CHANGED: "Someone else changed this assignment. Reload it and try again.",
  TRAINING_JOB_DUTIES_REQUIRED: "Add at least one duty.",
  TRAINING_JOB_DUTY_INVALID: "Every duty needs a responsibility (up to 500 characters).",
  TRAINING_JOB_NO_EXCEPTION: "No exception was requested for this assignment.",
  TRAINING_JOB_INVALID: "Choose a person and a position.",
  TRAINING_FILE_REJECTED: "The image was refused. Use a PNG or JPEG picture of up to 5 MB, between 40x20 and 5000x5000 pixels, with no virus.",
  TRAINING_FILE_UNAVAILABLE: "The image is not available right now.",
  TRAINING_SPECIMEN_INVALID_TRANSITION: "This action is not available in the current status.",
  TRAINING_MATERIAL_PURPOSE_EXISTS: "This file is already on record. Remove it first, with a reason, to add another.",
  TRAINING_PREVIEW_UNAVAILABLE: "This file cannot be previewed now. Download it instead.",
  TRAINING_VENDOR_EXISTS: "A vendor with this name is already in the register as a draft or as active.",
  TRAINING_VENDOR_NOT_DRAFT: "Only a draft can be changed or approved.",
  TRAINING_VENDOR_NOT_ACTIVE: "Only an active vendor can be made inactive.",
  TRAINING_VENDOR_NOT_INACTIVE: "Only an inactive vendor can be activated again.",
  TRAINING_VENDOR_NAME_REQUIRED: "The name of the vendor is required.",
  TRAINING_VENDOR_REFERENCE_TOO_LONG: "The approval reference is too long.",
  TRAINING_VENDOR_VALIDITY_PAST: "The approval cannot be valid until a day that has passed.",
  TRAINING_PAPER_COPY_CLOSED: "This copy was already returned, lost or voided. It does not change again.",
  TRAINING_PAPER_STATUS_INVALID: "The state of the copy is not valid.",
  TRAINING_SCAN_BATCH_TOO_LARGE: "The scanned file has too many pages. Send it in parts.",
  TRAINING_SELF_READING_NO_ATTENDANCE: "A self-reading has no attendance: the person signs the reading in the system.",
  TRAINING_SELF_READING_ELECTRONIC_ONLY: "A self-reading is confirmed by the person's own electronic signature. The trainer records nothing for them: remind the person to sign.",
  TRAINING_READ_REMINDER_NOT_NEEDED: "This person has already signed, or has no account to remind.",
  TRAINING_READER_ACCOUNT_NOT_ACTIVE: "This person's account is not Active (left the company or suspended), so they cannot sign. Use Cannot Read to record them as absent.",
  TRAINING_SUPPLEMENTARY_PERSON_NOT_ACTIVE: "A person whose account is not Active (left the company or suspended) cannot be put on a supplementary training. They stay Absent on the list until the account is Active again.",
  TRAINING_CANNOT_READ_NOT_APPLICABLE: "Only a person who has not signed a self-reading yet can be recorded as unable to read.",
  TRAINING_READ_REMINDER_TOO_SOON: "This person was reminded less than an hour ago.",
  TRAINING_PAPER_RETURN_BY_SCAN: "A copy is returned by uploading its scan; record it as Lost or Voided here.",
  TRAINING_FORM_TEMPLATE_MISSING: "The template of the form (APD.0117 for the attendance list, APD.0011 for the matrix) is not enabled. Upload it and enable it in Training Properties (form templates).",
  TRAINING_FORM_TEMPLATE_STRUCTURE: "The enabled template APD.0117 does not have the parts of the form (header, general information, topics, list, confirmations). Upload the right file.",
  TRAINING_FORMAT_INVALID: "Choose Word or PDF.",
  TRAINING_ASSESSMENT_NOT_ALLOWED: "This way of assessment does not go with the training method.",
  TRAINING_PARTICIPANT_LOCKED: "This person can no longer be changed: the attendee list is confirmed, or attendance was recorded. Mark the person absent instead.",
  TRAINING_UNIT_REQUIRED: "Enter the training unit or the person who trains (up to 255 characters).",
  TRAINING_LOCATION_INVALID: "Enter the physical location, or the platform and an https meeting link.",
  TRAINING_LINK_INVALID: "Enter a full https:// address.",
  TRAINING_PRINT_NOT_APPROVED: "Only an effective record can be printed.",
  TRAINING_EXPORT_INVALID_TRANSITION: "This action is not available in the current status of the export.",
  TRAINING_EXPORT_FAILED: "The PDF could not be generated.",
  TRAINING_EXPORT_INTEGRITY_FAILED: "The stored file does not match its fingerprint. Contact QA.",
  TRAINING_REQUIREMENT_VERSION_CHANGED: "Someone else changed this requirement. Reload it and try again.",
  TRAINING_REQUIREMENT_INVALID_TRANSITION: "This action is not available in the current status of the requirement.",
  TRAINING_REQUIREMENT_EMPTY: "Add at least one line before sending the requirement.",
  TRAINING_REQUIREMENT_REVIEWER_REQUIRED: "Choose a reviewer and save the draft before sending the requirement.",
  TRAINING_REQUIREMENT_APPROVER_REQUIRED: "Choose an approver and save the draft before sending the requirement.",
  TRAINING_REQUIREMENT_LINE_INVALID: "A line needs a month of the year and a topic or a document.",
  TRAINING_REQUIREMENT_LINE_DUPLICATE: "The same topic or document appears twice in the same month.",
  TRAINING_REQUIREMENT_LINE_HAS_ACTIVITY: "This line already has an activity that is not cancelled.",
  TRAINING_REQUIREMENT_LINE_ALREADY_SIGNED: "This line was already signed by QA.",
  TRAINING_REQUIREMENT_LINE_ALREADY_POSTPONED: "This line was already moved to the month after the registered one. Only one move is allowed.",
  TRAINING_ACTIVITY_NOT_COMPLETED: "The training of this line is not completed yet.",
  TRAINING_YEAR_INVALID: "Enter a year between 2000 and 2100.",
  TRAINING_CONTENT_ALREADY_REVIEWED: "The content was already reviewed, so files can no longer be added or removed.",
  TRAINING_EVIDENCE_ALREADY_RECEIVED: "This scan was already received.",
  TRAINING_FILE_INTEGRITY_FAILED: "The stored file does not match its fingerprint. Contact QA.",
  TRAINING_TRAINER_NOT_QUALIFIED: "A trainer is not qualified for a session. Ask for an exception, or choose another trainer.",
  TRAINING_TRAINER_ALREADY_QUALIFIED: "This trainer is qualified; no exception is needed.",
  TRAINING_TRAINER_EXCEPTION_EXISTS: "An exception is already waiting or approved for this session.",
  TRAINING_TRAINER_EXCEPTION_DECIDED: "This exception was already decided.",
  TRAINING_LEGACY_EVIDENCE_EXISTS: "Evidence was already filed for this revision.",
  TRAINING_LEGACY_INVALID_TRANSITION: "This action is not available in the current status of the evidence.",
  TRAINING_LEGACY_NOT_APPLICABLE: "This revision was not imported from paper or does not require training.",
  TRAINING_LEGACY_NO_FILE: "This evidence is a declaration without a file.",
  TRAINING_TOPIC_REQUIRED: "Enter at least one topic.",
};

export function trainingError(error: unknown): string {
  const response = (error as { response?: { data?: { error?: { message?: string } } } })?.response;
  const message = response?.data?.error?.message ?? "";
  // the longest code wins: TRAINING_ATTENDANCE_ALREADY_SENT also contains TRAINING_ATTENDANCE_ALREADY
  const code = Object.keys(ERROR_TEXT).filter((key) => message.includes(key)).sort((a, b) => b.length - a.length)[0];
  if (code) return ERROR_TEXT[code];
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 403) return ERROR_TEXT.TRAINING_SCOPE_DENIED;
  return "The action could not be completed. Check the data and try again.";
}

/** The sentence of a stable server code (for the list of what is still missing). */
export const trainingCodeText = (code: string) => tr(ERROR_TEXT[code] ?? code);
