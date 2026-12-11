import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IconArrowDown, IconArrowLeft, IconChecklist, IconX } from "@tabler/icons-react";
import { assistantApi, type AssistantState, type AssistantStoredTurn } from "@/api/assistant";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { Drawer } from "@/components/ui/drawer/Drawer";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { useAuth } from "@/contexts/AuthContext";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePermissions } from "@/hooks/usePermissions";
import { tr } from "@/i18n";
import { AssistantComposer } from "./AssistantComposer";
import { AssistantTools, ConversationSwitcher, HEADER_BUTTON, type Start } from "./AssistantHeader";
import { AssistantHistory } from "./AssistantHistory";
import { AssistantMessage, copyText, plainWords, type Turn } from "./AssistantMessage";
import type { PreparedFile, PreparedImage } from "./imageFile";
import { ScreenFrame } from "./ScreenFrame";
import { isRecordScreen, questionsFor } from "./screenHints";
import { readScreen, screenRoot, type ScreenContent } from "./screenText";
import { WaitingList } from "./WaitingList";

/** Each person keeps their own choices in this browser. */
const choiceKey = (name: "start" | "sources" | "float", userId?: string) => `eqms.assistant.${name}.${userId ?? ""}`;

/** How long the light takes to sweep the screen before its words are read. */
const SCAN_MS = 1700;

/** The box that scrolls the conversation: the column's own, or the body of the sheet. */
const scrollerOf = (element: HTMLElement | null) => {
  for (let node = element?.parentElement ?? null; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
};

/** The same width, easing and length as the pinned notification list, whose place it takes. */
const PANEL_WIDTH = 400;
const EDGE_EASE = [0.22, 1, 0.36, 1] as const;
const EDGE_DURATION = 0.56;

/**
 * The assistant: ask how to do something, or about the screen in front of you; an AI service writes the answer from the description of the system, and it
 * never acts. Opened from the top bar, only with security.assistant.use. On a wide screen (`side`) it is a column that moves as the pinned notification list
 * does, or a box over the page if the person prefers; below that a box under the top bar, and on a phone the shared bottom sheet (as the filters). It stays
 * mounted when closed, so the conversation is still there; every conversation is also kept by the server and can be opened again.
 */
export const AssistantPanel: React.FC<{ open: boolean; side?: boolean; onClose: () => void }> = ({ open, side, onClose }) => {
  const { hasPermission } = usePermissions();
  const { user } = useAuth();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const reduceMotion = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [view, setView] = useState<"chat" | "history" | "tasks">("chat");
  // available: null until the server has said
  const [help, setHelp] = useState<Omit<AssistantState, "available"> & { available: boolean | null }>({ available: null, images: false, files: false, screen: false, model: null });
  const [openFailed, setOpenFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [start, setStart] = useState<Start>("latest");
  const [sources, setSources] = useState(() => localStorage.getItem(choiceKey("sources", user?.id)) !== "off");
  const [floating, setFloating] = useState(() => localStorage.getItem(choiceKey("float", user?.id)) === "on");
  // the screen the assistant is given; null while it is given none
  const [screen, setScreen] = useState<ScreenContent | null>(null);
  const [scanning, setScanning] = useState(false);
  const { pathname } = useLocation();
  const suggested = questionsFor(pathname);
  const [aboutRecord, setAboutRecord] = useState(false);
  const [fromDocuments, setFromDocuments] = useState(false);
  // another screen is another record: it is chosen again
  useEffect(() => setAboutRecord(false), [pathname]);
  /** The question being answered, so that it can be stopped. */
  const asking = useRef<{ id: string; key: string; abort: AbortController } | null>(null);
  const sequence = useRef(0);
  const wasOpen = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  // follow the newest words only while the person has not scrolled away to read
  const follows = useRef(true);
  const [away, setAway] = useState(false);
  const toEnd = useCallback((smooth: boolean) => end.current?.scrollIntoView?.({ block: "end", behavior: smooth && !reduceMotion ? "smooth" : "auto" }), [reduceMotion]);
  const grow = useCallback(() => { if (follows.current) toEnd(false); }, [toEnd]);
  // a new question, or a conversation just opened, is always brought into sight
  useEffect(() => { if (view === "chat") { follows.current = true; setAway(false); toEnd(true); } }, [turns.length, open, view, toEnd]);
  useEffect(() => {
    const scroller = view === "chat" && open ? scrollerOf(end.current) : null;
    if (!scroller) return;
    const onScroll = () => {
      const near = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
      follows.current = near;
      setAway(!near);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [open, view, turns.length]);

  // not on a phone: the keyboard would cover half of the sheet before anything is read
  useEffect(() => { if (open && !isMobile && view === "chat") input.current?.focus({ preventScroll: true }); }, [open, isMobile, view]);
  useEffect(() => {
    if (!open || isMobile) return; // the sheet closes itself with Escape
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, isMobile, onClose]);

  const may = hasPermission("security.assistant.use");
  const readState = () => assistantApi.state().then((next) => { setHelp(next); return next; });
  // asked at each opening: an administrator may have set the assistant up or turned it off in between
  useEffect(() => {
    if (open && may) readState().catch(() => setHelp({ available: null, images: false, files: false, screen: false, model: null }));
  }, [open, may]);

  // the screen is given only while the assistant is open
  useEffect(() => { if (!open) { setScreen(null); setScanning(false); } }, [open]);

  useEffect(() => {
    if (!scanning) return;
    const timer = window.setTimeout(() => { setScreen(readScreen()); setScanning(false); input.current?.focus({ preventScroll: true }); }, reduceMotion ? 0 : SCAN_MS);
    return () => window.clearTimeout(timer);
  }, [scanning, reduceMotion]);

  // the person moves to another function or the screen changes: what is shown as being sent follows
  const reading = screen !== null;
  useEffect(() => {
    if (!reading || typeof MutationObserver === "undefined") return;
    let timer = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setScreen((previous) => {
        if (!previous) return previous;
        const next = readScreen();
        return next.title === previous.title && next.text === previous.text ? previous : next;
      }), 600);
    });
    observer.observe(screenRoot(), { subtree: true, childList: true, characterData: true });
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, [reading]);

  const show = (stored: AssistantStoredTurn[]) => setTurns(stored.map((turn) => ({
    key: `stored-${turn.id}`, question: turn.question, attached: turn.attachments, screen: turn.screenTitle ?? undefined, answer: turn.answer, messageId: turn.id, rating: turn.rating,
  })));

  const clear = () => {
    sequence.current += 1;
    setTurns([]);
    setConversationId(null);
    setOpenFailed(false);
  };

  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opened || !may || busy) return;
    const choice: Start = localStorage.getItem(choiceKey("start", user?.id)) === "new" ? "new" : "latest";
    setStart(choice);
    if (choice === "new") { clear(); setView("chat"); return; }
    // what is already on the screen is the latest; otherwise it is read from the server
    if (turns.length > 0) return;
    const asked = sequence.current;
    void (async () => {
      try {
        const latest = (await assistantApi.conversations({ search: "", page: 1, limit: 1 }))?.data?.[0];
        if (!latest || sequence.current !== asked) return;
        const stored = await assistantApi.turns(latest.id);
        // a question asked meanwhile is not replaced
        if (sequence.current !== asked) return;
        show(stored);
        setConversationId(latest.id);
      } catch {
        // the panel stays on a new conversation
      }
    })();
    // read at the moment of opening only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, may]);

  if (!may) return null;

  const send = async (question: string, images: PreparedImage[] = [], files: PreparedFile[] = []) => {
    const key = `new-${++sequence.current}`;
    const change = (patch: Partial<Turn>) => setTurns((previous) => previous.map((t) => (t.key === key ? { ...t, ...patch } : t)));
    // read again at the moment of asking, so that it is what the person sees now
    const seen = screen ? readScreen() : null;
    if (seen) setScreen(seen);
    const record = help.records && aboutRecord && isRecordScreen(pathname) ? pathname : undefined;
    const documents = Boolean(help.documents && fromDocuments);
    const current = { id: crypto.randomUUID(), key, abort: new AbortController() };
    asking.current = current;
    setBusy(true);
    setOpenFailed(false);
    setView("chat");
    setTurns((previous) => [...previous, { key, question, previews: images.map((image) => image.preview), files: files.map(({ name, size }) => ({ name, size })), screen: seen?.title }]);
    try {
      const reply = await assistantApi.ask(question, {
        conversationId, images: images.map((image) => image.data), files: files.map(({ name, data }) => ({ name, data })), ...(seen ? { screen: seen } : {}), ...(record ? { record } : {}), ...(documents ? { documents } : {}),
        requestId: current.id, signal: current.abort.signal,
        onText: (draft) => { if (!current.abort.signal.aborted) change({ draft }); },
        onThought: (thought) => { if (!current.abort.signal.aborted) change({ thought }); },
      });
      if (current.abort.signal.aborted) return;
      setConversationId(reply.conversationId);
      change({ answer: reply.answer, messageId: reply.messageId });
    } catch {
      if (!current.abort.signal.aborted) change({ failed: true });
    } finally {
      // a stopped question may already have been followed by another one
      if (asking.current === current) {
        asking.current = null;
        setBusy(false);
      }
    }
  };

  const stop = () => {
    const current = asking.current;
    if (!current) return;
    asking.current = null;
    current.abort.abort();
    void assistantApi.stop(current.id).catch(() => undefined);
    setTurns((previous) => previous.map((turn) => (turn.key === current.key ? { ...turn, stopped: true, draft: undefined } : turn)));
    setBusy(false);
  };

  const openConversation = async (id: string) => {
    setOpenFailed(false);
    try {
      sequence.current += 1;
      show(await assistantApi.turns(id));
      setConversationId(id);
    } catch {
      setOpenFailed(true);
    }
    setView("chat");
  };

  const remove = async () => {
    setDeleting(false);
    if (!conversationId) return;
    try {
      await assistantApi.remove(conversationId);
      clear();
    } catch {
      setOpenFailed(true);
    }
  };

  const choose = (name: "start" | "sources" | "float", value: string) => localStorage.setItem(choiceKey(name, user?.id), value);

  // a link inside a box or a full screen would stay over the page it opens
  const docked = Boolean(side) && !floating && !isMobile;
  const onNavigate = docked ? undefined : onClose;
  // on a phone the sheet above already says "Assistant"
  const title = turns[0]?.question || turns[0]?.screen || (turns.length > 0 ? tr("Attachment question") : isMobile ? tr("New conversation") : tr("Assistant"));
  const newest = turns[turns.length - 1];

  // while an answer is on its way, the conversation cannot be changed under it
  const switcher = <ConversationSwitcher title={title} current={conversationId} busy={busy} onOpen={(id) => void openConversation(id)} onAll={() => setView("history")} />;
  const tools = (
    <>
    <Tooltip label={tr("Waiting for you")}>
      <button type="button" aria-label={tr("Waiting for you")} aria-pressed={view === "tasks"} onClick={() => setView(view === "tasks" ? "chat" : "tasks")} className={HEADER_BUTTON}>
        <IconChecklist className="h-4 w-4" />
      </button>
    </Tooltip>
    <AssistantTools busy={busy} floating={side && !isMobile ? floating : null} sources={sources} start={start} hasTurns={turns.length > 0} canDelete={conversationId !== null}
      onFloat={() => { setFloating(!floating); choose("float", floating ? "off" : "on"); }}
      onNew={() => { clear(); setView("chat"); }}
      onSources={() => { setSources(!sources); choose("sources", sources ? "off" : "on"); }}
      onStart={(next) => { setStart(next); choose("start", next); }}
      onCopy={() => void copyText(turns.map((turn) => `${tr("You")}: ${turn.question}\n${tr("Assistant")}: ${plainWords(turn.answer?.text ?? "")}`).join("\n\n"))}
      onDelete={() => setDeleting(true)}
      onClose={isMobile ? undefined : onClose} />
    </>
  );

  const back = <button type="button" className="flex items-center gap-1 text-xs text-emerald-700" onClick={() => setView("chat")}><IconArrowLeft className="h-3.5 w-3.5" />{tr("Back to the chat")}</button>;
  const conversation = view === "tasks" ? (
    <>
      {back}
      <WaitingList onNavigate={onNavigate} whenNone={<p className="pt-4 text-center text-xs text-slate-500">{tr("Nothing is waiting for you.")}</p>} />
    </>
  ) : view === "history" ? (
    <>
      {back}
      <AssistantHistory current={conversationId} onOpen={(id) => void openConversation(id)} onDeleted={(id) => { if (id === conversationId) clear(); }} />
    </>
  ) : (
    <>
      {openFailed && <p className="text-xs text-red-600">{tr("The conversation could not be opened.")}</p>}
      {turns.length === 0 && help.available !== false && (
        <div className="space-y-3 pt-6 text-center">
          <p className="text-sm font-semibold text-slate-900">{tr("How can I help?")}</p>
          <p className="text-xs text-slate-500">{tr("Ask how to do something in this system, or scan the screen and ask about it.")}</p>
          <WaitingList onNavigate={onNavigate} />
          <div className="space-y-1.5">
            {suggested.map((suggestion) => (
              <button key={suggestion} type="button" disabled={busy} onClick={() => void send(tr(suggestion))}
                className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:border-emerald-400 hover:bg-emerald-50/50">
                {tr(suggestion)}
              </button>
            ))}
          </div>
        </div>
      )}
      {turns.map((turn) => (
        <AssistantMessage key={turn.key} turn={turn} sources={sources} onNavigate={onNavigate} onGrow={grow}
          next={turn === newest && !busy ? { ask: (question) => void send(question), more: suggested.map((suggestion) => tr(suggestion)) } : undefined}
          onRetry={turn === newest && !busy && turn.question && !turn.previews?.length && !turn.files?.length && !turn.attached?.length ? () => void send(turn.question) : undefined} />
      ))}
      {help.available === false && (
        <WarningBanner variant="info" description={tr("The assistant is not set up yet. An administrator adds an AI provider and its API key in the configuration, under Integrations.")} />
      )}
      <div ref={end} />
      {away && (
        <div className="sticky bottom-0 flex justify-center">
          <button type="button" aria-label={tr("Go to the latest")} title={tr("Go to the latest")} onClick={() => { follows.current = true; setAway(false); toEnd(true); }}
            className="grid h-8 w-8 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md hover:text-emerald-600">
            <IconArrowDown className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );

  const askForm = view === "chat" && help.available !== false ? (
    <AssistantComposer inputRef={input} busy={busy} images={help.images} files={Boolean(help.files)} screenAllowed={help.screen} screen={screen} scanning={scanning} model={help.model}
      onRecheck={() => readState().catch(() => ({ images: false, files: false, screen: false }))}
      onScan={() => { if (screen) setScreen(null); else setScanning(true); }} onDropScreen={() => setScreen(null)} onSend={(question, images, files) => void send(question, images, files)} onStop={stop}
      record={help.records && isRecordScreen(pathname) ? { on: aboutRecord, toggle: () => setAboutRecord((on) => !on) } : null}
      documents={help.documents ? { on: fromDocuments, toggle: () => setFromDocuments((on) => !on) } : null} />
  ) : undefined;

  const extras = (
    <>
      {/* on a phone the sheet covers the page: the light shows over everything, and only while reading */}
      <AnimatePresence>{open && (scanning || (screen && !isMobile)) && <ScreenFrame scanning={scanning} full={isMobile} />}</AnimatePresence>
      <AlertModal isOpen={deleting} type="warning" title={tr("Delete conversation")} description={tr("This conversation and its images are removed for good.")}
        confirmText={tr("Delete")} showCancel onClose={() => setDeleting(false)} onConfirm={() => void remove()} />
    </>
  );

  if (isMobile) {
    return (
      <>
        {extras}
        <Drawer open={open} title={tr("Assistant")} onClose={onClose} headerActions={tools} headerActionsPlacement="inline" closeIcon={<IconX className="h-4 w-4" />} footer={askForm}>
          <div className="space-y-4" data-testid="assistant-panel">
            {switcher}
            {conversation}
          </div>
        </Drawer>
      </>
    );
  }

  const content = (
    <div className="flex h-full min-h-0 flex-col" data-testid="assistant-panel">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-2.5 py-2">
        <div className="flex min-w-0 flex-1">{switcher}</div>
        <div className="flex shrink-0 items-center gap-0.5">{tools}</div>
      </header>
      <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto bg-white px-3 py-3">{conversation}</div>
      {askForm && <div className="shrink-0 bg-white px-3 pb-2.5 pt-1">{askForm}</div>}
    </div>
  );

  if (docked) {
    return (
      <>
        {extras}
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
              <aside aria-label={tr("Assistant")} data-assistant-skip className="relative h-full w-full overflow-hidden border-l border-slate-300 bg-white">
                {/* the inner box keeps its width while the column grows, so nothing re-wraps during the slide */}
                <div className="h-full" style={{ width: PANEL_WIDTH }}>{content}</div>
              </aside>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  return (
    <>
      {extras}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div key="assistant-box" role="dialog" aria-label={tr("Assistant")} data-assistant-skip
              initial={{ opacity: 0, scale: 0.95, y: -10, transformOrigin: "top right" }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -10 }}
              transition={{ type: "spring", bounce: 0, duration: 0.25 }}
              className="fixed right-2 top-[calc(3.5rem+env(safe-area-inset-top,0px)+4px)] z-50 flex h-[44rem] max-h-[85vh] w-[min(400px,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_16px_48px_-8px_rgba(15,23,42,0.35),0_4px_12px_-2px_rgba(15,23,42,0.12)]">
              {content}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
};
