import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { IconArrowUpRight, IconCheck, IconChevronDown, IconCopy, IconFileText, IconPencil, IconRefresh, IconScan } from "@tabler/icons-react";
import { assistantApi, type AssistantAnswer, type AssistantAttachment, type AssistantRatingValue } from "@/api/assistant";
import { ImageLightbox } from "@/components/ui/image-lightbox/ImageLightbox";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";
import { tr, trFormat } from "@/i18n";
import { AssistantAnswerView } from "./AssistantAnswerView";
import { MAX_QUESTION } from "./AssistantComposer";
import { AssistantRating } from "./AssistantRating";
import { AssistantText, useTypewriter } from "./AssistantText";

/**
 * One question and its answer. previews and files are what was just sent; attached is what a stored turn kept, its images read from the server; screen is the name of the screen
 * sent with it; draft is what has arrived of the answer, thought what the AI service has thought so far (shown for this sitting only, not kept).
 */
export type Turn = { key: string; question: string; previews?: string[]; files?: { name: string; size: number }[]; attached?: AssistantAttachment[]; screen?: string; draft?: string; thought?: string; answer?: AssistantAnswer; failed?: boolean;
  /** The person stopped it: nothing of it is kept. */
  stopped?: boolean; messageId?: number; rating?: AssistantRatingValue | null;
  /** The stored turn this edited question stands for: it and the later ones are replaced when it is answered. */
  replaces?: number };

/** The words of an answer as they are read: the names between brackets translated, the marks taken away. */
export const plainWords = (text: string) => text.replace(/\[\[(.+?)\]\]/g, (_, name: string) => tr(name)).replace(/\*\*/g, "");

export const copyText = (text: string) => navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false);

/** Until the first words arrive. A service that thinks first can take a while, so after a few seconds the time waited is shown. */
const Writing: React.FC<{ still: boolean | null }> = ({ still }) => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div role="status" aria-label={tr("Writing the answer")} className="flex items-center gap-2">
      <span className="flex items-center gap-1" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <motion.span key={dot} className="h-1.5 w-1.5 rounded-full bg-emerald-600"
            animate={still ? undefined : { y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut", delay: dot * 0.15 }} />
        ))}
      </span>
      <motion.span className="bg-gradient-to-r from-slate-500 via-emerald-200 to-slate-500 bg-[length:200%_100%] bg-clip-text text-xs font-medium text-transparent"
        animate={still ? undefined : { backgroundPositionX: ["100%", "-100%"] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}>
        {tr("Thinking")}
      </motion.span>
      {seconds >= 5 && <span aria-hidden="true" className="text-2xs tabular-nums text-slate-400">{seconds}s</span>}
    </div>
  );
};

/** What the AI service is thinking: open and following the newest words until the answer starts, then folded under a button. */
const Thought: React.FC<{ text: string; live: boolean }> = ({ text, live }) => {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const open = chosen ?? live;
  useEffect(() => { if (live && box.current) box.current.scrollTop = box.current.scrollHeight; }, [text, live, open]);
  return (
    <div className="space-y-1">
      {!live && (
        <button type="button" aria-expanded={open} onClick={() => setChosen(!open)} className="flex items-center gap-1 rounded-md text-2xs text-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
          <IconChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />{tr("Thought process")}
        </button>
      )}
      {open && (
        <div ref={box} className="custom-scrollbar max-h-36 overflow-y-auto whitespace-pre-wrap border-l-2 border-slate-200 pl-2.5 text-2xs leading-4 text-slate-500 [overflow-wrap:anywhere]">{text}</div>
      )}
    </div>
  );
};

/** What the answer was made from. Only things that did happen are listed. */
const Checked: React.FC<{ turn: Turn }> = ({ turn }) => {
  const items = turn.answer?.items ?? [];
  const held = items.filter((item) => item.held).length;
  const steps = [
    turn.screen && { what: tr("Read the screen"), detail: turn.screen },
    (turn.previews?.length || turn.attached?.some((one) => one.kind === "IMAGE")) && { what: tr("Looked at the image"), detail: "" },
    (turn.files?.length || turn.attached?.some((one) => one.kind === "FILE")) && { what: tr("Read the attached files"), detail: "" },
    turn.answer?.status === "OK" && turn.answer.kind === "CATALOGUE" && { what: tr("Read the system guide"), detail: "" },
    (turn.answer?.lookups?.length ?? 0) > 0 && { what: tr("Read data you may see"), detail: (turn.answer?.lookups ?? []).map((screen) => tr(screen)).join(", "), wrap: true },
    turn.answer?.status === "OK" && items.length > 0 && { what: tr("Checked your permissions"), detail: trFormat("{held} of {total} held", { held, total: items.length }) },
  ].filter(Boolean) as { what: string; detail: string; wrap?: boolean }[];
  const still = useReducedMotion();
  if (steps.length === 0) return null;
  return (
    <ul aria-label={tr("Checked before answering")} className="space-y-1 border-b border-slate-100 pb-2">
      {steps.map((step, index) => (
        <motion.li key={step.what} initial={still ? false : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.08 }} className={step.wrap ? "flex items-start gap-1.5" : "flex items-center gap-1.5"}>
          <IconCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span className="shrink-0 text-slate-700">{step.what}</span>
          {step.detail && <span className={step.wrap ? "min-w-0 text-slate-400" : "min-w-0 truncate text-slate-400"}>• {step.detail}</span>}
        </motion.li>
      ))}
    </ul>
  );
};

/**
 * What went with a question: images as small pictures that open large, files by name. The images of an earlier turn are read with the person's own
 * session; its files are only names, their content was not kept.
 */
const Attached: React.FC<{ turn: Turn }> = ({ turn }) => {
  const [stored, setStored] = useState<{ id: number; src: string }[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const wanted = (turn.attached ?? []).filter((one) => one.kind === "IMAGE").map((one) => one.id).join(",");
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    const made: string[] = [];
    wanted.split(",").map(Number).forEach((id) => {
      assistantApi.attachment(id).then((blob) => {
        if (gone) return;
        const src = URL.createObjectURL(blob);
        made.push(src);
        setStored((now) => [...now, { id, src }].sort((a, b) => a.id - b.id));
      }, () => undefined);
    });
    return () => { gone = true; made.forEach((src) => URL.revokeObjectURL(src)); setStored([]); };
  }, [wanted]);

  const name = (index: number) => trFormat("Image {number}", { number: index + 1 });
  const images = (turn.previews?.length ? turn.previews : stored.map((one) => one.src)).map((src, index) => ({ src, name: name(index) }));
  const files = turn.files?.length ? turn.files : (turn.attached ?? []).filter((one) => one.kind === "FILE").map((one) => ({ name: one.name ?? "", size: one.size }));
  if (images.length === 0 && files.length === 0) return null;

  return (
    <>
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {images.map((image, index) => (
            <button key={image.src} type="button" aria-label={trFormat("View {name}", { name: image.name })} onClick={() => setViewing(index)}
              className="block overflow-hidden rounded-lg border border-slate-200 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
              <img src={image.src} alt={tr("The image of the question")} className={images.length === 1 ? "max-h-48" : "h-20 w-20 object-cover"} />
            </button>
          ))}
        </div>
      )}
      {files.map((file, index) => (
        <p key={`${file.name}-${index}`} className="flex w-fit max-w-full items-center gap-1 rounded-lg bg-white px-2 py-1 text-2xs text-slate-700">
          <IconFileText className="h-3 w-3 shrink-0 text-emerald-600" /><span className="truncate" title={file.name}>{file.name}</span>
        </p>
      ))}
      <ImageLightbox images={images} index={viewing} onChange={setViewing} />
    </>
  );
};

/** What the AI service suggests, filled up to three with the general ones, none of them the question just asked. */
const nextQuestions = (turn: Turn, more: string[]) => {
  const own = (turn.answer?.followUps ?? []).map(plainWords);
  const all = [...new Set([...own, ...more])].filter((question) => question !== turn.question);
  return all.slice(0, Math.max(3, own.length));
};

const ACTION = "grid h-7 w-7 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

/** The question in a box: Enter sends it again, Shift+Enter is a new line, Escape leaves it as it was. */
const Editor: React.FC<{ value: string; replacesLater?: boolean; onSend: (question: string) => void; onCancel: () => void }> = ({ value, replacesLater, onSend, onCancel }) => {
  const [text, setText] = useState(value);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); box.current?.setSelectionRange(value.length, value.length); }, [value]);
  const submit = () => { const question = text.trim(); if (question) onSend(question); };
  return (
    <div className="space-y-1.5">
      <textarea ref={box} value={text} maxLength={MAX_QUESTION} rows={Math.min(6, Math.max(2, text.split("\n").length))} aria-label={tr("Edit question")}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // the Enter that ends a Vietnamese or other composed word is not "send"
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
          // Escape ends the editing only, not the assistant
          if (event.key === "Escape") { event.stopPropagation(); onCancel(); }
        }}
        className="custom-scrollbar block w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500" />
      {replacesLater && <p className="text-2xs text-slate-500">{tr("The messages after this one will be replaced.")}</p>}
      <div className="flex justify-end gap-1.5">
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">{tr("Cancel")}</button>
        <button type="button" onClick={submit} disabled={!text.trim()} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{tr("Send")}</button>
      </div>
    </div>
  );
};

/** The question, then the assistant's card: the words as they arrive, then the checked answer. Only an answer that was streamed is typed. */
export const AssistantMessage: React.FC<{
  turn: Turn;
  sources: boolean;
  onNavigate?: () => void;
  onGrow: () => void;
  /** Ask the same question again; offered for the newest turn. */
  onRetry?: () => void;
  /** Asks a suggested next question; given for the newest turn only, with the questions to fill up to three. */
  next?: { ask: (question: string) => void; more: string[] };
  /** Sends the edited question in place of this turn; not given while a question is being answered or when this one had attachments. */
  onEdit?: (question: string) => void;
  /** There are turns after this one, which an edit replaces. */
  replacesLater?: boolean;
  /** Raised to open the question for editing (the up arrow in the question box). */
  editRequest?: number;
}> = ({ turn, sources, onNavigate, onGrow, onRetry, next, onEdit, replacesLater, editRequest }) => {
  const still = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [asked, setAsked] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (editRequest) setEditing(true); }, [editRequest]);
  const flash = (set: (value: boolean) => void) => (done: boolean) => { set(done); window.setTimeout(() => set(false), 1500); };
  const streamed = turn.draft !== undefined && (!turn.answer || Boolean(turn.answer.text));
  const { shown, done } = useTypewriter(turn.answer?.text ?? turn.draft ?? "", streamed && !still);
  useEffect(() => { if (streamed || turn.thought) onGrow(); }, [shown, turn.answer, turn.thought, streamed, onGrow]);
  const finished = turn.failed || turn.stopped || (turn.answer && done);
  const suggestions = next && finished && (turn.answer?.status === "OK" || turn.answer?.status === "OUT_OF_SCOPE") ? nextQuestions(turn, next.more) : [];
  useEffect(() => { if (suggestions.length > 0) onGrow(); }, [suggestions.length, onGrow]);
  // without sources the cards stay out, but an answer that is only cards would be empty without them
  const answer = turn.answer && !sources && turn.answer.text ? { ...turn.answer, items: [] } : turn.answer;

  return (
    <motion.div data-turn initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-2">
      <div data-bubble="user" className="ml-6 space-y-1.5 rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-800">
        {turn.screen && (
          <p className="flex w-fit max-w-full items-center gap-1 rounded-lg bg-white px-2 py-1 text-2xs text-emerald-700">
            <IconScan className="h-3 w-3 shrink-0" /><span className="truncate">{turn.screen}</span>
          </p>
        )}
        <Attached turn={turn} />
        {editing && onEdit
          ? <Editor value={turn.question} replacesLater={replacesLater} onCancel={() => setEditing(false)} onSend={(question) => { setEditing(false); onEdit(question); }} />
          : turn.question && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{turn.question}</p>}
      </div>
      {turn.question && !editing && (
        <div className="flex justify-end gap-0.5">
          <Tooltip label={tr("Copy question")}>
            <button type="button" aria-label={tr("Copy question")} className={ACTION} onClick={() => void copyText(turn.question).then(flash(setAsked))}>
              {asked ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : <IconCopy className="h-3.5 w-3.5" />}
            </button>
          </Tooltip>
          {onEdit && (
            <Tooltip label={tr("Edit question")}>
              <button type="button" aria-label={tr("Edit question")} className={ACTION} onClick={() => setEditing(true)}><IconPencil className="h-3.5 w-3.5" /></button>
            </Tooltip>
          )}
        </div>
      )}
      <div data-bubble="assistant" className="space-y-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
        {!finished && !shown && <><Checked turn={turn} /><Writing still={still} /></>}
        {turn.thought && !turn.stopped && <Thought text={turn.thought} live={!finished && !shown} />}
        {!finished && shown && <><Checked turn={turn} /><AssistantText text={shown} typing /></>}
        {turn.stopped && <p className="text-slate-500">{tr("Stopped. This question is not kept.")}</p>}
        {turn.failed && <p className="text-red-600">{tr("The assistant could not answer. Try again.")}</p>}
        {!turn.failed && !turn.stopped && answer && done && <><Checked turn={turn} /><AssistantAnswerView answer={answer} onNavigate={onNavigate} /></>}
      </div>
      {finished && (
        <div className="flex flex-wrap gap-0.5">
          {turn.answer?.text && (
            <button type="button" aria-label={tr("Copy answer")} title={tr("Copy answer")} className={ACTION}
              onClick={() => void copyText(plainWords(turn.answer?.text ?? "")).then(flash(setCopied))}>
              {copied ? <IconCheck className="h-3.5 w-3.5 text-emerald-600" /> : <IconCopy className="h-3.5 w-3.5" />}
            </button>
          )}
          {onRetry && <button type="button" aria-label={tr("Ask again")} title={tr("Ask again")} className={ACTION} onClick={onRetry}><IconRefresh className="h-3.5 w-3.5" /></button>}
          {turn.messageId !== undefined && !turn.stopped && turn.answer?.text && <AssistantRating messageId={turn.messageId} initial={turn.rating} />}
        </div>
      )}
      {next && suggestions.length > 0 && (
        <div role="group" aria-label={tr("Suggested questions")} className="flex flex-col items-start gap-1.5">
          {suggestions.map((question, index) => (
            <motion.button key={question} type="button" onClick={() => next.ask(question)} initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }}
              className="flex max-w-full items-start gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
              <IconArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{question}</span>
            </motion.button>
          ))}
        </div>
      )}
    </motion.div>
  );
};
