import React, { useEffect, useRef, useState } from "react";
import { Upload, Eye } from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { RadioGroup } from "@/components/ui/radio";
import { Select, type SelectOption } from "@/components/ui/select/Select";
import { FormModal } from "@/components/ui/modal/FormModal";
import { documentApi } from "@/services/api/documents";
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { OnlyOfficeDocumentViewer } from "@/features/documents/shared/components/OnlyOfficeDocumentViewer";
import { SEARCH_DEBOUNCE_MS } from "@/constants/search";
import { tr, trFormat } from "@/i18n";

interface UploadRevisionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (
    file: File | null,
    note: string,
    useTemplate: boolean,
    templateRevisionId?: string,
    useEffectiveSource?: boolean,
  ) => void;
  /** The document that gets the revision: lets the dialog offer to start from its Effective revision's file. Leave it out for a new document. */
  documentId?: string;
  documentName: string;
  revisionNumber: string;
  documentType: string;
  documentTypeShortCode?: string;
  documentSubType?: string;
  canUseTemplate?: boolean;
  maxFileSizeMB?: number;
  /** True while the parent's onConfirm handler is actually uploading -- disables Confirm/Cancel
   * and shows a spinner so a slow upload can't be double-submitted by an impatient click. */
  isSubmitting?: boolean;
}

const buildTemplateLabel = (item: {
  documentNumber: string;
  revisionNumber: string;
  documentName: string;
}) => `${item.documentNumber} · ${item.revisionNumber} · ${item.documentName}`;

export const UploadRevisionModal: React.FC<UploadRevisionModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  documentName,
  revisionNumber,
  documentType,
  documentTypeShortCode,
  documentSubType,
  canUseTemplate = false,
  maxFileSizeMB = 25,
  isSubmitting = false,
  documentId,
}) => {
  const [note, setNote] = useState("");
  const [effective, setEffective] = useState<{ available: boolean; revisionNumber?: string | null } | null>(null);
  const [source, setSource] = useState<"effective" | "new">("new");
  const [useTemplate, setUseTemplate] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [fileError, setFileError] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewRevisionId, setPreviewRevisionId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fromEffective = source === "effective" && Boolean(effective?.available);
  const hasFileOrTemplate = fromEffective || (useTemplate ? !!selectedTemplate : !!selectedFile);
  const maxFileSizeBytes = Math.max(maxFileSizeMB, 1) * 1024 * 1024;
  const displayName = `${documentName}_${revisionNumber}`;

  const renameUploadedFile = (file: File) => {
    const originalName = file.name || "";
    const lastDotIndex = originalName.lastIndexOf(".");
    const extension = lastDotIndex >= 0 ? originalName.slice(lastDotIndex) : "";
    const renamedFileName = `${displayName}${extension}`;
    return new File([file], renamedFileName, {
      type: file.type,
      lastModified: file.lastModified,
    });
  };

  useEffect(() => {
    if (!isOpen) {
      setNote("");
      setUseTemplate(false);
      setSelectedFile(null);
      setSelectedTemplate("");
      setFileError("");
      setPreviewTitle("");
      setPreviewRevisionId(null);
    }
  }, [isOpen]);

  useEffect(() => {
    let cancelled = false;
    setEffective(null);
    setSource("new");
    if (!isOpen || !documentId) return;
    documentApi
      .getEffectiveSourceOption(documentId)
      .then((option) => {
        // A document that has never had an Effective revision has no choice to make.
        if (cancelled || option.unavailableReason === "NO_EFFECTIVE_REVISION") return;
        setEffective(option);
        if (option.available) setSource("effective");
      })
      .catch(() => {
        // Without the server's answer only the upload is offered.
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, documentId]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const nextFile = e.target.files[0];
      if (!nextFile.name.toLowerCase().endsWith(".docx")) {
        setSelectedFile(null);
        setFileError("Only Microsoft Word (.docx) files are accepted for revision source files.");
        e.target.value = "";
        return;
      }
      if (nextFile.size > maxFileSizeBytes) {
        setSelectedFile(null);
        setFileError(
          `Selected file exceeds the maximum allowed size of ${maxFileSizeMB} MB.`,
        );
        return;
      }
      setFileError("");
      setSelectedFile(nextFile);
    }
  };

  // A template is a Word file used as-is, so it is shown in the read-only OnlyOffice viewer (the same one the Document tab uses).
  const openPreview = (revisionId: string, title: string) => {
    setPreviewTitle(title);
    setPreviewRevisionId(revisionId);
  };

  const templateSearch = async (query: string): Promise<SelectOption[]> => {
    const response = await documentApi.getSelectableTemplates({
      search: query || undefined,
      documentType: documentTypeShortCode || documentType || undefined,
      subType: documentSubType || undefined,
      limit: 50,
      sortBy: "created",
      sortDirection: "desc",
    });

    return (response || []).flatMap((item: any) => {
      const revisionId = item.currentEffectiveRevisionId || item.id;
      if (!revisionId) {
        return [];
      }

      const label = buildTemplateLabel({
        documentNumber: item.documentNumber || "N/A",
        revisionNumber: item.currentEffectiveRevisionNumber || item.revisionNumber || "N/A",
        documentName:
          item.documentName || item.revisionName || item.title || "Template",
      });

      return [
        {
          label,
          value: revisionId,
          icon: (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                void openPreview(revisionId, label);
              }}
              title={tr("Preview template")}
            >
              <Eye className="h-4 w-4" />
            </Button>
          ),
        } satisfies SelectOption,
      ];
    });
  };

  const handleConfirm = () => {
    if (fromEffective) {
      onConfirm(null, note, false, undefined, true);
      return;
    }

    if (useTemplate && selectedTemplate) {
      onConfirm(null, note, true, selectedTemplate);
      return;
    }

    if (selectedFile) {
      if (selectedFile.size > maxFileSizeBytes) {
        setFileError(
          `Selected file exceeds the maximum allowed size of ${maxFileSizeMB} MB.`,
        );
        return;
      }
      onConfirm(renameUploadedFile(selectedFile), note, false);
    }
  };

  const handleClose = () => {
    setNote("");
    setUseTemplate(false);
    setSelectedFile(null);
    setSelectedTemplate("");
    setFileError("");
    onClose();
  };

  return (
    <>
      <FormModal
        isOpen={isOpen}
        onClose={handleClose}
        onConfirm={handleConfirm}
        title={tr("Upload Revision")}
        confirmText="OK"
        cancelText="Cancel"
        size="lg"
        isLoading={isSubmitting}
        confirmDisabled={!hasFileOrTemplate || Boolean(fileError)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
              {tr("Name")}
            </label>
            <input
              type="text"
              value={displayName}
              readOnly
              className={CONTROL_STATE_CLASSES.readonlyField}
            />
            <p className="mt-1.5 text-xs text-slate-500">
              {tr("Note: The uploaded file will be renamed to the name above")}
            </p>
          </div>

          <div>
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
              {tr("Revision Number")}
            </label>
            <input
              type="text"
              value={revisionNumber}
              readOnly
              className={CONTROL_STATE_CLASSES.readonlyField}
            />
          </div>

          <div>
            <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">
              {tr("Note")}
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tr("Enter notes about this revision...")}
              rows={4}
              className="w-full px-3 py-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 resize-none"
            />
          </div>

          <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs sm:text-sm text-amber-900">
            {tr("The file can be chosen only once. After this, the revision is changed by editing this file online; a new file cannot be uploaded.")}
          </p>

          {effective && (
            <div>
              <RadioGroup
                label="File source"
                name="revision-file-source"
                value={fromEffective ? "effective" : "new"}
                onChange={(value) => {
                  setSource(value === "effective" ? "effective" : "new");
                  setFileError("");
                }}
                options={[
                  {
                    value: "effective",
                    label: trFormat("Use the file of effective revision {revision}", { revision: effective.revisionNumber ?? "" }),
                    disabled: !effective.available,
                  },
                  { value: "new", label: "Upload a new file" },
                ]}
              />
              {!effective.available && (
                <p className="mt-1.5 text-xs text-slate-500">
                  {tr("The effective revision has no Word (.docx) file, so a file must be uploaded.")}
                </p>
              )}
            </div>
          )}

          {!fromEffective && canUseTemplate && <div className="space-y-3">
            <Checkbox
              id="use-template"
              checked={useTemplate}
              onChange={(checked) => {
                setUseTemplate(checked);
                setSelectedTemplate("");
                setSelectedFile(null);
                setFileError("");
              }}
              label={tr("Select file from template")}
            />

            {useTemplate && (
              <div className="space-y-2">
                <Select
                  label={tr("Document Template")}
                  value={selectedTemplate}
                  onChange={setSelectedTemplate}
                  options={[]}
                  placeholder={tr("Select a published template...")}
                  enableSearch={true}
                  onSearch={templateSearch}
                  debounceMs={SEARCH_DEBOUNCE_MS}
                  minSearchLength={0}
                />
                <p className="!mt-1.5 text-xs text-slate-500">
                  {tr("Files can be selected only from active published templates with an effective revision, a stored file, and the same Document Type")}
                </p>
              </div>
            )}
          </div>}

          {!fromEffective && !useTemplate && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelect}
                className="hidden"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              />
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0 w-full">
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  variant="outline"
                  size="sm"
                  className="gap-2 w-full sm:w-auto flex-shrink-0 whitespace-nowrap"
                >
                  <Upload className="h-4 w-4" />
                  {tr("Choose File")}
                </Button>
                <span className="text-sm text-slate-600 truncate block">
                  {selectedFile ? selectedFile.name : tr("No file chosen")}
                </span>
              </div>
                <p className="text-xs text-slate-500 mt-1">
                  {trFormat("Maximum file size: {size} MB", { size: maxFileSizeMB })}
                </p>
              {fileError && (
                <p className="text-xs text-red-600 mt-1">{fileError}</p>
              )}
            </div>
          )}
        </div>
      </FormModal>

      <FormModal
        isOpen={previewRevisionId !== null}
        onClose={() => setPreviewRevisionId(null)}
        title={previewTitle ? `Template Preview | ${previewTitle}` : "Template Preview"}
        confirmText="Close"
        showCancel={false}
        onConfirm={() => setPreviewRevisionId(null)}
        size="2xl"
        className="max-w-[min(96vw,1600px)]"
      >
        <div>
          {previewRevisionId && (
            // An Effective template does not change, so the viewer does not need to watch it for new saves.
            <OnlyOfficeDocumentViewer
              revisionId={previewRevisionId}
              height="calc(100dvh - 11rem)"
              watchForChanges={false}
            />
          )}
        </div>
      </FormModal>
    </>
  );
};
