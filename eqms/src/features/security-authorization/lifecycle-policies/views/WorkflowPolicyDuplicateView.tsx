import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useFormDirty } from "@/hooks/useFormDirty";
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Copy, FilePlus } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { FormSection } from "@/components/ui/form/FormSection";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { useToast } from "@/components/ui/toast/Toast";
import { usePermissions } from "@/hooks/usePermissions";
import { workflowActionPolicyApi } from "@/features/security-authorization/api/workflowActionPolicy";
import { ROUTES } from "@/config/routes";
import { navigateBack } from "@/lib/navigation/backNavigation";
import { lifecyclePoliciesSubPage } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { extractApiError } from "@/features/security-authorization/lifecycle-policies/workflowPolicyUtils";
import type { WorkflowActionPolicy } from "@/features/security-authorization/lifecycle-policies/lifecyclePolicies.types";
import { statusText } from "@/features/security-authorization/shared/humanizeCode";
import { tr, trFormat } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { DocumentStateMessage } from "@/components/ui/document-state/DocumentStateMessage";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const VIEW_PERM = "security.workflow_authorization.view";
const MANAGE_PERM = "security.workflow_authorization.manage";

const readOnlyField = (label: string, value: string) => (
  <div>
    <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{label}</label>
    <div className="h-9 flex items-center px-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 truncate">
      {value || "(none)"}
    </div>
  </div>
);

export const WorkflowPolicyDuplicateView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const denyAccess = useDenyAccess();
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias(MANAGE_PERM);
  const { requestSignature, signatureModal } = useSecurityESign();

  const [policy, setPolicy] = useState<WorkflowActionPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [changeReason, setChangeReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    workflowActionPolicyApi
      .getPolicy(id)
      .then((p) => {
        if (!cancelled) setPolicy(p);
      })
      .catch((error) => {
        if (!cancelled && !denyAccess(error)) showToast({ type: "error", message: tr("Failed to load source policy") });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, showToast]);

  // Back and the breadcrumb ask first when a reason was typed and not saved (also the sidebar and a reload); the move after a successful Save is not a leave.
  const { isDirty } = useFormDirty(changeReason, !loading);
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, "Duplicate Workflow Authorization Policy", "the previous page");
  const handleBack = () => navigateBack(go, location.state, ROUTES.SECURITY.WORKFLOW_AUTHORIZATION);
  const leaveAfterSave = () => navigateBack(navigate, location.state, ROUTES.SECURITY.WORKFLOW_AUTHORIZATION);

  const handleSave = async () => {
    if (!policy?.id) return;
    const sig = await requestSignature("Duplicate Workflow Authorization Policy", "Workflow Authorization Change");
    if (!sig) return;
    setSaving(true);
    try {
      await workflowActionPolicyApi.duplicatePolicy(policy.id, {
        changeReason: changeReason || undefined,
        signatureToken: sig.signatureToken,
      });
      showToast({ type: "success", title: tr("Policy duplicated"), message: tr("The copy is inactive. Check it, then activate it.") });
      leaveAfterSave();
    } catch (err) {
      const { message } = extractApiError(err);
      showToast({ type: "error", title: tr("Save Failed"), message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <FullPageLoading text="Loading source policy..." />;
  }

  if (!canManage) {
    return (
      <DocumentStateMessage variant="no-access" title={tr("Access Denied")} description={tr("You do not have permission to manage Workflow Authorization policies.")} />
    );
  }

  if (!policy) {
    return (
      <div className="space-y-4 md:space-y-6">
        <PageHeader
          title={tr("Duplicate Policy")}
          breadcrumbItems={lifecyclePoliciesSubPage(go, "Transition Policies", "Duplicate Policy")}
          actions={<Button variant="outline-emerald" size="sm" onClick={handleBack}>{tr("Back")}</Button>}
        />
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-12 flex flex-col items-center text-center gap-3">
          <Copy className="h-12 w-12 text-slate-300" />
          <p className="text-sm font-medium text-slate-700">{tr("Source policy not found")}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={handleBack}>{tr("Back to Workflow Authorization")}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {signatureModal}
      <PageHeader
        title={tr("Duplicate Policy")}
        breadcrumbItems={lifecyclePoliciesSubPage(go, "Transition Policies", "Duplicate Policy")}
        actions={
          <>
            <Button variant="outline-emerald" size="sm" onClick={handleBack} className="whitespace-nowrap">
              {tr("Cancel")}
            </Button>
            <Button size="sm" variant="outline-emerald" onClick={() => void handleSave()} disabled={saving} className="whitespace-nowrap">
              {saving ? "Saving…" : "Duplicate"}
            </Button>
          </>
        }
      />

      <WarningBanner variant="info">
        {tr("The duplicated policy will be created as")} <b>{tr("inactive")}</b> {tr("so it can be reviewed and configured before enabling. Use \"Edit Policy\" afterwards to adjust its permission, actors, or scope.")}
      </WarningBanner>

      <FormSection title={tr("Source Policy")} icon={<Copy className="h-4 w-4" />} description={tr("Read-only summary of the policy being duplicated.")} contentClassName="p-4 md:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {readOnlyField("Module", policy.moduleLabel ?? policy.moduleKey)}
          {readOnlyField("Workflow", policy.workflowLabel ?? policy.workflowKey)}
          {readOnlyField("Object Type", policy.objectType)}
          {readOnlyField("Action", statusText(policy.actionLabel, policy.actionCode))}
          {readOnlyField("From Status", statusText(policy.fromStatusLabel, policy.fromStatus))}
          {readOnlyField("Document Type", policy.documentTypeName ?? "Global")}
          {readOnlyField("Required Permission", policy.requiredPermissionCode)}
          {readOnlyField("Priority", String(policy.priority))}
        </div>
        <div className="mt-4">
          <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Actors")}</label>
          <div className="flex flex-wrap gap-1.5">
            {policy.actors.length === 0 ? (
              <span className="text-sm text-slate-400">{tr("(none)")}</span>
            ) : (
              policy.actors.map((a, i) => (
                <Badge key={i} color="slate" size="sm">
                  {a.actorTypeLabel ?? a.actorType}
                  {a.actorCode ? ` (${a.actorCode})` : ""}
                </Badge>
              ))
            )}
          </div>
        </div>
      </FormSection>

      <FormSection title={tr("New Policy")} icon={<FilePlus className="h-4 w-4" />} contentClassName="p-4 md:p-5">
        <div>
          <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Change Reason")}</label>
          <input
            type="text"
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            placeholder={tr("Optional reason for this duplication...")}
            className="h-9 w-full border border-slate-200 rounded-lg px-3 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
          />
        </div>
      </FormSection>
      {leaveModal}
    </div>
  );
};
