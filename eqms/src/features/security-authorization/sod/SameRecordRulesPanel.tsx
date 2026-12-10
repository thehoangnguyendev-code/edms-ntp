import React from "react";
import { Search } from "lucide-react";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { ClearFiltersButton } from "@/components/ui/filter/ClearFiltersButton";
import { useViewState } from "@/hooks/useViewState";
import { tr } from "@/i18n";
import type { SeparationRule } from "@/features/security-authorization/api/workflowActionPolicy";
import { SeparationRulesPanel, separationRuleSentence } from "./SeparationRulesPanel";
import { DocumentWorkflowRulesPanel } from "./DocumentWorkflowRulesPanel";

export const DOCUMENT_MODULE = "documents";

type DocumentRules = React.ComponentProps<typeof DocumentWorkflowRulesPanel>;

// Every "not the same person on the same record" rule of the system on one screen: the document revision rules (checked when people are assigned)
// and the separation rules of the other modules (checked when the action is done), narrowed by module, state and text.
export const SameRecordRulesPanel: React.FC<
  Omit<React.ComponentProps<typeof SeparationRulesPanel>, "emptyText"> & {
    module: string;
    onModuleChange: (module: string) => void;
    documentRules: DocumentRules;
  }
> = ({ module, onModuleChange, documentRules, rules, ...separation }) => {
  const [search, setSearch] = useViewState("SameRecordRules.search", "");
  const [state, setState] = useViewState("SameRecordRules.state", "ALL");
  const needle = search.trim().toLowerCase();
  const matches = (...texts: string[]) => !needle || texts.join(" ").toLowerCase().includes(needle);

  const modules = new Map<string, string>(rules.map((r) => [r.moduleKey, r.moduleLabel]));
  const moduleOptions: SelectOption[] = [
    { label: tr("All"), value: "ALL" },
    { label: tr("Document Control"), value: DOCUMENT_MODULE },
    ...[...modules].filter(([key]) => key !== DOCUMENT_MODULE).map(([value, label]) => ({ label: tr(label), value })).sort((a, b) => a.label.localeCompare(b.label)),
  ];
  const stateOptions: SelectOption[] = [
    { label: tr("All"), value: "ALL" },
    { label: tr("Rule on"), value: "ON" },
    { label: tr("Rule off"), value: "OFF" },
    { label: tr("Locked"), value: "LOCKED" },
  ];

  // the state filter reads the SAVED rule, so a box that is being ticked does not jump out of the list
  const shown = rules.filter(
    (r) =>
      (module === "ALL" || r.moduleKey === module) &&
      (state === "ALL" || (state === "LOCKED" ? r.locked : r.enabled === (state === "ON"))) &&
      matches(separationRuleSentence(r), tr(r.workflowLabel), tr(r.moduleLabel), r.description ? tr(r.description) : ""),
  );
  const shownDocumentRules =
    (module === "ALL" || module === DOCUMENT_MODULE) && state !== "LOCKED"
      ? documentRules.sodRuleDefinitions.filter(
          (r) =>
            (state === "ALL" || documentRules.isEditing || !!documentRules.sodRules[r.code] === (state === "ON")) &&
            matches(tr(r.label), r.description ? tr(r.description) : "", tr("Document Control")),
        )
      : [];
  const nothing = !separation.isLoading && !documentRules.isLoading && !separation.failed && shown.length === 0 && shownDocumentRules.length === 0;

  return (
    <div className="space-y-4 md:space-y-5">
      <p className="text-xs text-slate-500">
        {tr("Each rule stops the same person from doing two jobs on the same record, for example writing something and then approving it. A ticked rule applies to everyone, including administrators.")}
      </p>
      <div className="grid grid-cols-1 gap-4 items-end md:grid-cols-2 lg:grid-cols-3">
        <div className="w-full">
          <label className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block">{tr("Search")}</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              aria-label={tr("Search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Search rules…")}
              className="w-full pl-9 pr-3 h-9 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400"
            />
          </div>
        </div>
        <Select label={tr("Module")} value={module} onChange={(v) => onModuleChange(String(v))} options={moduleOptions} />
        <Select label={tr("Status")} value={state} onChange={(v) => setState(String(v))} options={stateOptions} />
        <div className="filter-actions flex items-end gap-2">
          <ClearFiltersButton
            onClearSearch={() => setSearch("")}
            onClear={() => { setSearch(""); setState("ALL"); onModuleChange("ALL"); }}
            disabled={!search && state === "ALL" && module === "ALL"}
          />
        </div>
      </div>

      {shownDocumentRules.length > 0 && <DocumentWorkflowRulesPanel {...documentRules} sodRuleDefinitions={shownDocumentRules} />}
      {(shown.length > 0 || separation.isLoading || separation.failed) && (
        <SeparationRulesPanel {...separation} rules={shown} emptyText={tr("No rule matches these filters.")} />
      )}
      {nothing && <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:text-sm text-slate-600">{tr("No rule matches these filters.")}</div>}
    </div>
  );
};
