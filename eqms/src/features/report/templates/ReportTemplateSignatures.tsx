import { useEffect, useState } from "react";
import { SignaturesTab } from "@/components/signatures/SignaturesTab";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { reportTemplatesApi, reportError, type ReportSignatureRecord } from "@/api/reportTemplates";

/** The rows shown for a template that has no revision on record: the same five as for every revision, empty. */
const EMPTY: ReportSignatureRecord[] = ["Submitted", "Rejected", "Approved", "Obsoleted", "Cancelled"].map((step) => ({
  actionBy: `${step} By`,
  actionByName: "",
  actionOn: `${step} On (Date - Time)`,
  actionOnValue: "",
}));

/** The Signatures tab of a report template: who submitted, rejected, approved, obsoleted or cancelled one revision, and when. */
export function ReportTemplateSignatures({ code, revision, refreshKey }: { code: string; revision?: number | null; refreshKey?: string }) {
  const [records, setRecords] = useState<ReportSignatureRecord[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setError("");
    if (revision == null) {
      setRecords(EMPTY);
      return;
    }
    reportTemplatesApi
      .revision(code, revision)
      .then((detail) => alive && setRecords(detail.signatureRecords ?? EMPTY))
      .catch((e) => alive && setError(reportError(e)));
    return () => {
      alive = false;
    };
  }, [code, revision, refreshKey]);
  if (error) return <WarningBanner variant="error" role="alert">{error}</WarningBanner>;
  return records ? <SignaturesTab records={records} /> : <SectionLoading text="Loading signatures…" />;
}
