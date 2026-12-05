import React from "react";
import { ParticipantSignatureFields, type ParticipantSignatureRecord } from "@/features/documents/document-revisions/shared/components/ParticipantSignatureFields";
import type { Reviewer } from "@/features/documents/types/document.types";
import { tr } from "@/i18n";

interface RevisionWorkspaceReviewersTabProps {
  reviewers: Reviewer[];
  reviewRequirement?: "NONE" | "REQUIRED" | "OPTIONAL" | null;
}

export const RevisionWorkspaceReviewersTab: React.FC<RevisionWorkspaceReviewersTabProps> = ({ reviewers, reviewRequirement }) => {
  if (reviewRequirement === "NONE") {
    return <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">{tr("Review is not required for this Document Type and Sub-Type.")}</div>;
  }
  const items: ParticipantSignatureRecord[] = reviewers.map((reviewer, index) => ({
    label: `${tr("Reviewer")} ${index + 1}`,
    name: reviewer.fullName || reviewer.username || "",
    signedOn: reviewer.signedOn || reviewer.actedAt || "",
  }));

  return <ParticipantSignatureFields records={items} />;
};
