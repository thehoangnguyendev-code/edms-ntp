import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconPencil, IconPin, IconPinned, IconPinnedOff, IconTrash } from "@tabler/icons-react";
import { assistantApi, type AssistantConversation } from "@/api/assistant";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";
import { useDebounce } from "@/hooks/useDebounce";
import { tr, trFormat } from "@/i18n";
import { formatDateTime } from "@/utils/format";

const PAGE = 20;
/** As long as the server takes. */
const MAX_NAME = 80;
const ROW_BUTTON = "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700";

/** The person's earlier conversations: searched and paged by the server. */
export const AssistantHistory: React.FC<{ current: string | null; onOpen: (id: string) => void; onDeleted: (id: string) => void }> = ({ current, onOpen, onDeleted }) => {
  const [search, setSearch] = useState("");
  const query = useDebounce(search, 400);
  const [rows, setRows] = useState<AssistantConversation[]>([]);
  const [page, setPage] = useState({ number: 0, total: 0 });
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [deleting, setDeleting] = useState<AssistantConversation | null>(null);
  /** The conversation whose name is being typed. */
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  // an answer to an earlier search that comes late is dropped
  const latest = useRef(0);

  const load = useCallback(async (number: number) => {
    const request = ++latest.current;
    setState("loading");
    try {
      const found = await assistantApi.conversations({ search: query.trim(), page: number, limit: PAGE });
      if (request !== latest.current) return;
      setRows((previous) => (number === 1 ? found.data : [...previous, ...found.data]));
      setPage({ number, total: found.pagination.totalPages });
      setState("ready");
    } catch {
      if (request !== latest.current) return;
      if (number === 1) {
        setRows([]);
        setPage({ number: 0, total: 0 });
      }
      setState("failed");
    }
  }, [query]);

  useEffect(() => { void load(1); }, [load]);

  const name = (conversation: AssistantConversation) => conversation.title || tr("Attachment question");

  const remove = async (conversation: AssistantConversation) => {
    try {
      await assistantApi.remove(conversation.id);
      onDeleted(conversation.id);
      // read again, so the pages after the removed one stay whole
      await load(1);
    } catch {
      setState("failed");
    }
  };

  // read again after a change: a pin moves the row
  const change = async (id: string, body: { title?: string; pinned?: boolean }) => {
    try {
      await assistantApi.change(id, body);
      await load(1);
    } catch {
      setState("failed");
    }
  };

  const rename = (conversation: AssistantConversation) => {
    const title = renaming?.title.trim();
    setRenaming(null);
    if (title && title !== conversation.title) void change(conversation.id, { title });
  };

  return (
    <div className="space-y-2">
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Search conversations")} aria-label={tr("Search conversations")}
        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none" />
      {state === "ready" && rows.length === 0 && <p className="text-xs text-slate-500">{query.trim() ? tr("No conversation matches.") : tr("No earlier conversation.")}</p>}
      <ul className="space-y-1">
        {rows.map((conversation) => (
          <li key={conversation.id} data-table-row={conversation.id}
            className={`flex items-center gap-1 rounded-lg border bg-white ${conversation.id === current ? "border-emerald-500" : "border-slate-200"}`}>
            {renaming?.id === conversation.id ? (
              <input autoFocus value={renaming.title} maxLength={MAX_NAME} aria-label={tr("Conversation name")}
                onChange={(event) => setRenaming({ id: conversation.id, title: event.target.value })}
                onBlur={() => setRenaming(null)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); rename(conversation); }
                  if (event.key === "Escape") { event.stopPropagation(); setRenaming(null); }
                }}
                className="m-1 h-9 min-w-0 flex-1 rounded-lg border border-emerald-500 bg-white px-2 text-xs text-slate-800 focus:outline-none" />
            ) : (
              <button type="button" onClick={() => onOpen(conversation.id)} className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left hover:bg-slate-50">
                <span className="flex min-w-0 items-center gap-1 text-xs font-medium text-slate-800">
                  {conversation.pinned && <IconPinned className="h-3 w-3 shrink-0 text-emerald-600" aria-label={tr("Pinned")} />}
                  <span className="truncate">{name(conversation)}</span>
                </span>
                <span className="block text-2xs text-slate-500">{formatDateTime(conversation.updatedAt)}</span>
              </button>
            )}
            <div className="mr-1 flex shrink-0">
              <Tooltip label={conversation.pinned ? tr("Unpin") : tr("Pin")}>
                <button type="button" aria-label={trFormat(conversation.pinned ? "Unpin {name}" : "Pin {name}", { name: name(conversation) })}
                  onClick={() => void change(conversation.id, { pinned: !conversation.pinned })} className={ROW_BUTTON}>
                  {conversation.pinned ? <IconPinnedOff className="h-4 w-4" /> : <IconPin className="h-4 w-4" />}
                </button>
              </Tooltip>
              <Tooltip label={tr("Rename")}>
                <button type="button" aria-label={trFormat("Rename {name}", { name: name(conversation) })} onClick={() => setRenaming({ id: conversation.id, title: conversation.title })} className={ROW_BUTTON}>
                  <IconPencil className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip label={tr("Delete")}>
                <button type="button" aria-label={trFormat("Delete {name}", { name: name(conversation) })} onClick={() => setDeleting(conversation)}
                  className={`${ROW_BUTTON} hover:!bg-red-50 hover:!text-red-600`}>
                  <IconTrash className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          </li>
        ))}
      </ul>
      {state === "loading" && <p className="text-xs text-slate-500">{tr("Loading...")}</p>}
      {state === "failed" && (
        <p className="text-xs text-red-600">{tr("The conversations could not be loaded.")} <button type="button" className="underline" onClick={() => void load(1)}>{tr("Try again")}</button></p>
      )}
      {state === "ready" && page.number < page.total && <button type="button" className="text-xs text-emerald-700 underline" onClick={() => void load(page.number + 1)}>{tr("Show more")}</button>}
      <AlertModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) void remove(target);
        }}
        type="warning"
        title={tr("Delete this conversation?")}
        description={<p className="text-sm text-slate-600">{tr("Its questions, answers and images are deleted for good.")}</p>}
        confirmText="Delete"
      />
    </div>
  );
};
