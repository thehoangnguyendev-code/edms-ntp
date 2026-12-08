import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { config } from "@/config";
import { OnlyOfficeCapacityNotice } from "@/components/document-viewer/OnlyOfficeCapacityNotice";
import { tr } from "@/i18n";
import { onlineRecordApi, onlineRecordError } from "./onlineRecordApi";

const CONTAINER = "onlyoffice-record-editor";

/** The OnlyOffice editor of a working version, filling the page that holds it. The server decides who may open it. */
export const OnlineRecordEditor = ({ versionId }: { versionId: string }) => {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let editor: { destroyEditor?: () => void } | null = null;
    const script = () =>
      new Promise<void>((resolve, reject) => {
        if (window.DocsAPI) return resolve();
        const el = document.createElement("script");
        el.src = `${config.onlyOffice.documentServerUrl}/web-apps/apps/api/documents/api.js`;
        el.async = true;
        el.onload = () => resolve();
        el.onerror = () => reject(new Error("script"));
        document.body.appendChild(el);
      });
    void (async () => {
      try {
        const editorConfig = await onlineRecordApi.editConfig(versionId);
        await script();
        if (cancelled || !host.current || !window.DocsAPI) return;
        // DocsAPI replaces the element it is given with an iframe: give it one React does not own
        const holder = document.createElement("div");
        holder.id = CONTAINER;
        host.current.replaceChildren(holder);
        editor = new window.DocsAPI.DocEditor(CONTAINER, { ...editorConfig, width: "100%", height: "100%" });
        setState("ready");
      } catch (error) {
        if (cancelled) return;
        setMessage(onlineRecordError(error));
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
      editor?.destroyEditor?.();
      host.current?.replaceChildren();
    };
  }, [versionId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <OnlyOfficeCapacityNotice kind="edit" />
      <div className="relative min-h-0 flex-1 bg-white">
        {state === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">{tr("Loading OnlyOffice editor...")}</span>
          </div>
        )}
        {state === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-slate-700">
            <AlertTriangle className="h-6 w-6 text-amber-500" />
            <span className="text-sm">{message}</span>
          </div>
        )}
        <div ref={host} className="h-full w-full" />
      </div>
    </div>
  );
};
