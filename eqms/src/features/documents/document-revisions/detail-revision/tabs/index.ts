/**
 * Detail Revision Tabs
 *
 * All tab components used in DetailRevisionView are exported from here.
 * Each tab has its own subfolder (mirrors revision-tabs structure).
 */

// Core document tabs
export { DocumentTab } from "./DocumentTab";

// General & metadata tabs
export { GeneralInformationTab } from "./GeneralInformationTab";
export { TrainingInformationTab } from "./TrainingInformationTab";
export { InfoFromDocumentTab } from "./InfoFromDocumentTab";

// Reviewer / Approver tabs
export { ReviewersTab } from "./ReviewersTab";
export { ApproversTab } from "./ApproversTab";

// Signature & audit tabs
export { SignaturesTab } from "./SignaturesTab";
export { AuditTab as AuditTrailTab } from "@/features/documents/document-revisions/workspace-tabs/AuditTab";

// Working notes
export { WorkingNotesTab } from "./WorkingNotesTab";

