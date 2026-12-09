import { tr as __ariaTr } from "@/i18n";
import { tr } from "@/i18n";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { IconMailForward, IconPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button/Button";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { TabNav, type TabItem } from "@/components/ui/tabs/TabNav";
import { useTabFromAddress } from "@/hooks/useTabFromAddress";
import { trainingBreadcrumbs, TRAINING_PAGES } from "@/utils/labels/trainingLabels";
import { ExportsPersonalTab } from "./tabs/ExportsPersonalTab";
import { ExportsBatchesTab } from "./tabs/ExportsBatchesTab";
import { ExportsDeliveriesTab } from "./tabs/ExportsDeliveriesTab";
import { useToast } from "@/components/ui/toast/Toast";
import { trainingRecordDeliveriesApi, trainingError } from "@/api/trainingActivities";
import { trFormat } from "@/i18n";

const TABS: TabItem[] = [
  { id: "personal", get label() { return tr("One person"); } },
  { id: "batches", get label() { return tr("Department and year"); } },
  { id: "deliveries", get label() { return tr("Prints and e-mails"); } },
];

/** Exports of personal training records (APD.0014): one person at a time, or a whole department for a year. Both are prepared and approved with signatures by two people. */
export function TrainingRecordExportsView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState(["batches", "deliveries"].includes(searchParams.get("tab") ?? "") ? String(searchParams.get("tab")) : "personal");
  useTabFromAddress<string>(["personal", "batches", "deliveries"], setTab);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const [listKey, setListKey] = useState(0);
  const { showToast } = useToast();
  /** The changed records go to the heads of the units now, not at the morning run; the list shows them. */
  const sendNow = async () => {
    setSending(true);
    try {
      const { sent } = await trainingRecordDeliveriesApi.sendNow();
      showToast({ type: "success", title: tr("Changed records sent"), message: sent === 0 ? tr("No record has changed since it was last sent.") : trFormat("{count} records were sent.", { count: sent }) });
      setListKey((k) => k + 1);
    } catch (e) {
      showToast({ type: "error", title: tr("The records were not sent"), message: trainingError(e) });
    } finally {
      setSending(false);
    }
  };
  const changeTab = (id: string) => {
    if (id === tab) return;
    setCreating(false);
    setSearchParams(id === "personal" ? {} : { tab: id }, { replace: true });
    setTab(id);
  };
  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <PageHeader title={TRAINING_PAGES.exports.title} breadcrumbItems={trainingBreadcrumbs(navigate, "exports")}
        actions={tab === "deliveries"
          ? <Button size="sm" className="whitespace-nowrap" disabled={sending} onClick={() => void sendNow()}><IconMailForward className="mr-2 h-4 w-4" />{tr("Send Changed Records Now")}</Button>
          : <Button size="sm" className="whitespace-nowrap" onClick={() => setCreating(true)}><IconPlus className="mr-2 h-4 w-4" />{tab === "personal" ? "New Export" : "New Batch"}</Button>} />
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <TabNav tabs={TABS} activeTab={tab} onChange={changeTab} variant="underline" ariaLabel={__ariaTr("Record exports")} tabIdPrefix="exports-tab" panelIdPrefix="exports-panel" />
        <div className="p-4 md:p-5">
          <div id={`exports-panel-${tab}`} role="tabpanel" aria-labelledby={`exports-tab-${tab}`} className="min-w-0">
            {tab === "personal" && <ExportsPersonalTab creating={creating} setCreating={setCreating} />}
            {tab === "batches" && <ExportsBatchesTab creating={creating} setCreating={setCreating} />}
            {tab === "deliveries" && <ExportsDeliveriesTab key={listKey} />}
          </div>
        </div>
      </div>
    </div>
  );
}
