import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { OnlyOfficeDocumentViewer } from "@/components/document-viewer/OnlyOfficeDocumentViewer";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer/Drawer";
import { Select } from "@/components/ui/select/Select";
import { tr, trFormat } from "@/i18n";
import { formatDateTime } from "@/utils/format";
import { OnlineRecordChangeList } from "./OnlineRecordChangeList";
import { OnlineRecordInfoRows } from "./OnlineRecordInfoRows";
import { onlineRecordApi, onlineRecordError, STATUS_LABEL, type OnlineRecordChange, type OnlineRecordVersion } from "./onlineRecordApi";

const isApproved = (v: OnlineRecordVersion) => v.status === "APPROVED" || v.status === "SUPERSEDED";

/** How many were added, changed and removed, in the colours of the list below it. */
const Counts = ({ changes }: { changes: OnlineRecordChange[] }) => {
  const n = (kind: OnlineRecordChange["kind"]) => changes.filter((c) => c.kind === kind).length;
  return (
    <span className="inline-flex gap-2 text-xs font-semibold" aria-label={trFormat("Added {added}, changed {changed}, removed {removed}", { added: n("ADDED"), changed: n("MODIFIED"), removed: n("REMOVED") })}>
      <span className="text-emerald-700">+{n("ADDED")}</span>
      <span className="text-amber-700">~{n("MODIFIED")}</span>
      <span className="text-red-700">−{n("REMOVED")}</span>
    </span>
  );
};

/**
 * The history of a record as a review: the file of the chosen version with the marks of what changed (the main thing), and beside it, as the Reviewing pane of Word, the list of
 * changes with their reasons. The version to view and the one to compare with are two choices above. A version opens on its changes since the approved version before it
 * (the marks in the file are for Word; the list covers Word and Excel). On a narrow screen the pane follows the file.
 */
export const OnlineRecordHistory = ({ versions }: { versions: OnlineRecordVersion[] }) => {
  const readable = versions.filter((v) => v.status !== "DISCARDED");
  const previousOf = (v: OnlineRecordVersion) => versions.find((o) => o.versionNo < v.versionNo && isApproved(o));
  // it opens on what is waiting to be decided, else on the last approved version: the working copy has usually no change yet
  const opening = readable.find((v) => v.status === "PENDING_APPROVAL") ?? readable.find(isApproved) ?? readable[0];
  const [chosenId, setChosenId] = useState(opening?.id ?? "");
  const shown = readable.find((v) => v.id === chosenId) ?? opening;
  // undefined: not picked, the approved version before; "": the file alone
  const [picked, setPicked] = useState<string>();
  const baseId = picked ?? (shown ? previousOf(shown)?.id ?? "" : "");
  const base = readable.find((v) => v.id === baseId);
  const [paneOpen, setPaneOpen] = useState(false);
  const [changes, setChanges] = useState<{ key: string; list?: OnlineRecordChange[]; error?: string }>();
  const key = shown && base ? `${shown.id}>${base.id}` : "";

  useEffect(() => {
    if (!shown || !base) return;
    let active = true;
    const pair = `${shown.id}>${base.id}`;
    setChanges({ key: pair });
    onlineRecordApi
      .difference(shown.id, base.id)
      .then((list) => active && setChanges({ key: pair, list }))
      .catch((e) => active && setChanges({ key: pair, error: onlineRecordError(e) }));
    return () => { active = false; };
    // the pair is what is read again; the objects are new on every reload of the record
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown) return <p className="text-sm text-slate-600">{tr("No version to show.")}</p>;
  const word = shown.fileName.toLowerCase().endsWith(".docx");
  const current = changes?.key === key ? changes : undefined;
  const label = (v: OnlineRecordVersion) => `${trFormat("Version {no}", { no: v.versionNo })} · ${tr(STATUS_LABEL[v.status])} · ${formatDateTime(v.decidedAt ?? v.createdAt)}`;
  // a person's data is not translated; the words around it are translated before it is put together
  const option = (v: OnlineRecordVersion) => ({ value: v.id, label: label(v), raw: true });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:gap-4">
        <Select
          label={tr("Version to view")}
          value={shown.id}
          options={readable.map(option)}
          enableSearch={false}
          onChange={(value) => { setChosenId(String(value)); setPicked(undefined); }}
        />
        <Select
          label={tr("Compare with")}
          value={baseId}
          options={[{ value: "", label: "No comparison" }, ...readable.filter((v) => v.versionNo < shown.versionNo).map(option)]}
          enableSearch={false}
          disabled={!previousOf(shown)}
          onChange={(value) => setPicked(String(value))}
        />
        <Button variant="default" size="sm" onClick={() => setPaneOpen(true)}>{tr("Changes")}</Button>
      </div>

      <OnlyOfficeDocumentViewer
        key={`${shown.id}-${baseId}`}
        revisionId={`record-history-${shown.id}-${baseId || "alone"}`}
        watchForChanges={false}
        height="70vh"
        loadConfig={() => onlineRecordApi.viewConfig(shown.id, Boolean(base && word), base?.id)}
      />

      {paneOpen && (
        <Drawer
          title={base ? trFormat("Changes since version {no}", { no: base.versionNo }) : tr("Changes")}
          headerActions={current?.list ? <Counts changes={current.list} /> : undefined}
          onClose={() => setPaneOpen(false)}
          bodyClassName="space-y-5"
        >
          {!previousOf(shown) && <p className="text-sm text-slate-600">{tr("The first version: there is nothing to compare with.")}</p>}
          {previousOf(shown) && !base && <p className="text-sm text-slate-600">{tr("No comparison chosen: the file is shown as it is.")}</p>}
          {base && (current?.error ? <p role="alert" className="text-sm text-red-700">{current.error}</p>
            : current?.list ? <OnlineRecordChangeList changes={current.list} />
              : <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />{tr("Reading the changes…")}</p>)}
          <OnlineRecordInfoRows rows={[
            { label: "Updated by", value: `${shown.editedByName} · ${formatDateTime(shown.createdAt)}` },
            { label: "Approved by", value: shown.decidedByName && `${shown.decidedByName} · ${shown.decidedAt ? formatDateTime(shown.decidedAt) : ""}` },
            { label: "Reason", value: shown.reason },
            { label: "Based on", value: shown.basis },
          ]} />
        </Drawer>
      )}
    </div>
  );
};
