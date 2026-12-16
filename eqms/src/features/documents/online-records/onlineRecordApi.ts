import apiClient from "@/lib/api-client";
import { getBrowserReachableApiBaseUrl } from "@/api/documents";
import { tr } from "@/i18n";

export type OnlineRecordStatus = "APPROVED" | "EDITING" | "PENDING_APPROVAL" | "SUPERSEDED" | "DISCARDED";

export interface OnlineRecordRow {
  id: string; recordNo: string; name: string; documentId: string; documentNumber: string; documentName: string;
  versionNo: number | null; updatedAt: string | null; status: OnlineRecordStatus;
  documentType: string | null; department: string | null; approverName: string | null;
  canOpen: boolean; stopped: boolean; canContinue: boolean; canDecide: boolean;
  revisionNumber: string | null; recordRevisionNumber: string | null; lastUpdatedBy: string | null; lastUpdatedOn: string | null;
}

export interface OnlineRecordFilterOptions { documentTypes: { id: string; name: string }[]; departments: { id: string; name: string }[] }

export interface OnlineRecordChange {
  key: string; kind: "ADDED" | "MODIFIED" | "REMOVED"; place: string; table: number; row: number;
  fields: { column: string; before: string; after: string }[]; reason: string | null;
}

export interface OnlineRecordChangePreview { changes: OnlineRecordChange[]; additionsOnly: boolean; unchanged: boolean }

export interface ChainStep { stepNo: number; orderNo: number; updater: boolean; userId: string | null; userName: string | null }
export interface VersionSignature { stepNo: number; orderNo: number; userName: string; signedAt: string }
export type ChainStatus = "NONE" | "SETUP" | "ACTIVE";
export interface BoxCheck { boxes: number[]; problem: string; steps: ChainStep[] }

export interface OnlineRecordVersion {
  kind: "UPDATE" | "SETUP"; signatures: VersionSignature[]; changed: boolean;
  changes: OnlineRecordChange[] | null;
  id: string; versionNo: number; status: OnlineRecordStatus; revisionNumber: string | null; fileName: string; reason: string | null; basis: string | null;
  editedById: string; editedByName: string; createdAt: string; submittedAt: string | null; decidedByName: string | null; decidedAt: string | null;
  rejectReason: string | null; discardReason: string | null;
}

export interface OnlineRecordDetail {
  id: string; recordNo: string; name: string; documentId: string; documentNumber: string; documentName: string;
  appendOnly: boolean; stopped: boolean;
  approverName: string | null; maintainers: string[]; maintainerList: { id: string; fullName: string }[]; createdByName: string; createdAt: string;
  currentVersion: OnlineRecordVersion | null; workingVersion: OnlineRecordVersion | null; versions: OnlineRecordVersion[];
  templateRevision: string | null;
  chain: { status: ChainStatus; steps: ChainStep[]; nextStepNo: number | null };
  capabilities: {
    openForUpdate: boolean; edit: boolean; submit: boolean; discard: boolean; approve: boolean; reject: boolean;
    sign: boolean; setUpSignatures: boolean; configureSignatures: boolean; replaceSigner: boolean; replaceUpdater: boolean; handOver: boolean; exportPdf: boolean;
  };
}

/** What the screen of an Effective document needs to offer "Create Record". */
export interface OnlineRecordCreateOptions {
  documentNumber: string; typeAllowsRecords: boolean; hasEffectiveTemplate: boolean; canCreate: boolean;
  records: { id: string; recordNo: string; name: string }[];
}

export const STATUS_LABEL: Record<OnlineRecordStatus, string> = {
  APPROVED: "Approved",
  EDITING: "Being updated",
  PENDING_APPROVAL: "Pending Approval",
  SUPERSEDED: "Superseded",
  DISCARDED: "Discarded",
};

const BASE = "/online-records";

export const onlineRecordApi = {
  list: async (params: Record<string, string | number | boolean | undefined>) =>
    (await apiClient.get<{ data: OnlineRecordRow[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(BASE, { params })).data,
  filterOptions: async () => (await apiClient.get<OnlineRecordFilterOptions>(`${BASE}/filter-options`)).data,
  get: async (id: string) => (await apiClient.get<OnlineRecordDetail>(`${BASE}/${id}`)).data,
  createOptions: async (documentId: string) => (await apiClient.get<OnlineRecordCreateOptions>(`${BASE}/create-options/${documentId}`)).data,
  create: async (body: { documentId: string; name: string; updaterUserIds: string[]; appendOnly: boolean }) => (await apiClient.post<OnlineRecordDetail>(BASE, body)).data,
  open: async (id: string) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/${id}/open`, {})).data,
  editConfig: async (versionId: string) =>
    (await apiClient.get<Record<string, unknown>>(`${BASE}/versions/${versionId}/edit-config`, { params: { logoUrl: `${getBrowserReachableApiBaseUrl()}/branding/logo` } })).data,
  viewConfig: async (versionId: string, compare = false, baseVersionId?: string) =>
    (await apiClient.get<Record<string, unknown>>(`${BASE}/versions/${versionId}/view-config`, { params: { compare, baseVersionId, logoUrl: `${getBrowserReachableApiBaseUrl()}/branding/logo` } })).data,
  changes: async (versionId: string) => (await apiClient.get<OnlineRecordChangePreview>(`${BASE}/versions/${versionId}/changes`, { timeout: 60000 })).data,
  difference: async (versionId: string, baseVersionId: string) => (await apiClient.get<{ changes: OnlineRecordChange[] }>(`${BASE}/versions/${versionId}/difference`, { params: { baseVersionId }, timeout: 60000 })).data.changes,
  submit: async (versionId: string, body: { reason: string; basis: string; signatureToken: string; changeReasons: Record<string, string> }) =>
    (await apiClient.post<OnlineRecordDetail>(`${BASE}/versions/${versionId}/submit`, body, { timeout: 60000 })).data,
  approve: async (versionId: string, body: { reason: string; signatureToken: string }) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/versions/${versionId}/approve`, body)).data,
  reject: async (versionId: string, body: { reason: string; signatureToken: string }) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/versions/${versionId}/reject`, body)).data,
  startChainSetup: async (id: string) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/${id}/chain/setup`)).data,
  boxes: async (versionId: string) => (await apiClient.get<BoxCheck>(`${BASE}/versions/${versionId}/boxes`, { timeout: 60000 })).data,
  saveChain: async (id: string, steps: { stepNo: number; orderNo: number; userId: string | null }[]) =>
    (await apiClient.put<OnlineRecordDetail>(`${BASE}/${id}/chain`, { steps }, { timeout: 60000 })).data,
  activateChain: async (id: string, body: { reason: string; signatureToken: string }) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/${id}/chain/activate`, body, { timeout: 60000 })).data,
  replaceSigner: async (id: string, stepNo: number, body: { userId: string; reason: string; signatureToken: string }) =>
    (await apiClient.put<OnlineRecordDetail>(`${BASE}/${id}/chain/steps/${stepNo}/signer`, body)).data,
  handOver: async (versionId: string, body: { toUserId: string; reason: string }) =>
    (await apiClient.post<OnlineRecordDetail>(`${BASE}/versions/${versionId}/hand-over`, body, { timeout: 60000 })).data,
  replaceUpdater: async (id: string, body: { fromUserId: string; toUserId: string; reason: string; signatureToken: string }) =>
    (await apiClient.put<OnlineRecordDetail>(`${BASE}/${id}/updater`, body)).data,
  sign: async (versionId: string, body: { reason: string; signatureToken: string }) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/versions/${versionId}/sign`, body, { timeout: 60000 })).data,
  pdf: async (versionId: string) => (await apiClient.get<Blob>(`${BASE}/versions/${versionId}/pdf`, { responseType: "blob", timeout: 120000 })).data,
  discard: async (versionId: string, reason: string) => (await apiClient.post<OnlineRecordDetail>(`${BASE}/versions/${versionId}/discard`, { reason })).data,
};

const MESSAGES: Record<string, string> = {
  ONLINE_RECORD_ACCESS_DENIED: "You are not allowed to do this on this record.",
  ONLINE_RECORD_APPROVER_IS_EDITOR: "The person who made the update cannot approve it.",
  ONLINE_RECORD_MAINTAINER_REQUIRED: "Choose who updates the record.",
  ONLINE_RECORD_CHAIN_REQUIRED: "Set up the signatures of this record first: the last signature approves each update.",
  ONLINE_RECORD_PERSON_INACTIVE: "A chosen person does not have an active account.",
  ONLINE_RECORD_NOT_ENABLED: "Records cannot be made from the documents of this type.",
  ONLINE_RECORD_STOPPED: "This record is no longer used: the document has a newer Effective revision. Make a new record from the document.",
  ONLINE_RECORD_TEMPLATE_NOT_EFFECTIVE: "The document has no Effective Word or Excel revision.",
  ONLINE_RECORD_NAME_REQUIRED: "Enter a name for the record.",
  ONLINE_RECORD_NAME_USED: "A record with this name already exists for this document.",
  ONLINE_RECORD_ALREADY_BEING_UPDATED: "The record is already being updated.",
  ONLINE_RECORD_NOTHING_CHANGED: "Nothing was changed in the file, so there is nothing to submit.",
  ONLINE_RECORD_SAVE_FAILED: "The editor could not save the file. Try again in a moment.",
  ONLINE_RECORD_REASON_REQUIRED: "Enter the reason.",
  ONLINE_RECORD_CHANGE_REASON_REQUIRED: "The file has changed since the list was read. Read the changes again and give a reason for each change or removal.",
  ONLINE_RECORD_ONLY_ADDITIONS: "This record only allows additions: approved content must not be changed or removed.",
  ONLINE_RECORD_CHANGES_UNREADABLE: "The changes of the file could not be read, so it cannot be submitted.",
  ONLINE_RECORD_BASIS_REQUIRED: "Enter what the update is based on.",
  ONLINE_RECORD_INVALID_STATE: "The record has moved to another stage. Reload the page.",
  ONLINE_RECORD_CHAIN_WORD_ONLY: "Signature boxes can only be put into a Word file.",
  ONLINE_RECORD_CHAIN_SETUP_OPEN: "The signature boxes are being set up: finish or discard that first.",
  ONLINE_RECORD_CHAIN_NOT_CONFIGURED: "Choose who signs each box and save before activating.",
  ONLINE_RECORD_CHAIN_INVALID: "The signature order is not complete. Check every box.",
  ONLINE_RECORD_CHAIN_UPDATER_FIRST: "The person who updates the record signs first, and only one box is theirs.",
  ONLINE_RECORD_UPDATER_INVALID: "Choose the person to replace and a different person to take over.",
  ONLINE_RECORD_UPDATER_DUPLICATE: "That person already updates the records of this document.",
  ONLINE_RECORD_UPDATER_NOT_PERMITTED: "The chosen person does not have the permission to update online records.",
  ONLINE_RECORD_UPDATER_HAS_WORKING_VERSION: "This person has an update being worked on. Discard it or let it be submitted first.",
  ONLINE_RECORD_SIGNER_DUPLICATE: "One person cannot sign two boxes.",
  ONLINE_RECORD_SIGNER_NOT_PERMITTED: "A chosen person does not have the permission to approve online records.",
  ONLINE_RECORD_SIGNATURE_BOX_MISSING: "A signature box is missing from the file. Put it back before submitting.",
  ONLINE_RECORD_BOXES_TOO_FEW: "Put at least two signature boxes into the file.",
  ONLINE_RECORD_BOXES_TOO_MANY: "The file has too many signature boxes (10 at most).",
  ONLINE_RECORD_BOXES_DUPLICATE: "A signature box number appears twice in the file.",
  ONLINE_RECORD_BOXES_NOT_CONSECUTIVE: "The signature boxes must be numbered 1, 2, 3… without gaps.",
  ONLINE_RECORD_BOXES_TEXT_CHANGED: "Only signature boxes may be added to the file; other text was changed.",
  ONLINE_RECORD_USE_SIGN: "This record is signed in turns: use Sign.",
  ONLINE_RECORD_PDF_NOT_ALLOWED: "The PDF can be made only when everybody has signed.",
  ONLINE_RECORD_FILE_INVALID: "The file could not be read.",
};

/** The sentence a person reads for a refusal of the server; the server's code is never shown as it is. */
export const onlineRecordError = (error: unknown): string => {
  const data = (error as { response?: { data?: { message?: string; error?: { message?: string } | string } } })?.response?.data;
  const text = [data?.message, typeof data?.error === "object" ? data.error.message : data?.error, (error as Error)?.message].find((v) => typeof v === "string" && v) as string | undefined;
  const code = Object.keys(MESSAGES).find((key) => text?.includes(key));
  return tr(code ? MESSAGES[code] : "The action could not be completed.");
};

/** The sentence for what is wrong with the boxes of the file (the code the server read from it). */
export const onlineRecordBoxProblem = (problem: string): string => tr(MESSAGES[`ONLINE_RECORD_BOXES_${problem}`] ?? "The signature boxes of the file are not in order.");
