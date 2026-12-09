import { tr as __ariaTr } from "@/i18n";
import { tr } from "@/i18n";
import { useEffect, useState } from "react";
import { useViewState } from "@/hooks/useViewState";
import { useNavigate, useSearchParams } from "react-router-dom";
import { IconPrinter } from "@tabler/icons-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import type { PrintAction } from "./usePrintAction";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { useTabFromAddress } from "@/hooks/useTabFromAddress";
import type { ReportSelectFilter } from "@/components/table/ReportListToolbar";
import { dictionaryApi } from "@/api/dictionary";
import { usePermissions } from "@/hooks/usePermissions";
import { trainingBreadcrumbs, TRAINING_PAGES } from "@/utils/labels/trainingLabels";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { departmentOptions, useOwnDepartment } from "@/features/training-activities/shared/useOwnDepartment";
import { ComplianceSummaryTab } from "./tabs/ComplianceSummaryTab";
import { ComplianceCompletionTab } from "./tabs/ComplianceCompletionTab";
import { ComplianceGapsTab } from "./tabs/ComplianceGapsTab";
import { ComplianceSuspensionsTab } from "./tabs/ComplianceSuspensionsTab";
import { ComplianceRetentionTab } from "./tabs/ComplianceRetentionTab";

const TABS: TabItem[] = [
  { id: "summary", label: "Summary" },
  { id: "completion", get label() { return tr("Matrix Completion"); } },
  { id: "gaps", label: "Gap List" },
  { id: "suspensions", get label() { return tr("Work Suspensions"); } },
  { id: "retention", get label() { return tr("Record Retention"); } },
];

/** The choice "All departments" of the Summary (the server knows it by this id). */
const ALL_DEPARTMENTS = "00000000-0000-0000-0000-000000000002";

/** Who is trained on what the effective matrix requires, for one department. The department chosen is shared by the tabs; the print button of the header prints the tab that is open. */
export function TrainingComplianceView() {
  const own = useOwnDepartment();
  if (!own.loaded) return <SectionLoading text="Loading…" />;
  return <TrainingCompliance ownDepartmentId={own.id} />;
}

function TrainingCompliance({ ownDepartmentId }: { ownDepartmentId: string }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab");
  const [tab, setTab] = useState(TABS.some((t) => t.id === initialTab) ? String(initialTab) : "summary");
  useTabFromAddress<string>(TABS.map((t) => t.id), setTab);
  const [departments, setDepartments] = useState<{ label: string; value: string }[]>([]);
  const [chosen, setDepartmentId] = useViewState("TrainingCompliance.department", ownDepartmentId);
  const { hasPermission } = usePermissions();
  const mayChooseAll = hasPermission("training.scope.all") || hasPermission("training.scope.view_all");
  // Only the Summary counts every department together; the other tabs work on one department.
  const departmentId = chosen === ALL_DEPARTMENTS ? ownDepartmentId : chosen;
  const options = departmentOptions(departments, ownDepartmentId);
  const summaryOptions = mayChooseAll ? [{ raw: true, label: tr("All departments"), value: ALL_DEPARTMENTS }, ...options] : options;
  // the print routine of the tab that is open (Summary, Matrix Completion, Gap List); the other tabs print nothing
  const [printer, setPrinter] = useState<PrintAction | null>(null);

  useEffect(() => {
    dictionaryApi.getDepartments().then((l) => setDepartments(l.map((d) => ({ raw: true, label: d.name, value: d.id })))).catch(() => setDepartments([]));
  }, []);

  const changeTab = (id: string) => {
    if (id === tab) return;
    // Each tab has its own server query; never carry one tab's query into another.
    setSearchParams(id === "summary" ? {} : { tab: id }, { replace: true });
    setTab(id);
  };
  const departmentFilter: ReportSelectFilter = {
    id: "department",
    label: "Department",
    value: departmentId,
    options,
    onChange: setDepartmentId,
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <PageHeader
        title={TRAINING_PAGES.compliance.title}
        breadcrumbItems={trainingBreadcrumbs(navigate, "compliance")}
        actions={printer ? (
          <Button size="sm" variant="default" disabled={printer.disabled} onClick={printer.run}>
            <IconPrinter className="mr-2 h-4 w-4" />
            {tr("Print for inspection")}
          </Button>
        ) : undefined}
      />
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <TabNav tabs={TABS} activeTab={tab} onChange={changeTab} variant="underline" ariaLabel={__ariaTr("Training compliance")} tabIdPrefix="compliance-tab" panelIdPrefix="compliance-panel" />
        <div className="p-4 md:p-5">
          <div id={`compliance-panel-${tab}`} role="tabpanel" aria-labelledby={`compliance-tab-${tab}`} className="min-w-0">
            {tab === "summary" && <ComplianceSummaryTab departmentId={mayChooseAll ? chosen : departmentId} everyDepartment={mayChooseAll && chosen === ALL_DEPARTMENTS} departmentFilter={{ ...departmentFilter, value: mayChooseAll ? chosen : departmentId, options: summaryOptions }} registerPrint={setPrinter} />}
            {tab === "completion" && <ComplianceCompletionTab departmentId={departmentId} departmentFilter={departmentFilter} registerPrint={setPrinter} />}
            {tab === "gaps" && <ComplianceGapsTab departmentId={departmentId} departmentFilter={departmentFilter} registerPrint={setPrinter} />}
            {tab === "suspensions" && <ComplianceSuspensionsTab departmentId={departmentId} departmentFilter={departmentFilter} />}
            {tab === "retention" && <ComplianceRetentionTab departmentId={departmentId} departmentFilter={departmentFilter} />}
          </div>
        </div>
      </div>
    </div>
  );
}
