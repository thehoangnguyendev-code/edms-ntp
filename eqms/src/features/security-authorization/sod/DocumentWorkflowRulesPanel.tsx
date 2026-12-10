import React from "react";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { FormSection } from "@/components/ui/form/FormSection";
import type { DocumentAdministrationRule } from "@/api/settings";
import { tr } from "@/i18n";

// ── Document Workflow Rules panel (presentational) ──────────────────────────
// Fixed, non-extensible SoD-style rules specific to the Document/Revision
// Author/Co-Author/Reviewer/Approver workflow (DocumentWorkflowSetting entity,
// read by DocumentService/RevisionService at Save/Submit time). Distinct from
// the flexible permission-pair "Constraint Rules" tab on this same page (backed
// by sod_constraints) — kept as a separate tab rather than merged into one data
// model, since these 8 rules are not expressible as simple permission pairs.
// Relocated here from Settings > System Administration > Document Administration
// (that screen's "Document Workflow Roles" tab was retired in favor of the
// Workflow Roles catalog under Access Profiles — see Workflow Security).
//
// Edit/Cancel/Reset/Save Changes live in the parent's PageHeader (same row as
// every other screen's primary actions) — this component only renders the rule
// checklist body; state and handlers are owned by SegregationOfDutiesView.
export const DocumentWorkflowRulesPanel: React.FC<{
  isLoading: boolean;
  isEditing: boolean;
  canManage: boolean;
  sodRules: Record<string, boolean>;
  setSodRules: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  sodRuleDefinitions: DocumentAdministrationRule[];
  setIsDirty: (dirty: boolean) => void;
  actions?: React.ReactNode;
}> = ({ isLoading, isEditing, canManage, sodRules, setSodRules, sodRuleDefinitions, setIsDirty, actions }) => {
  return (
    <div>
      {isLoading && <FullPageLoading text={tr("Loading document workflow rules...")} />}
      <FormSection title={`${tr("Document Control")} · ${tr("When people are assigned")}`} headerRight={actions} contentClassName="px-4 py-2 md:px-5">
        <p className="text-xs text-slate-500 py-1">
          {tr("Server-enforced controls for revision participants and workflow transitions. Access Profile labels never grant these actions; canonical permissions and the assigned participant determine access.")}
        </p>
      <div className="space-y-2">
        {sodRuleDefinitions.map((rule) => (
          <label key={rule.code} className="flex items-start gap-3 py-2 transition-colors group cursor-pointer">
            <Checkbox
              id={rule.code}
              checked={!!sodRules[rule.code]}
              disabled={!isEditing || !canManage}
              onChange={(checked) => {
                setSodRules((prev) => ({ ...prev, [rule.code]: checked }));
                setIsDirty(true);
              }}
            />
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm text-slate-700 group-hover:text-emerald-600 transition-colors font-medium">
                {tr(rule.label)}
              </span>
              {rule.description && (
                <span className="mt-0.5 block text-2xs sm:text-xs leading-5 text-slate-500">
                  {tr(rule.description)}
                </span>
              )}
            </span>
          </label>
        ))}
        {sodRuleDefinitions.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:text-sm text-slate-600">
            {tr("No document revision integrity rules are available from the server.")}
          </div>
        )}
        <WarningBanner variant="success">{tr("These rules are enforced by the server when a Document Master or Revision is saved/submitted — toggling one here changes real validation behavior immediately after saving.")}</WarningBanner>
      </div>
      </FormSection>
    </div>
  );
};
