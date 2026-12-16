import React, { useState } from "react";
import { Download } from "lucide-react";
import { downloadTableExport, type TableExportDataset, type TableExportOptions } from "@/api/tableExport";
import { Button } from "@/components/ui/button/Button";
import { TableExportModal } from "@/components/ui/modal/TableExportModal";
import { useToast } from "@/components/ui/toast/Toast";
import { extractApiMessage } from "@/utils/dictionaries";
import { tr } from "@/i18n";

export interface TableExportButtonProps {
  dataset: Exclude<TableExportDataset, "audit-trail">;
  /** Name of the screen's records, shown in the dialog ("Departments"). */
  title: string;
  /** How many records the current filters match. */
  totalRecords?: number;
  /** The filters, search and sort of the list on screen, under the names the list itself sends. */
  params: Record<string, unknown>;
  disabled?: boolean;
  className?: string;
}

/** The Export button of a list and its dialog. The server reads the list again with `params`, so the file holds what the person may see. */
export const TableExportButton: React.FC<TableExportButtonProps> = ({ dataset, title, totalRecords, params, disabled, className }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { showToast } = useToast();

  const run = async (options: TableExportOptions) => {
    setBusy(true);
    try {
      await downloadTableExport(dataset, params, options);
    } catch (error) {
      showToast({ type: "error", title: tr("Export failed"), message: extractApiMessage(error, tr("Unable to export. Please try again.")) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" className={`whitespace-nowrap gap-2 ${className ?? ""}`} onClick={() => setIsOpen(true)} disabled={busy || disabled}>
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-600" /> : <Download className="h-4 w-4" />}
        {busy ? tr("Exporting...") : tr("Export")}
      </Button>
      <TableExportModal isOpen={isOpen} onClose={() => setIsOpen(false)} dataset={dataset} title={title} totalRecords={totalRecords} onExport={run} />
    </>
  );
};
