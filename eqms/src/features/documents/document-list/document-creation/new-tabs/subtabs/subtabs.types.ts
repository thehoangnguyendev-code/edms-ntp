// Shared types for subtabs
import { User } from "@/types/user";
import { DocumentSummary } from "@/types/document";
import type { DocumentRelationBase } from "@/features/documents/shared/documentRelation.types";

// Document Revisions
export interface Revision {
    id: string;
    revisionNumber: string;
    created: string;
    openedBy: string;
    revisionName: string;
    /** The colour of the badge. Never compared: the logic uses statusCode. */
    statusBadge:
        | "draft"
        | "pendingReview"
        | "pendingApproval"
        | "pendingTraining"
        | "readyForPublishing"
        | "approved"
        | "effective"
        | "obsolete"
        | "cancelled"
        | "rejected";
    /** The machine code (PENDING_REVIEW, EFFECTIVE ...): what every decision is taken on. */
    statusCode: string;
    statusLabel?: string;
    /** Server-calculated authoring entry capability for this exact revision. */
    canOpenAuthoringWorkspace?: boolean;
}

// Document Relationships
export interface ParentDocument extends DocumentRelationBase {}

export interface RelatedDocument extends DocumentRelationBase {}

// Reviewers & Approvers
export interface Reviewer extends Pick<User, 'id' | 'fullName' | 'username' | 'position' | 'email' | 'department'> {
    order: number;
}

export interface Approver extends Pick<User, 'id' | 'fullName' | 'username' | 'position' | 'email' | 'department'> {}

export type ReviewFlowType = 'sequential' | 'parallel';

// Controlled Copies
export interface ControlledCopy {
    id: string;
    controlledCopiesName: string;
    copyNumber: string;
    created: string;
    status: "draft" | "pendingReview" | "approved" | "effective" | "obsolete";
    openedBy: string;
    validUntil: string;
    documentRevision: string;
    documentNumber: string;
}

// Knowledge Base
export interface Knowledge {
    id: string;
    title: string;
    category: string;
    tags: string[];
    dateAdded: string;
}
