import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { assistantApi, type AssistantAnswer, type AssistantItem } from "@/api/assistant";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { usePermissions } from "@/hooks/usePermissions";
import { tr } from "@/i18n";

type Turn = { question: string; answer?: AssistantAnswer; failed?: boolean };

const prettify = (code: string) => code.toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const AnswerItem: React.FC<{ item: AssistantItem; explain?: boolean }> = ({ item, explain }) => {
  const [details, setDetails] = useState(false);
  const when = item.statuses.length > 0 && !item.statuses.includes("ANY") ? item.statuses.map(prettify).join(", ") : null;
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
      <p className="flex items-start justify-between gap-2 text-sm font-semibold text-slate-900">
        <span>{prettify(item.actionCode)} <span className="font-normal text-slate-500">· {prettify(item.objectType)}</span></span>
        <Badge color={item.held ? "emerald" : "amber"} size="xs">{item.held ? tr("You hold it") : tr("You do not hold it")}</Badge>
      </p>
      <p>{tr("Permission")}: <b>{item.permissionName ?? item.permissionCode}</b></p>
      {explain && (
        <p className="font-medium text-slate-800">
          {!item.held ? tr("You cannot do this because you do not hold this permission.") : item.requiredRelations.length > 0 ? tr("You hold the permission, but it works only on a record where you are named in the flow.") : tr("You hold the permission, so the permission is not what stops you; check the status of the record.")}
        </p>
      )}
      {when && <p>{tr("When the record is")}: {when}</p>}
      {item.requiredRelations.length > 0 && <p>{item.relationMatchRule === "ALL" ? tr("And all of") : tr("And one of")}: {item.requiredRelations.join(", ")}</p>}
      {item.forbiddenRelations.length > 0 && <p>{tr("But not")}: {item.forbiddenRelations.join(", ")}</p>}
      {item.grantingProfiles.length > 0 && <p>{tr("Access Profiles that give it")}: {item.grantingProfiles.join(", ")}</p>}
      <button type="button" className="text-2xs text-slate-500 underline" onClick={() => setDetails((v) => !v)}>{tr("Details")}</button>
      {details && <p className="text-2xs text-slate-400"><code>{item.permissionCode}</code> · {item.basis}</p>}
    </div>
  );
};

/** What an Access Profile gives, or what a person may do: one line per action, no detail card. */
const AnswerSummary: React.FC<{ answer: AssistantAnswer }> = ({ answer }) => {
  // one line per record: "Revision: Complete Approval, Reject Approval"
  const groups = new Map<string, string[]>();
  answer.items.forEach((item) => {
    const list = groups.get(item.objectType) ?? [];
    const action = prettify(item.actionCode);
    if (!list.includes(action)) list.push(action);
    groups.set(item.objectType, list);
  });
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
      <p className="text-sm font-semibold text-slate-900">
        {answer.kind === "PROFILE" ? tr("Access Profile") : tr("Person")}: {answer.subject}
      </p>
      {groups.size === 0 ? <p>{tr("No action in the catalogue is covered.")}</p> : (
        <ul className="space-y-1">
          {[...groups].map(([record, actions]) => (
            <li key={record}><span className="font-medium text-slate-900">{prettify(record)}</span>: {actions.join(", ")}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

const AnswerList: React.FC<{ items: AssistantItem[]; explain?: boolean }> = ({ items, explain }) => {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 1);
  return (
    <>
      {shown.map((item) => <AnswerItem key={`${item.objectType}|${item.actionCode}|${item.permissionCode}`} item={item} explain={explain} />)}
      {!all && items.length > 1 && <button type="button" className="text-xs text-emerald-700 underline" onClick={() => setAll(true)}>{tr("Show other matches")} ({items.length - 1})</button>}
    </>
  );
};

/** The assistant window (plan step 8): ask what is needed to do something; it explains from the live rules and never acts. Shown only with security.assistant.use. */
export const AssistantPopup: React.FC = () => {
  const { hasPermission } = usePermissions();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [turns, open]);

  if (!hasPermission("security.assistant.use")) return null;

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    setTurns((previous) => [...previous, { question }]);
    try {
      const answer = await assistantApi.ask(question);
      setTurns((previous) => previous.map((t, i) => (i === previous.length - 1 ? { ...t, answer } : t)));
    } catch {
      setTurns((previous) => previous.map((t, i) => (i === previous.length - 1 ? { ...t, failed: true } : t)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2" data-testid="assistant-popup">
      {open && (
        <section role="dialog" aria-label={tr("Assistant")} className="pointer-events-auto flex h-[30rem] max-h-[80vh] w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-xl">
          <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">{tr("Assistant")}</h2>
            <button type="button" aria-label={tr("Close")} className="text-slate-500 hover:text-slate-800" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {turns.length === 0 && <p className="text-xs text-slate-500">{tr("Ask what is needed to do something, for example: I want to approve a document.")}</p>}
            {turns.map((turn, index) => (
              <div key={index} className="space-y-2">
                <p className="ml-8 rounded-lg bg-emerald-600 px-3 py-2 text-xs text-white">{turn.question}</p>
                {turn.failed && <p className="text-xs text-red-600">{tr("The assistant could not answer. Try again.")}</p>}
                {turn.answer?.status === "NO_MATCH" && <p className="text-xs text-slate-600">{tr("I have no information about this. Try other words, for example the action and the record.")}</p>}
                {turn.answer?.status === "NOT_ALLOWED" && <p className="text-xs text-slate-600">{tr("You do not have permission to see this information.")}</p>}
                {turn.answer?.status === "OK" && turn.answer.kind && turn.answer.kind !== "CATALOGUE" && <AnswerSummary answer={turn.answer} />}
                {turn.answer?.status === "OK" && (!turn.answer.kind || turn.answer.kind === "CATALOGUE") && turn.answer.items.length > 0 && <AnswerList items={turn.answer.items} explain={turn.answer.explain} />}
              </div>
            ))}
            <div ref={end} />
          </div>
          <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-200 bg-white p-2">
            <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={tr("I want to...")} aria-label={tr("Ask the assistant")}
              className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus:border-emerald-500 focus:outline-none" />
            <Button type="submit" size="sm" disabled={busy || !text.trim()} aria-label={tr("Send")}><Send className="h-4 w-4" /></Button>
          </form>
        </section>
      )}
      <button type="button" aria-label={tr("Assistant")} aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700">
        <MessageCircle className="h-5 w-5" />
      </button>
    </div>
  );
};
