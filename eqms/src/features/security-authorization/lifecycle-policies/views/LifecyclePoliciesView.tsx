import React, { useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { Button } from "@/components/ui/button/Button";
import { workflowAuthorization as workflowAuthorizationBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { ROUTES } from "@/config/routes";
import { Plus, RefreshCw, Shield } from "lucide-react";
import { usePermissions } from "@/hooks/usePermissions";
import { WorkflowTransitionsView, type WorkflowTransitionsViewHandle } from "./WorkflowTransitionsView";
import { WorkflowRolesView, type WorkflowRolesViewHandle } from "./WorkflowRolesView";
import { ActionStatusMatrix } from "@/features/security-authorization/lifecycle-policies/components/ActionStatusMatrix";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { tr, getCatalogLanguage } from "@/i18n";

type TabId = "matrix" | "words" | "transitions" | "roles";

const TAB_LABELS: Record<TabId, string> = {
  get matrix() { return tr("Action Matrix"); },
  get words() { return tr("In words"); },
  get transitions() { return tr("Transition Policies"); },
  get roles() { return tr("Role Labels"); },
};

const TABS: TabItem[] = [
  // "transitions" is not a tab of its own any more: it is the list view of the Action Matrix tab (?tab=transitions still opens it)
  { id: "matrix", get label() { return TAB_LABELS.matrix; } },
  { id: "roles", get label() { return TAB_LABELS.roles; } },
];

export const LifecyclePoliciesView: React.FC = () => {
  const navigate = useNavigate();
  const { hasPermissionAlias } = usePermissions();
  const transitionViewRef = useRef<WorkflowTransitionsViewHandle>(null);
  const rolesViewRef = useRef<WorkflowRolesViewHandle>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: TabId = useMemo(() => {
    const tab = searchParams.get("tab");
    return tab === "words" || tab === "transitions" || tab === "roles" ? tab : "matrix";
  }, [searchParams]);

  const handleTabChange = (tab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next);
  };

  const breadcrumbItems = useMemo(
    () => workflowAuthorizationBreadcrumb(navigate, TAB_LABELS[activeTab]),
    [navigate, activeTab, getCatalogLanguage()],
  );

  const canManage = hasPermissionAlias("security.workflow_authorization.manage");
  const pageActions = activeTab === "roles" ? (
    canManage ? (
      <Button size="sm" className="whitespace-nowrap gap-2" onClick={() => rolesViewRef.current?.openNew()}>
        <Plus className="h-4 w-4" />
        {tr("New Custom Role")}
      </Button>
    ) : undefined
  ) : activeTab === "transitions" ? (
    <>
      <Button variant="outline" size="sm" className="whitespace-nowrap gap-2" onClick={() => navigate(ROUTES.SECURITY.POLICY_RESOLVER)}>
        <Shield className="h-4 w-4" />
        {tr("Engine Diagnostics")}
      </Button>
      <Button variant="outline" size="sm" className="whitespace-nowrap gap-2" onClick={() => transitionViewRef.current?.refresh()}>
        <RefreshCw className="h-4 w-4" />
        {tr("Refresh")}
      </Button>
      {canManage && (
        <Button size="sm" className="whitespace-nowrap gap-2" onClick={() => navigate(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/new`)}>
          <Plus className="h-4 w-4" />
          {tr("New Policy")}
        </Button>
      )}
    </>
  ) : undefined;

  return (
    <div className="space-y-6 w-full flex-1 flex flex-col">
      <PageHeader
        title={tr("Workflow Authorization")}
        breadcrumbItems={breadcrumbItems}
        actions={pageActions}
      />
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex-1 flex flex-col">
        <TabNav tabs={TABS} activeTab={activeTab === "roles" ? activeTab : "matrix"} onChange={handleTabChange} variant="underline" />
        <div className="p-4 md:p-5 flex-1 flex flex-col">
          {activeTab !== "roles" && (
            <div className="mb-4 flex items-center gap-2" role="group" aria-label={tr("View")}>
              <Button size="sm" variant={activeTab === "matrix" ? "outline-emerald" : "outline"} aria-pressed={activeTab === "matrix"} onClick={() => handleTabChange("matrix")}>{tr("Action Matrix")}</Button>
              <Button size="sm" variant={activeTab === "words" ? "outline-emerald" : "outline"} aria-pressed={activeTab === "words"} onClick={() => handleTabChange("words")}>{tr("In words")}</Button>
              <Button size="sm" variant={activeTab === "transitions" ? "outline-emerald" : "outline"} aria-pressed={activeTab === "transitions"} onClick={() => handleTabChange("transitions")}>{tr("Policy list")}</Button>
            </div>
          )}
          {(activeTab === "transitions" || activeTab === "roles") && (
            <div className="mb-4">
              <WarningBanner
                variant="info"
                description={
                  activeTab === "roles"
                    ? tr("A role label names the job a person can be given on a record, such as Reviewer or Approver. It grants no permission by itself: an Access Profile lists the labels its holders have, and the policies in the other tabs use them, together with permissions, to decide who may act.")
                    : tr("Advanced: this is the full list of rules behind the Action Matrix, one row per rule. Open it to change a rule or add an exception. To just see who may do what, use the Action Matrix tab.")
                }
              />
            </div>
          )}
          {(activeTab === "matrix" || activeTab === "words") && <ActionStatusMatrix view={activeTab === "words" ? "sentences" : "table"} />}
          {activeTab === "transitions" && <WorkflowTransitionsView ref={transitionViewRef} embedded />}
          {activeTab === "roles" && <WorkflowRolesView ref={rolesViewRef} />}
        </div>
      </div>
    </div>
  );
};
