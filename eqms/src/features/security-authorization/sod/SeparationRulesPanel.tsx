import React from "react";
import { FormSection } from "@/components/ui/form/FormSection";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import type { SeparationRule } from "@/features/security-authorization/api/workflowActionPolicy";
import { inSentence, statusText } from "@/features/security-authorization/shared/humanizeCode";
import { tr, trFormat } from "@/i18n";

/** The rule as one plain sentence, e.g. "The author of the version cannot approve template". */
export const separationRuleSentence = (rule: SeparationRule) => {
  // some relations are already named with "The" ("The participant"): the sentence adds its own article, so it is taken off first
  const relation = inSentence(tr(rule.relationLabel)).replace(/^the /, "");
  const sentence = trFormat("The {relation} cannot {action}", { relation, action: inSentence(tr(rule.actionLabel)) });
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
};

// ── Separation Rules panel (presentational) ─────────────────────────────────
// The rules of every module together: one card for each step of work (module · record), one tick box per rule with its sentence and a line saying what it means.
// Edit / Cancel / Reset / Save live in the page header (same row as every other screen's primary actions); the state and the save are owned by SegregationOfDutiesView, which keeps
// the ticks in a draft until Save (one reason, one electronic signature for all of them).
export const SeparationRulesPanel: React.FC<{
  isLoading: boolean;
  failed: boolean;
  isEditing: boolean;
  canManage: boolean;
  rules: SeparationRule[];
  draft: Record<string, boolean>;
  onToggle: (id: string, checked: boolean) => void;
  emptyText: string;
}> = ({ isLoading, failed, isEditing, canManage, rules, draft, onToggle, emptyText }) => {
  // The steps of one workflow stay together, so a long list (Training Management) can be read step by step.
  // not memoised: the card titles are translated words and must follow a change of language
  const byWorkflow = new Map<string, SeparationRule[]>();
  rules.forEach((r) => {
    const title = `${tr(r.moduleLabel)} · ${tr(r.workflowLabel)}`;
    byWorkflow.set(title, [...(byWorkflow.get(title) ?? []), r]);
  });
  const groups = [...byWorkflow.entries()];

  return (
    <div>
      {isLoading && <FullPageLoading text={tr("Loading separation rules...")} />}
      <div className="space-y-4 md:space-y-5">
        {/* one card for each step of work, two on a row where there is room; a tab with a single card gives it the whole width */}
        <div className={groups.length > 1 ? "grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2" : ""}>
          {groups.map(([workflow, items]) => (
            <FormSection key={workflow} title={workflow} contentClassName="px-4 py-2 md:px-5">
              {items.map((rule) => (
                <label key={rule.id} className="flex items-start gap-3 py-2 transition-colors group cursor-pointer">
                  <Checkbox
                    id={`separation-rule-${rule.id}`}
                    checked={!!draft[rule.id]}
                    disabled={!isEditing || !canManage || rule.locked}
                    onChange={(checked) => onToggle(rule.id, checked)}
                  />
                  <span className="min-w-0">
                    <span className="block text-xs sm:text-sm text-slate-700 group-hover:text-emerald-600 transition-colors font-medium">{separationRuleSentence(rule)}</span>
                    <span className="mt-0.5 block text-2xs sm:text-xs leading-5 text-slate-500">
                      {rule.description ? `${tr(rule.description)} ` : ""}
                      {rule.fromStatus && rule.fromStatus !== "ANY" ? trFormat("Applies when the record is \"{status}\".", { status: tr(statusText(rule.fromStatusLabel, rule.fromStatus)) }) : tr("Applies at any stage.")}
                      {rule.locked ? ` ${tr("Locked: this rule protects a GMP approval and cannot be switched off.")}` : ""}
                      {!rule.policyActive ? ` ${tr("This step's policy is switched off, so the rule has no effect for now.")}` : ""}
                    </span>
                  </span>
                </label>
              ))}
            </FormSection>
          ))}
        </div>
        {!isLoading && rules.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:text-sm text-slate-600">
            {failed ? tr("The separation rules could not be loaded. You may not have permission to view them.") : emptyText}
          </div>
        )}
        <WarningBanner variant="success">
          {tr("These rules are enforced by the server. Saving needs a reason and an electronic signature, and is recorded in the audit trail. A change applies from the next action; work that is already done is not undone.")}
        </WarningBanner>
      </div>
    </div>
  );
};
