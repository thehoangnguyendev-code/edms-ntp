import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { DateTimePicker } from "@/components/ui/datetime-picker/DateTimePicker";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { MultiSelect } from "@/components/ui/select/MultiSelect";
import { cn } from "@/components/ui/utils";
import { LegacyTrainingEvidence } from "@/features/documents/document-list/document-creation/legacy-import-tabs/LegacyTrainingEvidence";
import { LegacyField } from "./LegacyField";
import { SectionFileField } from "./SectionFileField";
import {
  FIELD_INPUT,
  FIELD_TEXTAREA,
  getSectionDateErrors,
  type DocumentFormState,
  type RevisionSection,
  type UpdateSection,
  type UserOption,
} from "./legacyImportModel";
import { tr, trFormat } from "@/i18n";

export interface RevisionSectionCardProps {
  section: RevisionSection;
  index: number;
  sectionCount: number;
  form: DocumentFormState;
  showValidation: boolean;
  collapseTransition: object;
  updateSection: UpdateSection;
  toggleCollapsed: (key: string) => void;
  applyFirstSectionRolesToRest: () => void;
  userOptions: UserOption[];
  loadingUsers: boolean;
  searchUsers: (query: string) => Promise<SelectOption[]>;
  maxFileSizeMB: number;
  isRevisionNumberFormatValid: (value: string) => boolean;
}

/** One historical revision of the import: the dates and people of the paper process, the paper training, and the source file. */
export const RevisionSectionCard: React.FC<RevisionSectionCardProps> = ({
  section,
  index,
  sectionCount,
  form,
  showValidation,
  collapseTransition,
  updateSection,
  toggleCollapsed,
  applyFirstSectionRolesToRest,
  userOptions,
  loadingUsers,
  searchUsers,
  maxFileSizeMB,
  isRevisionNumberFormatValid,
}) => {
  const isLast = index === sectionCount - 1;
  // training was held for this revision (with its paper record, or the record is lost)
  const held = !form.isTemplate && (section.trainingChoice === "HELD" || section.trainingChoice === "LOST");
  const sectionDateErrors = getSectionDateErrors(section);
  return (
      <div
        // CSS-only "active section" highlight via :focus-within -- deliberately NOT
        // React state driven by onFocus/onBlur: that previously forced a re-render of
        // this whole (portal-based, click-outside-detecting) dropdown subtree on every
        // focus/blur, which could eat the very first click on a Select/MultiSelect
        // option (had to click twice to actually select a value). CSS has no such
        // re-render, so this can never race a click.
        className="group rounded-xl border border-slate-200 overflow-hidden transition-colors focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b bg-slate-50 border-slate-200 transition-colors group-focus-within:bg-emerald-50/60 group-focus-within:border-emerald-200">
          <button
            type="button"
            onClick={() => toggleCollapsed(section.key)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
            aria-expanded={!section.collapsed}
          >
            <motion.span
              className="flex-shrink-0"
              animate={{ rotate: section.collapsed ? -90 : 0 }}
              transition={collapseTransition}
            >
              <ChevronDown className="h-4 w-4 text-slate-500" />
            </motion.span>
            <span className="text-sm font-semibold text-slate-800 whitespace-nowrap">
              {tr("Revision")} {section.revisionNumber || index + 1}
            </span>
            {isLast ? (
              <Badge color="emerald" size="xs">
                {tr("Becomes Effective")}
              </Badge>
            ) : (
              <Badge color="amber" size="xs">
                {tr("Becomes Obsoleted")}
              </Badge>
            )}
          </button>
        </div>
        <AnimatePresence initial={false}>
          {!section.collapsed && (
            <motion.div
              key="content"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={collapseTransition}
              className="overflow-hidden"
            >
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                <LegacyField label={tr("Revision Number")} required>
                  <input
                    className={cn(
                      FIELD_INPUT,
                      section.revisionNumber.trim() &&
                        !isRevisionNumberFormatValid(
                          section.revisionNumber,
                        ) &&
                        "border-red-400 focus:ring-red-400 focus:border-red-400",
                    )}
                    value={section.revisionNumber}
                    onChange={(e) =>
                      updateSection(
                        section.key,
                        "revisionNumber",
                        e.target.value,
                      )
                    }
                  />
                  {showValidation &&
                    !section.revisionNumber.trim() && (
                      <p className="text-xs text-red-600 mt-1">
                        {tr("Revision Number is required.")}
                      </p>
                    )}
                </LegacyField>
                <LegacyField
                  label={tr("Effective Date")}
                  required
                >
                  <DateTimePicker
                    value={section.effectiveDate}
                    onChange={(v) =>
                      updateSection(section.key, "effectiveDate", v)
                    }
                    placeholder={tr("Select date")}
                  />
                  {showValidation && !section.effectiveDate && (
                    <p className="text-xs text-red-600 mt-1">
                      {tr("Effective Date is required.")}
                    </p>
                  )}
                  {sectionDateErrors.effective && (
                    <p className="text-xs text-red-600 mt-1">
                      {sectionDateErrors.effective}
                    </p>
                  )}
                </LegacyField>
                <LegacyField
                  label={tr("Author")}
                  required
                >
                  <Select
                    value={section.authorId}
                    onChange={(v) =>
                      updateSection(section.key, "authorId", String(v))
                    }
                    options={userOptions}
                    isLoading={loadingUsers}
                    onSearch={searchUsers}
                    placeholder={tr("Select author...")}
                  />
                  {showValidation && !section.authorId && (
                    <p className="text-xs text-red-600 mt-1">
                      {tr("Author is required.")}
                    </p>
                  )}
                </LegacyField>
                <LegacyField
                  label={tr("Authored Date")}
                  required
                >
                  <DateTimePicker
                    value={section.legacyHistoricalAuthoredDate}
                    onChange={(v) =>
                      updateSection(
                        section.key,
                        "legacyHistoricalAuthoredDate",
                        v,
                      )
                    }
                    placeholder={tr("Select date")}
                  />
                  {showValidation &&
                    !section.legacyHistoricalAuthoredDate && (
                      <p className="text-xs text-red-600 mt-1">
                        {tr("Authored Date is required.")}
                      </p>
                    )}
                  {sectionDateErrors.authored && (
                    <p className="text-xs text-red-600 mt-1">
                      {sectionDateErrors.authored}
                    </p>
                  )}
                </LegacyField>
                <LegacyField label={tr("Historical Reviewer(s)")} required>
                  <MultiSelect
                    value={section.legacyHistoricalReviewerIds}
                    onChange={(values) =>
                      updateSection(
                        section.key,
                        "legacyHistoricalReviewerIds",
                        values.map(String),
                      )
                    }
                    options={userOptions}
                    isLoading={loadingUsers}
                    onSearch={searchUsers}
                    placeholder={tr("Select reviewer(s)...")}
                  />
                  {showValidation &&
                    section.legacyHistoricalReviewerIds.length ===
                      0 && (
                      <p className="text-xs text-red-600 mt-1">
                        {tr("Historical Reviewer(s) is required.")}
                      </p>
                    )}
                </LegacyField>
                <LegacyField label={tr("Historical Review Date")} required>
                  <DateTimePicker
                    value={section.legacyHistoricalReviewDate}
                    onChange={(v) =>
                      updateSection(
                        section.key,
                        "legacyHistoricalReviewDate",
                        v,
                      )
                    }
                    placeholder={tr("Select date")}
                  />
                  {showValidation &&
                    !section.legacyHistoricalReviewDate && (
                      <p className="text-xs text-red-600 mt-1">
                        {tr("Historical Review Date is required.")}
                      </p>
                    )}
                  {sectionDateErrors.review && (
                    <p className="text-xs text-red-600 mt-1">
                      {sectionDateErrors.review}
                    </p>
                  )}
                </LegacyField>
                <LegacyField label={tr("Historical Approver")} required>
                  <Select
                    value={section.legacyHistoricalApproverId}
                    onChange={(v) =>
                      updateSection(
                        section.key,
                        "legacyHistoricalApproverId",
                        String(v),
                      )
                    }
                    options={userOptions}
                    isLoading={loadingUsers}
                    onSearch={searchUsers}
                    placeholder={tr("Select approver...")}
                  />
                  {showValidation &&
                    !section.legacyHistoricalApproverId && (
                      <p className="text-xs text-red-600 mt-1">
                        {tr("Historical Approver is required.")}
                      </p>
                    )}
                </LegacyField>
                <LegacyField label={tr("Historical Approval Date")} required>
                  <DateTimePicker
                    value={section.legacyHistoricalApprovalDate}
                    onChange={(v) =>
                      updateSection(
                        section.key,
                        "legacyHistoricalApprovalDate",
                        v,
                      )
                    }
                    placeholder={tr("Select date")}
                  />
                  {showValidation &&
                    !section.legacyHistoricalApprovalDate && (
                      <p className="text-xs text-red-600 mt-1">
                        {tr("Historical Approval Date is required.")}
                      </p>
                    )}
                  {sectionDateErrors.approval && (
                    <p className="text-xs text-red-600 mt-1">
                      {sectionDateErrors.approval}
                    </p>
                  )}
                </LegacyField>
                {index === 0 && sectionCount > 1 && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5">
                    <p className="text-xs text-slate-600">
                      {trFormat("Applies this Author / Historical Reviewer(s) / Historical Approver to the other {count} revisions below. Every revision stays individually editable afterward.", { count: sectionCount - 1 })}
                    </p>
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="whitespace-nowrap shrink-0"
                      onClick={applyFirstSectionRolesToRest}
                      disabled={
                        !section.authorId ||
                        section.legacyHistoricalReviewerIds.length === 0 ||
                        !section.legacyHistoricalApproverId
                      }
                    >
                      {tr("Apply to all revisions")}
                    </Button>
                  </div>
                )}
                {!form.isTemplate && (
                  <div className="md:col-span-2">
                    <LegacyField
                      label={tr("Training of this revision")}
                      required
                      hint={tr("What the paper says: training was held with its record, held but the record is lost, or no training was needed for this revision.")}
                    >
                      <Select
                        value={section.trainingChoice}
                        onChange={(value) => {
                          const choice = String(value) as "" | "HELD" | "LOST" | "NONE";
                          updateSection(section.key, "trainingChoice", choice);
                          updateSection(section.key, "training", { ...section.training, notEvidenced: choice === "LOST", scan: choice === "LOST" ? null : section.training.scan, trainees: choice === "LOST" ? [] : section.training.trainees });
                          if (choice === "NONE" || choice === "") { updateSection(section.key, "trainingNumber", ""); updateSection(section.key, "trainingCompletionDate", ""); }
                        }}
                        options={[
                          { value: "HELD", label: tr("Training was held, the paper record is here") },
                          { value: "LOST", label: tr("Training was held, the paper record is lost") },
                          { value: "NONE", label: tr("No training for this revision") },
                        ]}
                        placeholder={tr("Choose")}
                        enableSearch={false}
                      />
                      {showValidation && !section.trainingChoice && <p className="mt-1 text-xs text-red-600">{tr("Say whether training was held for this revision.")}</p>}
                    </LegacyField>
                  </div>
                )}
                {held && (
                  <LegacyField
                    label={tr("Training Number (if any)")}
                    hint={tr("The number written on the paper training record of this revision, if there is one. It is kept as typed so the paper record can be found from the system later.")}
                  >
                    <input
                      type="text"
                      maxLength={40}
                      className={FIELD_INPUT}
                      value={section.trainingNumber}
                      placeholder={tr("e.g. TRN/QA/19-012")}
                      onChange={(e) =>
                        updateSection(section.key, "trainingNumber", e.target.value)
                      }
                    />
                  </LegacyField>
                )}
                {held && (
                  <LegacyField
                    label={tr("Historical Training Completion Date")}
                    required
                    hint={tr("When employees completed training for this revision. Must be on or before this revision's Effective Date. Feeds the same Training tracking field a normal revision uses.")}
                  >
                    <DateTimePicker
                      value={section.trainingCompletionDate}
                      onChange={(v) =>
                        updateSection(
                          section.key,
                          "trainingCompletionDate",
                          v,
                        )
                      }
                      placeholder={tr("Select date")}
                    />
                    {showValidation &&
                      !section.trainingCompletionDate && (
                        <p className="text-xs text-red-600 mt-1">
                          {tr("Historical Training Completion Date is required.")}
                        </p>
                      )}
                    {sectionDateErrors.training && (
                      <p className="text-xs text-red-600 mt-1">
                        {sectionDateErrors.training}
                      </p>
                    )}
                  </LegacyField>
                )}
                {held && (
                  <div className="md:col-span-2">
                    <LegacyTrainingEvidence
                      revisionLabel={section.revisionNumber || String(index + 1)}
                      trainingNumber={section.trainingNumber}
                      value={section.training}
                      onChange={(value) => updateSection(section.key, "training", value)}
                      onNumberState={(state) => {
                        updateSection(section.key, "trainingNumberJoins", state.joins);
                        updateSection(section.key, "trainingNumberProblem", state.problem);
                      }}
                      showValidation={showValidation}
                    />
                  </div>
                )}
                <div className="md:col-span-2">
                  <LegacyField
                    label={tr("Change Description")}
                    hint={tr("What changed in this revision, if known.")}
                  >
                    <textarea
                      rows={2}
                      className={FIELD_TEXTAREA}
                      value={section.changeDescription}
                      onChange={(e) =>
                        updateSection(
                          section.key,
                          "changeDescription",
                          e.target.value,
                        )
                      }
                    />
                  </LegacyField>
                </div>
                <div className="md:col-span-2">
                  <LegacyField
                    label={tr("Source File")}
                    required={isLast || form.isTemplate}
                    hint={
                      section.fileError
                        ? undefined
                        : form.isTemplate
                          ? trFormat("The DOCX (Word) file for this template revision. PDF is not accepted. Maximum file size: {size} MB. Required for every revision.", { size: maxFileSizeMB })
                          : `${trFormat("The DOCX/PDF for this revision. Maximum file size: {size} MB.", { size: maxFileSizeMB })}${isLast ? ` ${tr("Required — this revision becomes Effective.")}` : ""}`
                    }
                  >
                    <SectionFileField
                      file={section.file}
                      onChange={(file) => {
                        updateSection(section.key, "fileError", "");
                        updateSection(section.key, "file", file);
                      }}
                      onOversize={(message) => {
                        updateSection(section.key, "file", null);
                        updateSection(
                          section.key,
                          "fileError",
                          message,
                        );
                      }}
                      maxFileSizeMB={maxFileSizeMB}
                      docxOnly={form.isTemplate}
                    />
                    {section.fileError && (
                      <p className="text-xs text-red-600 mt-1">
                        {section.fileError}
                      </p>
                    )}
                    {showValidation &&
                      !section.fileError &&
                      !section.file &&
                      (isLast || form.isTemplate) && (
                        <p className="text-xs text-red-600 mt-1">
                          {form.isTemplate
                            ? tr("A DOCX file is required for every revision of a template.")
                            : tr("Source file is required for the most recent revision.")}
                        </p>
                      )}
                  </LegacyField>
                  {!section.file && !isLast && !form.isTemplate && (
                    <div className="mt-2">
                      <LegacyField
                        label={tr("No File Justification")}
                        required
                        hint={tr("Required when no source file is attached (e.g. the original scan could not be located).")}
                      >
                        <input
                          className={FIELD_INPUT}
                          value={section.noFileJustification}
                          onChange={(e) =>
                            updateSection(
                              section.key,
                              "noFileJustification",
                              e.target.value,
                            )
                          }
                          placeholder={tr("Original scan not located in the paper archive")}
                        />
                        {showValidation &&
                          !section.noFileJustification.trim() && (
                            <p className="text-xs text-red-600 mt-1">
                              {tr("No File Justification is required.")}
                            </p>
                          )}
                      </LegacyField>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  );
};
