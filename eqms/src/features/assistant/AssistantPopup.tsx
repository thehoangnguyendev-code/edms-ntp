import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { assistantApi, type AssistantAnswer, type AssistantItem } from "@/api/assistant";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { usePermissions } from "@/hooks/usePermissions";
import { tr } from "@/i18n";

type Turn = { question: string; answer?: AssistantAnswer; failed?: boolean };

const prettify = (code: string) => code.toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const AnswerItem: React.FC<{ item: AssistantItem }> = ({ item }) => {
  const [details, setDetails] = useState(false);
  const when = item.statuses.length > 0 && !item.statuses.includes("ANY") ? item.statuses.map(prettify).join(", ") : null;
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
      <p className="flex items-start justify-between gap-2 text-sm font-semibold text-slate-900">
        <span>{prettify(item.actionCode)} <span className="font-normal text-slate-500">· {prettify(item.objectType)}</span></span>
        <Badge color={item.held ? "emerald" : "amber"} size="xs">{item.held ? tr("You hold it") : tr("You do not hold it")}</Badge>
      </p>
      <p>{tr("Permission")}: <b>{item.permissionName ?? item.permissionCode}</b></p>
      {when && <p>{tr("When the record is")}: {when}</p>}
      {item.requiredRelations.length > 0 && <p>{item.relationMatchRule === "ALL" ? tr("And all of") : tr("And one of")}: {item.requiredRelations.join(", ")}</p>}
      {item.forbiddenRelations.length > 0 && <p>{tr("But not")}: {item.forbiddenRelations.join(", ")}</p>}
      {item.grantingProfiles.length > 0 && <p>{tr("Access Profiles that give it")}: {item.grantingProfiles.join(", ")}</p>}
      <button type="button" className="text-2xs text-slate-500 underline" onClick={() => setDetails((v) => !v)}>{tr("Details")}</button>
      {details && <p className="text-2xs text-slate-400"><code>{item.permissionCode}</code> · {item.basis}</p>}
    </div>
  );
};

const AnswerList: React.FC<{ items: AssistantItem[] }> = ({ items }) => {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 1);
  return (
    <>
      {shown.map((item) => <AnswerItem key={`${item.objectType}|${item.actionCode}|${item.permissionCode}`} item={item} />)}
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
                {turn.answer && turn.answer.items.length > 0 && <AnswerList items={turn.answer.items} />}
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
