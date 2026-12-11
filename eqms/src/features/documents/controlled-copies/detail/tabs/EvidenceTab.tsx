import React, { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { documentApi } from "@/api/documents";
import { formatDateTime } from "@/utils/format";
import type { ControlledCopyEvidenceFile } from "@/features/documents/controlled-copies/controlledCopies.types";
import { tr } from "@/i18n";
import { ImageLightbox } from "@/components/ui/image-lightbox/ImageLightbox";

interface EvidenceTabProps {
  controlledCopyId: string;
  evidence: ControlledCopyEvidenceFile[];
  reportType?: string;
}

const formatFileSize = (bytes?: number) => {
  if (!bytes || bytes <= 0) return "";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
};

export const EvidenceTab: React.FC<EvidenceTabProps> = ({ controlledCopyId, evidence, reportType }) => {
  const [objectUrls, setObjectUrls] = useState<Record<string, string>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];

    void Promise.all(
      evidence.map(async (item) => {
        try {
          const blob = await documentApi.downloadControlledCopyEvidence(controlledCopyId, item.id);
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          setObjectUrls((prev) => ({ ...prev, [item.id]: url }));
        } catch {
          if (!cancelled) {
            setFailedIds((prev) => ({ ...prev, [item.id]: true }));
          }
        }
      })
    );

    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledCopyId, evidence.map((item) => item.id).join(",")]);

  const lightboxItem = evidence.find((item) => item.id === lightboxId) || null;

  if (evidence.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs sm:text-sm text-slate-500">
        {reportType?.toLowerCase() === "lost"
          ? tr("No evidence photos are required for a Lost controlled copy. The report details and audit trail remain available.")
          : tr("No evidence files have been uploaded for this controlled copy.")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {evidence.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => objectUrls[item.id] && setLightboxId(item.id)}
            className="flex flex-col rounded-lg border border-slate-200 overflow-hidden bg-white hover:border-emerald-300 transition-colors text-left"
          >
            <div className="aspect-square bg-slate-100 flex items-center justify-center overflow-hidden">
              {objectUrls[item.id] ? (
                <img src={objectUrls[item.id]} alt={item.fileName} className="h-full w-full object-cover" />
              ) : failedIds[item.id] ? (
                <ImageOff className="h-6 w-6 text-slate-400" />
              ) : (
                <div className="h-6 w-6 rounded-full border-2 border-slate-200 border-t-emerald-500 animate-spin" />
              )}
            </div>
            <div className="p-2">
              <p className="text-2xs sm:text-xs font-medium text-slate-700 truncate" title={item.fileName}>
                {item.fileName}
              </p>
              <p className="text-2xs text-slate-400 truncate">
                {item.uploadedBy || "-"}{item.uploadedAt ? ` · ${formatDateTime(item.uploadedAt)}` : ""}
              </p>
              {formatFileSize(item.fileSize) && (
                <p className="text-2xs text-slate-400">{formatFileSize(item.fileSize)}</p>
              )}
            </div>
          </button>
        ))}
      </div>

      <ImageLightbox
        images={evidence.filter((item) => objectUrls[item.id]).map((item) => ({ src: objectUrls[item.id], name: item.fileName }))}
        index={lightboxItem && objectUrls[lightboxItem.id] ? evidence.filter((item) => objectUrls[item.id]).findIndex((item) => item.id === lightboxItem.id) : null}
        onChange={(next) => setLightboxId(next === null ? null : evidence.filter((item) => objectUrls[item.id])[next].id)}
      />
    </div>
  );
};
