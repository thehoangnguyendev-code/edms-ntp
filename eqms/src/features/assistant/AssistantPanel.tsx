import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Send, X } from "lucide-react";
import { assistantApi, type AssistantAnswer, type AssistantItem, type AssistantSetupStep } from "@/api/assistant";
import { Badge } from "@/components/ui/badge/Badge";
import { Button } from "@/components/ui/button/Button";
import { Drawer } from "@/components/ui/drawer/Drawer";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePermissions } from "@/hooks/usePermissions";
import { tr } from "@/i18n";
import { IconCornerDownLeft, IconX } from "@tabler/icons-react";

type Turn = { question: string; answer?: AssistantAnswer; failed?: boolean };

const prettify = (code: string) => code.toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

/** What has to be there first. Open when the question asked for it, else one line to open it. */
const SetupSteps: React.FC<{ steps: AssistantSetupStep[]; asked?: boolean; onNavigate?: () => void }> = ({ steps, asked, onNavigate }) => {
  const [open, setOpen] = useState(Boolean(asked));
  if (steps.length === 0) return asked ? <p className="text-slate-500">{tr("There is no setup information for this action yet.")}</p> : null;
  return (
    <div className="space-y-1">
      <button type="button" aria-expanded={open} className="text-xs font-medium text-emerald-700 underline" onClick={() => setOpen((v) => !v)}>{tr("What must be set up first")}</button>
      {open && (
        <ol className="list-decimal space-y-1 pl-4">
          {steps.map((step) => (
            <li key={step.text}>
              {tr(step.text)}
              {step.nothingSetUp && <span className="font-medium text-amber-700"> {tr("None is set up yet.")}</span>}
              {step.path && <Link to={step.path} onClick={onNavigate} className="block text-2xs text-emerald-700 underline">{step.screen.map((name) => tr(name)).join(" › ")}</Link>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

const AnswerItem: React.FC<{ item: AssistantItem; explain?: boolean; asksSetup?: boolean; onNavigate?: () => void }> = ({ item, explain, asksSetup, onNavigate }) => {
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
      <SetupSteps steps={item.setup ?? []} asked={asksSetup} onNavigate={onNavigate} />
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

const AnswerList: React.FC<{ items: AssistantItem[]; explain?: boolean; asksSetup?: boolean; onNavigate?: () => void }> = ({ items, explain, asksSetup, onNavigate }) => {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 1);
  return (
    <>
      {shown.map((item) => <AnswerItem key={`${item.objectType}|${item.actionCode}|${item.permissionCode}`} item={item} explain={explain} asksSetup={asksSetup} onNavigate={onNavigate} />)}
      {!all && items.length > 1 && <button type="button" className="text-xs text-emerald-700 underline" onClick={() => setAll(true)}>{tr("Show other matches")} ({items.length - 1})</button>}
    </>
  );
};

/** The same width, easing and length as the pinned notification list, whose place it takes. */
const PANEL_WIDTH = 380;
const EDGE_EASE = [0.22, 1, 0.36, 1] as const;
const EDGE_DURATION = 0.56;

/**
 * The assistant (plan step 8): ask what is needed to do something; it explains from the live rules and never acts. Opened from the top bar,
 * only with security.assistant.use. On a wide screen (`side`) it is a column that moves as the pinned notification list does, below that a
 * box under the top bar, and on a phone the shared bottom sheet (as the filters). It stays mounted when closed, so the conversation is still there.
 */
export const AssistantPanel: React.FC<{ open: boolean; side?: boolean; onClose: () => void }> = ({ open, side, onClose }) => {
  const { hasPermission } = usePermissions();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const reduceMotion = useReducedMotion();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [turns, open]);
  // not on a phone: the keyboard would cover half of the sheet before anything is read
  useEffect(() => { if (open && !isMobile) input.current?.focus({ preventScroll: true }); }, [open, isMobile]);
  useEffect(() => {
    if (!open || isMobile) return; // the sheet closes itself with Escape
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, isMobile, onClose]);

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

  // a link inside a box or a full screen would stay over the page it opens
  const onNavigate = side && !isMobile ? undefined : onClose;

  const conversation = (
    <>
      {turns.length === 0 && <p className="text-xs text-slate-500">{tr("Ask what is needed to do something, for example: I want to approve a document.")}</p>}
      {turns.map((turn, index) => (
        <div key={index} className="space-y-2">
          <p className="ml-8 rounded-lg bg-emerald-600 px-3 py-2 text-xs text-white">{turn.question}</p>
          {turn.failed && <p className="text-xs text-red-600">{tr("The assistant could not answer. Try again.")}</p>}
          {turn.answer?.status === "NO_MATCH" && <p className="text-xs text-slate-600">{tr("I have no information about this. Try other words, for example the action and the record.")}</p>}
          {turn.answer?.status === "NOT_ALLOWED" && <p className="text-xs text-slate-600">{tr("You do not have permission to see this information.")}</p>}
          {turn.answer?.status === "OK" && turn.answer.kind && turn.answer.kind !== "CATALOGUE" && <AnswerSummary answer={turn.answer} />}
          {turn.answer?.status === "OK" && (!turn.answer.kind || turn.answer.kind === "CATALOGUE") && turn.answer.items.length > 0 && <AnswerList items={turn.answer.items} explain={turn.answer.explain} asksSetup={turn.answer.asksSetup} onNavigate={onNavigate} />}
        </div>
      ))}
      <div ref={end} />
    </>
  );

  const askForm = (
    <form onSubmit={send} className="flex w-full items-center gap-2">
      <input ref={input} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={tr("I want to...")} aria-label={tr("Ask the assistant")}
        className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus:border-emerald-500 focus:outline-none" />
      <Button type="submit" size="sm" disabled={busy || !text.trim()} aria-label={tr("Send")}><IconCornerDownLeft className="h-4 w-4" /></Button>
    </form>
  );

  if (isMobile) {
    return (
      <Drawer open={open} title={tr("Assistant")} onClose={onClose} footer={askForm}>
        <div className="space-y-3" data-testid="assistant-panel">{conversation}</div>
      </Drawer>
    );
  }

  const content = (
    <div className="flex h-full min-h-0 flex-col" data-testid="assistant-panel">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h3 className="text-lg font-bold leading-tight tracking-tight text-slate-900">{tr("Assistant")}</h3>
        <button type="button" aria-label={tr("Close")} onClick={onClose}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-600">
          <IconX className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3 custom-scrollbar">{conversation}</div>
      <div className="shrink-0 border-t border-slate-100 bg-white px-4 py-2.5">{askForm}</div>
    </div>
  );

  if (side) {
    return (
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="assistant-dock"
            initial={reduceMotion ? false : { width: 0, opacity: 0 }}
            animate={{ width: PANEL_WIDTH, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { width: 0, opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { width: { duration: EDGE_DURATION, ease: EDGE_EASE }, opacity: { duration: 0.32, ease: "easeOut" } }}
            className="relative z-10 h-full shrink-0 shadow-[-12px_0_32px_-12px_rgba(15,23,42,0.3)]"
          >
            <aside aria-label={tr("Assistant")} className="relative h-full w-full overflow-hidden border-l border-slate-300 bg-white">
              {/* the inner box keeps its width while the column grows, so nothing re-wraps during the slide */}
              <div className="h-full" style={{ width: PANEL_WIDTH }}>{content}</div>
            </aside>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div key="assistant-box" role="dialog" aria-label={tr("Assistant")}
          initial={{ opacity: 0, scale: 0.95, y: -10, transformOrigin: "top right" }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -10 }}
          transition={{ type: "spring", bounce: 0, duration: 0.25 }}
          className="fixed right-2 top-[calc(3.5rem+env(safe-area-inset-top,0px)+4px)] z-50 flex h-[32rem] max-h-[80vh] w-[min(380px,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_16px_48px_-8px_rgba(15,23,42,0.35),0_4px_12px_-2px_rgba(15,23,42,0.12)]">
          {content}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
