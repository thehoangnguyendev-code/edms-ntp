import React, { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Button } from "@/components/ui/button/Button";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { TableMarkup, TABLE_STYLES } from "@/components/ui/table/tablePrimitives";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useToast } from "@/components/ui/toast/Toast";
import { lifecyclePoliciesSubPage } from "@/components/ui/breadcrumb/breadcrumbs/settings";
import { usePermissions } from "@/hooks/usePermissions";
import { useViewState } from "@/hooks/useViewState";
import { useSecurityESign } from "@/hooks/useSecurityESign";
import { workflowActionPolicyApi } from "@/features/security-authorization/api/workflowActionPolicy";
import { formatDateTime } from "@/utils/format";
import { ROUTES } from "@/config/routes";
import { navigateBack } from "@/lib/navigation/backNavigation";
import { extractApiError } from "@/features/security-authorization/lifecycle-policies/workflowPolicyUtils";
import type { WorkflowActionPolicy } from "@/features/security-authorization/lifecycle-policies/lifecyclePolicies.types";
import { readableCode, statusText } from "@/features/security-authorization/shared/humanizeCode";
import { tr } from "@/i18n";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const MANAGE_PERM = "security.workflow_authorization.manage";
const LIST_ROUTE = `${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}?tab=transitions`;

const warningCodes = (policy: WorkflowActionPolicy): string[] =>
  ((policy.warnings ?? []) as unknown[]).map((w) => (typeof w === "string" ? w : String((w as { code?: string }).code ?? "")));

type TabType = "general" | "actors" | "relations";

/** A read-only field, drawn as on the General Information tab of Document Details. */
const Field: React.FC<{ label: string; value: React.ReactNode; hint?: string; wide?: boolean; multiline?: boolean }> = ({ label, value, hint, wide, multiline }) => {
  const text = value === null || value === undefined || value === "" ? "—" : String(value);
  return (
    <label className={`flex flex-col gap-1.5 ${wide ? "md:col-span-2" : ""}`}>
      <span className="text-xs sm:text-sm font-medium text-slate-700">{label}</span>
      {multiline ? (
        <textarea value={text} readOnly rows={3} className={`${CONTROL_STATE_CLASSES.readonlyField} h-auto resize-none py-2`} />
      ) : (
        <input type="text" value={text} readOnly className={CONTROL_STATE_CLASSES.readonlyField} />
      )}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  );
};

/** The server sends some actor types as bare codes (RECIPIENT): those are written as words, a name that is already words is kept. */
const actorWords = (text: string): string => (/^[A-Z][A-Z0-9_]*$/.test(text) ? readableCode(text) : text);

/** The table of a tab, drawn as the reviewer and approver tables of Document Details; the first column numbers the rows. */
const PolicyTable: React.FC<{ columns: string[]; rows: { key: string; cells: React.ReactNode[] }[]; emptyText: string }> = ({ columns, rows, emptyText }) => (
  <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
    <div className="overflow-x-auto">
      <TableMarkup.Root className="w-full">
        <TableMarkup.Head className="border-b border-slate-200 bg-slate-50">
          <TableMarkup.Row>
            <TableMarkup.HeaderCell className={TABLE_STYLES.headerCell16}>{tr("No.")}</TableMarkup.HeaderCell>
            {columns.map((column) => (
              <TableMarkup.HeaderCell key={column} className={TABLE_STYLES.headerCell12}>{column}</TableMarkup.HeaderCell>
            ))}
          </TableMarkup.Row>
        </TableMarkup.Head>
        <TableMarkup.Body className="divide-y divide-slate-200 bg-white">
          {rows.length === 0 ? (
            <TableMarkup.Row>
              <TableMarkup.Cell colSpan={columns.length + 1} className="px-4 py-6 text-center text-sm text-slate-500">
                {emptyText}
              </TableMarkup.Cell>
            </TableMarkup.Row>
          ) : (
            rows.map((row, index) => (
              <TableMarkup.Row key={row.key} className="transition-colors hover:bg-slate-50/80">
                <TableMarkup.Cell className={TABLE_STYLES.cell18}>{index + 1}</TableMarkup.Cell>
                {row.cells.map((cell, i) => (
                  <TableMarkup.Cell key={columns[i]} className={TABLE_STYLES.cell8}>{cell}</TableMarkup.Cell>
                ))}
              </TableMarkup.Row>
            ))
          )}
        </TableMarkup.Body>
      </TableMarkup.Root>
    </div>
  </div>
);

/**
 * Workflow Authorization > Transition Policies > Transition Policy Details: the read-only page of one policy. Editing is its own page (Edit Transition Policy); the functions that belong to a policy
 * (edit, override for one document type, duplicate, activate or deactivate, reset to the system default) are the buttons under the tabs. The layout follows Document Details: tabs, read-only
 * fields and tables, Back in the header.
 */
export const TransitionPolicyDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <TransitionPolicyDetails key={id} id={id} />;
};

const TransitionPolicyDetails = ({ id }: { id?: string }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const denyAccess = useDenyAccess();
  const { showToast } = useToast();
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias(MANAGE_PERM);
  const { requestSignature, signatureModal } = useSecurityESign();

  const [policy, setPolicy] = useState<WorkflowActionPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"activate" | "deactivate" | "reset" | null>(null);
  const [activeTab, setActiveTab] = useViewState<TabType>("TransitionPolicyDetailView.activeTab", "general");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setFailed(false);
    try {
      setPolicy(await workflowActionPolicyApi.getPolicy(id));
    } catch (error) {
      if (denyAccess(error)) return;
      setFailed(true);
      setPolicy(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const here = `${location.pathname}${location.search}`;
  const goBack = () => navigateBack(navigate, location.state, LIST_ROUTE);
  const base = ROUTES.SECURITY.WORKFLOW_AUTHORIZATION;
  const breadcrumbItems = lifecyclePoliciesSubPage(navigate, "Transition Policies", "Transition Policy Details");

  const decidesAlone = policy ? warningCodes(policy).includes("ENGINE_DECIDES_ALONE") : false;
  const otherWarnings = policy ? warningCodes(policy).filter((code) => code !== "ENGINE_DECIDES_ALONE") : [];

  const run = async (kind: "activate" | "deactivate" | "reset") => {
    if (!policy) return;
    const title = kind === "activate" ? "Activate Workflow Policy" : kind === "deactivate" ? "Deactivate Workflow Policy" : "Reset Policy to System Default";
    const sig = await requestSignature(title, "Workflow Authorization Change");
    if (!sig) return;
    setBusy(true);
    try {
      if (kind === "activate") await workflowActionPolicyApi.activatePolicy(policy.id, sig);
      else if (kind === "deactivate") await workflowActionPolicyApi.deactivatePolicy(policy.id, sig);
      else await workflowActionPolicyApi.resetToDefault(policy.id, sig);
      showToast({ type: "success", title: kind === "activate" ? tr("Policy activated") : kind === "deactivate" ? tr("Policy deactivated") : tr("Policy reset"), message: kind === "activate" ? tr("The policy now applies.") : kind === "deactivate" ? tr("The policy no longer applies.") : tr("The policy is back to the system default.") });
      await load();
    } catch (err) {
      showToast({ type: "error", title: tr("Action failed"), message: extractApiError(err).message });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  if (loading) return <FullPageLoading text="Loading workflow policy..." />;

  if (failed || !policy) {
    return (
      <div className="flex flex-col gap-4 md:gap-6">
        <PageHeader title={tr("Transition Policy Details")} breadcrumbItems={breadcrumbItems} actions={<Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={goBack}>{tr("Back")}</Button>} />
        <TableEmptyState title={tr("Policy not found")} description={tr("This policy does not exist any more, or you do not have permission to view it.")} />
      </div>
    );
  }

  const required = (policy.relations ?? []).filter((r) => !r.forbidden);
  const forbidden = (policy.relations ?? []).filter((r) => r.forbidden);
  const actionName = statusText(policy.actionLabel, policy.actionCode);

  const tabs = [
    { id: "general", label: tr("General Information") },
    { id: "actors", label: tr("Actors"), count: policy.actors.length },
    { id: "relations", label: tr("Relations"), count: required.length + forbidden.length },
  ];

  const footerButton = (label: string, onClick: () => void) => (
    <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={onClick}>
      {label}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {signatureModal}
      <PageHeader
        title={tr("Transition Policy Details")}
        breadcrumbItems={breadcrumbItems}
        actions={<Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={goBack}>{tr("Back")}</Button>}
      />

      {!policy.active && <WarningBanner variant="warning">{tr("This policy is inactive. It is not used until it is activated.")}</WarningBanner>}
      {decidesAlone && (
        <WarningBanner variant="info">{tr("This policy is the only decision about who may do this action. With it inactive, nobody can do the action from this state, whatever their permissions.")}</WarningBanner>
      )}
      {otherWarnings.length > 0 && <WarningBanner variant="warning">{otherWarnings.join(", ")}</WarningBanner>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <TabNav tabs={tabs} activeTab={activeTab} onChange={(tab) => setActiveTab(tab as TabType)} layoutId="transition-policy-tab" />
        <div className="p-4 md:p-5">
          {activeTab === "general" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
              <Field label={tr("Module")} value={policy.moduleLabel ?? policy.moduleKey} />
              <Field label={tr("Workflow")} value={policy.workflowLabel ?? policy.workflowKey} />
              <Field label={tr("Action")} value={actionName} hint={policy.actionCode} />
              <Field label={tr("From Status")} value={statusText(policy.fromStatusLabel, policy.fromStatus)} hint={policy.fromStatus} />
              <Field label={tr("Document Type")} value={policy.documentTypeName ?? tr("Global (all document types)")} />
              <Field label={tr("Priority")} value={policy.priority} />
              <Field label={tr("Required Permission")} value={policy.requiredPermissionName ?? policy.requiredPermissionCode} hint={policy.requiredPermissionName ? policy.requiredPermissionCode : undefined} />
              <Field label={tr("Status")} value={policy.active ? tr("Active") : tr("Inactive")} hint={policy.system ? tr("System") : tr("Custom")} />
              <Field label={tr("Created")} value={policy.createdAt ? formatDateTime(policy.createdAt) : ""} />
              <Field label={tr("Last Updated")} value={policy.updatedAt ? formatDateTime(policy.updatedAt) : ""} />
              <Field label={tr("Description")} value={policy.description || tr("(none)")} wide multiline />
            </div>
          )}

          {activeTab === "actors" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">{tr("Who may do this action, besides holding the permission")}</p>
              <PolicyTable
                columns={[tr("Actor Type"), tr("Actor")]}
                emptyText={tr("No actor is set for this policy.")}
                rows={policy.actors.map((a, i) => ({
                  key: a.id ?? `${a.actorType}-${a.actorCode ?? i}`,
                  cells: [actorWords(a.actorTypeLabel ?? a.actorType), actorWords(a.actorDisplayName ?? a.actorCode ?? "—")],
                }))}
              />
            </div>
          )}

          {activeTab === "relations" && (
            <div className="space-y-4 md:space-y-5">
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">{policy.relationMatchRule === "ALL" ? tr("Required (all of them)") : tr("Required (any one of them)")}</h3>
                <PolicyTable
                  columns={[tr("Relation")]}
                  emptyText={tr("No relation is required: the permission is enough.")}
                  rows={required.map((r) => ({ key: r.id, cells: [r.relationDisplayName || r.relationCode] }))}
                />
              </section>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">{tr("Must be a different person from")}</h3>
                <PolicyTable
                  columns={[tr("Relation")]}
                  emptyText={tr("No one: the same person may do more than one job on the record.")}
                  rows={forbidden.map((r) => ({ key: r.id, cells: [r.relationDisplayName || r.relationCode] }))}
                />
              </section>
            </div>
          )}
        </div>
      </div>

      {canManage && (
        <div className="flex flex-wrap items-center gap-2 md:gap-3">
          {footerButton(tr("Edit Policy"), () => navigate(`${base}/${policy.id}/edit`, { state: { from: here } }))}
          {footerButton(tr("Create Override"), () => navigate(`${base}/${policy.id}/edit?mode=override`, { state: { from: here } }))}
          {footerButton(tr("Duplicate"), () => navigate(`${base}/${policy.id}/duplicate`, { state: { from: here } }))}
          {!policy.active
            ? footerButton(tr("Activate"), () => setConfirm("activate"))
            : policy.deactivatable !== false && footerButton(tr("Deactivate"), () => setConfirm("deactivate"))}
          {policy.system && policy.resettable !== false && footerButton(tr("Reset Default"), () => setConfirm("reset"))}
        </div>
      )}

      <AlertModal
        isOpen={confirm === "activate"}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("activate")}
        type="info"
        title={tr("Activate Policy")}
        description={`Activate policy for "${actionName}"?`}
        confirmText="Activate"
        cancelText="Cancel"
        showCancel
        isLoading={busy}
      />
      <AlertModal
        isOpen={confirm === "deactivate"}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("deactivate")}
        type="warning"
        title={tr("Deactivate Policy")}
        description={`${decidesAlone ? "This policy is the only decision about who may do this action. With it inactive nobody can do the action from this state, whatever their permissions." : "Deactivating this policy may cause the action to be denied when no other active policy matches."}\n\nAre you sure you want to deactivate "${actionName}"?`}
        confirmText={tr("Deactivate")}
        cancelText="Cancel"
        showCancel
        isLoading={busy}
      />
      <AlertModal
        isOpen={confirm === "reset"}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run("reset")}
        type="warning"
        title={tr("Reset to System Default")}
        description={`This will restore the system default permission, actors, priority, active flag, description, and global document type scope for "${actionName}".`}
        confirmText="Reset"
        cancelText="Cancel"
        showCancel
        isLoading={busy}
      />
    </div>
  );
};
