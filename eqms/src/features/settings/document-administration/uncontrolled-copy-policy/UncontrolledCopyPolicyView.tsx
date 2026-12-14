import { tr as __ariaTr, trFormat as __ariaTrFormat } from "@/i18n";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ShieldCheck, TimerReset, Plus, Search, X, MoreVertical } from "lucide-react";
import { IconPencilMinus, IconTrash } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch/Switch";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { FormModal } from "@/components/ui/modal/FormModal";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { TablePagination } from "@/components/ui/table/TablePagination";
import { PortalDropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { FormSection } from "@/components/ui/form/FormSection";
import { IconFileTypePdf } from "@tabler/icons-react";
import { useToast } from "@/components/ui/toast/Toast";
import { cn } from "@/components/ui/utils";
import { uncontrolledCopiesPolicy as uncontrolledCopiesPolicyBreadcrumbs } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { usePermissions } from "@/hooks/usePermissions";
import { useDebounce } from "@/hooks/useDebounce";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import {
  uncontrolledCopyPolicyApi,
  type UncontrolledCopyPolicy,
  type UncontrolledCopyPolicyMarking,
  type UncontrolledCopyEligibilityRule,
  type UncontrolledCopyValidityBasis,
} from "@/api/uncontrolledCopyPolicy";
import type { MarkingPlacementRule } from "@/api/controlledCopyPolicy";
import { extractApiMessage } from "@/utils/dictionaries";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { dictionaryApi } from "@/api/dictionary";
import { MarkCard, ShowToggles, StampFields, WatermarkFields } from "@/components/marking/markingEditors";
import { MarkingPreviewPane } from "@/features/settings/document-administration/controlled-copies-policy/MarkingPreviewPane";
import { UncontrolledCopyMarkingPreview } from "@/components/marking/UncontrolledCopyMarkingPreview";
import { formatDateTime } from "@/utils/format";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr, trFormat } from "@/i18n";
import { removeRow } from "@/lib/rowRemoval";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

type PolicyTabKey = "policy" | "markings";

const POLICY_TABS: TabItem[] = [
  { id: "policy", get label() { return tr("Eligibility & Validity"); } },
  { id: "markings", get label() { return tr("PDF Markings"); } },
];

const ANY_VALUE = "ANY";

type RuleFormData = {
  documentTypeId: string;
  allowed: boolean;
  active: boolean;
};

const EMPTY_RULE_FORM: RuleFormData = {
  documentTypeId: ANY_VALUE,
  allowed: true,
  active: true,
};

const VALIDITY_MAX_HOURS = 8760;
/** Counted from the distribution a copy lasts at least an hour; counted from the document's Valid Until it may add no hours at all. */
const validityMinHours = (basis: UncontrolledCopyValidityBasis) => (basis === "DOCUMENT_VALID_UNTIL" ? 0 : 1);
/** What each basis starts with when it is chosen (the document basis adds no extra hours by default). */
const defaultValidityHours = (basis: UncontrolledCopyValidityBasis) => (basis === "DOCUMENT_VALID_UNTIL" ? 0 : 72);

const DEFAULT_MARKING: UncontrolledCopyPolicyMarking = {
  watermarkEnabled: true,
  watermarkLayer: "ABOVE",
  watermarkText: "UNCONTROLLED COPY — NOT VALID FOR PRODUCTION USE",
  watermarkColor: "#C00000",
  watermarkOpacityPercent: 25,
  watermarkAngleDegrees: 35,
  watermarkFontFamily: "NOTO_SANS",
  watermarkShowDate: true,
  watermarkPages: "ALL",
  watermarkShowRecipient: true,
  watermarkShowIssuedDate: true,
  stampEnabled: true,
  stampText: "UNCONTROLLED COPY",
  stampColor: "#C00000",
  stampPosition: "TOP_RIGHT",
  stampMarginMm: 4,
  stampSize: "SMALL",
  stampOpacityPercent: 90,
  stampShowDate: true,
  stampShowCopyNumber: true,
  stampFontFamily: "NOTO_SANS",
  stampPages: "ALL",
  placements: [],
};

const DEFAULT_POLICY: UncontrolledCopyPolicy = {
  validityHours: 72,
  validityBasis: "DISTRIBUTION",
  allowRedownload: true,
  marking: DEFAULT_MARKING,
};

const SwitchRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  note?: string;
}> = ({ label, checked, onChange, disabled, note }) => (
  <div className="flex items-center justify-between gap-3 py-2.5">
    <div className="min-w-0">
      <span className="text-xs sm:text-sm font-medium text-slate-900 break-words">{label}</span>
      {note && <p className="text-xs text-slate-500 mt-0.5 break-words">{note}</p>}
    </div>
    <Switch checked={checked} onChange={onChange} size="sm" disabled={disabled} />
  </div>
);

/**
 * Uncontrolled Copies Policy -- mirrors ControlledCopiesPolicyView's layout (PageHeader + TabNav + FormSection
 * cards + marking editors with a preview on the right). One "Save Changes" = one e-signature = one consolidated
 * Audit Trail entry on the server, including all staged Eligibility Rules changes.
 */
export const UncontrolledCopyPolicyView: React.FC = () => {
  const { showToast } = useToast();
  const { requestSignature, signatureModal } = useSecurityESign();
  const { hasPermissionAlias } = usePermissions();
  const canManagePolicy = hasPermissionAlias("documents.admin.uncontrolled_copies_policy.manage");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [policy, setPolicy] = useState<UncontrolledCopyPolicy>(DEFAULT_POLICY);
  const [validityText, setValidityText] = useState(String(DEFAULT_POLICY.validityHours));
  // Snapshot taken right after load and right after a successful save -- Save Changes stays
  // disabled until policy/validityText actually diverges from it (eligibility rule changes are
  // tracked separately by ruleChanges below).
  const [originalPolicy, setOriginalPolicy] = useState<{ policy: UncontrolledCopyPolicy; validityText: string } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: PolicyTabKey = tabParam === "markings" ? tabParam : "policy";
  const selectTab = (tab: PolicyTabKey) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "policy") next.delete("tab");
    else next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };


  useEffect(() => {
    let active = true;
    uncontrolledCopyPolicyApi
      .getPolicy()
      .then((data) => {
        if (!active) return;
        const next: UncontrolledCopyPolicy = {
          validityHours: data.validityHours ?? DEFAULT_POLICY.validityHours,
          validityBasis: data.validityBasis ?? DEFAULT_POLICY.validityBasis,
          allowRedownload: data.allowRedownload ?? DEFAULT_POLICY.allowRedownload,
          marking: { ...DEFAULT_MARKING, ...(data.marking ?? {}) },
        };
        setPolicy(next);
        setValidityText(String(next.validityHours));
        setOriginalPolicy({ policy: next, validityText: String(next.validityHours) });
      })
      .catch((error) => {
        if (active) showToast({ type: "error", title: tr("Action failed"), message: extractApiMessage(error, "Unable to load the Uncontrolled Copies Policy.") });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  // Filter/sort/page a complete draft matrix without replacing pending edits from the server.
  const [draftRules, setDraftRules] = useState<UncontrolledCopyEligibilityRule[]>([]);
  const [storedRules, setStoredRules] = useState<UncontrolledCopyEligibilityRule[]>([]);
  const [rulesLoaded, setRulesLoaded] = useState(false);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [rulesPage, setRulesPage] = useState(1);
  const [rulesLimit, setRulesLimit] = useState(20);
  const [rulesSearch, setRulesSearch] = useState("");
  const debouncedRulesSearch = useDebounce(rulesSearch, SEARCH_DEBOUNCE_MS);
  const [rulesStatus, setRulesStatus] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [rulesSortBy, setRulesSortBy] = useState<"documentTypeName" | "allowed" | "active" | "updatedAt">("updatedAt");
  const [rulesSortDirection, setRulesSortDirection] = useState<"asc" | "desc">("desc");
  const [documentTypeOptions, setDocumentTypeOptions] = useState<SelectOption[]>([]);
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [editingRule, setEditingRule] = useState<UncontrolledCopyEligibilityRule | null>(null);
  const [ruleForm, setRuleForm] = useState<RuleFormData>(EMPTY_RULE_FORM);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<UncontrolledCopyEligibilityRule | null>(null);
  const { openId: openRuleMenuId, position: ruleMenuPosition, getRef: getRuleMenuRef, toggle: toggleRuleMenu, close: closeRuleMenu } = usePortalDropdown();

  const loadRules = useCallback(() => {
    setRulesLoading(true);
    return uncontrolledCopyPolicyApi
      .listEligibilityRules()
      .then((res) => {
        setStoredRules(res);
        setDraftRules(res);
        setRulesLoaded(true);
      })
      .catch((error) => showToast({ type: "error", title: tr("Action failed"), message: extractApiMessage(error, "Unable to load eligibility rules.") }))
      .finally(() => setRulesLoading(false));
  }, [showToast]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  useEffect(() => {
    dictionaryApi.getDocumentTypes()
      .then((types) => setDocumentTypeOptions(types.filter((t) => t.isActive).map((t) => ({ raw: true, label: t.name, value: t.id }))))
      .catch(() => setDocumentTypeOptions([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAddRuleModal = () => {
    setEditingRule(null);
    setRuleForm(EMPTY_RULE_FORM);
    setShowRuleModal(true);
  };

  const openEditRuleModal = (rule: UncontrolledCopyEligibilityRule) => {
    setEditingRule(rule);
    setRuleForm({
      documentTypeId: rule.documentTypeId ?? ANY_VALUE,
      allowed: rule.allowed,
      active: rule.active,
    });
    setShowRuleModal(true);
  };

  const closeRuleModal = () => {
    setShowRuleModal(false);
    setEditingRule(null);
  };

  const handleSaveRule = () => {
    const row: UncontrolledCopyEligibilityRule = {
      id: editingRule?.id ?? `draft-${crypto.randomUUID()}`,
      documentTypeId: ruleForm.documentTypeId === ANY_VALUE ? null : ruleForm.documentTypeId,
      documentTypeName: ruleForm.documentTypeId === ANY_VALUE ? null : documentTypeOptions.find((option) => option.value === ruleForm.documentTypeId)?.label?.toString() ?? editingRule?.documentTypeName ?? "",
      allowed: ruleForm.allowed,
      active: ruleForm.active,
      system: Boolean(storedRules.find((stored) => stored.id === editingRule?.id)?.system && ruleForm.documentTypeId === ANY_VALUE),
      updatedAt: editingRule?.updatedAt ?? "",
    };
    setDraftRules((previous) => editingRule ? previous.map((rule) => rule.id === row.id ? row : rule) : [...previous, row]);
    closeRuleModal();
  };

  const handleDeleteRule = () => {
    if (!deleteRuleTarget) return;
    const gone = deleteRuleTarget.id;
    setDeleteRuleTarget(null);
    removeRow(String(gone), () => setDraftRules((previous) => previous.filter((rule) => rule.id !== gone)));
  };

  const filteredRules = useMemo(() => {
    const query = debouncedRulesSearch.trim().toLocaleLowerCase();
    return draftRules.filter((rule) =>
      (rulesStatus === "ALL" || rule.active === (rulesStatus === "ACTIVE")) &&
      (rule.documentTypeName ?? "Any").toLocaleLowerCase().includes(query)
    ).sort((a, b) => {
      const left = rulesSortBy === "documentTypeName" ? a.documentTypeName ?? "Any" : a[rulesSortBy];
      const right = rulesSortBy === "documentTypeName" ? b.documentTypeName ?? "Any" : b[rulesSortBy];
      const comparison = typeof left === "boolean" ? Number(left) - Number(right) : String(left).localeCompare(String(right));
      return (rulesSortDirection === "asc" ? comparison : -comparison) || a.id.localeCompare(b.id);
    });
  }, [draftRules, debouncedRulesSearch, rulesStatus, rulesSortBy, rulesSortDirection]);
  const rulesTotal = filteredRules.length;
  const rulesTotalPages = Math.max(1, Math.ceil(rulesTotal / rulesLimit));
  const visibleRulesPage = Math.min(rulesPage, rulesTotalPages);
  const rules = filteredRules.slice((visibleRulesPage - 1) * rulesLimit, visibleRulesPage * rulesLimit);

  const ruleChanges = useMemo(() => {
    const changes = storedRules.flatMap((stored) => {
      const draft = draftRules.find((row) => row.id === stored.id);
      if (draft && draft.documentTypeId === stored.documentTypeId && draft.allowed === stored.allowed && draft.active === stored.active) return [];
      return [{
        id: stored.id, expectedUpdatedAt: stored.updatedAt, delete: !draft,
        documentTypeId: draft?.documentTypeId ?? null, allowed: draft?.allowed ?? false, active: draft?.active ?? false,
      }];
    });
    return [...changes, ...draftRules.filter((rule) => rule.id.startsWith("draft-")).map((rule) => ({
      id: null, expectedUpdatedAt: null, delete: false,
      documentTypeId: rule.documentTypeId, allowed: rule.allowed, active: rule.active,
    }))];
  }, [draftRules, storedRules]);

  const setMarking = <K extends keyof UncontrolledCopyPolicyMarking>(key: K, value: UncontrolledCopyPolicyMarking[K]) =>
    setPolicy((prev) => ({ ...prev, marking: { ...prev.marking, [key]: value } }));


  const hasCustomPosition = (kind: "stamp" | "watermark") =>
    (policy.marking.placements ?? []).some((placement) =>
      Object.entries(placement).some(([key, value]) => key.startsWith(kind) && value != null),
    );

  const resetPosition = (kind: "stamp" | "watermark") => {
    if (!canManagePolicy || saving) return;
    setPolicy((previous) => ({
      ...previous,
      marking: {
        ...previous.marking,
        placements: (previous.marking.placements ?? []).map((placement) => {
          if (kind === "stamp") {
            const { stampX, stampY, stampWidthPercent, ...remaining } = placement;
            return remaining;
          }
          const { watermarkX, watermarkY, watermarkScalePercent, watermarkAngleDegrees, ...remaining } = placement;
          return remaining;
        }).filter((placement) => Object.entries(placement).some(([key, value]) => key !== "pages" && value != null)),
      },
    }));
  };

  /** Drag/resize on the server-rendered preview writes a per-page placement rule (FIRST = cover, OTHERS = page 2+). */
  const handlePlacementChange = (
    _kind: "stamp" | "watermark",
    pagesKey: "FIRST" | "OTHERS",
    patch: Partial<MarkingPlacementRule> | null,
  ) => {
    if (!patch || !canManagePolicy || saving) return;
    setPolicy((prev) => {
      const list = [...(prev.marking.placements ?? [])];
      const index = list.findIndex((rule) => rule.pages === pagesKey);
      if (index === -1) list.push({ pages: pagesKey, ...patch });
      else list[index] = { ...list[index], ...patch };
      return { ...prev, marking: { ...prev.marking, placements: list } };
    });
  };

  const handleSave = async () => {
    const hours = Number(validityText);
    const minHours = validityMinHours(policy.validityBasis);
    if (validityText.trim() === "" || !Number.isInteger(hours) || hours < minHours || hours > VALIDITY_MAX_HOURS) {
      showToast({ type: "error", title: tr("Action failed"), message: `Validity must be a whole number of hours between ${minHours} and ${VALIDITY_MAX_HOURS}.` });
      return;
    }
    setSaving(true);
    try {
      const sig = await requestSignature("Update Uncontrolled Copies Policy", "Security Configuration Change");
      if (!sig) return;
      const saved = await uncontrolledCopyPolicyApi.savePolicy(
        {
          validityHours: hours,
          validityBasis: policy.validityBasis,
          allowRedownload: policy.allowRedownload,
          // The watermark is mandatory: never send it disabled.
          marking: { ...policy.marking, watermarkEnabled: true },
          eligibilityRuleChanges: ruleChanges,
        },
        sig,
      );
      const savedPolicy: UncontrolledCopyPolicy = { ...saved, marking: { ...DEFAULT_MARKING, ...saved.marking } };
      setPolicy(savedPolicy);
      setValidityText(String(saved.validityHours));
      setOriginalPolicy({ policy: savedPolicy, validityText: String(saved.validityHours) });
      setStoredRules(draftRules.filter((rule) => !rule.id.startsWith("draft-")));
      setRulesLoaded(false);
      await loadRules();
      showToast({ type: "success", title: tr("Policy saved"), message: tr("The uncontrolled copies policy was updated.") });
    } catch (error) {
      showToast({ type: "error", title: tr("Action failed"), message: extractApiMessage(error, "Unable to save the Uncontrolled Copies Policy.") });
    } finally {
      setSaving(false);
    }
  };

  const ruleColumns: DataTableColumn<UncontrolledCopyEligibilityRule>[] = [
    { id: "no", header: "No.", cell: (_rule, index) => (visibleRulesPage - 1) * rulesLimit + index + 1 },
    ...([
      { id: "documentTypeName", header: tr("Document Type"), cell: (rule: UncontrolledCopyEligibilityRule) => <>{rule.documentTypeName ?? tr("Any")}{rule.system && <Badge color="blue" size="xs" className="ml-2 align-middle">{tr("System Default")}</Badge>}</> },
      { id: "allowed", header: "Allowed", cell: (rule: UncontrolledCopyEligibilityRule) => <Badge color={rule.allowed ? "emerald" : "red"} size="sm">{rule.allowed ? "Allowed" : "Blocked"}</Badge> },
      { id: "active", header: "Status", cell: (rule: UncontrolledCopyEligibilityRule) => <Badge color={flagColor(rule.active)} size="sm">{rule.active ? "Active" : "Inactive"}</Badge> },
      { id: "updatedAt", header: "Updated", cell: (rule: UncontrolledCopyEligibilityRule) => formatDateTime(rule.updatedAt) },
    ] as const).map((column) => ({
      ...column,
      sort: {
        direction: rulesSortBy === column.id ? rulesSortDirection : undefined,
        onSort: () => {
          setRulesSortBy(column.id);
          setRulesSortDirection(rulesSortBy === column.id && rulesSortDirection === "asc" ? "desc" : "asc");
          setRulesPage(1);
        },
      },
    })),
  ];

  const isDirty =
    ruleChanges.length > 0 ||
    (originalPolicy !== null &&
      (JSON.stringify(policy) !== JSON.stringify(originalPolicy.policy) || validityText !== originalPolicy.validityText));
  // Leaving with a change that was not saved asks first (the breadcrumb, the sidebar, a reload).
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, "Uncontrolled Copies Policy", "another page");
  // Which tab holds the change that is not saved yet (amber dot, like the Configuration pages).
  const markingsChanged = originalPolicy !== null && JSON.stringify((policy as any).marking) !== JSON.stringify((originalPolicy.policy as any).marking);
  const policyTabChanged = ruleChanges.length > 0 || (originalPolicy !== null && (validityText !== originalPolicy.validityText ||
    Object.keys({ ...policy, ...originalPolicy.policy }).some((key) => key !== "marking" && JSON.stringify((policy as any)[key]) !== JSON.stringify((originalPolicy.policy as any)[key]))));
  const policyTabs: TabItem[] = POLICY_TABS.map((item) => ({ ...item, dot: item.id === "markings" ? markingsChanged : policyTabChanged, dotLabel: tr("Not saved yet") }));

  const breadcrumbItems = useMemo(() => uncontrolledCopiesPolicyBreadcrumbs(go), [go]);

  if (loading) return <FullPageLoading text="Loading Uncontrolled Copies Policy..." />;

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <PageHeader
        title={tr("Uncontrolled Copies Policy")}
        breadcrumbItems={breadcrumbItems}
        actions={
          canManagePolicy ? (
            <Button size="sm" variant="outline-emerald" onClick={handleSave} disabled={saving || !rulesLoaded || showRuleModal || !isDirty} className="gap-2 whitespace-nowrap">
              {saving ? "Saving..." : "Save"}
            </Button>
          ) : undefined
        }
      />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <TabNav
          tabs={policyTabs}
          activeTab={activeTab}
          onChange={(id) => selectTab(id as PolicyTabKey)}
          ariaLabel={__ariaTr("Uncontrolled copies policy sections")}
        />

        <fieldset disabled={saving} className="min-w-0 p-4 md:p-5">
          {activeTab === "policy" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
              <FormSection title={tr("Eligibility")} icon={<ShieldCheck className="h-4 w-4" />}>
                <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-2xs sm:text-xs text-slate-500">
                  {tr("Configure allowed Document Types in Eligibility Rules below. Only the current Effective revision can ever be requested.")}
                </p>
              </FormSection>

              <FormSection title={tr("Validity")} icon={<TimerReset className="h-4 w-4" />}>
                <div className="space-y-4">
                  <div className="min-w-0">
                    <Select
                      label={tr("Validity counted from")}
                      value={policy.validityBasis}
                      onChange={(value) => {
                        const basis = value as UncontrolledCopyValidityBasis;
                        setPolicy((prev) => ({ ...prev, validityBasis: basis }));
                        setValidityText(String(defaultValidityHours(basis)));
                      }}
                      options={[
                        { label: tr("Distribution (hours after it is distributed)"), value: "DISTRIBUTION" },
                        { label: tr("Document's Valid Until date (plus hours)"), value: "DOCUMENT_VALID_UNTIL" },
                      ]}
                      enableSearch={false}
                      disabled={!canManagePolicy}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
                      {policy.validityBasis === "DOCUMENT_VALID_UNTIL" ? tr("Extra hours after the document's Valid Until (hours)") : tr("Validity after distribution (hours)")}
                    </label>
                    <input
                      type="number"
                      min={validityMinHours(policy.validityBasis)}
                      max={VALIDITY_MAX_HOURS}
                      step={1}
                      value={validityText}
                      onChange={(e) => setValidityText(e.target.value)}
                      disabled={!canManagePolicy}
                      className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 disabled:bg-slate-50 disabled:text-slate-500"
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      {policy.validityBasis === "DOCUMENT_VALID_UNTIL"
                        ? tr("0 to 8760. A copy stays valid through the whole of its document's Valid Until date, plus these hours (0 = that day only). The exact date and time are worked out when the copy is requested, for example 27/10/2027 + 72 hours. A document without a Valid Until date cannot be issued as an uncontrolled copy. After that the file can no longer be viewed or downloaded.")
                        : tr("1 to 8760. After this window the file can no longer be viewed or downloaded.")}
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100 -my-2">
                    <SwitchRow
                      label={tr("Allow re-download")}
                      checked={policy.allowRedownload}
                      onChange={(v) => setPolicy((prev) => ({ ...prev, allowRedownload: v }))}
                      disabled={!canManagePolicy}
                      note={tr("When off, the recipient can download the copy only once within the validity window.")}
                    />
                  </div>
                </div>
              </FormSection>
            </div>
          )}

          {activeTab === "markings" && (
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(440px,38%)_minmax(0,1fr)] xl:gap-6">
              <div className="min-w-0 space-y-4">
                <MarkCard title={tr("Watermark (mandatory)")} enabled onToggle={() => undefined} disabled>
                  <WatermarkFields
                    value={policy.marking}
                    onChange={(k, v) => setMarking(k as keyof UncontrolledCopyPolicyMarking, v as never)}
                    disabled={!canManagePolicy}
                    textHint={tr('The watermark title line. Leave as the default, or replace it entirely -- the watermark itself always prints, only its wording is editable.')}
                    opacityRange={[5, 60]}
                    layerOptions={[
                      { label: tr("Above the content (always visible)"), value: "ABOVE" },
                      { label: tr("Behind the content"), value: "BEHIND" },
                    ]}
                  />
                  <ShowToggles
                    disabled={!canManagePolicy}
                    items={[
                      {
                        label: tr("Recipient"),
                        checked: policy.marking.watermarkShowRecipient ?? true,
                        onChange: (v) => setMarking("watermarkShowRecipient", v),
                      },
                      {
                        label: tr("Issued date"),
                        checked: policy.marking.watermarkShowIssuedDate ?? true,
                        onChange: (v) => setMarking("watermarkShowIssuedDate", v),
                      },
                    ]}
                  />
                  {canManagePolicy && hasCustomPosition("watermark") && (
                    <div className="mt-4 flex justify-end border-t border-slate-200 pt-3">
                      <Button size="sm" variant="outline-emerald" aria-label={tr("Reset Watermark Position")} onClick={() => resetPosition("watermark")} disabled={saving}>
                        {tr("Reset Position")}
                      </Button>
                    </div>
                  )}
                </MarkCard>
                <MarkCard
                  title={tr("Stamp")}
                  enabled={policy.marking.stampEnabled}
                  onToggle={(v) => setMarking("stampEnabled", v)}
                  disabled={!canManagePolicy}
                >
                  <StampFields
                    value={policy.marking}
                    onChange={(k, v) => setMarking(k as keyof UncontrolledCopyPolicyMarking, v as never)}
                    disabled={!canManagePolicy}
                  />
                  <ShowToggles
                    disabled={!canManagePolicy}
                    items={[
                      {
                        label: tr("Copy number"),
                        checked: policy.marking.stampShowCopyNumber ?? true,
                        onChange: (v) => setMarking("stampShowCopyNumber", v),
                      },
                      {
                        label: tr("Issue date"),
                        checked: policy.marking.stampShowDate,
                        onChange: (v) => setMarking("stampShowDate", v),
                      },
                    ]}
                  />
                  {canManagePolicy && hasCustomPosition("stamp") && (
                    <div className="mt-4 flex justify-end border-t border-slate-200 pt-3">
                      <Button size="sm" variant="outline-emerald" aria-label={tr("Reset Stamp Position")} onClick={() => resetPosition("stamp")} disabled={saving}>
                        {tr("Reset Position")}
                      </Button>
                    </div>
                  )}
                </MarkCard>
              </div>
              <div className="order-first min-w-0 space-y-2 xl:order-last xl:sticky xl:top-4 xl:self-start">
                {canManagePolicy ? (
                  <FormSection title={tr("PDF Preview")} icon={<IconFileTypePdf className="h-4 w-4" />}>
                    <MarkingPreviewPane
                      copyType="UNCONTROLLED"
                      marking={{ ...policy.marking, watermarkEnabled: true }}
                      onPlacementChange={handlePlacementChange}
                    />
                  </FormSection>
                ) : (
                  <UncontrolledCopyMarkingPreview marking={policy.marking} />
                )}
              </div>
            </div>
          )}

          {activeTab === "policy" && (
            <FormSection
              title={tr("Eligibility Rules")}
              icon={<ShieldCheck className="h-4 w-4" />}
              className="mt-5"
              headerRight={canManagePolicy ? (
                <Button size="sm" variant="default" disabled={saving || !rulesLoaded} className="whitespace-nowrap gap-1.5" onClick={openAddRuleModal}>
                  <Plus className="h-4 w-4" />
                  {tr("Add Rule")}
                </Button>
              ) : undefined}
            >
              <div className="flex flex-col gap-4">
                <WarningBanner variant="warning">
                  {tr("Changes are drafts until you click Save.")} {ruleChanges.length > 0 && trFormat("{count} rule change(s) pending.", { count: ruleChanges.length })}
                </WarningBanner>
                {!rulesLoaded && !rulesLoading && (
                  <Button variant="outline" size="sm" className="self-start" onClick={() => void loadRules()}>{tr("Reload saved rules")}</Button>
                )}
                <p className="text-xs text-slate-500 flex items-start gap-2">
                  {tr("Rules are evaluated by Document Type. \"Any\" matches every document type. An active \"Any\" rule applies whenever no more specific active rule matches. If no active rule matches, issuance is blocked.")}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={rulesSearch}
                      onChange={(e) => {
                        setRulesSearch(e.target.value);
                        setRulesPage(1);
                      }}
                      placeholder={tr("Document type...")}
                      className="w-full h-9 pl-10 pr-9 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 placeholder:text-slate-400 bg-white"
                    />
                    {rulesSearch && (
                      <button
                        type="button"
                        onClick={() => setRulesSearch("")}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400"
                        aria-label={tr("Clear search")}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Status")}</label>
                  <Select
                    value={rulesStatus}
                    onChange={(v) => {
                      setRulesStatus(v as typeof rulesStatus);
                      setRulesPage(1);
                    }}
                    options={[
                      { label: tr("All"), value: "ALL" },
                      { label: tr("Active"), value: "ACTIVE" },
                      { label: tr("Inactive"), value: "INACTIVE" },
                    ]}
                  />
                </div>
                <div className="flex items-end">
                  <ClearFiltersButton onClearSearch={() => setRulesSearch("")} onClear={() => { setRulesStatus("ALL"); setRulesPage(1); }}  disabled={!hasFilterValue(rulesSearch, rulesStatus)} />
                </div>
              </div>

              <DataTable
                rows={rules}
                columns={ruleColumns}
                getRowKey={(rule) => rule.id}
                isLoading={rulesLoading}

                rowClassName={(rule) => cn(!rule.active && "opacity-60")}
                emptyState={<TableEmptyState title={tr("No eligibility rules")} description={tr("Add a rule to configure which Document Types may be issued as an Uncontrolled Copy.")} />}
                action={{
                  cell: (rule) => canManagePolicy ? (
                    <button
                      ref={getRuleMenuRef(rule.id)}
                      onClick={(e) => toggleRuleMenu(rule.id, e)}
                      className="inline-flex items-center justify-center h-7 w-7 md:h-8 md:w-8 rounded-lg hover:bg-slate-200 text-slate-600 transition-colors"
                      aria-label={__ariaTrFormat("Actions for {v1}", { v1: rule.documentTypeName ?? tr("Any") })}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  ) : null,
                }}
                pagination={
                  <TablePagination
                    currentPage={visibleRulesPage}
                    totalPages={rulesTotalPages}
                    totalItems={rulesTotal}
                    itemsPerPage={rulesLimit}
                    onPageChange={setRulesPage}
                    onItemsPerPageChange={(value) => {
                      setRulesLimit(value);
                      setRulesPage(1);
                    }}
                  />
                }
              />

              {openRuleMenuId && (() => {
                const menuRule = rules.find((r) => r.id === openRuleMenuId);
                if (!menuRule) return null;
                return (
                  <PortalDropdownMenu isOpen onClose={closeRuleMenu} position={ruleMenuPosition} minWidth={180}>
                    <div className="py-1">
                      <DropdownMenuItem
                        icon={<IconPencilMinus className="h-4 w-4" />}
                        onClick={() => {
                          openEditRuleModal(menuRule);
                          closeRuleMenu();
                        }}
                      >
                        {tr("Edit Eligibility Rules")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon={<IconTrash className="h-4 w-4" />}
                        onClick={() => {
                          setDeleteRuleTarget(menuRule);
                          closeRuleMenu();
                        }}
                      >
                        {tr("Delete")}
                      </DropdownMenuItem>
                    </div>
                  </PortalDropdownMenu>
                );
              })()}
              </div>
            </FormSection>
          )}
        </fieldset>
      </div>

      <FormModal
        isOpen={showRuleModal}
        onClose={closeRuleModal}
        onConfirm={handleSaveRule}
        title={editingRule ? tr("Edit Eligibility Rule") : tr("Add Eligibility Rule")}
        confirmText={tr("Apply to draft")}
        description={tr("Changes take effect only after Save on the policy page.")}
        size="lg"
      >
        <div className="space-y-4">
          <Select
            label={tr("Document Type")}
            value={ruleForm.documentTypeId}
            onChange={(v) => setRuleForm((prev) => ({ ...prev, documentTypeId: String(v) }))}
            options={[{ label: tr("Any"), value: ANY_VALUE }, ...documentTypeOptions]}
            disabled={saving}
          />
          <div className="flex items-center justify-between py-1">
            <span className="text-xs sm:text-sm font-medium text-slate-900">{tr("Allowed")}</span>
            <Switch checked={ruleForm.allowed} onChange={(v) => setRuleForm((prev) => ({ ...prev, allowed: v }))} size="sm" disabled={saving} />
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-xs sm:text-sm font-medium text-slate-900">{tr("Active")}</span>
            <Switch checked={ruleForm.active} onChange={(v) => setRuleForm((prev) => ({ ...prev, active: v }))} size="sm" disabled={saving} />
          </div>
        </div>
      </FormModal>

      <AlertModal
        isOpen={Boolean(deleteRuleTarget)}
        onClose={() => setDeleteRuleTarget(null)}
        onConfirm={handleDeleteRule}
        type="warning"
        title={tr("Delete Eligibility Rule")}
        description={
          deleteRuleTarget
            ? trFormat('Remove the rule for "{documentType}" from the draft? Deletion takes effect only after Save.', { documentType: deleteRuleTarget.documentTypeName ?? tr("Any") })
            : ""
        }
        confirmText="Delete"
        cancelText="Cancel"
        showCancel
      />

      {signatureModal}
      {leaveModal}
    </div>
  );
};
