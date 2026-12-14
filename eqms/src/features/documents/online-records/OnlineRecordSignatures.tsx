import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/badge/Badge";
import { statusColor } from "@/components/ui/badge/statusColors";
import { Button } from "@/components/ui/button/Button";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FormModal } from "@/components/ui/modal/FormModal";
import { Select } from "@/components/ui/select/Select";
import { DataTable, type DataTableColumn } from "@/components/ui/table/DataTable";
import { TableEmptyState } from "@/components/ui/table/TableEmptyState";
import { useToast } from "@/components/ui/toast/Toast";
import { Input } from "@/components/training/trainingFields";
import { metadataApi } from "@/api/metadata";
import { tr, trFormat } from "@/i18n";
import { formatDateTime } from "@/utils/format";
import { onlineRecordApi, onlineRecordBoxProblem, onlineRecordError, type ChainStep, type OnlineRecordDetail } from "./onlineRecordApi";

/** Stands for "whoever updates the record" in the choice of who signs a box: that person is not known in advance. */
const UPDATER = "__updater";

interface Row { stepNo: number; orderNo: number; who: string; whoName: string }

const sameAs = (rows: Row[], steps: ChainStep[]) =>
  rows.length === steps.length &&
  rows.every((r) => {
    const s = steps.find((x) => x.stepNo === r.stepNo);
    return s && s.orderNo === r.orderNo && (s.updater ? r.who === UPDATER : s.userId === r.who);
  });

const rowOf = (stepNo: number, steps: ChainStep[]): Row => {
  const s = steps.find((x) => x.stepNo === stepNo);
  if (s) return { stepNo, orderNo: s.orderNo, who: s.updater ? UPDATER : (s.userId ?? ""), whoName: s.updater ? "" : (s.userName ?? "") };
  return { stepNo, orderNo: stepNo, who: stepNo === 1 ? UPDATER : "", whoName: "" };
};

/**
 * The tab "Signatures" (DEC-DOC-2026-12-06-06). Before the chain exists, the person who manages the record names who signs each box of the file and in which order, and starts it.
 * Once it runs, the tab shows each signature of the version: who, when, and whose turn it is; a person who left is replaced here.
 */
export function OnlineRecordSignatures({ record, onRecord, footer, work, visible, reveal }: { record: OnlineRecordDetail; onRecord: (next: OnlineRecordDetail) => void; footer: HTMLElement | null; work: boolean; visible: boolean; reveal: () => void }) {
  const { showToast } = useToast();
  const { chain, capabilities: can, workingVersion: working, currentVersion: current } = record;
  const [rows, setRows] = useState<Row[]>([]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [activating, setActivating] = useState(false);
  const [replacing, setReplacing] = useState<ChainStep>();
  const [replacement, setReplacement] = useState("");
  const [signingReplacement, setSigningReplacement] = useState(false);
  const found = useRef(new Map<string, string>());
  // read() must not change when the record is read again (the screen does that every few seconds): it would read the file again each time
  const stepsNow = useRef(chain.steps);
  stepsNow.current = chain.steps;
  const toastNow = useRef(showToast);
  toastNow.current = showToast;

  const searchPeople = useCallback(async (search: string) => {
    const page = await metadataApi.getUsersLookupPaged({ page: 1, limit: 20, search });
    return page.data.map((u) => {
      found.current.set(String(u.id), u.fullName);
      return { value: String(u.id), label: u.employeeCode ? `${u.fullName} (${u.employeeCode})` : u.fullName, raw: true };
    });
  }, []);

  const settingUp = work && chain.status === "SETUP" && can.configureSignatures && working?.kind === "SETUP";
  const setupId = working?.id;

  // reads the file now (the editor saves first) and keeps what was chosen for the boxes that are still there
  const read = useCallback(async () => {
    if (!setupId) return;
    setBusy(true);
    setReading(true);
    try {
      const check = await onlineRecordApi.boxes(setupId);
      setProblem(check.problem);
      setRows((old) => check.boxes.map((n) => old.find((r) => r.stepNo === n) ?? rowOf(n, stepsNow.current)));
    } catch (e) {
      toastNow.current({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
      setReading(false);
    }
  }, [setupId]);

  useEffect(() => {
    if (settingUp) void read();
    // reading again is the person's choice (the button), the editor's window gives focus back
    const again = () => void read();
    if (settingUp) window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [settingUp, read]);

  const change = (stepNo: number, part: Partial<Row>) => setRows((all) => all.map((r) => (r.stepNo === stepNo ? { ...r, ...part } : r)));
  const saved = sameAs(rows, chain.steps);
  const complete = rows.length >= 2 && rows.every((r) => r.who) && new Set(rows.map((r) => r.orderNo)).size === rows.length
    && rows.filter((r) => r.who === UPDATER).length === 1 && rows.find((r) => r.who === UPDATER)?.orderNo === 1
    && new Set(rows.filter((r) => r.who !== UPDATER).map((r) => r.who)).size === rows.filter((r) => r.who !== UPDATER).length;

  const save = async () => {
    setBusy(true);
    try {
      const next = await onlineRecordApi.saveChain(record.id, rows.map((r) => ({ stepNo: r.stepNo, orderNo: r.orderNo, userId: r.who === UPDATER ? null : r.who })));
      onRecord(next);
      showToast({ type: "success", title: tr("Signatures saved"), message: trFormat("The signature setup of online record {number} was saved.", { number: record.recordNo }) });
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
    }
  };

  const activate = async ({ reason, signatureToken }: { reason: string; signatureToken: string }) => {
    setBusy(true);
    try {
      onRecord(await onlineRecordApi.activateChain(record.id, { reason, signatureToken }));
      showToast({ type: "success", title: tr("Signing started"), message: trFormat("The signature chain of online record {number} is now active.", { number: record.recordNo }) });
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
      setActivating(false);
    }
  };

  const replace = async ({ reason, signatureToken }: { reason: string; signatureToken: string }) => {
    if (!replacing) return;
    setBusy(true);
    try {
      onRecord(await onlineRecordApi.replaceSigner(record.id, replacing.stepNo, { userId: replacement, reason, signatureToken }));
      showToast({ type: "success", title: tr("Signer replaced"), message: trFormat("Box {no} now has a new signer.", { no: replacing.stepNo }) });
    } catch (e) {
      showToast({ type: "error", title: tr("Not completed"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
      setSigningReplacement(false);
      setReplacing(undefined);
      setReplacement("");
    }
  };

  const people = (r: Row) => [{ value: UPDATER, label: "Whoever updates the record" }, ...(r.who && r.who !== UPDATER ? [{ value: r.who, label: r.whoName || found.current.get(r.who) || r.who, raw: true }] : [])];
  const orders = rows.map((_, i) => ({ value: String(i + 1), label: String(i + 1), raw: true }));

  const setupColumns: DataTableColumn<Row>[] = [
    { id: "box", header: tr("Box"), label: tr("Box"), cellClassName: "whitespace-nowrap", cell: (r) => trFormat("Box {no}", { no: r.stepNo }) },
    { id: "order", header: tr("Signing order"), label: tr("Signing order"), cellClassName: "min-w-24", cell: (r) => <Select aria-label={trFormat("Signing order of box {no}", { no: r.stepNo })} value={String(r.orderNo)} options={orders} onChange={(v) => change(r.stepNo, { orderNo: Number(v) })} /> },
    { id: "who", header: tr("Who signs"), label: tr("Who signs"), cellClassName: "min-w-64", cell: (r) => (
      <Select aria-label={trFormat("Who signs box {no}", { no: r.stepNo })} value={r.who} enableSearch options={people(r)} onSearch={searchPeople}
        onChange={(v) => change(r.stepNo, { who: String(v), whoName: String(v) === UPDATER ? "" : (found.current.get(String(v)) ?? "") })} />
    ) },
  ];

  // the tab is not looked at: only while the signatures are being set up it stays, for its buttons in the footer
  if (!visible && !settingUp) return null;
  if (settingUp) {
    return (
      <section aria-label={tr("Signatures")} className="space-y-3" hidden={!visible}>
        {footer && createPortal(
          <>
            <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" loading={reading} disabled={busy} onClick={() => { reveal(); void read(); }}>{tr("Read the File Again")}</Button>
            {!problem && complete && !saved && <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" disabled={busy} onClick={() => { reveal(); void save(); }}>{tr("Save Signatures")}</Button>}
            {!problem && complete && saved && <Button size="sm" className="whitespace-nowrap" disabled={busy} onClick={() => { reveal(); setActivating(true); }}>{tr("Activate Signature Chain")}</Button>}
          </>,
          footer,
        )}
        {problem && <p role="alert" className="text-sm text-red-700">{onlineRecordBoxProblem(problem)}</p>}
        <DataTable
          rows={rows}
          columns={setupColumns}
          getRowKey={(r) => r.stepNo}
          emptyState={<TableEmptyState title={tr("No signature box in the file yet")} description={tr("Open the editor and insert at least two boxes.")} />}
        />
        <ESignatureModal isOpen={activating} onClose={() => setActivating(false)} onConfirm={activate} meaningCode="ONLINE_RECORD_CHAIN_ACTIVATED" targetDetails={{ code: record.recordNo, title: record.name }} />
      </section>
    );
  }

  if (chain.status === "NONE") {
    return (
      <p role="status" className="text-sm text-slate-600">
        {tr("This record has no signature boxes yet. They are needed before the first update: the last signature approves it.")}{" "}
        {work && can.setUpSignatures && tr("Use Set Up Signatures to put boxes into the file and name who signs each of them.")}
      </p>
    );
  }

  // the chain is in force: the signatures of the version being updated, else of the approved one
  const shown = working && working.kind !== "SETUP" ? working : current;
  const signed = (stepNo: number) => shown?.signatures.find((s) => s.stepNo === stepNo);
  const columns: DataTableColumn<ChainStep>[] = [
    { id: "order", header: tr("Signing order"), label: tr("Signing order"), cellClassName: "whitespace-nowrap", cell: (s) => s.orderNo },
    { id: "box", header: tr("Box"), label: tr("Box"), cellClassName: "whitespace-nowrap", cell: (s) => trFormat("Box {no}", { no: s.stepNo }) },
    { id: "who", header: tr("Who signs"), label: tr("Who signs"), cellClassName: "whitespace-nowrap", cell: (s) => (s.updater ? tr("Whoever updates the record") : s.userName) },
    { id: "status", header: tr("Status"), label: tr("Status"), cellClassName: "whitespace-nowrap", cell: (s) => {
      const done = signed(s.stepNo);
      if (done) return <span className="inline-flex flex-wrap items-center gap-2"><Badge size="sm" color={statusColor("APPROVED")}>{tr("Signed")}</Badge><span className="text-xs text-slate-600">{done.userName} · {formatDateTime(done.signedAt)}</span></span>;
      if (working?.status === "PENDING_APPROVAL" && chain.nextStepNo === s.stepNo) return <Badge size="sm" color={statusColor("PENDING")}>{tr("Waiting for the signature")}</Badge>;
      return <Badge size="sm" color={statusColor("NOT_STARTED")}>{tr("Not yet")}</Badge>;
    } },
    ...(work && can.replaceSigner ? [{ id: "action", header: "", label: tr("Replace Signer"), locked: true, cellClassName: "whitespace-nowrap text-right",
      cell: (s: ChainStep) => s.updater ? null : <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" aria-label={trFormat("Replace the signer of box {no}", { no: s.stepNo })} onClick={() => { setReplacement(""); setReplacing(s); }}>{tr("Replace Signer")}</Button> }] : []),
  ];

  return (
    <section aria-label={tr("Signatures")} className="space-y-3">
      {shown && <p className="text-sm text-slate-700">{trFormat("Signatures of version {no}", { no: shown.versionNo })}</p>}
      <DataTable rows={chain.steps} columns={columns} getRowKey={(s) => s.stepNo} />

      <FormModal isOpen={Boolean(replacing) && !signingReplacement} onClose={() => setReplacing(undefined)} title={tr("Replace Signer")} confirmText={tr("Continue to Sign")} confirmDisabled={!replacement || busy} onConfirm={() => setSigningReplacement(true)}>
        <p className="mb-2 text-sm text-slate-600">{replacing && trFormat("Box {no}: {name} is replaced by", { no: replacing.stepNo, name: replacing.userName ?? "" })}</p>
        <Select label={tr("New signer")} value={replacement} enableSearch options={replacement ? [{ value: replacement, label: found.current.get(replacement) ?? replacement, raw: true }] : []} onSearch={searchPeople} onChange={(v) => setReplacement(String(v))} />
        <p className="mt-2 text-xs text-slate-500">{tr("Signatures already made keep the name of the person who signed.")}</p>
      </FormModal>
      <ESignatureModal isOpen={signingReplacement} onClose={() => setSigningReplacement(false)} onConfirm={replace} meaningCode="ONLINE_RECORD_SIGNER_REPLACED" targetDetails={{ code: record.recordNo, title: record.name }} />
    </section>
  );
}
