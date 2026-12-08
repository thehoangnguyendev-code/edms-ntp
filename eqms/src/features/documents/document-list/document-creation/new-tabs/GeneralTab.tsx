import { ManualNumberField } from "./ManualNumberField";
import { numberEntryApi } from "@/features/documents/api/numberEntry";
import React, { useEffect, useMemo, useState } from "react";
import { LinkIcon } from "lucide-react";
import { Select } from "@/components/ui/select/Select";
import { MultiSelect } from "@/components/ui/select/MultiSelect";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { DateTimePicker } from "@/components/ui/datetime-picker/DateTimePicker";
import { Popover } from "@/components/ui/popover/Popover";
import { cn } from "@/components/ui/utils";
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { knowledgeApi } from "@/api/knowledge";
import { tr, trFormat, getCatalogLanguage } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

type SelectOption = { label: string; value: string };
type DepartmentOption = SelectOption & { businessUnit?: string };

// Export FormData interface to be reused by parent components
export interface GeneralTabFormData {
  documentName: string;
  titleLocalLanguage: string;
  type: string;
  author: string;
  coAuthors: (string | number)[];
  businessUnit: string;
  department: string;
  knowledgeBase: string;
  subType: string;
  periodicReviewCycle: number;
  periodicReviewNotification: number;
  language: string;
  reviewDate: string;
  description: string;
  isTemplate: boolean;
}

// Alias for backward compatibility
type FormData = GeneralTabFormData;

interface GeneralTabProps {
  formData: FormData;
  onFormChange: (data: FormData) => void;
  isTemplateMode?: boolean;
  hideTemplateCheckbox?: boolean;
  suggestedDocumentCode?: string; // Suggested code from parent document
  documentNumber?: string; // Auto-generated document number
  /** Document Properties > Numbering: AUTO (the server generates the number) or MANUAL (the creator types it). */
  numberEntryMode?: "AUTO" | "MANUAL";
  /** The Document Type chosen on this screen (its id): the number must start with its code. */
  documentTypeId?: string;
  /** The saved Document, when there is one: a saved number may be changed while the server allows it. */
  documentId?: string | null;
  /** Before the first save: the typed number and whether the server accepts it. */
  onManualNumberChange?: (typed: string, accepted: boolean) => void;
  onDocumentNumberChanged?: (newNumber: string) => void;
  createdDateTime?: string; // Auto-generated created date/time
  openedBy?: string; // Auto-generated opened by user
  isObsoleted?: boolean;
  readOnlyReviewDate?: boolean;
  lockedAfterSave?: boolean;
  lockAllEditableFields?: boolean;
  authorOptions?: { label: string; value: string }[];
  coAuthorOptions?: { label: string; value: string }[];
  /** Debounced server-side search for the Author/Co-Author pickers, falling back to
   * client-side filtering of authorOptions/coAuthorOptions when not provided. */
  onSearchWorkflowUsers?: (query: string) => Promise<{ label: string; value: string }[]>;
  /** Server-resolved {id, fullName} for each co-author — used for the read-only
   * badge display so it never depends on the (possibly not-yet-loaded or
   * filtered) coAuthorOptions lookup falling back to a raw user id. */
  coAuthorDisplayItems?: { id: string; fullName: string }[];
  businessUnitOptions?: SelectOption[];
  departmentOptions?: DepartmentOption[];
  documentTypeOptions?: SelectOption[];
  subTypeOptions?: SelectOption[];
  coAuthorReadOnly?: boolean;
  /** Only DCO may create or manage controlled document templates. */
  canManageTemplates?: boolean;
  onAuthorChange?: (author: string) => void;
}

export const GeneralTab: React.FC<GeneralTabProps> = ({
  formData,
  onFormChange,
  isTemplateMode = false,
  hideTemplateCheckbox = false,
  suggestedDocumentCode = "",
  documentNumber = "",
  numberEntryMode = "AUTO",
  documentTypeId,
  documentId,
  onManualNumberChange,
  onDocumentNumberChanged,
  createdDateTime = "",
  openedBy = "",
  isObsoleted = false,
  readOnlyReviewDate = false,
  lockedAfterSave = false,
  lockAllEditableFields = false,
  authorOptions,
  coAuthorOptions,
  onSearchWorkflowUsers,
  coAuthorDisplayItems,
  businessUnitOptions = [],
  departmentOptions = [],
  documentTypeOptions = [],
  subTypeOptions = [],
  coAuthorReadOnly = false,
  canManageTemplates = false,
  onAuthorChange,
}) => {
  const setFormData = (data: Partial<FormData>) => {
    onFormChange({ ...formData, ...data });
  };

  // Once the document has been saved, every field below (not just Business Unit/
  // Department/Document Type) becomes read-only for everyone — a document's
  // identity metadata should not keep changing after it exists in the system.
  const isLocked = lockedAfterSave || lockAllEditableFields;

  // Department options based on selected Business Unit
  const filteredDepartmentOptions = useMemo(() => {
    if (!formData.businessUnit) return [];
    return departmentOptions
      .filter((dept) => !dept.businessUnit || dept.businessUnit === formData.businessUnit)
      .map((dept) => ({ raw: true, label: dept.label, value: dept.value }));
  }, [departmentOptions, formData.businessUnit]);

  const getOptionLabel = (options: SelectOption[], value: string) =>
    options.find((option) => option.value === value || option.label === value)?.label || value || "—";

  const authorDisplayValue = useMemo(
    () => getOptionLabel(authorOptions ?? [], formData.author),
    [authorOptions, formData.author, getCatalogLanguage()],
  );

  const businessUnitDisplayValue = useMemo(
    () => getOptionLabel(businessUnitOptions ?? [], formData.businessUnit),
    [businessUnitOptions, formData.businessUnit, getCatalogLanguage()],
  );

  const departmentDisplayValue = useMemo(
    () => getOptionLabel(filteredDepartmentOptions, formData.department) || getOptionLabel(departmentOptions, formData.department),
    [departmentOptions, filteredDepartmentOptions, formData.department, getCatalogLanguage()],
  );

  // The Knowledge Base is decided by the default Knowledge Categories Hierarchy's determinator field
  // (for example the Business Unit) and is set by the server on save -- it is never typed here.
  const [knowledgeField, setKnowledgeField] = useState<{ field?: string | null; label?: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    knowledgeApi.getDefaultDeterminator().then((value) => { if (alive) setKnowledgeField(value); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const knowledgeBaseDisplayValue = useMemo(() => {
    const fromField = (() => {
      switch (knowledgeField?.field) {
        case "BUSINESS_UNIT": return formData.businessUnit ? getOptionLabel(businessUnitOptions ?? [], formData.businessUnit) : "";
        case "DEPARTMENT": return formData.department ? getOptionLabel([...filteredDepartmentOptions, ...departmentOptions], formData.department) : "";
        case "DOCUMENT_TYPE": return formData.type ? getOptionLabel(documentTypeOptions ?? [], formData.type) : "";
        case "SUB_TYPE": return String(formData.subType || "");
        case "LANGUAGE": return String(formData.language || "");
        default: return null;
      }
    })();
    if (fromField !== null) return fromField || "—";
    return (
      getOptionLabel(departmentOptions, formData.knowledgeBase) ||
      getOptionLabel(filteredDepartmentOptions, formData.knowledgeBase) ||
      formData.knowledgeBase ||
      "—"
    );
  }, [knowledgeField, businessUnitOptions, departmentOptions, documentTypeOptions, filteredDepartmentOptions, formData, getCatalogLanguage()]);

  const documentTypeDisplayValue = useMemo(
    () => getOptionLabel(documentTypeOptions ?? [], formData.type),
    [documentTypeOptions, formData.type, getCatalogLanguage()],
  );

  const subTypeDisplayOptions = useMemo(() => {
    const baseOptions = subTypeOptions.length > 0
      ? subTypeOptions
      : [];
    const currentValue = String(formData.subType || "");
    const hasCurrentValue = baseOptions.some((option) => String(option.value) === currentValue || option.label === currentValue);
    if (!currentValue || hasCurrentValue) {
      return baseOptions;
    }
    return [
      ...baseOptions,
      { label: currentValue, value: currentValue },
    ];
  }, [formData.subType, subTypeOptions]);

  const coAuthorDisplayNames = useMemo(() => {
    const serverLookup = new Map((coAuthorDisplayItems ?? []).map((item) => [item.id, item.fullName]));
    const optionLookup = new Map((coAuthorOptions ?? []).map((option) => [String(option.value), option.label]));
    return (formData.coAuthors || [])
      .map((value) => serverLookup.get(String(value)) || optionLookup.get(String(value)) || String(value))
      .filter(Boolean);
  }, [coAuthorDisplayItems, coAuthorOptions, formData.coAuthors]);

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
        {/* Document Number: generated by the system, or typed by hand (Document Properties > Numbering) */}
        {numberEntryMode === "MANUAL" ? (
          <ManualNumberField
            label={tr("Document Number")}
            placeholder={tr("For example SOP.0008")}
            savedNumber={documentNumber}
            blockedReason={!documentTypeId && !documentNumber ? tr("Choose the Document Type first: its code is the start of the number.") : null}
            runCheck={async (typed) => {
              const answer = await numberEntryApi.checkDocumentNumber({
                documentTypeId,
                number: typed,
                excludeDocumentId: documentId ?? undefined,
              });
              return {
                valid: answer.valid,
                message: answer.message,
                warning: answer.farFromNext,
                suggestion: answer.suggestedNext,
              };
            }}
            formatHint="Document Type code, a dot, then the digits set in Document Properties (for example SOP.0008)"
            onValueChange={onManualNumberChange}
            loadChangeState={documentId ? () => numberEntryApi.documentNumberState(documentId) : undefined}
            applyChange={
              documentId
                ? async (typed, reason) => (await numberEntryApi.changeDocumentNumber(documentId, { documentNumber: typed, reason })).documentNumber
                : undefined
            }
            onChanged={onDocumentNumberChanged}
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
              {tr("Document Number")}
            </label>
            <input
              type="text"
              value={documentNumber}
              readOnly
              className={CONTROL_STATE_CLASSES.readonlyField}
              placeholder={tr("Auto-generated after Next Step")}
            />
          </div>
        )}

        {/* Created (read-only, auto-generated) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Created Time")}
          </label>
          <input
            type="text"
            value={createdDateTime}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
            placeholder={tr("Auto-generated after Next Step")}
          />
        </div>

        {/* Suggested Document Code (if parent is selected) */}
        {suggestedDocumentCode && (
          <WarningBanner variant="info" className="md:col-span-2">
            <div className="flex items-center gap-2">
              <LinkIcon className="h-4 w-4 text-blue-600 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-xs font-medium text-blue-900">
                  {tr("Suggested sub-document number:")}
                </p>
                <p className="text-sm font-bold text-blue-700 mt-0.5">
                  {suggestedDocumentCode}
                </p>
              </div>
            </div>
          </WarningBanner>
        )}

        {/* Author, Co-Author & Opened By - Same row with 2-1-1 ratio */}
        <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-4 gap-3 md:gap-4">
          {/* Opened By (read-only, auto-generated) */}
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
              {tr("Opened By")}
            </label>
            <input
              type="text"
              value={openedBy}
              readOnly
              className={CONTROL_STATE_CLASSES.readonlyField}
              placeholder={tr("Auto-generated after Next Step")}
            />
          </div>
          {/* Author (Select) */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
              {tr("Author")}<span className="text-red-500 ml-1">*</span>
            </label>
            {isLocked ? (
              <input
                type="text"
                readOnly
                value={authorDisplayValue}
                placeholder="—"
                className={CONTROL_STATE_CLASSES.readonlyField}
              />
            ) : (
              <Select
                value={formData.author}
                onChange={(value) => {
                  if (isObsoleted) return;
                  setFormData({ author: value });
                  onAuthorChange?.(value);
                }}
                options={authorOptions ?? []}
                enableSearch={true}
                onSearch={onSearchWorkflowUsers}
                placeholder={tr("Select author...")}
                disabled={isObsoleted}
              />
            )}
          </div>

          {/* Co-Authors (MultiSelect) */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
              {tr("Co-Author(s)")}
            </label>
            {isLocked ? (
              coAuthorDisplayNames.length === 0 ? (
                <input
                  type="text"
                  readOnly
                  value=""
                  placeholder="—"
                  className={CONTROL_STATE_CLASSES.readonlyField}
                />
              ) : (
                <div className="flex min-h-9 w-full flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2 py-1">
                  {coAuthorDisplayNames.slice(0, 2).map((name, index) => (
                    <span
                      key={`${name}-${index}`}
                      className="inline-flex min-w-0 max-w-full shrink items-center rounded-xl bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600"
                    >
                      <span className="truncate">{name}</span>
                    </span>
                  ))}
                  {coAuthorDisplayNames.length > 2 && (
                    <Popover
                      title={tr("Co-Author(s)")}
                      placement="top"
                      triggerAriaLabel={trFormat("View {count} more co-authors", { count: coAuthorDisplayNames.length - 2 })}
                      trigger={<span className="text-[10px] font-medium">+{coAuthorDisplayNames.length - 2}</span>}
                      triggerClassName="inline-flex items-center rounded-lg bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-slate-500 hover:bg-slate-300"
                      contentClassName="min-w-[180px] max-w-[280px]"
                      content={
                        <div className="space-y-0.5">
                          {coAuthorDisplayNames.slice(2).map((name, index) => (
                            <div key={`${name}-${index}`} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-50">
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                              <span className="truncate pr-2 text-xs font-medium text-slate-700">{name}</span>
                            </div>
                          ))}
                        </div>
                      }
                    />
                  )}
                </div>
              )
            ) : (
              <MultiSelect
                value={formData.coAuthors}
                onChange={(values) =>
                  !isObsoleted && !coAuthorReadOnly && setFormData({ coAuthors: values })
                }
                options={coAuthorOptions ?? []}
                enableSearch={true}
                onSearch={onSearchWorkflowUsers
                  ? async (query) => {
                      const results = await onSearchWorkflowUsers(query);
                      return results.filter((option) => option.value !== formData.author);
                    }
                  : undefined}
                placeholder={tr("Select Co-Authors...")}
                maxVisibleTags={2}
                disabled={isObsoleted || coAuthorReadOnly}
              />
            )}
          </div>
        </div>

        {/* Business Unit (Select) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Business Unit")}<span className="text-red-500 ml-1">*</span>
          </label>
            {isLocked ? (
              <input
                type="text"
                readOnly
                value={businessUnitDisplayValue}
                placeholder="—"
                className={CONTROL_STATE_CLASSES.readonlyField}
              />
            ) : (
            <Select
              value={formData.businessUnit}
              onChange={(value) =>
                !isObsoleted && setFormData({ businessUnit: value, department: "", knowledgeBase: "" })
              }
              options={businessUnitOptions}
              enableSearch={true}
              placeholder={tr("Select business unit...")}
              disabled={isObsoleted}
            />
          )}
        </div>

        {/* Department (Select) - depends on Business Unit */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Department")}<span className="text-red-500 ml-1">*</span>
          </label>
            {isLocked ? (
              <input
                type="text"
                readOnly
                value={departmentDisplayValue}
                placeholder="—"
                className={CONTROL_STATE_CLASSES.readonlyField}
              />
            ) : (
              <Select
                value={formData.department}
                onChange={(value) => {
                  if (isObsoleted) return;
                  const selectedDepartment = departmentOptions.find((dept) => dept.value === value || dept.label === value);
                  setFormData({
                    department: value,
                    knowledgeBase: selectedDepartment?.label || "",
                  });
                }}
                options={filteredDepartmentOptions}
                enableSearch={true}
                placeholder={formData.businessUnit ? tr("Select department...") : tr("Select Business Unit first")}
                disabled={isObsoleted || !formData.businessUnit}
              />
          )}
        </div>

        {/* Document Name - Full width */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Document Name")}<span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="text"
            value={formData.documentName}
            onChange={(e) =>
              !isObsoleted && !isLocked && setFormData({ documentName: e.target.value })
            }
            placeholder={tr("Enter document name")}
            readOnly={isObsoleted || isLocked}
            className={cn(
              "w-full h-9 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              (isObsoleted || isLocked) && CONTROL_STATE_CLASSES.readonlyField,
            )}
          />
        </div>

        {/* Title in Local Language - Full width */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Title in Local Language")}
            <span className="text-slate-400 text-xs font-normal ml-1.5">{tr("(optional)")}</span>
          </label>
          <input
            type="text"
            value={formData.titleLocalLanguage}
            onChange={(e) =>
              !isObsoleted && !isLocked && setFormData({ titleLocalLanguage: e.target.value })
            }
            placeholder={tr("Enter title in local language...")}
            readOnly={isObsoleted || isLocked}
            className={cn(
              "w-full h-9 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              (isObsoleted || isLocked) && CONTROL_STATE_CLASSES.readonlyField,
            )}
          />
        </div>

        {/* Is Template */}
        {/* Always shown so every user sees whether the document is a template; only users who manage templates can change it. */}
        {!isTemplateMode && (
          <div className="flex items-center gap-3">
            <label
              htmlFor="isTemplate"
              className={cn(
                "text-xs sm:text-sm font-medium text-slate-700",
                !isObsoleted && canManageTemplates && "cursor-pointer",
              )}
            >
              {tr("Is Template?")}
            </label>
            <Checkbox
              id="isTemplate"
              checked={formData.isTemplate}
              onChange={(checked) =>
                !isObsoleted && !isLocked && canManageTemplates && setFormData({ isTemplate: checked })
              }
              disabled={isObsoleted || isLocked || !canManageTemplates}
            />
          </div>
        )}

        {/* Knowledge Base */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Knowledge Base")}
          </label>
          <input
            type="text"
            value={knowledgeBaseDisplayValue}
            readOnly
            title={knowledgeField?.label ? `Determined by ${knowledgeField.label} (default Knowledge Categories Hierarchy)` : undefined}
            placeholder={tr("Auto-filled after Next Step")}
            className={CONTROL_STATE_CLASSES.readonlyField}
          />
        </div>

        {/* Document Type (Select) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Document Type")}<span className="text-red-500 ml-1">*</span>
          </label>
          {isLocked ? (
            <input
              type="text"
              readOnly
              value={documentTypeDisplayValue}
              placeholder="—"
              className={CONTROL_STATE_CLASSES.readonlyField}
            />
          ) : (
            <Select
              value={formData.type}
              onChange={(value) =>
                !isObsoleted && setFormData({ type: value })
              }
              options={documentTypeOptions}
              enableSearch={true}
              placeholder={tr("Select document type...")}
              disabled={isObsoleted}
            />
          )}
        </div>

        {/* Sub-Type (Select) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Sub-Type")}<span className="text-red-500 ml-1">*</span>
          </label>
          <Select
            value={formData.subType}
            onChange={(value) =>
              !isObsoleted && setFormData({ subType: value })
            }
            options={subTypeDisplayOptions}
            enableSearch={true}
            placeholder={tr("Select sub-type...")}
            disabled={isObsoleted || isLocked}
          />
        </div>

        {/* Periodic Review Cycle */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Periodic Review Cycle (Months)")}
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="number"
            min="1"
            value={formData.periodicReviewCycle || ""}
            onKeyDown={(e) => {
              if (["e", "E", "+", "-", "."].includes(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => {
              if (isObsoleted || isLocked) return;
              const val = parseInt(e.target.value);
              if (e.target.value === "" || val > 0) {
                setFormData({
                  periodicReviewCycle: e.target.value === "" ? 0 : val,
                });
              }
            }}
            placeholder={tr("Enter review cycle in months")}
            readOnly={isObsoleted || isLocked}
            className={cn(
              "w-full h-9 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              (isObsoleted || isLocked) && CONTROL_STATE_CLASSES.readonlyField,
            )}
          />
        </div>

        {/* Periodic Review Notification */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Periodic Review Notification (Days)")}
            <span className="text-red-500 ml-1">*</span>
          </label>
          <input
            type="number"
            min="1"
            value={formData.periodicReviewNotification || ""}
            onKeyDown={(e) => {
              if (["e", "E", "+", "-", "."].includes(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => {
              if (isObsoleted || isLocked) return;
              const val = parseInt(e.target.value);
              if (e.target.value === "" || val > 0) {
                setFormData({
                  periodicReviewNotification: e.target.value === "" ? 0 : val,
                });
              }
            }}
            placeholder={tr("Enter notification days before review")}
            readOnly={isObsoleted || isLocked}
            className={cn(
              "w-full h-9 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500",
              (isObsoleted || isLocked) && CONTROL_STATE_CLASSES.readonlyField,
            )}
          />
        </div>

        {/* Effective Date (read-only, auto-generated) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Effective Date")}
          </label>
          <input
            type="text"
            value={""}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
            placeholder={tr("Set when approved")}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Valid Until")}
          </label>
          <input
            type="text"
            value={""}
            readOnly
            className={CONTROL_STATE_CLASSES.readonlyField}
            placeholder={tr("Set when approved")}
          />
        </div>

                {/* Review Date */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Review Date")}
          </label>
          {readOnlyReviewDate ? (
            <input
              type="text"
              readOnly
              value={formData.reviewDate || ""}
              placeholder="—"
              className={CONTROL_STATE_CLASSES.readonlyField}
            />
          ) : (
            <DateTimePicker
              value={formData.reviewDate || ""}
              onChange={(value) =>
                !isObsoleted && setFormData({ reviewDate: value })
              }
              placeholder={tr("Auto-generated after publish")}
              disabled={isObsoleted || isLocked}
            />
          )}
        </div>

        {/* Language */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">{tr("Language")}</label>
          <Select
            value={formData.language}
            onChange={(value) =>
              !isObsoleted && setFormData({ language: value })
            }
            options={[
              { label: "English", value: "English" },
              { label: tr("Vietnamese"), value: "Vietnamese" },
            ]}
            enableSearch={false}
            disabled={isObsoleted || isLocked}
          />
        </div>



        {/* Description */}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <label className="text-xs sm:text-sm font-medium text-slate-700 capitalize">
            {tr("Description")} <span className="text-red-500">*</span>
          </label>
          <textarea
            value={formData.description}
            onChange={(e) =>
              !isObsoleted && !isLocked && setFormData({ description: e.target.value })
            }
            placeholder={tr("Enter document description")}
            rows={4}
            readOnly={isObsoleted || isLocked}
            className={
              isObsoleted || isLocked
                ? CONTROL_STATE_CLASSES.readonlyTextarea
                : "w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 resize-none bg-white"
            }
          />
        </div>
      </div>
    </div>
  );
};

