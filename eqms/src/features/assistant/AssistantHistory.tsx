import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconTrash } from "@tabler/icons-react";
import { assistantApi, type AssistantConversation } from "@/api/assistant";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useDebounce } from "@/hooks/useDebounce";
import { tr, trFormat } from "@/i18n";
import { formatDateTime } from "@/utils/format";

const PAGE = 20;

/** The person's earlier conversations: searched and paged by the server. */
export const AssistantHistory: React.FC<{ current: string | null; onOpen: (id: string) => void; onDeleted: (id: string) => void }> = ({ current, onOpen, onDeleted }) => {
  const [search, setSearch] = useState("");
  const query = useDebounce(search, 400);
  const [rows, setRows] = useState<AssistantConversation[]>([]);
  const [page, setPage] = useState({ number: 0, total: 0 });
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [deleting, setDeleting] = useState<AssistantConversation | null>(null);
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
      if (request === latest.current) setState("failed");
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

  return (
    <div className="space-y-2">
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Search conversations")} aria-label={tr("Search conversations")}
        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none" />
      {state === "ready" && rows.length === 0 && <p className="text-xs text-slate-500">{query.trim() ? tr("No conversation matches.") : tr("No earlier conversation.")}</p>}
      <ul className="space-y-1">
        {rows.map((conversation) => (
          <li key={conversation.id} data-table-row={conversation.id}
            className={`flex items-center gap-1 rounded-lg border bg-white ${conversation.id === current ? "border-emerald-500" : "border-slate-200"}`}>
            <button type="button" onClick={() => onOpen(conversation.id)} className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left hover:bg-slate-50">
              <span className="block truncate text-xs font-medium text-slate-800">{name(conversation)}</span>
              <span className="block text-2xs text-slate-500">{formatDateTime(conversation.updatedAt)}</span>
            </button>
            <button type="button" aria-label={trFormat("Delete {name}", { name: name(conversation) })} onClick={() => setDeleting(conversation)}
              className="mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
              <IconTrash className="h-4 w-4" />
            </button>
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
