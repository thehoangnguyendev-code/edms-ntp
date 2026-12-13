import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconBooks, IconDatabase, IconTargetArrow } from "@tabler/icons-react";
import type { AssistantAnswer, AssistantItem, AssistantSetupStep, AssistantSource } from "@/api/assistant";
import { Badge } from "@/components/ui/badge/Badge";
import { tr } from "@/i18n";
import { screenPath } from "./screenPath";
import { AssistantText } from "./AssistantText";
import { spotlight } from "./spotlight";

const prettify = (code: string) => code.toLowerCase().split("_").map((w, i) => (w === "for" && i > 0 ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

/** What has to be there first: one line to open it. */
const SetupSteps: React.FC<{ steps: AssistantSetupStep[]; onNavigate?: () => void }> = ({ steps, onNavigate }) => {
  const [open, setOpen] = useState(false);
  if (steps.length === 0) return null;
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

/** The words of the AI service. */
const WrittenText: React.FC<{ text: string }> = ({ text }) => (
  <div className="space-y-1">
    <AssistantText text={text} />
    <p className="text-2xs text-amber-700">{tr("Written by AI. Check before you act.")}</p>
  </div>
);

const AnswerItem: React.FC<{ item: AssistantItem; onNavigate?: () => void }> = ({ item, onNavigate }) => {
  const [details, setDetails] = useState(false);
  const navigate = useNavigate();
  const when = item.statuses.length > 0 && !item.statuses.includes("ANY") ? item.statuses.map(prettify).join(", ") : null;
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-start justify-between gap-2 text-sm font-semibold text-slate-900">
        <span>{prettify(item.actionCode)} <span className="font-normal text-slate-500">· {prettify(item.objectType)}</span></span>
        <Badge color={item.held ? "emerald" : "amber"} size="xs">{item.held ? tr("You hold it") : tr("You do not hold it")}</Badge>
      </p>
      {item.places && item.places.length > 0 && (
        <ul className="space-y-1">
          {item.places.map((place) => (
            <li key={`${place.path}|${place.button}`}>
              <Link to={place.path} onClick={onNavigate} className="font-medium text-emerald-700 underline">{place.screen.map((name) => tr(name)).join(" › ")}</Link>
              <span className="block">{place.open ? tr("Open the record, then press") : tr("Press")} <b>{tr(place.button)}</b></span>
              <button type="button" className="mt-0.5 flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-2xs font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
                onClick={() => { navigate(place.path); onNavigate?.(); spotlight(tr(place.button)); }}>
                <IconTargetArrow className="h-3.5 w-3.5 text-emerald-600" />{tr("Take me there")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p>{tr("Permission")}: <b>{item.permissionName ?? item.permissionCode}</b></p>
      {item.heldThrough && item.heldThrough.length > 0 && <p>{tr("You hold it through the Access Profile")}: {item.heldThrough.join(", ")}</p>}
      {when && <p>{tr("When the record is")}: {when}</p>}
      {item.requiredRelations.length > 0 && <p>{item.relationMatchRule === "ALL" ? tr("And all of") : tr("And one of")}: {item.requiredRelations.join(", ")}</p>}
      {item.forbiddenRelations.length > 0 && <p>{tr("But not")}: {item.forbiddenRelations.join(", ")}</p>}
      {item.grantingProfiles.length > 0 && <p>{tr("Access Profiles that give it")}: {item.grantingProfiles.join(", ")}</p>}
      <SetupSteps steps={item.setup ?? []} onNavigate={onNavigate} />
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
    <div className="space-y-1.5">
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

const AnswerList: React.FC<{ items: AssistantItem[]; onNavigate?: () => void }> = ({ items, onNavigate }) => {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 1);
  return (
    <div className="space-y-2">
      {shown.map((item, index) => (
        <div key={`${item.objectType}|${item.actionCode}|${item.permissionCode}`} className={index > 0 ? "border-t border-slate-200 pt-2" : undefined}>
          <AnswerItem item={item} onNavigate={onNavigate} />
        </div>
      ))}
      {!all && items.length > 1 && <button type="button" className="text-xs text-emerald-700 underline" onClick={() => setAll(true)}>{tr("Show other matches")} ({items.length - 1})</button>}
    </div>
  );
};

/** The documents an answer was written from, each once with its pages. */
const Sources: React.FC<{ sources: AssistantSource[]; onNavigate?: () => void }> = ({ sources, onNavigate }) => {
  const documents = new Map<string, { source: AssistantSource; pages: number[] }>();
  sources.forEach((source) => {
    const found = documents.get(source.documentNumber) ?? { source, pages: [] };
    found.pages.push(source.page);
    documents.set(source.documentNumber, found);
  });
  return (
    <div className="space-y-1 border-t border-slate-200 pt-2">
      <p className="flex items-center gap-1.5 font-semibold text-slate-900"><IconBooks className="h-3.5 w-3.5 text-emerald-600" />{tr("Sources")}</p>
      <ul className="space-y-1">
        {[...documents.values()].map(({ source, pages }) => (
          <li key={source.documentNumber}>
            <Link to={source.path} onClick={onNavigate} className="font-medium text-emerald-700 underline">{source.documentNumber}</Link> {source.title}
            <span className="text-slate-400"> · {tr("page")} {pages.sort((a, b) => a - b).join(", ")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** The screens whose data was read for the answer, each linked where the menu has it. */
const Screens: React.FC<{ names: string[]; onNavigate?: () => void }> = ({ names, onNavigate }) => (
  <div className="space-y-1 border-t border-slate-200 pt-2">
    <p className="flex items-center gap-1.5 font-semibold text-slate-900"><IconDatabase className="h-3.5 w-3.5 text-emerald-600" />{tr("Screens read")}</p>
    <ul aria-label={tr("Screens read")} className="flex flex-wrap gap-1.5">
      {[...new Set(names)].map((name) => {
        const path = screenPath(name);
        return (
          <li key={name}>
            {path
              ? <Link to={path} onClick={onNavigate} className="block rounded-lg border border-slate-200 px-2 py-1 text-2xs font-medium text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50">{tr(name)}</Link>
              : <span className="block rounded-lg bg-slate-100 px-2 py-1 text-2xs text-slate-600">{tr(name)}</span>}
          </li>
        );
      })}
    </ul>
  </div>
);

/** Why there is no answer. */
const NO_ANSWER: Record<string, string> = {
  OUT_OF_SCOPE: "I only answer questions about using this system.",
  NOT_ALLOWED: "You do not have permission to see this information.",
  NOT_CONFIGURED: "The assistant is not set up yet. An administrator adds an AI provider and its API key in the configuration, under Integrations.",
  LIMIT_REACHED: "You have reached today’s number of questions. Ask again tomorrow.",
  AI_FAILED: "The AI service did not answer. Try again.",
};

/** The inside of the assistant's bubble. */
export const AssistantAnswerView: React.FC<{ answer: AssistantAnswer; onNavigate?: () => void }> = ({ answer, onNavigate }) => {
  if (answer.status !== "OK") return <p>{tr(NO_ANSWER[answer.status] ?? "The assistant could not answer. Try again.")}</p>;
  if (answer.kind && answer.kind !== "CATALOGUE") return <AnswerSummary answer={answer} />;
  return (
    <>
      {answer.text && <WrittenText text={answer.text} />}
      {answer.sources && answer.sources.length > 0 && <Sources sources={answer.sources} onNavigate={onNavigate} />}
      {answer.lookups && answer.lookups.length > 0 && <Screens names={answer.lookups} onNavigate={onNavigate} />}
      {answer.items.length > 0 && <div className={answer.text ? "border-t border-slate-200 pt-2" : undefined}><AnswerList items={answer.items} onNavigate={onNavigate} /></div>}
    </>
  );
};
