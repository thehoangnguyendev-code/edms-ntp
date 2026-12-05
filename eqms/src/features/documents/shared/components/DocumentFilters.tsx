import { optionText } from "@/components/ui/select/Select";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import React from "react";
import { Search, X, Check } from "lucide-react";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { Button } from "@/components/ui/button/Button";
import { FilterDrawer, FilterAccordionItem } from "@/components/ui/filter/FilterDrawer";
import { cn } from "@/components/ui/utils";
import type { DocumentStatus } from "@/types/document";
import { IconFilter2 } from "@tabler/icons-react";
import { DesktopFilterPanel, type DesktopFilterField } from '@/components/ui/filter/DesktopFilterPanel';
import { FilterOptionList } from '@/components/ui/filter/FilterOptionList';
import { FilterSearchInput } from '@/components/ui/filter/FilterSearchInput';
import { useBranding } from '@/components/branding/BrandLogo';
import { useLanguage, tr } from "@/i18n";

interface DocumentFiltersProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statusFilter: DocumentStatus | "All";
  onStatusChange: (value: DocumentStatus | "All") => void;
  typeFilter: string;
  onTypeChange: (value: string) => void;
  departmentFilter: string;
  onDepartmentChange: (value: string) => void;
  authorFilter: string;
  onAuthorChange: (value: string) => void;
  createdFromDate: string;
  onCreatedFromDateChange: (value: string) => void;
  createdToDate: string;
  onCreatedToDateChange: (value: string) => void;
  effectiveFromDate: string;
  onEffectiveFromDateChange: (value: string) => void;
  effectiveToDate: string;
  onEffectiveToDateChange: (value: string) => void;
  validFromDate: string;
  onValidFromDateChange: (value: string) => void;
  validToDate: string;
  onValidToDateChange: (value: string) => void;
  /** Review Date Range (the periodic review falls due, SOP.0001 5.3.6); shown only by screens that pass the handlers. */
  reviewFromDate?: string;
  onReviewFromDateChange?: (value: string) => void;
  reviewToDate?: string;
  onReviewToDateChange?: (value: string) => void;
  businessUnitFilter?: string;
  onBusinessUnitChange?: (value: string) => void;
  relatedDocumentFilter?: string;
  onRelatedDocumentFilterChange?: (value: string) => void;
  correlatedDocumentFilter?: string;
  onCorrelatedDocumentFilterChange?: (value: string) => void;
  templateFilter?: string;
  onTemplateFilterChange?: (value: string) => void;
  reviewerFilter?: string;
  onReviewerChange?: (value: string) => void;
  approverFilter?: string;
  onApproverChange?: (value: string) => void;
  showReviewerFilter?: boolean;
  showApproverFilter?: boolean;
  /** Options of the Reviewers / Approvers filters (people), with the same debounced server search as Author. */
  participantOptions?: SelectOption[];
  onClearFilters?: () => void;
  filterTrailing?: React.ReactNode;
  showTypeFilter?: boolean;
  showBusinessUnitFilter?: boolean;
  showDepartmentFilter?: boolean;
  showRelatedDocumentFilter?: boolean;
  showCorrelatedDocumentFilter?: boolean;
  showTemplateFilter?: boolean;
  disableStatusFilter?: boolean;
  authorFilterDisabled?: boolean;
  allowedStatuses?: DocumentStatus[];
  statusOptions?: SelectOption[];
  typeOptions?: SelectOption[];
  businessUnitOptions?: SelectOption[];
  departmentOptions?: SelectOption[];
  authorOptions?: SelectOption[];
  /** Debounced server-side search for the Author filter, falling back to client-side filtering of authorOptions when not provided. */
  onAuthorSearch?: (query: string) => Promise<SelectOption[]>;
  hideSearch?: boolean;
  showCard?: boolean;
  /** Atomic URL update for URL-owned filters. State-owned callers may use existing setters. */
  onApplyFilters?: (values: Record<string, string>) => void;
}

const ALL_OPTION: SelectOption = { label: "All", value: "All" };

export const DocumentFilters: React.FC<DocumentFiltersProps> = ({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  typeFilter,
  onTypeChange,
  departmentFilter,
  onDepartmentChange,
  authorFilter,
  onAuthorChange,
  createdFromDate,
  onCreatedFromDateChange,
  createdToDate,
  onCreatedToDateChange,
  effectiveFromDate,
  onEffectiveFromDateChange,
  effectiveToDate,
  onEffectiveToDateChange,
  validFromDate,
  onValidFromDateChange,
  validToDate,
  onValidToDateChange,
  reviewFromDate = "",
  onReviewFromDateChange,
  reviewToDate = "",
  onReviewToDateChange,
  businessUnitFilter = "All",
  onBusinessUnitChange = () => {},
  relatedDocumentFilter = "All",
  onRelatedDocumentFilterChange = () => {},
  correlatedDocumentFilter = "All",
  onCorrelatedDocumentFilterChange = () => {},
  templateFilter = "All",
  onTemplateFilterChange = () => {},
  reviewerFilter = "All",
  onReviewerChange = () => {},
  approverFilter = "All",
  onApproverChange = () => {},
  showReviewerFilter = false,
  showApproverFilter = false,
  participantOptions,
  onClearFilters = () => {},
  filterTrailing,
  showTypeFilter = true,
  showBusinessUnitFilter = true,
  showDepartmentFilter = true,
  showRelatedDocumentFilter = true,
  showCorrelatedDocumentFilter = true,
  showTemplateFilter = true,
  disableStatusFilter = false,
  authorFilterDisabled = false,
  allowedStatuses,
  statusOptions,
  typeOptions,
  businessUnitOptions,
  departmentOptions,
  authorOptions,
  onAuthorSearch,
  hideSearch = false,
  showCard = true,
  onApplyFilters,
}) => {
  const { tLabel } = useLanguage();
  const { compactDesktopFilters = false } = useBranding();
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = React.useState(false);
  const [expandedSections, setExpandedSections] = React.useState<Set<string>>(
    new Set(["status", "type"])
  );

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getOptionClassName = (isActive: boolean) =>
    cn(
      "flex items-center justify-between px-4 py-2.5 rounded-lg border transition-all",
      isActive
        ? "bg-white border-emerald-500 text-emerald-700 font-semibold shadow-sm shadow-emerald-100/50"
        : "bg-white border-slate-200 text-slate-500 font-medium hover:border-slate-200"
    );

  const resolvedStatusOptions = React.useMemo<SelectOption[]>(() => {
    if (statusOptions?.length) return statusOptions;
    if (allowedStatuses?.length) {
      return [ALL_OPTION, ...allowedStatuses.map((status) => ({ label: status, value: status }))];
    }
    return [ALL_OPTION];
  }, [allowedStatuses, statusOptions]);

  const resolvedTypeOptions = typeOptions ?? [ALL_OPTION];
  const resolvedBusinessUnitOptions = businessUnitOptions ?? [ALL_OPTION];
  const resolvedDepartmentOptions = departmentOptions ?? [ALL_OPTION];
  const resolvedAuthorOptions = authorOptions ?? [ALL_OPTION];
  const resolvedParticipantOptions = participantOptions ?? [ALL_OPTION];

  const binaryOptions = [
    { label: "All", value: "All" },
    { label: "Yes", value: "yes" },
    { label: "No", value: "no" },
  ];

  const committed = {
    status: String(statusFilter), documentType: String(typeFilter), businessUnit: businessUnitFilter,
    department: departmentFilter, authorId: authorFilter, relatedDocument: relatedDocumentFilter,
    correlatedDocument: correlatedDocumentFilter, isTemplate: templateFilter,
    reviewerId: reviewerFilter, approverId: approverFilter,
    createdFrom: createdFromDate, createdTo: createdToDate, effectiveFrom: effectiveFromDate,
    effectiveTo: effectiveToDate, validFrom: validFromDate, validTo: validToDate,
    ...(onReviewFromDateChange && onReviewToDateChange ? { reviewFrom: reviewFromDate, reviewTo: reviewToDate } : {}),
  };
  const defaults = Object.fromEntries(Object.keys(committed).map(key => [key, key.endsWith('From') || key.endsWith('To') ? '' : 'All']));
  if (disableStatusFilter) defaults.status = committed.status;
  if (authorFilterDisabled) defaults.authorId = committed.authorId;
  const fields: DesktopFilterField[] = [];
  const addSelect = (id: string, label: string, options: SelectOption[], visible = true, disabled = false) => {
    if (visible) fields.push({ id, label, render: (draft, change, active) =>
      <FilterOptionList label={label} value={draft[id]} options={options} disabled={disabled} active={active}
        onChange={value => { if (!disabled) change(id, String(value)); }}
        onSearch={id === 'authorId' || id === 'reviewerId' || id === 'approverId' ? onAuthorSearch : undefined} /> });
  };
  addSelect('status', 'Status', resolvedStatusOptions, true, disableStatusFilter);
  addSelect('documentType', 'Document Type', resolvedTypeOptions, showTypeFilter);
  addSelect('businessUnit', 'Business Unit', resolvedBusinessUnitOptions, showBusinessUnitFilter);
  addSelect('department', 'Department', resolvedDepartmentOptions, showDepartmentFilter);
  addSelect('authorId', 'Author', resolvedAuthorOptions, true, authorFilterDisabled);
  addSelect('relatedDocument', 'Related Document', binaryOptions, showRelatedDocumentFilter);
  addSelect('correlatedDocument', 'Correlated Document', binaryOptions, showCorrelatedDocumentFilter);
  addSelect('isTemplate', 'Is Template', binaryOptions, showTemplateFilter);
  addSelect('reviewerId', 'Reviewers', resolvedParticipantOptions, showReviewerFilter);
  addSelect('approverId', 'Approvers', resolvedParticipantOptions, showApproverFilter);
  for (const [id, label] of [['created', 'Created Date Range'], ['effective', 'Effective Date Range'], ['valid', 'Valid Date Range'],
    ...(onReviewFromDateChange && onReviewToDateChange ? [['review', 'Review Date Range']] : [])]) {
    fields.push({ id, label, render: (draft, change, active) => active ? <DateRangePicker inline label={label}
      startDate={draft[`${id}From`]} endDate={draft[`${id}To`]}
      onStartDateChange={value => change(`${id}From`, value)} onEndDateChange={value => change(`${id}To`, value)} /> : null });
  }
  const applyCompactFilters = (draft: Record<string, string>) => {
    const setters: Record<string, (value: string) => void> = {
      status: value => onStatusChange(value as DocumentStatus | 'All'),
      documentType: value => onTypeChange(value as string), businessUnit: onBusinessUnitChange,
      department: onDepartmentChange, authorId: onAuthorChange, relatedDocument: onRelatedDocumentFilterChange,
      correlatedDocument: onCorrelatedDocumentFilterChange, isTemplate: onTemplateFilterChange,
      reviewerId: onReviewerChange, approverId: onApproverChange,
      createdFrom: onCreatedFromDateChange, createdTo: onCreatedToDateChange,
      effectiveFrom: onEffectiveFromDateChange, effectiveTo: onEffectiveToDateChange,
      validFrom: onValidFromDateChange, validTo: onValidToDateChange,
      ...(onReviewFromDateChange && onReviewToDateChange ? { reviewFrom: onReviewFromDateChange, reviewTo: onReviewToDateChange } : {}),
    };
    const allowed = new Set(fields.flatMap(field => ['created', 'effective', 'valid', 'review'].includes(field.id)
      ? [`${field.id}From`, `${field.id}To`] : [field.id]));
    if (disableStatusFilter) allowed.delete('status');
    if (authorFilterDisabled) allowed.delete('authorId');
    const changes = Object.fromEntries(Object.entries(draft).filter(([key, value]) => allowed.has(key) && value !== committed[key as keyof typeof committed]));
    if (Object.keys(changes).length === 0) return;
    if (onApplyFilters) onApplyFilters(changes);
    else Object.entries(changes).forEach(([key, value]) => setters[key]?.(value));
  };

  const filterContent = (
    <div className="flex flex-col w-full">
      {!hideSearch && (
        <div className="flex md:hidden flex-col gap-1.5 w-full mb-4">
          <label className="text-xs sm:text-sm font-medium text-slate-700 block capitalize">{tLabel("Search")}</label>
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-400" />
              </div>
              <input
                type="text"
                placeholder={tr("Search documents...")}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="block w-full pl-10 pr-9 h-10 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-colors placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  onClick={() => onSearchChange("")}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button
              variant="outline"
              onClick={() => setIsFilterDrawerOpen(true)}
              className="whitespace-nowrap gap-2"
            >
              <IconFilter2 className="h-4 w-4" />
              {tr("Filters")}
            </Button>
          </div>
        </div>
      )}

      {compactDesktopFilters && <DesktopFilterPanel values={committed} defaults={defaults} fields={fields} onApply={applyCompactFilters} trailing={filterTrailing}
        search={!hideSearch && <FilterSearchInput aria-label={tr("Search documents")} placeholder={tr("Search documents...")} value={searchQuery}
          onChange={onSearchChange} />} />}
      <div className={cn("hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 items-end pb-4 md:pb-5", compactDesktopFilters && "md:!hidden")}>
        {!hideSearch && (
          <div className="w-full">
            <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">
              {tLabel("Search")}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-400" />
              </div>
              <input
                type="text"
                placeholder={tLabel("Search by document name, ID, author, department...")}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="block w-full pl-10 pr-3 h-9 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-colors placeholder:text-slate-400"
              />
            </div>
          </div>
        )}

        <div className="w-full">
          <Select
            label={tr("Status")}
            value={statusFilter}
            onChange={(value) => !disableStatusFilter && onStatusChange(value as DocumentStatus | "All")}
            options={resolvedStatusOptions}
            placeholder={tr("Select status")}
            searchPlaceholder={tr("Search status...")}
            disabled={disableStatusFilter}
          />
        </div>

        {showTypeFilter && (
          <div className="w-full">
            <Select
              label={tr("Document Type")}
              value={typeFilter}
              onChange={(value) => onTypeChange(value as string)}
              options={resolvedTypeOptions}
              placeholder={tr("Select type")}
              searchPlaceholder={tr("Search type...")}
            />
          </div>
        )}

        {showBusinessUnitFilter && (
          <div className="w-full">
            <Select
              label={tr("Business Unit")}
              value={businessUnitFilter}
              onChange={(value) => onBusinessUnitChange(value as string)}
              options={resolvedBusinessUnitOptions}
              placeholder={tr("Select business unit")}
              searchPlaceholder={tr("Search business unit...")}
            />
          </div>
        )}

        {showDepartmentFilter && (
          <div className="w-full">
            <Select
              label={tr("Department")}
              value={departmentFilter}
              onChange={(value) => onDepartmentChange(value as string)}
              options={resolvedDepartmentOptions}
              placeholder={tr("Select department")}
              searchPlaceholder={tr("Search department...")}
            />
          </div>
        )}

        <div className="w-full">
          <Select
            label={tr("Author")}
            value={authorFilter}
            onChange={(value) => !authorFilterDisabled && onAuthorChange(value as string)}
            options={resolvedAuthorOptions}
            onSearch={onAuthorSearch}
            placeholder={tr("Select author")}
            searchPlaceholder={tr("Search author...")}
            disabled={authorFilterDisabled}
          />
        </div>

        {showReviewerFilter && (
          <div className="w-full">
            <Select
              label={tr("Reviewers")}
              value={reviewerFilter}
              onChange={(value) => onReviewerChange(value as string)}
              options={resolvedParticipantOptions}
              onSearch={onAuthorSearch}
              placeholder={tr("Select reviewer")}
              searchPlaceholder={tr("Search reviewer...")}
            />
          </div>
        )}

        {showApproverFilter && (
          <div className="w-full">
            <Select
              label={tr("Approvers")}
              value={approverFilter}
              onChange={(value) => onApproverChange(value as string)}
              options={resolvedParticipantOptions}
              onSearch={onAuthorSearch}
              placeholder={tr("Select approver")}
              searchPlaceholder={tr("Search approver...")}
            />
          </div>
        )}

        {showRelatedDocumentFilter && (
          <div className="w-full">
            <Select
              label={tr("Related Document")}
              value={relatedDocumentFilter}
              onChange={(value) => onRelatedDocumentFilterChange(value as string)}
              options={binaryOptions}
              placeholder={tr("Select option")}
            />
          </div>
        )}

        {showCorrelatedDocumentFilter && (
          <div className="w-full">
            <Select
              label={tr("Correlated Document")}
              value={correlatedDocumentFilter}
              onChange={(value) => onCorrelatedDocumentFilterChange(value as string)}
              options={binaryOptions}
              placeholder={tr("Select option")}
            />
          </div>
        )}

        {showTemplateFilter && (
          <div className="w-full">
            <Select
              label={tr("Is Template")}
              value={templateFilter}
              onChange={(value) => onTemplateFilterChange(value as string)}
              options={binaryOptions}
              placeholder={tr("Select option")}
            />
          </div>
        )}

        <div className="w-full">
          <DateRangePicker
            label={tr("Created Date Range")}
            startDate={createdFromDate}
            endDate={createdToDate}
            onStartDateChange={onCreatedFromDateChange}
            onEndDateChange={onCreatedToDateChange}
            placeholder={tr("Select date range")}
          />
        </div>

        <div className="w-full">
          <DateRangePicker
            label={tr("Effective Date Range")}
            startDate={effectiveFromDate}
            endDate={effectiveToDate}
            onStartDateChange={onEffectiveFromDateChange}
            onEndDateChange={onEffectiveToDateChange}
            placeholder={tr("Select date range")}
          />
        </div>

        <div className="w-full">
          <DateRangePicker
            label={tr("Valid Date Range")}
            startDate={validFromDate}
            endDate={validToDate}
            onStartDateChange={onValidFromDateChange}
            onEndDateChange={onValidToDateChange}
            placeholder={tr("Select date range")}
          />
        </div>

        {onReviewFromDateChange && onReviewToDateChange && (
          <div className="w-full">
            <DateRangePicker
              label={tr("Review Date Range")}
              startDate={reviewFromDate}
              endDate={reviewToDate}
              onStartDateChange={onReviewFromDateChange}
              onEndDateChange={onReviewToDateChange}
              placeholder={tr("Select date range")}
            />
          </div>
        )}

        <div className="filter-actions flex items-end gap-2">
          <ClearFiltersButton onClearSearch={() => onSearchChange("")} onClear={onClearFilters}  disabled={!hasFilterValue(searchQuery, statusFilter, typeFilter, departmentFilter, authorFilter, createdFromDate, createdToDate, effectiveFromDate, effectiveToDate, validFromDate, validToDate, reviewFromDate, reviewToDate, businessUnitFilter === "All" ? "" : businessUnitFilter, relatedDocumentFilter === "All" ? "" : relatedDocumentFilter, correlatedDocumentFilter === "All" ? "" : correlatedDocumentFilter, templateFilter === "All" ? "" : templateFilter, reviewerFilter === "All" ? "" : reviewerFilter, approverFilter === "All" ? "" : approverFilter)} />
          {filterTrailing}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {hideSearch || !showCard ? (
        filterContent
      ) : (
        <div className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 shadow-sm w-full">
          {filterContent}
        </div>
      )}

      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        onClear={onClearFilters}
        onApply={() => setIsFilterDrawerOpen(false)}
      >
        <FilterAccordionItem
          label={tr("Status")}
          isExpanded={expandedSections.has("status")}
          onToggle={() => toggleSection("status")}
          disabled={disableStatusFilter}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {resolvedStatusOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => onStatusChange(opt.value as DocumentStatus | "All")}
                className={getOptionClassName(statusFilter === opt.value)}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {statusFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        {showTypeFilter && (
          <FilterAccordionItem
            label={tr("Document Type")}
            isExpanded={expandedSections.has("type")}
            onToggle={() => toggleSection("type")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {resolvedTypeOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onTypeChange(opt.value as string)}
                  className={getOptionClassName(typeFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {typeFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        {showBusinessUnitFilter && (
          <FilterAccordionItem
            label={tr("Business Unit")}
            isExpanded={expandedSections.has("bu")}
            onToggle={() => toggleSection("bu")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {resolvedBusinessUnitOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onBusinessUnitChange(opt.value as string)}
                  className={getOptionClassName(businessUnitFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {businessUnitFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        {showDepartmentFilter && (
          <FilterAccordionItem
            label={tr("Department")}
            isExpanded={expandedSections.has("dept")}
            onToggle={() => toggleSection("dept")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {resolvedDepartmentOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onDepartmentChange(opt.value as string)}
                  className={getOptionClassName(departmentFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {departmentFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        <FilterAccordionItem
          label={tr("Author")}
          isExpanded={expandedSections.has("author")}
          onToggle={() => toggleSection("author")}
          disabled={authorFilterDisabled}
        >
          <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
            {resolvedAuthorOptions.map((opt) => (
              <button
                key={String(opt.value)}
                onClick={() => !authorFilterDisabled && onAuthorChange(opt.value as string)}
                className={getOptionClassName(authorFilter === opt.value)}
              >
                <span className="text-xs">{optionText(opt)}</span>
                {authorFilter === opt.value && <Check size={16} className="text-emerald-500" />}
              </button>
            ))}
          </div>
        </FilterAccordionItem>

        {showReviewerFilter && (
          <FilterAccordionItem
            label={tr("Reviewers")}
            isExpanded={expandedSections.has("reviewer")}
            onToggle={() => toggleSection("reviewer")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {resolvedParticipantOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onReviewerChange(opt.value as string)}
                  className={getOptionClassName(reviewerFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {reviewerFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        {showApproverFilter && (
          <FilterAccordionItem
            label={tr("Approvers")}
            isExpanded={expandedSections.has("approver")}
            onToggle={() => toggleSection("approver")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {resolvedParticipantOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onApproverChange(opt.value as string)}
                  className={getOptionClassName(approverFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {approverFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        {showRelatedDocumentFilter && (
          <FilterAccordionItem
            label={tr("Related Document")}
            isExpanded={expandedSections.has("related")}
            onToggle={() => toggleSection("related")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {binaryOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onRelatedDocumentFilterChange(opt.value)}
                  className={getOptionClassName(relatedDocumentFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {relatedDocumentFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        {showCorrelatedDocumentFilter && (
          <FilterAccordionItem
            label={tr("Correlated Document")}
            isExpanded={expandedSections.has("correlated")}
            onToggle={() => toggleSection("correlated")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {binaryOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onCorrelatedDocumentFilterChange(opt.value)}
                  className={getOptionClassName(correlatedDocumentFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {correlatedDocumentFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        {showTemplateFilter && (
          <FilterAccordionItem
            label={tr("Is Template")}
            isExpanded={expandedSections.has("template")}
            onToggle={() => toggleSection("template")}
          >
            <div className="grid grid-cols-1 gap-2 pt-1 pb-4">
              {binaryOptions.map((opt) => (
                <button
                  key={String(opt.value)}
                  onClick={() => onTemplateFilterChange(opt.value)}
                  className={getOptionClassName(templateFilter === opt.value)}
                >
                  <span className="text-xs">{optionText(opt)}</span>
                  {templateFilter === opt.value && <Check size={16} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          </FilterAccordionItem>
        )}

        <FilterAccordionItem
          label={tr("Created Date Range")}
          isExpanded={expandedSections.has("createdDate")}
          onToggle={() => toggleSection("createdDate")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label={tr("Created Date Range")}
              startDate={createdFromDate}
              endDate={createdToDate}
              onStartDateChange={onCreatedFromDateChange}
              onEndDateChange={onCreatedToDateChange}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Effective Date Range")}
          isExpanded={expandedSections.has("effectiveDate")}
          onToggle={() => toggleSection("effectiveDate")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label={tr("Effective Date Range")}
              startDate={effectiveFromDate}
              endDate={effectiveToDate}
              onStartDateChange={onEffectiveFromDateChange}
              onEndDateChange={onEffectiveToDateChange}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>

        <FilterAccordionItem
          label={tr("Valid Date Range")}
          isExpanded={expandedSections.has("validDate")}
          onToggle={() => toggleSection("validDate")}
        >
          <div className="pt-2 pb-4">
            <DateRangePicker
              label={tr("Valid Date Range")}
              startDate={validFromDate}
              endDate={validToDate}
              onStartDateChange={onValidFromDateChange}
              onEndDateChange={onValidToDateChange}
              placeholder={tr("Select date range")}
            />
          </div>
        </FilterAccordionItem>

        {onReviewFromDateChange && onReviewToDateChange && (
          <FilterAccordionItem
            label={tr("Review Date Range")}
            isExpanded={expandedSections.has("reviewDate")}
            onToggle={() => toggleSection("reviewDate")}
          >
            <div className="pt-2 pb-4">
              <DateRangePicker
                label={tr("Review Date Range")}
                startDate={reviewFromDate}
                endDate={reviewToDate}
                onStartDateChange={onReviewFromDateChange}
                onEndDateChange={onReviewToDateChange}
                placeholder={tr("Select date range")}
              />
            </div>
          </FilterAccordionItem>
        )}
      </FilterDrawer>
    </>
  );
};
