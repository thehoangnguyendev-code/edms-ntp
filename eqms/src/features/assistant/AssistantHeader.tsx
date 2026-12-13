import React, { useState } from "react";
import { IconCheck, IconChevronDown, IconEdit, IconLayoutSidebarRight, IconPinned, IconPlus, IconSearch, IconSettings2, IconSparkles, IconX } from "@tabler/icons-react";
import { assistantApi, type AssistantConversation, type AssistantExportFormat } from "@/api/assistant";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";
import { tr } from "@/i18n";
import { formatDateTime } from "@/utils/format";
import { AssistantMenu, MENU_ITEM, MENU_TITLE } from "./AssistantMenu";

/** What opening the assistant shows. */
export type Start = "latest" | "new";

export const HEADER_BUTTON = "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 aria-pressed:bg-slate-100 aria-pressed:text-emerald-600";

/** The title of the conversation, which opens the recent ones. */
export const ConversationSwitcher: React.FC<{
  title: string;
  current: string | null;
  busy: boolean;
  onOpen: (id: string) => void;
  onAll: () => void;
}> = ({ title, current, busy, onOpen, onAll }) => {
  const [recent, setRecent] = useState<AssistantConversation[] | "failed" | null>(null);
  // The list shown last stays while the new one is read, so the box does not jump from one line to full height.
  const load = () => {
    setRecent((shown) => (Array.isArray(shown) ? shown : null));
    assistantApi.conversations({ search: "", page: 1, limit: 5 }).then((found) => setRecent(found?.data ?? []), () => setRecent("failed"));
  };

  return (
    <AssistantMenu tooltip label={tr("Recent conversations")} align="left" width="w-72" disabled={busy} onOpen={load}
      className="group flex max-w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:opacity-60 aria-expanded:bg-slate-100"
      button={<>
        <IconSparkles className="h-4 w-4 shrink-0 text-emerald-600" />
        <span className="truncate">{title}</span>
        <IconChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-aria-expanded:rotate-180 motion-reduce:transition-none" />
      </>}>
      {(close) => (
        <>
          <p className={MENU_TITLE}>{tr("Recent")}</p>
          {recent === null && <p className="px-2.5 py-2 text-xs text-slate-500">{tr("Loading...")}</p>}
          {recent === "failed" && <p className="px-2.5 py-2 text-xs text-red-600">{tr("The conversations could not be loaded.")}</p>}
          {Array.isArray(recent) && recent.length === 0 && <p className="px-2.5 py-2 text-xs text-slate-500">{tr("No earlier conversation.")}</p>}
          {Array.isArray(recent) && recent.map((conversation) => (
            <button key={conversation.id} type="button" onClick={() => { close(); onOpen(conversation.id); }}
              className={`${MENU_ITEM} flex-col !items-start !gap-0.5 hover:!bg-emerald-50 focus-visible:!bg-emerald-50 ${conversation.id === current ? "bg-slate-100" : ""}`}>
              <span className="flex w-full min-w-0 items-center gap-1 font-medium text-slate-900">
                {conversation.pinned && <IconPinned className="h-3 w-3 shrink-0 text-emerald-600" aria-label={tr("Pinned")} />}
                <span className="truncate">{conversation.title || tr("Attachment question")}</span>
              </span>
              <span className="block text-2xs text-slate-500">{formatDateTime(conversation.updatedAt)}</span>
            </button>
          ))}
          <button type="button" className={`${MENU_ITEM} !justify-center border-t border-slate-100 text-emerald-700`} onClick={() => { close(); onAll(); }}>
            {tr("Search all conversations")}
          </button>
        </>
      )}
    </AssistantMenu>
  );
};

const Check: React.FC<{ on: boolean }> = ({ on }) => <IconCheck className={`h-4 w-4 shrink-0 text-emerald-600 ${on ? "" : "invisible"}`} />;

/** The buttons at the right of the header. float is offered only where the assistant can be a column. */
export const AssistantTools: React.FC<{
  busy: boolean;
  floating: boolean | null;
  sources: boolean;
  start: Start;
  hasTurns: boolean;
  canDelete: boolean;
  onFloat: () => void;
  onNew: () => void;
  onSources: () => void;
  onStart: (start: Start) => void;
  onCopy: () => void;
  onDelete: () => void;
  onClose?: () => void;
  /** Opens or closes the search; null when there is nothing on the screen to search. */
  find: { on: boolean; toggle: () => void } | null;
  onExport: (format: AssistantExportFormat) => void;
}> = ({ busy, floating, sources, start, hasTurns, canDelete, onFloat, onNew, onSources, onStart, onCopy, onDelete, onClose, find, onExport }) => (
  <>
    {floating !== null && (
      <Tooltip label={tr("Keep at the side")}>
        <button type="button" aria-label={tr("Keep at the side")} aria-pressed={!floating} onClick={onFloat} className={HEADER_BUTTON}>
          <IconLayoutSidebarRight className="h-4 w-4" />
        </button>
      </Tooltip>
    )}
    {find && (
      <Tooltip label={tr("Search in conversation")}>
        <button type="button" aria-label={tr("Search in conversation")} aria-pressed={find.on} onClick={find.toggle} className={HEADER_BUTTON}>
          <IconSearch className="h-4 w-4" />
        </button>
      </Tooltip>
    )}
    <Tooltip label={tr("New conversation")}>
      <button type="button" aria-label={tr("New conversation")} disabled={busy} onClick={onNew} className={HEADER_BUTTON}>
        <IconPlus className="h-4 w-4" />
      </button>
    </Tooltip>
    <AssistantMenu tooltip label={tr("Chat settings")} className={`${HEADER_BUTTON} aria-expanded:bg-slate-100`} button={<IconSettings2 className="h-4 w-4" />}>
      {(close) => (
        <>
          <p className={MENU_TITLE}>{tr("Answers")}</p>
          <button type="button" role="switch" aria-checked={sources} aria-label={tr("Show sources")} className={MENU_ITEM} onClick={onSources}>
            <span>
              <span className="block">{tr("Show sources")}</span>
              <span className="block text-2xs text-slate-500">{tr("The screen, permission and conditions behind an answer")}</span>
            </span>
            <Check on={sources} />
          </button>
          <p className={`${MENU_TITLE} mt-1 border-t border-slate-100 pt-2`}>{tr("When the assistant opens")}</p>
          {([["latest", "Latest conversation"], ["new", "New conversation"]] as const).map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={start === value} className={MENU_ITEM} onClick={() => onStart(value)}>
              {tr(label)}<Check on={start === value} />
            </button>
          ))}
          <p className={`${MENU_TITLE} mt-1 border-t border-slate-100 pt-2`}>{tr("Chat")}</p>
          <button type="button" className={MENU_ITEM} disabled={!hasTurns} onClick={() => { close(); onCopy(); }}>{tr("Copy conversation")}</button>
          {([["MD", "Export as Markdown"], ["DOCX", "Export as Word"], ["PDF", "Export as PDF"]] as const).map(([format, label]) => (
            <button key={format} type="button" className={MENU_ITEM} disabled={!canDelete || busy} onClick={() => { close(); onExport(format); }}>{tr(label)}</button>
          ))}
          <button type="button" className={`${MENU_ITEM} !text-red-600 hover:!bg-red-50`} disabled={!canDelete || busy} onClick={() => { close(); onDelete(); }}>{tr("Delete conversation")}</button>
        </>
      )}
    </AssistantMenu>
    {onClose && (
      <Tooltip label={tr("Close")}>
        <button type="button" aria-label={tr("Close")} onClick={onClose} className={HEADER_BUTTON}>
          <IconX className="h-4 w-4" />
        </button>
      </Tooltip>
    )}
  </>
);
