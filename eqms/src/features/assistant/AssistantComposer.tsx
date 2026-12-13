import React, { useEffect, useRef, useState } from "react";
import { IconArrowUp, IconBooks, IconFileInfo, IconFileText, IconKeyboard, IconMicrophone, IconTextSize, IconCheck, IconPaperclip, IconPlayerStopFilled, IconScan, IconX } from "@tabler/icons-react";
import { getCatalogLanguage, tr, trFormat } from "@/i18n";
import { AssistantMenu, MENU_ITEM, MENU_TITLE } from "./AssistantMenu";
import type { AssistantLength } from "@/api/assistant";
import { ImageLightbox } from "@/components/ui/image-lightbox/ImageLightbox";
import { Tooltip } from "@/components/ui/tooltip/Tooltip";
import { ATTACHABLE, MAX_ATTACHMENTS, prepareFile, prepareImage, type PreparedFile, type PreparedImage } from "./imageFile";
import type { ScreenContent } from "./screenText";
import { useSpeech } from "./useSpeech";

export const MAX_QUESTION = 300;
const LENGTHS = [[null, "Standard"], ["SHORT", "Short"], ["DETAILED", "Detailed"]] as const;
const WARNING_MS = 5000;
const TOO_MANY = "No more than 20 images and files may be added to a question";
const IMAGE_OFF = "Sending images to the AI service is turned off. An administrator turns it on in the configuration, under Integrations, API Key.";
const FILE_OFF = "Sending files to the AI service is turned off. An administrator turns it on in the configuration, under Integrations, API Key.";
const SCREEN_OFF = "Reading the screen is turned off. An administrator turns it on in the configuration, under Integrations, API Key.";

const TOOL = "flex items-center gap-1 rounded-lg px-1.5 py-1 text-2xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

const Key: React.FC<{ children: React.ReactNode }> = ({ children }) => <kbd className="rounded-md bg-slate-100 px-1.5 py-0.5 font-sans text-2xs text-slate-500">{children}</kbd>;

/**
 * The question box with what goes with a question: images and files (chosen, pasted or both), the screen being looked at, or spoken words. What may not be sent to the AI
 * service says so instead of being hidden.
 */
export const AssistantComposer: React.FC<{
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  busy: boolean;
  images: boolean;
  files: boolean;
  screenAllowed: boolean;
  /** The screen the assistant is given, or null. */
  screen: ScreenContent | null;
  scanning: boolean;
  model: string | null;
  /** Reads the settings from the server again. */
  onRecheck: () => Promise<{ images: boolean; files?: boolean; screen: boolean }>;
  onScan: () => void;
  onDropScreen: () => void;
  onSend: (question: string, images: PreparedImage[], files: PreparedFile[]) => void;
  /** Stops the answer on its way. */
  onStop: () => void;
  /** Asking about the open record: null where it is not offered (turned off, or no record on the screen). */
  record: { on: boolean; toggle: () => void } | null;
  /** Answering from the documents: null where it is not offered. */
  documents: { on: boolean; toggle: () => void } | null;
  length: AssistantLength | null;
  onLength: (length: AssistantLength | null) => void;
  /** Opens the last question for editing; not given when it cannot be edited. */
  onEditLast?: () => void;
}> = ({ inputRef, busy, images, files, screenAllowed, screen, scanning, model, onRecheck, onScan, onDropScreen, onSend, onStop, record, documents, length, onLength, onEditLast }) => {
  const [text, setText] = useState("");
  const [pictures, setPictures] = useState<(PreparedImage & { name: string })[]>([]);
  const [papers, setPapers] = useState<PreparedFile[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  /** What was typed before speaking: what is heard is added after it, and cancelling gives it back. */
  const before = useRef("");
  const speech = useSpeech(getCatalogLanguage() === "vi" ? "vi-VN" : "en-US", (words) => setText(`${before.current}${words}`.slice(0, MAX_QUESTION)));

  // the box grows with its lines, up to about five
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, 120)}px`;
  }, [text, inputRef]);

  /**
   * Does it at once when the setting is on. When it was off at the last reading (made as the panel opened) the server is asked again before saying so,
   * so that what an administrator has just turned on works.
   */
  const whenAllowed = (what: "images" | "files" | "screen", known: boolean, run: () => void) => {
    const go = () => { setProblem(null); run(); };
    if (known) { go(); return; }
    void onRecheck().then((now) => { if (now[what]) go(); else setProblem(what === "images" ? IMAGE_OFF : what === "files" ? FILE_OFF : SCREEN_OFF); });
  };

  const failed = (otherwise: string) => (error: unknown) => setProblem(error instanceof Error ? error.message : otherwise);

  /** They stand in the order they were chosen, whichever is ready first; one that cannot be taken says why and leaves the others. */
  const addInOrder = async <T,>(chosen: File[], prepare: (file: File) => Promise<T>, add: (ready: T[]) => void, otherwise: string) => {
    const results = await Promise.allSettled(chosen.map(prepare));
    add(results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])));
    results.forEach((result) => { if (result.status === "rejected") failed(otherwise)(result.reason); });
  };

  const take = (chosen: File[]) => {
    const taken = chosen.slice(0, Math.max(0, MAX_ATTACHMENTS - pictures.length - papers.length));
    const tooMany = () => { if (taken.length < chosen.length) setProblem(TOO_MANY); };
    const asImages = taken.filter((file) => file.type.startsWith("image/"));
    const asFiles = taken.filter((file) => !file.type.startsWith("image/"));
    if (taken.length === 0) { tooMany(); return; }
    if (asImages.length > 0) {
      whenAllowed("images", images, () => {
        tooMany();
        void addInOrder(asImages, async (file) => ({ ...(await prepareImage(file)), name: file.name }),
          (ready) => setPictures((now) => [...now, ...ready]), "The image could not be read");
      });
    }
    if (asFiles.length > 0) {
      whenAllowed("files", files, () => {
        tooMany();
        void addInOrder(asFiles, prepareFile, (ready) => setPapers((now) => [...now, ...ready]), "The file could not be read");
      });
    }
  };

  /** The picker opens when either kind may be sent; each chosen one is then held to its own setting. */
  const attach = () => {
    const open = () => { setProblem(null); picker.current?.click(); };
    if (images || files) { open(); return; }
    void onRecheck().then((now) => { if (now.images || now.files) open(); else setProblem(IMAGE_OFF); });
  };

  const sentImages = images ? pictures : [];
  const sentFiles = files ? papers : [];
  const sendable = Boolean(text.trim() || sentImages.length || sentFiles.length || screen || record?.on);

  const submit = () => {
    if (!sendable || busy) return;
    speech.cancel();
    onSend(text.trim(), sentImages.map(({ data, preview: address }) => ({ data, preview: address })), sentFiles);
    setText("");
    setPictures([]);
    setPapers([]);
    setViewing(null);
    setProblem(null);
    setPreview(false);
  };

  const warning = speech.problem ?? problem;
  // a red message is read and goes away
  useEffect(() => {
    if (!warning) return;
    const timer = window.setTimeout(() => { setProblem(null); speech.clearProblem(); }, WARNING_MS);
    return () => window.clearTimeout(timer);
    // the timer starts when the message changes, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warning]);

  return (
    <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="w-full space-y-2">
      {screen && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-2xs text-emerald-900">
          <div className="flex items-center gap-2">
            <IconScan className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate font-medium">{trFormat("Reading the screen: {title}", { title: screen.title })}</span>
            <button type="button" aria-expanded={preview} className="shrink-0 underline" onClick={() => setPreview((value) => !value)}>{tr("What is sent")}</button>
            <button type="button" aria-label={tr("Stop reading the screen")} onClick={() => { setPreview(false); onDropScreen(); }}
              className="grid h-5 w-5 shrink-0 place-items-center rounded-md hover:bg-emerald-100"><IconX className="h-3.5 w-3.5" /></button>
          </div>
          {preview && <pre className="custom-scrollbar mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-2 font-sans text-slate-700 [overflow-wrap:anywhere]">{screen.text}</pre>}
          <p className="mt-0.5 text-emerald-800">{tr("The words of this screen are sent to the AI service with your question.")}</p>
        </div>
      )}
      {(sentImages.length > 0 || sentFiles.length > 0) && (
        <div className="space-y-1.5">
          <div className="custom-scrollbar max-h-40 space-y-1.5 overflow-y-auto pr-1.5 pt-1.5">
          {sentImages.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {sentImages.map((picture, index) => (
                <li key={`${picture.name}-${index}`} className="relative">
                  <button type="button" aria-label={trFormat("View {name}", { name: picture.name })} onClick={() => setViewing(index)}
                    className="block overflow-hidden rounded-lg border border-slate-200 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                    <img src={picture.preview} alt={tr("The image to send")} className="h-16 w-16 object-cover" />
                  </button>
                  <button type="button" aria-label={trFormat("Remove {name}", { name: picture.name })} onClick={() => setPictures((now) => now.filter((_, at) => at !== index))}
                    className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-red-600">
                    <IconX className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sentFiles.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {sentFiles.map((paper, index) => (
                <li key={`${paper.name}-${index}`} className="flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1 pl-2 pr-1 text-2xs text-slate-700">
                  <IconFileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="min-w-0 truncate" title={paper.name}>{paper.name}</span>
                  <button type="button" aria-label={trFormat("Remove {name}", { name: paper.name })} onClick={() => setPapers((now) => now.filter((_, at) => at !== index))}
                    className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-red-600">
                    <IconX className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          </div>
          <p className="text-2xs text-amber-700">{tr("Attached images and files are sent to the AI service.")}</p>
        </div>
      )}
      <ImageLightbox images={sentImages.map((picture) => ({ src: picture.preview, name: picture.name }))} index={viewing} onChange={setViewing} />
      {warning && <p role="alert" className="text-2xs text-red-600">{tr(warning)}</p>}
      {(record || documents) && (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1.5">
            {([[record, "About this record", <IconFileInfo key="r" className="h-3.5 w-3.5" />], [documents, "Ask the documents", <IconBooks key="d" className="h-3.5 w-3.5" />]] as const).map(([choice, label, icon]) => choice && (
              <button key={label} type="button" aria-pressed={choice.on} onClick={choice.toggle}
                className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-2xs text-slate-600 transition-colors hover:border-emerald-400 aria-pressed:border-emerald-500 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800">
                {icon}{tr(label)}
              </button>
            ))}
          </div>
          {record?.on && <p className="text-2xs text-emerald-800">{tr("The record's status and the people named on it are sent to the AI service.")}</p>}
          {documents?.on && <p className="text-2xs text-emerald-800">{tr("Passages of Effective documents you may read are sent to the AI service.")}</p>}
        </div>
      )}

      <div className={`flex items-end gap-1 rounded-2xl border bg-white py-1.5 pl-3 pr-1.5 transition-shadow focus-within:border-emerald-500 focus-within:shadow-[0_0_0_3px_rgba(16,185,129,0.12)] ${speech.listening ? "border-red-400" : "border-slate-300"}`}>
        <textarea ref={inputRef} rows={1} value={text} maxLength={MAX_QUESTION} aria-label={tr("Ask the assistant")}
          placeholder={speech.listening ? tr("Listening…") : tr("Ask me anything about this system")}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            const pasted = Array.from(event.clipboardData.files);
            if (pasted.length > 0) { event.preventDefault(); take(pasted); }
          }}
          onKeyDown={(event) => {
            // the Enter that ends a Vietnamese or other composed word is not "send"
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
            // the up arrow in an empty box takes the last question back for editing
            if (event.key === "ArrowUp" && !text && !busy && onEditLast) { event.preventDefault(); onEditLast(); }
            if (event.key === "Escape" && speech.listening) { event.stopPropagation(); speech.cancel(); setText(before.current); }
          }}
          className="max-h-[120px] min-h-7 min-w-0 flex-1 resize-none self-center bg-transparent py-1 text-sm leading-5 text-slate-900 outline-none placeholder:text-slate-400" />
        {speech.supported && (
          <Tooltip label={speech.listening ? tr("Stop listening") : tr("Speak")} side="top">
            <button type="button" aria-label={speech.listening ? tr("Stop listening") : tr("Speak")} aria-pressed={speech.listening}
              onClick={() => { if (speech.listening) speech.stop(); else { before.current = text ? `${text.trimEnd()} ` : ""; speech.start(); } }}
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors ${speech.listening ? "animate-pulse bg-red-50 text-red-600 motion-reduce:animate-none" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"}`}>
              {speech.listening ? <IconPlayerStopFilled className="h-4 w-4" /> : <IconMicrophone className="h-4 w-4" />}
            </button>
          </Tooltip>
        )}
        {busy ? (
          // its own key: a click on Stop must not become the click that sends what has been typed meanwhile
          <button key="stop" type="button" aria-label={tr("Stop")} title={tr("Stop")} onClick={onStop}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-slate-700">
            <IconPlayerStopFilled className="h-4 w-4" />
          </button>
        ) : (
          <button key="send" type="submit" aria-label={tr("Send")} disabled={!sendable}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white transition-all hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400">
            <IconArrowUp className="h-4 w-4" />
          </button>
        )}
      </div>
      {speech.listening && <p className="text-2xs text-slate-500">{tr("The browser sends your voice to its maker to turn it into words. Press Esc to cancel.")}</p>}

      <div className="flex items-center justify-between gap-2">
        {/* the column is narrow: the model's name is shown, and what the answers are limited to is in the tip and the question box */}
        <p className="min-w-0 truncate text-2xs text-slate-400" title={[model, tr("This system only")].filter(Boolean).join(" · ")}>{model?.split("/").pop() ?? tr("This system only")}</p>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" className={`${TOOL} ${screen ? "text-emerald-700" : ""}`} data-scan-button aria-pressed={Boolean(screen)} disabled={scanning}
            onClick={() => whenAllowed("screen", screenAllowed, onScan)}>
            <IconScan className="h-3.5 w-3.5" />{scanning ? tr("Scanning…") : tr("Scan screen")}
          </button>
          <input ref={picker} type="file" multiple accept={ATTACHABLE} data-testid="attach-picker" className="hidden" aria-hidden="true" tabIndex={-1}
            onChange={(event) => { take(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <button type="button" aria-label={tr("Add images or files")} title={tr("Add images or files")} className={TOOL} onClick={attach}>
            <IconPaperclip className="h-3.5 w-3.5" />{tr("Attach")}
          </button>
          <AssistantMenu tooltip label={tr("Answer length")} className={`${TOOL} ${length ? "text-emerald-700" : ""}`} up width="w-44"
            button={<><IconTextSize className="h-3.5 w-3.5" />{length && tr(length === "SHORT" ? "Short" : "Detailed")}</>}>
            {(close) => (
              <>
                <p className={MENU_TITLE}>{tr("Answer length")}</p>
                {LENGTHS.map(([value, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={length === value} className={MENU_ITEM} onClick={() => { onLength(value); close(); }}>
                    {tr(label)}<IconCheck className={`h-4 w-4 shrink-0 text-emerald-600 ${length === value ? "" : "invisible"}`} />
                  </button>
                ))}
              </>
            )}
          </AssistantMenu>
          <AssistantMenu tooltip label={tr("Shortcuts")} className={TOOL} up width="w-64" button={<IconKeyboard className="h-3.5 w-3.5" />}>
            {() => (
              <dl className="space-y-0.5 text-xs text-slate-700">
                {([["Send", ["Enter"]], ["New line", ["Shift", "Enter"]], ["Paste an image or a file", ["Ctrl", "V"]], ["Open or close the assistant", ["Ctrl", "J"]], ["Search in conversation", ["Ctrl", "F"]], ["Edit the last question", ["↑"]], ["Cancel recording", ["Esc"]]] as const).map(([what, keys]) => (
                  <div key={what} className="flex items-center justify-between gap-3 px-2 py-1.5">
                    <dt>{tr(what)}</dt>
                    <dd className="flex gap-1">{keys.map((key) => <Key key={key}>{key}</Key>)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </AssistantMenu>
        </div>
      </div>
    </form>
  );
};
