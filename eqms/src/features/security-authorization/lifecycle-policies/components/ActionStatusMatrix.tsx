import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ConfiguredDesktopFilters } from '@/components/ui/filter/ConfiguredDesktopFilters';

import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, FlaskConical, GitBranch, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Select } from "@/components/ui/select/Select";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { usePermissions } from "@/hooks/usePermissions";
import { useDebounce } from "@/hooks/useDebounce";
import { workflowActionPolicyApi } from "@/features/security-authorization/api/workflowActionPolicy";
import { ROUTES } from "@/config/routes";
import { PermissionReach } from "@/features/security-authorization/lifecycle-policies/components/PermissionReach";
import type { WorkflowActionPolicy } from "@/features/security-authorization/lifecycle-policies/lifecyclePolicies.types";

import { TableMarkup } from "@/components/ui/table/tablePrimitives";
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { moduleDisplayName } from "@/utils/moduleDisplay";
import { tr, trFormat } from "@/i18n";
/**
 * Canonical lifecycle order per object type. Keys must match the raw
 * workflow_action_policies.object_type values (REVISION, CONTROLLED_COPY, …)
 * for the three Document Control workflows: Document Master, Revision and
 * Controlled Copy. Every canonical status renders as a column even with no
 * policy — an empty column is real information ("no action can start here").
 * Every canonical status renders as a column even with no policy — an empty
 * column is real information ("no action can start from this state").
 */
const STATUS_ORDER: Record<string, string[]> = {
  DOCUMENT: ["DRAFT", "ACTIVE", "OBSOLETED", "CLOSED_CANCELLED"],
  REVISION: [
    "DRAFT", "PENDING_REVIEW", "PENDING_APPROVAL", "PENDING_TRAINING",
    "READY_FOR_PUBLISHING", "EFFECTIVE", "OBSOLETED", "CLOSED_CANCELLED",
  ],
  CONTROLLED_COPY: ["READY_FOR_DISTRIBUTION", "DISTRIBUTED", "OBSOLETED", "CLOSED_CANCELLED"],
  // Report template review: the only state from which an action starts is Pending Approval
  REPORT_TEMPLATE: ["DRAFT", "PENDING_APPROVAL", "EFFECTIVE", "OBSOLETE", "DISCARDED"],
  TRAINING_REQUIREMENT: ["DRAFT", "PENDING_REVIEW", "EFFECTIVE"],
  TRAINING_MATRIX_VERSION: ["DRAFT", "PENDING_REVIEW", "EFFECTIVE", "OBSOLETED"],
  TRAINING_ACTIVITY: ["PLANNED", "NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION", "COMPLETED", "CANCELLED"],
  TRAINING_ASSESSMENT: ["DRAFT", "PENDING_APPROVAL", "EFFECTIVE"],
  TRAINING_JOB_ASSIGNMENT: ["DRAFT", "PENDING_RECEIVER"],
  TRAINING_PERSONNEL_REVIEW: ["OPEN"],
  UNCONTROLLED_COPY: ["READY_FOR_DISTRIBUTION", "DISTRIBUTED", "CLOSED_CANCELLED"],
};

/**
 * The matrix lists only the objects whose lifecycle is a status stepper on their own screen: the server defines that stepper
 * (WorkflowProgressService for documents and copies, ReportRevisionWorkflow, TrainingWorkflows), and a status of the object is
 * the "from" status of a policy. Objects that only have a flag or a job status (a participant, a report run, a review campaign...)
 * have no stepper and are not shown here; their policies are still edited on the Transition Policies tab.
 * Keys are the workflow_action_policies.object_type values (the controlled copy batch is shown with the controlled copy).
 */
const STEPPER_OBJECT_TYPES: ReadonlySet<string> = new Set([
  "DOCUMENT", "REVISION", "CONTROLLED_COPY", "UNCONTROLLED_COPY",
  "REPORT_TEMPLATE",
  "TRAINING_REQUIREMENT", "TRAINING_MATRIX_VERSION", "TRAINING_ACTIVITY", "TRAINING_ASSESSMENT", "TRAINING_JOB_ASSIGNMENT", "TRAINING_PERSONNEL_REVIEW",
]);

const OBJECT_TYPE_LABELS: Record<string, string> = {
  DOCUMENT: "Document (Master)",
  REVISION: "Document Revision",
  CONTROLLED_COPY: "Controlled Copy",
  REPORT_TEMPLATE: "Report Template (review)",
  TRAINING_REQUIREMENT: "Training Requirement",
  TRAINING_MATRIX_VERSION: "Training Matrix Version",
  TRAINING_ACTIVITY: "Training Activity",
  TRAINING_ASSESSMENT: "Training Test",
  TRAINING_JOB_ASSIGNMENT: "Training Job Assignment",
  TRAINING_PERSONNEL_REVIEW: "Training Personnel Review",
  UNCONTROLLED_COPY: "Uncontrolled Copy",
};

/** The module of a policy as a person knows it (the name of its menu). The policies spell one module in several ways ("DOCUMENT_CONTROL", "documents"). */
const moduleOf = (policy: { moduleKey?: string | null }) => moduleDisplayName(policy.moduleKey);

const prettify = (code: string) =>
  code.toLowerCase().split("_").map((w, i) => (w === "for" && i > 0 ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

/** State-policy rows are retained only while older configuration records exist.
 * New Document Master actions are ordinary workflow action policies. */
type MatrixPolicy = WorkflowActionPolicy;

/** Who a state-capability row lets in, as a person says it ("ANY" needs only the permission, so it has no label of its own). */

const SIMULATOR_PATH = "/security/authorization-diagnostics?tab=simulator";

/** The relations a person must hold on the record, as named on the policy (the "must not hold" ones are listed apart). */
const requiredRelations = (policy: MatrixPolicy) => (policy.relations ?? []).filter((relation) => !relation.forbidden);
const forbiddenRelations = (policy: MatrixPolicy) => (policy.relations ?? []).filter((relation) => relation.forbidden);

/** What a cell says about the person beyond the permission: the relations, else the legacy actors, else "Permission only". */
const isPermissionRelation = (relation: { resolverCode: string }) => relation.resolverCode === "PERMISSION_RESOLVER";
/** A relation that only asks for a second permission is named by the last two parts of the code in a cell ("workspace.operate"); a person relation by its name. */
const compactRelationLabel = (relation: { resolverCode: string; relationDisplayName: string }) =>
  isPermissionRelation(relation) ? relation.relationDisplayName.replace(/^Holds permission /i, "").split(".").slice(-2).join(".") : relation.relationDisplayName;

const cellLabels = (policy: MatrixPolicy): string[] => {
  const relations = requiredRelations(policy).map(compactRelationLabel);
  if (relations.length > 0) return relations;
  const actors = policy.actors
    .filter((actor) => actor.actorType !== "PERMISSION")
    .map((actor) => actor.actorTypeLabel ?? prettify(String(actor.actorType)));
  return actors.length > 0 ? [...new Set(actors)] : [tr("Permission only")];
};

/** The rule in one sentence, from the policy's own data. `permissionNameOf` names a second permission the rule asks for. */
export const describeRule = (policy: MatrixPolicy, action: string, status: string, permissionNameOf?: (code: string) => string | undefined): string => {
  const required = requiredRelations(policy);
  const all = policy.relationMatchRule === "ALL";
  const permissionCodes = required.filter(isPermissionRelation).map((relation) => relation.relationDisplayName.replace(/^Holds permission /i, ""));
  // The rule always asks for its own permission. Naming it again says nothing; as one of several alternatives it also lets everybody through.
  const repeated = Boolean(policy.requiredPermissionCode) && permissionCodes.includes(policy.requiredPermissionCode);
  const openToHolders = repeated && !all;
  const people = openToHolders ? [] : required.filter((relation) => !isPermissionRelation(relation)).map((relation) => tr(relation.relationDisplayName));
  const permissions = openToHolders ? [] : permissionCodes.filter((code) => code !== policy.requiredPermissionCode).map((code) => tr(permissionNameOf?.(code) ?? code));
  // "one of these is enough" or "all of them": the same word joins the people, the permissions and the two groups
  const joiner = all ? ` ${tr("and")} ` : ` ${tr("or")} `;
  const held = permissions.join(joiner);
  const who = [
    people.length > 0 ? trFormat("is {who}", { who: people.join(joiner) }) : "",
    permissions.length === 0 ? "" : all ? trFormat("also holds {permissions}", { permissions: held }) : trFormat("holds {permissions}", { permissions: held }),
  ].filter(Boolean).join(joiner);
  const permission = policy.requiredPermissionName ?? policy.requiredPermissionCode;
  const words = { action: tr(prettify(action)).toLowerCase(), status: status === "ANY" ? tr("Any status").toLowerCase() : tr(prettify(status)).toLowerCase() };
  const sentence = permission
    ? trFormat("A person who holds {permission}{who} can {action} while the record is {status}.", {
      permission: tr(permission), who: who ? ` ${tr("and")} ${who}` : "", ...words,
    })
    : trFormat("A person who {who} can {action} while the record is {status}.", { who, ...words });
  const forbidden = forbiddenRelations(policy).map((relation) => tr(relation.relationDisplayName));
  return forbidden.length > 0 ? `${sentence} ${trFormat("Not allowed for: {who}.", { who: forbidden.join(", ") })}` : sentence;
};

/**
 * Action × From-Status matrix. One object type at a time (each lifecycle has its own
 * status set — mixing them would produce a meaningless sparse grid). Each cell shows
 * the winning policy (highest priority, active); clicking opens its details with a
 * jump to the right editor (workflow policy or state policy, depending on source).
 */
export const ActionStatusMatrix: React.FC<{ view?: "table" | "sentences" }> = ({ view = "table" }) => {
  const navigate = useNavigate();
  const { hasPermissionAlias } = usePermissions();
  const [policies, setPolicies] = useState<MatrixPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [workflowLoadError, setWorkflowLoadError] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const [permissionNames, setPermissionNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [moduleName, setModuleName] = useState<string>(moduleDisplayName("DOCUMENT_CONTROL"));
  const [objectType, setObjectType] = useState<string>("REVISION");
  const [actionSearch, setActionSearch] = useState("");
  const debouncedActionSearch = useDebounce(actionSearch, SEARCH_DEBOUNCE_MS);
  const [detail, setDetail] = useState<{ policies: MatrixPolicy[]; action: string; status: string } | null>(null);

  const canManage = hasPermissionAlias("security.workflow_authorization.manage");

  useEffect(() => {
    setLoading(true);
    setWorkflowLoadError(false);
    workflowActionPolicyApi.listPolicies()
      .then((workflowPolicies) => {
        const workflowRows: MatrixPolicy[] = workflowPolicies.map((p) => p.objectType === "CONTROLLED_COPY_BATCH"
          ? { ...p, objectType: "CONTROLLED_COPY", workflowKey: "CONTROLLED_COPY" }
          : p);
        setPolicies(workflowRows.filter((policy) => STEPPER_OBJECT_TYPES.has(policy.objectType)));
      })
      .catch(() => setWorkflowLoadError(true))
      .finally(() => setLoading(false));
  }, [loadVersion]);

  // The sentences name the second permission of a rule; without the names the code is shown
  useEffect(() => {
    if (view !== "sentences") return;
    workflowActionPolicyApi.getOptions()
      .then((options) => setPermissionNames(new Map(options.permissions.map((permission) => [permission.code, permission.name]))))
      .catch(() => setPermissionNames(new Map()));
  }, [view, loadVersion]);

  const moduleOptions = useMemo(() => {
    const names = [...new Set(policies.map(moduleOf))];
    // Document Control first (the original lifecycle), then the others in the order their policies come
    names.sort((a, b) => Number(b === moduleDisplayName("DOCUMENT_CONTROL")) - Number(a === moduleDisplayName("DOCUMENT_CONTROL")));
    return names.map((name) => ({ label: name, value: name }));
  }, [policies]);

  // Object types are those of the chosen module only: each module has its own objects and statuses.
  const objectTypeOptionsOf = useCallback((module: string) => {
    const types = [...new Set(policies.filter((p) => moduleOf(p) === module).map((p) => p.objectType))];
    const canonical = Object.keys(STATUS_ORDER);
    types.sort((a, b) => {
      const ia = canonical.indexOf(a); const ib = canonical.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return types.map((t) => ({ label: OBJECT_TYPE_LABELS[t] ?? prettify(t), value: t }));
  }, [policies]);
  const objectTypeOptions = useMemo(() => objectTypeOptionsOf(moduleName), [objectTypeOptionsOf, moduleName]);

  // A module that has no policy (after a reload) or an object type that belongs to another module is replaced by the first one that exists.
  useEffect(() => {
    if (moduleOptions.length > 0 && !moduleOptions.some((option) => option.value === moduleName)) setModuleName(moduleOptions[0].value);
  }, [moduleOptions, moduleName]);
  useEffect(() => {
    if (objectTypeOptions.length > 0 && !objectTypeOptions.some((option) => option.value === objectType)) setObjectType(objectTypeOptions[0].value);
  }, [objectTypeOptions, objectType]);

  const scoped = useMemo(
    () => policies.filter((p) => moduleOf(p) === moduleName && p.objectType === objectType
      // REQUEST_COPY starts from an Effective Revision; it is an entry condition,
      // not a Controlled Copy lifecycle status and is shown separately below.
      && !(objectType === "CONTROLLED_COPY" && p.actionCode === "REQUEST_COPY")),
    [policies, moduleName, objectType],
  );

  const statuses = useMemo(() => {
    // Canonical lifecycle first (always shown, even when empty), then any extra
    // statuses that appear in data but aren't in the canonical list.
    const order = STATUS_ORDER[objectType] ?? [];
    const present = [...new Set(scoped.map((p) => p.fromStatus))];
    const extras = present.filter((s) => !order.includes(s)).sort();
    return [...order, ...extras];
  }, [scoped, objectType]);

  const actions = useMemo(() => {
    const all = [...new Set(scoped.map((p) => p.actionCode))].sort();
    const q = debouncedActionSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((a) => a.toLowerCase().includes(q) || prettify(a).toLowerCase().includes(q));
  }, [scoped, debouncedActionSearch]);

  /** All configured policies for a cell. Runtime selects a document-type override
   * only when the evaluated document matches its document type. */
  const cellPolicies = (action: string, status: string) =>
    scoped
      .filter((p) => p.actionCode === action && p.fromStatus === status)
      .sort((a, b) =>
        Number(b.active) - Number(a.active)
        || Number(a.documentTypeId !== null) - Number(b.documentTypeId !== null)
        || b.priority - a.priority,
      );

  if (loading) return <SectionLoading />;

  return (
    <div className="compact-filter-stack space-y-4">
      <WarningBanner
        variant="info"
        description={
          <>
          {view === "sentences" ? tr("Every active rule as one sentence, under the status it applies to. Only objects that show a status stepper on their screen are listed. Choose the module first, then the object type.") : tr("Who can do what, and when. Each box is a rule: its label says who, besides holding the permission, may start the action from that status (for example the named Reviewer). A blank cell means the action cannot start from that status. Click a box to see the permission, the relations and the exceptions, and to open the policy or test it in the Simulator. Only objects that show a status stepper on their screen are listed. Choose the module first, then the object type: each object type has its own statuses, so they are shown one at a time.")}
          </>
        }
      />

      {objectType === "CONTROLLED_COPY" && (
        <WarningBanner
          variant="success"
          description={
            <>
            <strong>{tr("Create controlled copy request:")}</strong> {tr("access is determined by the configured action policy. The source Document Master must be Active and its Revision must be Effective. This is an entry condition, not a Controlled Copy status.")}
            </>
          }
        />
      )}

      {/* Filter bar — same layout language as DocumentFilters (labeled search + selects, items-end grid) */}
      {workflowLoadError && (
        <WarningBanner
          variant="warning"
          description={tr("Workflow transition policy data could not be loaded. The matrix is incomplete.")}
        >
          <Button size="sm" variant="outline" onClick={() => setLoadVersion((version) => version + 1)}>
            {tr("Retry")}
          </Button>
        </WarningBanner>
      )}

      <ConfiguredDesktopFilters preserveMobile
        search={<input aria-label={tr("Search actions")} value={actionSearch} onChange={event => setActionSearch(event.target.value)} placeholder={tr("Search actions...")} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />}
        filters={[
          { id: 'module', label: tr('Module'), value: moduleName, options: moduleOptions, resetOnChange: { objectType: '' }, onChange: setModuleName },
          { id: 'objectType', label: tr('Object Type'), value: objectType, options: objectTypeOptions, dependsOn: ['module'], getOptions: (draft) => objectTypeOptionsOf(draft.module ?? moduleName), onChange: setObjectType },
        ]}>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
        <div className="w-full">
          <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">{tr("Search")}</label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-slate-400" />
            </div>
            <input
              type="text"
              placeholder={tr("Search actions...")}
              value={actionSearch}
              onChange={(e) => setActionSearch(e.target.value)}
              className="block w-full pl-10 pr-9 h-9 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition-colors placeholder:text-slate-400"
            />
            {actionSearch && (
              <button
                type="button"
                onClick={() => setActionSearch("")}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <div className="w-full">
          <Select
            label={tr("Module")}
            value={moduleName}
            onChange={(v) => { const next = String(v); setModuleName(next); setObjectType(objectTypeOptionsOf(next)[0]?.value ?? ""); }}
            options={moduleOptions}
          />
        </div>
        <div className="w-full">
          <Select
            label={tr("Object Type")}
            value={objectType}
            onChange={(v) => setObjectType(String(v))}
            options={objectTypeOptions}
          />
        </div>
      </div>

      </ConfiguredDesktopFilters>
      {view === "sentences" && actions.length === 0 && <TableEmptyState title={tr("No actions found")} description={tr("No actions match your search.")} />}
      {view === "sentences" && statuses.map((status) => {
        const rules = actions.flatMap((action) => cellPolicies(action, status).filter((policy) => policy.active).map((policy) => ({ action, policy })));
        if (rules.length === 0) return null;
        const heading = status === "ANY" ? tr("Any status") : tr(prettify(status));
        return (
          <section key={status} aria-label={heading} className="overflow-hidden rounded-xl border border-slate-200">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-900">{heading}</h3>
            <ul className="divide-y divide-slate-100">
              {rules.map(({ action, policy }) => (
                <li key={policy.id} className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{tr(prettify(action))}</span>
                    {policy.documentTypeId && <Badge color="amber" size="xs">{`${tr("Document Type")}: ${policy.documentTypeName ?? "—"}`}</Badge>}
                  </div>
                  <p className="leading-6 text-slate-600">{describeRule(policy, action, status, (code) => permissionNames.get(code))}</p>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {view === "table" && <div className="overflow-x-auto rounded-xl border border-slate-200">
        <TableMarkup.Root className="w-full text-xs sm:text-sm">
          <TableMarkup.Head className="bg-slate-50">
            <TableMarkup.Row>
              <TableMarkup.HeaderCell className="text-left px-4 py-3 text-2xs md:text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap border-r border-slate-200">
                {tr("Action")}
              </TableMarkup.HeaderCell>
              {statuses.map((s, i) => (
                <TableMarkup.HeaderCell key={s} className={`text-center px-3 py-3 text-2xs md:text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap ${i > 0 ? "border-l border-slate-100" : ""}`}>
                  {s === "ANY" ? tr("Any status") : tr(prettify(s))}
                </TableMarkup.HeaderCell>
              ))}
            </TableMarkup.Row>
          </TableMarkup.Head>
          <TableMarkup.Body className="divide-y divide-slate-100">
            {actions.length === 0 && (
              <TableMarkup.Row>
                <TableMarkup.Cell colSpan={statuses.length + 1} className="p-0">
                  <TableEmptyState title={tr("No actions found")} description={tr("No actions match your search.")} />
                </TableMarkup.Cell>
              </TableMarkup.Row>
            )}
            {actions.map((action) => (
              <TableMarkup.Row key={action}>
                <TableMarkup.Cell className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap border-r border-slate-200">{tr(prettify(action))}</TableMarkup.Cell>
                {statuses.map((status, i) => {
                  const colBorder = i > 0 ? "border-l border-slate-100" : "";
                  const cell = cellPolicies(action, status);
                  const top = cell[0];
                  if (!top) return <TableMarkup.Cell key={status} className={`px-3 py-3 ${colBorder}`} />;
                  const hasOverride = cell.some((p) => p.documentTypeId);
                  const hasActivePolicy = cell.some((p) => p.active);
                  const labels = [...new Set(cell.filter((p) => p.active && !p.documentTypeId).flatMap(cellLabels))];
                  if (labels.length === 0) labels.push(...cellLabels(top));
                  const shown = labels.slice(0, 2);
                  const selected = detail?.action === action && detail?.status === status;
                  return (
                    <TableMarkup.Cell key={status} className={`p-1.5 ${colBorder}`}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDetail({ policies: cell, action, status })}
                        title={`${top.requiredPermissionCode} — ${cell.length} policy(ies)`}
                        className={cn(
                          "flex min-h-11 w-full flex-col items-start gap-1 rounded-lg border px-2 py-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                          selected ? "border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/30" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                          !hasActivePolicy && "opacity-60",
                        )}
                      >
                        {shown.map((label) => (
                          <Badge key={label} color={requiredRelations(top).length > 0 || top.actors.some((a) => a.actorType !== "PERMISSION") ? "blue" : "slate"} size="xs" className="max-w-full truncate">{label}</Badge>
                        ))}
                        {labels.length > shown.length && <span className="text-2xs text-slate-500">+{labels.length - shown.length}</span>}
                        {hasOverride && <Badge color="amber" size="xs">{tr("+doc-type")}</Badge>}
                      </button>
                    </TableMarkup.Cell>
                  );
                })}
              </TableMarkup.Row>
            ))}
          </TableMarkup.Body>
        </TableMarkup.Root>
      </div>}

      <Drawer
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${tr(prettify(detail.action))} · ${tr(prettify(detail.status))}` : ""}
        subtitle={OBJECT_TYPE_LABELS[objectType] ? tr(OBJECT_TYPE_LABELS[objectType]) : prettify(objectType)}
      >
        {detail && (
          <div className="space-y-5 text-sm">
            <p className="text-xs text-slate-500">
              {tr("This list shows configuration scope, not one universal effective policy. A document-type override applies only when its document type matches.")}
            </p>
            {detail.policies.map((policy) => {
              const required = requiredRelations(policy);
              const forbidden = forbiddenRelations(policy);
              return (
                <div key={policy.id} className="space-y-4 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={policy.documentTypeId ? "amber" : "blue"} size="sm">
                      {policy.documentTypeId ? `${tr("Document Type")}: ${policy.documentTypeName ?? "—"}` : tr("Global")}
                    </Badge>
                    <Badge color={flagColor(policy.active)} size="sm">{policy.active ? tr("Active") : tr("Inactive")}</Badge>
                    {policy.system && <Badge color="blue" size="sm">{tr("System")}</Badge>}
                    <Badge color="slate" size="sm">{tr("Priority")} {policy.priority}</Badge>
                  </div>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                    {describeRule(policy, detail.action, detail.status)}
                  </p>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-900">{tr("Needs")}</p>
                    <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
                      <span>{tr("Required permission")}</span>
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-2xs text-slate-700 break-all">{policy.requiredPermissionCode}</code>
                    </div>
                    <PermissionReach code={policy.requiredPermissionCode} />
                    <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
                      <span className="pt-0.5">{policy.relationMatchRule === "ALL" ? tr("And all of") : tr("And one of")}</span>
                      <span className="flex flex-wrap justify-end gap-1">
                        {cellLabels(policy).map((label) => (
                          <Badge key={label} color={required.length > 0 || policy.actors.some((a) => a.actorType !== "PERMISSION") ? "blue" : "slate"} size="xs">{label}</Badge>
                        ))}
                      </span>
                    </div>
                    {forbidden.length > 0 && (
                      <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
                        <span className="pt-0.5">{tr("But not")}</span>
                        <span className="flex flex-wrap justify-end gap-1">
                          {forbidden.map((relation) => <Badge key={relation.id} color="red" size="xs">{relation.relationDisplayName}</Badge>)}
                        </span>
                      </div>
                    )}
                  </div>
                  {policy.documentTypeId == null && detail.policies.some((p) => p.documentTypeId) && (
                    <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                      <GitBranch className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{tr("A document-type override replaces this rule for its type.")}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {canManage && (
                      <Button
                        size="sm"
                        variant="outline-emerald"
                        className="gap-1.5"
                        onClick={() =>
                          navigate(`${ROUTES.SECURITY.WORKFLOW_AUTHORIZATION}/${policy.id}/edit`)
                        }
                      >
                        <ArrowUpRight className="h-4 w-4" />
                        {tr("Open policy")}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate(SIMULATOR_PATH)}>
                      <FlaskConical className="h-4 w-4" />
                      {tr("Test in Simulator")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Drawer>
    </div>
  );
};
