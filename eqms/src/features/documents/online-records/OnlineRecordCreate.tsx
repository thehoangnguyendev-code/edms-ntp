import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button/Button";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { FormField } from "@/components/ui/form/responsiveForm";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { FormModal } from "@/components/ui/modal/FormModal";
import { MultiSelect } from "@/components/ui/select/MultiSelect";
import { useToast } from "@/components/ui/toast/Toast";
import { Input } from "@/components/training/trainingFields";
import { metadataApi } from "@/api/metadata";
import { ROUTES } from "@/config/routes";
import { useNavigateWithLoading } from "@/hooks/useNavigateWithLoading";
import { tr, trFormat } from "@/i18n";
import { onlineRecordApi, onlineRecordError, type OnlineRecordCreateOptions } from "./onlineRecordApi";

type Person = { id: string; fullName: string };

/**
 * "Create Record" on an Effective document (DEC-DOC-2026-12-06-07): a copy of the Word file of the Effective revision becomes a record. The person asks for the name, who updates it and
 * whether it only takes additions; who signs is set up on the record afterwards. It shows nothing unless the person may, the type of the document allows it and the file can be copied.
 * A document that already has a record asks first, because most documents need one.
 */
export function OnlineRecordCreate({ documentId }: { documentId: string }) {
  const { showToast } = useToast();
  const { navigateTo } = useNavigateWithLoading();
  const [options, setOptions] = useState<OnlineRecordCreateOptions>();
  const [asking, setAsking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [updaters, setUpdaters] = useState<Person[]>([]);
  const [appendOnly, setAppendOnly] = useState(false);
  const found = useRef(new Map<string, Person>());

  useEffect(() => {
    let active = true;
    onlineRecordApi.createOptions(documentId).then((o) => active && setOptions(o)).catch(() => undefined); // a person the server refuses sees nothing of it
    return () => { active = false; };
  }, [documentId]);

  const searchPeople = useCallback(async (search: string) => {
    const page = await metadataApi.getUsersLookupPaged({ page: 1, limit: 20, search });
    return page.data.map((u) => {
      found.current.set(String(u.id), { id: String(u.id), fullName: u.fullName });
      return { value: String(u.id), label: u.employeeCode ? `${u.fullName} (${u.employeeCode})` : u.fullName };
    });
  }, []);

  if (!options?.canCreate) return null;
  const first = options.records.length === 0;

  const start = () => {
    setName("");
    setUpdaters([]);
    setAppendOnly(false);
    if (first) setCreating(true);
    else setAsking(true);
  };

  const create = async () => {
    setBusy(true);
    try {
      const record = await onlineRecordApi.create({ documentId, name: name.trim(), updaterUserIds: updaters.map((p) => p.id), appendOnly });
      setCreating(false);
      navigateTo(ROUTES.DOCUMENTS.ONLINE_RECORD_WORK(record.id));
    } catch (e) {
      showToast({ type: "error", title: tr("The record was not created"), message: onlineRecordError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" type="button" onClick={start}>{tr("Create Record")}</Button>

      <AlertModal
        isOpen={asking}
        type="warning"
        title={tr("This document already has a record")}
        description={(
          <div className="space-y-2 text-left">
            <p>{trFormat("{no} record(s) were made from this document: ", { no: options.records.length })}</p>
            <ul className="list-disc pl-5">
              {options.records.map((r) => <li key={r.id}>{r.recordNo} · {r.name}</li>)}
            </ul>
            <p>{tr("Make another one only when it is for something else, for example another instrument.")}</p>
          </div>
        )}
        confirmText={tr("Continue")}
        showCancel
        onClose={() => setAsking(false)}
        onConfirm={() => { setAsking(false); setCreating(true); }}
      />

      <FormModal
        isOpen={creating}
        onClose={() => setCreating(false)}
        title={tr("Create Record")}
        confirmText={tr("Create")}
        confirmDisabled={busy || updaters.length === 0 || (!first && !name.trim())}
        onConfirm={() => void create()}
      >
        <div className="space-y-4">
          <FormField label={tr("Record Name")} required={!first} hint={first ? tr("Leave empty to use the name of the document.") : tr("For example the instrument or the system the record is about.")}>
            <Input value={name} maxLength={255} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <MultiSelect
            label={tr("Who updates the record")}
            value={updaters.map((p) => p.id)}
            searchPlaceholder={tr("Search a name or an employee code…")}
            options={updaters.map((p) => ({ value: p.id, label: p.fullName }))}
            onSearch={searchPeople}
            onChange={(values) => setUpdaters(values.map((v) => updaters.find((p) => p.id === String(v)) ?? found.current.get(String(v)) ?? { id: String(v), fullName: String(v) }))}
          />
          <div>
            <Checkbox label="Additions only" labelClassName="normal-case" checked={appendOnly} onChange={setAppendOnly} />
            <p className="pl-7 text-xs text-slate-500">{tr("Approved content cannot be changed or removed, for example in a logbook.")}</p>
          </div>
        </div>
      </FormModal>
    </>
  );
}
