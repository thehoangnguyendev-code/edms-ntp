/**
 * Dictionaries Types
 *
 * Single source of truth for all dictionary/lookup-table entity types.
 */
import type { ElementType } from 'react';

// ─── Navigation ───────────────────────────────────────────────────────────────
export type DictionaryType =
  | "business-units"
  | "departments"
  | "positions"
  | "storage-locations"
  | "retention-policies";

export interface Dictionary {
  id: DictionaryType;
  label: string;
  icon?: ElementType;
}

// ─── Business Unit ───────────────────────────────────────────────────────────
export interface BusinessUnitItem {
  id: string;
  name: string;
  abbreviation: string;
  description?: string;
  isActive: boolean;
  /** The Head of Unit (a user): may share the whole Unit folder of the Knowledge Base. */
  headOfUnitId?: string | null;
  headOfUnitName?: string | null;
  headOfUnitEmployeeCode?: string | null;
  /** The colour of the folder in the Knowledge Base explorer (#rrggbb; empty: an automatic colour). */
  iconColor?: string | null;
  createdDate: string;
  modifiedDate: string;
}

// ─── Department ──────────────────────────────────────────────────────────────
export type BusinessUnit = "Corporate" | "Operations" | "Quality" | "Research";


export interface DepartmentItem {
  id: string;
  name: string;
  abbreviation: string;
  businessUnit: BusinessUnit;
  description?: string;
  isActive: boolean;
  createdDate: string;
  modifiedDate: string;
  departmentHeadId?: string | null;
  departmentHeadName?: string | null;
  departmentHeadEmployeeCode?: string | null;
  /** Auto-filled from the selected Department Head's phone number when set in the modal, but
   *  stored as its own editable field (not a live join) so it can be overridden. */
  primaryContactPhone?: string | null;
  /** The colour of the folder in the Knowledge Base explorer (#rrggbb; empty: an automatic colour). */
  iconColor?: string | null;
  /** The people of this Department who still work there (every account of it except the Terminated ones). */
  employeeCount?: number;
}

// ─── Position ────────────────────────────────────────────────────────────────
export interface PositionItem {
  id: string;
  name: string;
  businessUnit: BusinessUnit;
  department: string;
  description?: string;
  isActive: boolean;
  createdDate: string;
  modifiedDate: string;
  /** Whoever holds a senior management job title has a training matrix of their own (SOP.0003 5.3.1). */
  seniorManagement?: boolean;
  /** The people who hold this Position (every account with it except the Terminated ones). */
  employeeCount?: number;
}

// ─── Document Type ───────────────────────────────────────────────────────────
export interface DocumentTypeItem {
  id: string;
  name: string;
  description?: string;
  shortCode: string;
  currentSequence: number;
  lastIssuedDocumentNumber?: string | null;
  nextDocumentNumber?: string | null;
  isActive: boolean;
  createdDate: string;
  modifiedDate: string;
  /** Document Name Format used to generate this type's document numbers (Phase 2). */
  nameFormatId?: string | null;
  nameFormatName?: string | null;
  /** The text and colour of the icon in the Knowledge Base explorer (empty: the Short Code and an automatic colour). */
  iconLabel?: string | null;
  iconColor?: string | null;
  /** Months between two periodic reviews of a document of this type; empty: no fixed cycle, the Document Control Officer fills it in. */
  periodicReviewCycleMonths?: number | null;
  /** A ticked box skips the stage for the documents of this type: no Reviewer, no Approver, no training (Distribution List, impact assessment); the stepper does not draw it. */
  skipReview?: boolean;
  skipApproval?: boolean;
  skipTraining?: boolean;
  allowsOnlineRecords?: boolean;
}

// Document Sub-Type 
export interface DocumentSubTypeItem {
  id: string;
  name: string;
  documentTypeId: string;
  documentType: string;
  description?: string;
  reviewRequirement: "NONE" | "REQUIRED";
  isActive: boolean;
  createdDate: string;
  modifiedDate: string;
}

// ─── Retention Policy ────────────────────────────────────────────────────────
export interface RetentionPolicyItem {
  id: string;
  name: string;
  description?: string;
  /** Omitted for a permanent policy. */
  retentionDays?: number | null;
  isActive: boolean;
  createdDate: string;
  modifiedDate: string;
}

// ─── Storage Location ────────────────────────────────────────────────────────
export interface StorageLocationItem {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdDate: string;
  modifiedDate: string;
}


