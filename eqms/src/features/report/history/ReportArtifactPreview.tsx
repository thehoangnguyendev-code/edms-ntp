import { useEffect, useState } from "react";
import { FormModal } from "@/components/ui/modal/FormModal";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { PdfPreviewModal } from "@/components/document-viewer/PdfPreviewModal";
import { OnlyOfficeDocumentViewer } from "@/components/document-viewer/OnlyOfficeDocumentViewer";
import { reportsApi } from "@/api/reports";
import { reportError } from "@/api/reportTemplates";
import { tr } from "@/i18n";

/**
 * A report file looked at in the page, never saved to the computer (REPORT-ARTIFACT-PREVIEW-2026-11-14): a PDF in the project PDF viewer (EmbedPDF), a CSV or XLSX in
 * the read-only OnlyOffice viewer. The server checks the permission of a download again for each preview and records it in the Audit Trail.
 */
export function ReportArtifactPreview({ runId, artifactId, format, title, onClose }: { runId: string; artifactId: string; format: string; title: string; onClose: () => void }) {
  return format === "PDF" ? (
    <PdfArtifact runId={runId} artifactId={artifactId} title={title} onClose={onClose} />
  ) : (
    <FormModal isOpen onClose={onClose} onConfirm={onClose} title={title} description={tr("Read-only preview")} confirmText="Close" cancelText="Close" showCancel={false} size="2xl" className="backdrop-blur-none !max-w-[96vw]">
      <OnlyOfficeDocumentViewer key={artifactId} revisionId={artifactId} watchForChanges={false} height="72dvh" loadConfig={() => reportsApi.artifactViewConfig(runId, artifactId)} />
    </FormModal>
  );
}

function PdfArtifact({ runId, artifactId, title, onClose }: { runId: string; artifactId: string; title: string; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [split, setSplit] = useState(false);
  useEffect(() => {
    let alive = true;
    let created = "";
    reportsApi
      .previewArtifact(runId, artifactId)
      .then((blob) => {
        // A report too long for one PDF is a ZIP of PDF parts: there is nothing to show in the viewer.
        if (blob.type.includes("zip")) {
          if (alive) setSplit(true);
          return;
        }
        created = URL.createObjectURL(blob);
        if (alive) setUrl(created);
        else URL.revokeObjectURL(created);
      })
      .catch((failure) => alive && setError(reportError(failure)));
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [runId, artifactId]);

  if (url) return <PdfPreviewModal title={title} description={tr("Read-only preview")} fileUrl={url} onClose={onClose} showCancel={false} wide />;
  return (
    <FormModal isOpen onClose={onClose} onConfirm={onClose} title={title} confirmText={tr("Close")} cancelText={tr("Close")} showCancel={false} size="2xl" className="backdrop-blur-none !max-w-[96vw]">
      {split ? (
        <WarningBanner variant="info" description={tr("This report is split into several PDF files in one ZIP file. Download it to read the parts.")} />
      ) : error ? (
        <WarningBanner variant="error" description={error} />
      ) : (
        <SectionLoading text={tr("Opening the report…")} />
      )}
    </FormModal>
  );
}
