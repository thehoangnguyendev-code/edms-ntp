import { navigateBack } from "@/lib/navigation/backNavigation";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, FileSignature, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { FormSection } from "@/components/ui/form/FormSection";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { MultiSelect } from "@/components/ui/select/MultiSelect";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { useToast } from "@/components/ui/toast";
import { documentNameFormatApi } from "@/features/settings/api/documentNameFormats";
import { usePermissions } from "@/hooks/usePermissions";
import { ROUTES } from "@/config/routes";
import { extractApiMessage } from "@/utils/dictionaries";
import { documentNameFormatCreate, documentNameFormatEdit } from "@/components/ui/breadcrumb/breadcrumbs.config";
import type { DocumentComponentItem, DocumentNameFormatItem } from "@/features/settings/document-administration/document-name-formats/documentNameFormat.types";
import { IconInfoCircle } from "@tabler/icons-react";
import { cn } from "@/components/ui/utils";
import { tr, trFormat } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const labelClass = "text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block";
const inputClass =
  "w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400";
const textareaClass =
  "w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors placeholder:text-slate-400 resize-none";

type BuilderComponent = { componentId: string; name: string; value: string };

/** Full in-progress editor state, carried via router `state` across the round-trip to the
 *  dedicated "New Document Component" page and back, so navigating there and back never loses
 *  unsaved work on the Format being edited. */
interface FormatDraft {
  name: string;
  separator: string;
  description: string;
  descriptionTouched: boolean;
  isActive: boolean;
  selected: BuilderComponent[];
}

interface FormatEditorNavState {
  draft?: FormatDraft;
  newComponent?: { id: string; name: string; value: string };
}

/**
 * Full-page create/edit for a Document Name Format. Was a FormModal until the component-order
 * builder made a page a better fit (Document Name Formats now mirrors Publishing Templates'
 * editor-page pattern rather than the simpler dictionaries' inline-modal one).
 */
export const DocumentNameFormatEditorView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();
  const isEdit = !!id;
  const navState = location.state as FormatEditorNavState | null;
  const { hasPermissionAlias } = usePermissions();
  const canManage = hasPermissionAlias("documents.admin.name_formats.manage");
  const { showToast } = useToast();

  const [isLoading, setIsLoading] = useState(isEdit);
  const [isSaving, setIsSaving] = useState(false);
  const denyAccess = useDenyAccess();
  const [loadError, setLoadError] = useState(false);

  const [name, setName] = useState("");
  const [separator, setSeparator] = useState(".");
  const [description, setDescription] = useState("");
  // True once the admin has typed their own Description -- stops the auto-suggestion below from
  // overwriting it. Resets to false if they clear the field back to empty, so auto-suggest
  // resumes rather than leaving them stuck with a blank description forever.
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [selected, setSelected] = useState<BuilderComponent[]>([]);
  const [availableComponents, setAvailableComponents] = useState<DocumentComponentItem[]>([]);
  // What the server last returned (Edit only). Save stays disabled until the form differs from it;
  // null means there is nothing to compare with (New, or an edit restored from an unsaved draft).
  const [baseline, setBaseline] = useState<string | null>(null);
  const snapshotOf = (v: { name: string; separator: string; description: string; isActive: boolean; ids: string[] }) => JSON.stringify(v);

  const loadComponents = () => documentNameFormatApi.getComponents().then(setAvailableComponents);

  useEffect(() => {
    loadComponents();
  }, []);

  useEffect(() => {
    // Returning from the "New Document Component" page (see handleOpenNewComponent below) --
    // restore exactly what was being edited instead of re-fetching from the server, and fold in
    // the just-created component if one came back. Skips the network round-trip entirely.
    if (navState?.draft) {
      const d = navState.draft;
      let nextSelected = d.selected;
      if (navState.newComponent && !nextSelected.some((c) => c.componentId === navState.newComponent!.id)) {
        const nc = navState.newComponent;
        nextSelected = [...nextSelected, { componentId: nc.id, name: nc.name, value: nc.value }];
      }
      setName(d.name);
      setSeparator(d.separator);
      setDescription(d.description);
      setDescriptionTouched(d.descriptionTouched);
      setIsActive(d.isActive);
      setSelected(nextSelected);
      setIsLoading(false);
      return;
    }

    if (!isEdit || !id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(false);
    documentNameFormatApi
      .getFormat(id)
      .then((item: DocumentNameFormatItem) => {
        setName(item.name);
        setSeparator(item.separator ?? "");
        setDescription(item.description || "");
        setIsActive(item.isActive);
        const ordered = [...item.components]
          .sort((a, b) => a.displayOrder - b.displayOrder)
          .map((c) => ({ componentId: c.componentId, name: c.name, value: c.value }));
        setSelected(ordered);
        setBaseline(snapshotOf({
          name: item.name,
          separator: item.separator ?? "",
          description: item.description || "",
          isActive: item.isActive,
          ids: ordered.map((c) => c.componentId),
        }));
      })
      .catch((e) => { if (!denyAccess(e)) setLoadError(true); })
      .finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit]);

  // Auto-suggest Description from the selected Components, e.g.
  // "Format: <Document Type>_<Department Code>_<Serial Number>" -- only while the admin hasn't
  // typed their own text (see descriptionTouched above). Debounced so rapid add/remove/reorder
  // clicks settle before the text updates. The very first run (data just loaded, or the initial
  // empty state for a new format) is skipped so opening Edit never silently overwrites an
  // existing description just from viewing the page -- only an actual Components change during
  // this session triggers the update.
  const skippedInitialRunRef = React.useRef(false);
  useEffect(() => {
    if (isLoading) return;
    if (!skippedInitialRunRef.current) {
      skippedInitialRunRef.current = true;
      return;
    }
    if (descriptionTouched) return;
    const timer = setTimeout(() => {
      if (selected.length === 0) {
        setDescription("");
        return;
      }
      const tokens = selected.map((c) => `<${c.name}>`).join(separator || "");
      setDescription(`Format: ${tokens}`);
    }, 400);
    return () => clearTimeout(timer);
  }, [selected, separator, isLoading, descriptionTouched]);

  // Back asks first when there is a change that was not saved; the move after a successful Save is not a leave.
  const goBack = () => navigateBack(go, location.state, ROUTES.DOCUMENTS.ADMIN.NAME_FORMATS);

  // Navigates to the dedicated "New Document Component" page, carrying the current in-progress
  // edit as router state so it can be restored on return (see the draft-hydration effect above)
  // instead of losing it -- the modal this replaced added the new component inline without ever
  // leaving this page.
  const handleOpenNewComponent = () => {
    const draft: FormatDraft = { name, separator, description, descriptionTouched, isActive, selected };
    navigate(ROUTES.DOCUMENTS.ADMIN.DOCUMENT_COMPONENTS_NEW, {
      state: { returnTo: location.pathname, draft },
    });
  };

  // Shows every active component, checkmark reflecting what's already in `selected` -- unlike a
  // one-shot "pick and vanish" list, checked items stay visible and checked so this actually
  // behaves like a MultiSelect (tick several without the dropdown reshuffling under you).
  const pickerOptions = availableComponents
    .filter((c) => c.isActive)
    .map((c) => ({ label: `${c.name} ({{${c.value}}})`, value: c.id }));
  const pickerValue = selected.map((c) => c.componentId);

  const handlePickComponents = (values: (string | number)[]) => {
    const valueIds = values.map(String);
    const valueSet = new Set(valueIds);
    // Keep existing order for components that are still checked; drop ones just unchecked.
    const kept = selected.filter((c) => valueSet.has(c.componentId));
    const keptIds = new Set(kept.map((c) => c.componentId));
    // Newly checked components (in the order MultiSelect reports them) get appended at the end.
    const added = valueIds
      .filter((id) => !keptIds.has(id))
      .map((id) => availableComponents.find((c) => c.id === id))
      .filter((c): c is DocumentComponentItem => Boolean(c))
      .map((c) => ({ componentId: c.id, name: c.name, value: c.value }));
    setSelected([...kept, ...added]);
  };

  const moveComponent = (index: number, direction: -1 | 1) => {
    setSelected((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeComponent = (index: number) => {
    setSelected((prev) => prev.filter((_, i) => i !== index));
  };

  const previewSample = (value: string) =>
    availableComponents.find((c) => c.value === value)?.sampleValue || `{{${value}}}`;

  const preview = selected.map((c) => previewSample(c.value)).join(separator);

  const isDirty = baseline === null
    ? (isEdit ? true : Boolean(name.trim() || selected.length > 0 || description.trim()))
    : snapshotOf({ name, separator, description, isActive, ids: selected.map((c) => c.componentId) }) !== baseline;
  const canSubmit = name.trim().length > 0 && selected.length > 0 && isDirty && !isSaving;
  // an edit that is still loading has nothing of the person's yet
  const { go, modal: leaveModal } = useLeaveGuard(baseline === null ? !isEdit && isDirty : isDirty, "Document Name Format", "the list");

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload = {
        name,
        separator,
        description,
        isActive,
        components: selected.map((c, index) => ({ componentId: c.componentId, displayOrder: (index + 1) * 10 })),
      };
      const saved = isEdit && id
        ? await documentNameFormatApi.updateFormat(id, payload)
        : await documentNameFormatApi.createFormat(payload);
      showToast({
        type: "success",
        title: isEdit ? tr("Format updated") : tr("Format created"),
        message: trFormat("Document name format \"{name}\" was saved. Example: {example}", { name: saved.name, example: saved.previewExample || "-" }),
      });
      navigate(ROUTES.DOCUMENTS.ADMIN.NAME_FORMATS);
    } catch (error) {
      showToast({
        type: "error",
        title: isEdit ? tr("Update Failed") : tr("Create Failed"),
        message: extractApiMessage(error, isEdit ? tr("Unable to update document name format.") : tr("Unable to create document name format.")),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="h-full flex flex-col gap-6">
      <PageHeader
        title={isEdit ? tr("Edit Document Name Format") : tr("New Document Name Format")}
        breadcrumbItems={isEdit ? documentNameFormatEdit(go, name || undefined) : documentNameFormatCreate(go)}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline-emerald" onClick={goBack} className="whitespace-nowrap">
              {tr("Back")}
            </Button>
            {canManage && (
              <Button size="sm" variant="outline-emerald" onClick={handleSave} disabled={!canSubmit} className="whitespace-nowrap">
                {isSaving ? "Saving..." : "Save"}
              </Button>
            )}
          </div>
        }
      />

      {isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <SectionLoading text="Loading document name format..." />
        </div>
      ) : loadError ? (
        <WarningBanner variant="warning" className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm font-medium text-amber-800">{tr("Unable to load this document name format.")}</p>
          <Button size="sm" variant="outline" onClick={goBack}>{tr("Back to list")}</Button>
        </WarningBanner>
      ) : (
        <div className="flex-1 overflow-auto space-y-4 md:space-y-6 pb-6">
          <FormSection title={tr("General")} icon={<IconInfoCircle className="h-4 w-4" />} contentClassName="p-4 md:p-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className={labelClass}>
                  {tr("Name")} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  placeholder={tr("e.g. Document Number Format")}
                  disabled={isSaving || !canManage}
                />
              </div>
              <div>
                <label className={labelClass}>
                  {tr("Separator")} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={separator}
                  onChange={(e) => setSeparator(e.target.value.slice(0, 10))}
                  className={cn(inputClass, "text-center")}
                  placeholder="."
                  maxLength={10}
                  disabled={isSaving || !canManage}
                />
                <p className="mt-1.5 text-xs text-slate-500">{tr("e.g. \".\" \"-\" \"_\"")}</p>
              </div>
              <div className="sm:col-span-3">
                <label className={labelClass}>{tr("Description")}</label>
                <textarea
                  value={description}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDescription(value);
                    // Clearing it back to empty resumes auto-suggestion instead of leaving a
                    // permanently blank field once the admin has typed anything once.
                    setDescriptionTouched(value.trim().length > 0);
                  }}
                  rows={2}
                  className={textareaClass}
                  placeholder={tr("Auto-suggested from the components below — edit anytime")}
                  disabled={isSaving || !canManage}
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  {tr("Follows the Components list below until you type your own text. Clear it to resume auto-suggesting.")}
                </p>
              </div>
              <div className="sm:col-span-3">
                <Checkbox id="isActive doc-name-format-page" checked={isActive} onChange={setIsActive} label={tr("Active")} disabled={isSaving || !canManage} />
              </div>
            </div>
          </FormSection>

          <FormSection
            title={tr("Components")}
            description={tr("Add components in the order they should appear. Use the arrows to reorder.")}
            contentClassName="p-4 md:p-5"
            headerRight={
              canManage && (
                <Button type="button" variant="default" size="sm" onClick={handleOpenNewComponent} className="gap-1.5 whitespace-nowrap shrink-0">
                  <Plus className="h-3.5 w-3.5" />
                  {tr("New Component")}
                </Button>
              )
            }
          >
            {selected.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 mb-4">
                {selected.map((component, index) => (
                  <div key={component.componentId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 hover:bg-slate-50 transition-colors">
                    <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 text-2xs font-semibold text-slate-500">
                      {index + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">{component.name}</span>
                      <code className="text-2xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 whitespace-nowrap">{"{{" + component.value + "}}"}</code>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveComponent(index, -1)}
                        disabled={index === 0 || !canManage}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      >
                        <ArrowUp className="h-3.5 w-3.5 text-slate-500" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveComponent(index, 1)}
                        disabled={index === selected.length - 1 || !canManage}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      >
                        <ArrowDown className="h-3.5 w-3.5 text-slate-500" />
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => removeComponent(index)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {canManage && (
              <MultiSelect
                value={pickerValue}
                onChange={handlePickComponents}
                options={pickerOptions}
                placeholder={tr("Select components to add...")}
                searchPlaceholder={tr("Search components...")}
              />
            )}

            {selected.length > 0 && (
              <div className="mt-4 rounded-lg bg-emerald-50 border border-emerald-200 p-3">
                <p className="text-xs sm:text-sm font-medium text-emerald-700 mb-1">{tr("Preview")}</p>
                <p className="text-sm text-emerald-900 break-all">{preview}</p>
              </div>
            )}
          </FormSection>
        </div>
      )}
      {leaveModal}
    </div>
  );
};
