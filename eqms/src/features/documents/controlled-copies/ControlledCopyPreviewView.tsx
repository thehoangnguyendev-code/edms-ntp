import { publicBrowserHref } from "@/app/navigation/publicIdentifiers";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import {
  Clock,
  Download,
  Eye,
  EyeOff,
  Lock,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import {
  DocumentStateMessage,
  documentStateFromError,
  type DocumentStateVariant,
} from "@/components/ui/document-state/DocumentStateMessage";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { DocumentPdfViewer } from "@/features/documents/shared/components/DocumentPdfViewer";
import { documentApi } from "@/services/api/documents";
import { useControlledCopyPreviewAvailability } from "./useControlledCopyPreviewAvailability";
import logo from "@/assets/images/logo_nobg.png";
import { IconFiles } from "@tabler/icons-react";
import { displayDateTime } from "@/utils/format";
import { tr } from "@/i18n";

type PreviewManifest = {
  id: string;
  controlledCopyNumber: string;
  documentTitle: string;
  documentNumber: string;
  revisionNumber: string;
  recipientName?: string;
  pageCount: number;
  token: string;
  allowDownload: boolean;
  allowPrint: boolean;
  downloadOnce?: boolean;
  printOnce?: boolean;
  expiryDate?: string | null;
  /** When this viewing session ends; the page locks then and the recipient must re-open the e-mail link. */
  sessionExpiresAt?: string | null;
};

const buildWatermarkDataUri = (lines: string[]) => {
  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const tileWidth = 460;
  const tileHeight = 260;
  const text = lines
    .map(
      (line, index) =>
        `<tspan x="0" dy="${index === 0 ? 0 : 18}">${escape(line)}</tspan>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tileWidth}" height="${tileHeight}">
    <text x="20" y="${tileHeight / 2}" font-size="13" font-family="sans-serif" fill="rgba(15,23,42,0.09)" transform="rotate(-28 ${tileWidth / 2} ${tileHeight / 2})">${text}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

/** Headline for a copy that stopped being valid while its viewer was open (Obsoleted or Closed - Cancelled). */
const describeUnavailableCopy = (
  status?: string | null,
  reason?: string | null,
): { title: string; tone: "danger" | "warning" } => {
  if ((status || "").toUpperCase() === "CLOSED_CANCELLED") {
    return { title: tr("This controlled copy request was cancelled"), tone: "warning" };
  }
  switch ((reason || status || "").toUpperCase()) {
    case "EXPIRED":
      return { title: tr("This controlled copy has expired"), tone: "warning" };
    case "RECALLED":
      return { title: tr("This controlled copy was recalled"), tone: "danger" };
    case "NEW_REVISION_PUBLISHED":
      return { title: tr("This controlled copy was replaced by a newer revision"), tone: "warning" };
    case "REVISION_OBSOLETED":
    case "DOCUMENT_OBSOLETED":
      return { title: tr("This document is now obsolete"), tone: "danger" };
    case "LOST":
      return { title: tr("This controlled copy was reported lost"), tone: "danger" };
    case "DAMAGED":
      return { title: tr("This controlled copy was reported damaged"), tone: "danger" };
    case "DESTROYED":
      return { title: tr("This controlled copy was destroyed"), tone: "danger" };
    default:
      return { title: tr("This controlled copy is no longer available"), tone: "danger" };
  }
};

/** Prints the PDF itself (not the page around it) through a hidden frame that is removed afterwards. */
const printPdfDirectly = (url: string) =>
  new Promise<void>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
    const cleanup = () => window.setTimeout(() => frame.remove(), 60_000);
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        cleanup();
        resolve();
      } catch (err) {
        frame.remove();
        reject(err);
      }
    };
    frame.src = url;
    document.body.appendChild(frame);
  });

export const ControlledCopyPreviewView: React.FC = () => {
  const location = useLocation();
  const { id = "" } = useParams();
  const [searchParams] = useSearchParams();
  const token =
    searchParams.get("token") ||
    new URLSearchParams(location.hash.replace(/^#/, "")).get("token") ||
    "";
  const startedAtRef = useRef<number>(Date.now());

  const [manifest, setManifest] = useState<PreviewManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);

  // The backend exchanges the e-mail token + password for a short-lived
  // preview grant.  Keep only that grant after the initial verification.
  const [previewGrant, setPreviewGrant] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [showPasswordInput, setShowPasswordInput] = useState(false);
  const [passwordSubmitError, setPasswordSubmitError] = useState<string | null>(
    null,
  );
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Distribution links use a fragment so the token is never sent in the initial HTTP request.
  // Remove it from the visible URL immediately after reading it as an additional protection
  // against history sharing or a user copying the browser address later in the session.
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const hasQueryToken = query.has("token");
    const hasHashToken = hash.has("token");
    if (!hasQueryToken && !hasHashToken) return;

    query.delete("token");
    hash.delete("token");
    const nextQuery = query.toString();
    const nextHash = hash.toString();
    window.history.replaceState(
      null,
      "",
      publicBrowserHref(`${location.pathname}${nextQuery ? `?${nextQuery}` : ""}${nextHash ? `#${nextHash}` : ""}`),
    );
  }, [location.hash, location.pathname, location.search]);

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  // Set when the server tells us, while the page is open, that the copy was recalled / cancelled / made obsolete / expired.
  const [unavailable, setUnavailable] = useState<{
    title: string;
    message: string;
    tone: "danger" | "warning";
    at: Date;
  } | null>(null);

  // Set when the viewing session ends (time limit from the Controlled Copies Policy, or the session is no longer valid).
  const [sessionEnded, setSessionEnded] = useState(false);

  useControlledCopyPreviewAvailability(id, previewGrant, {
    sessionExpiresAt: manifest?.sessionExpiresAt,
    onState: (state) => {
      if (state.available) return;
      const notice = describeUnavailableCopy(state.status, state.reason);
      setUnavailable({
        title: notice.title,
        tone: notice.tone,
        message: state.message || "This controlled copy is no longer available.",
        at: state.occurredAt ? new Date(state.occurredAt) : new Date(),
      });
      // Drop the loaded document at once so nothing stays readable on this page.
      setBlobUrl(null);
    },
    onSessionEnded: () => {
      setSessionEnded(true);
      setBlobUrl(null);
    },
  });
  const [isLoadingFile, setIsLoadingFile] = useState(true);
  const [fileError, setFileError] = useState(false);
  const [fileErrorState, setFileErrorState] = useState<DocumentStateVariant>("no-document");
  const [openedAt] = useState(() => new Date());

  const allowDownload = manifest?.allowDownload ?? false;
  const allowPrint = manifest?.allowPrint ?? false;
  const downloadOnce = manifest?.downloadOnce ?? false;
  const printOnce = manifest?.printOnce ?? false;
  const [isActionRunning, setIsActionRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const describeActionError = (err: any, fallback: string) =>
    err?.response?.data?.message || fallback;

  const downloadOnceFromServer = async () => {
    if (!id || !previewGrant || isActionRunning) return;
    setIsActionRunning(true);
    setActionError(null);
    try {
      const blob = await documentApi.downloadControlledCopy(id, previewGrant);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${manifest?.controlledCopyNumber || "controlled-copy"}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      setManifest((current) =>
        current ? { ...current, allowDownload: false } : current,
      );
    } catch (err: any) {
      setActionError(describeActionError(err, "The download could not be completed. Please try again."));
    } finally {
      setIsActionRunning(false);
    }
  };

  const printOnceFromServer = async () => {
    if (!id || !previewGrant || isActionRunning) return;
    setIsActionRunning(true);
    setActionError(null);
    try {
      await documentApi.consumeControlledCopyPreviewPrint(id, previewGrant);
      if (!blobUrl) throw new Error("The document is not loaded.");
      await printPdfDirectly(blobUrl);
      setManifest((current) =>
        current ? { ...current, allowPrint: false } : current,
      );
    } catch (err: any) {
      setActionError(describeActionError(err, "Printing could not be started. Please try again."));
    } finally {
      setIsActionRunning(false);
    }
  };

  const watermarkUrl = useMemo(() => {
    const who = manifest?.recipientName || "Controlled recipient";
    const stamp = displayDateTime(openedAt);
    return buildWatermarkDataUri([who, stamp]);
  }, [manifest?.recipientName, openedAt]);

  useEffect(() => {
    document.title = manifest?.documentTitle
      ? `${manifest.documentTitle} — Controlled Copy`
      : "Controlled Copy Preview";
  }, [manifest?.documentTitle]);

  // The password modal is required before anything opens — nothing is fetched until the user
  // submits it. A copy issued before this feature has no password stored, in which case the
  // backend accepts any (including blank) password, so submitting the form once is still enough.
  useEffect(() => {
    if (!id || !token) {
      // Not a token that failed to validate -- there is no token in the URL at all. The most
      // common cause: this exact page already ran once in this browser tab, and the effect above
      // already stripped the token from the address bar as a security measure, so a refresh,
      // browser-history revisit, or a link the token-strip already removed all land here with
      // nothing left to read. A copied/forwarded link never had a token to begin with.
      setManifestError(
        "No access token found in this link. If you already opened this controlled copy once in this " +
          "browser tab, the token was intentionally removed from the address bar after that first open " +
          "for security -- reopen the original link from the distribution e-mail to view it again.",
      );
      return;
    }
    setShowPasswordInput(true);
  }, [id, token]);

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id || !token) return;
    setIsSubmittingPassword(true);
    setPasswordSubmitError(null);
    try {
      const response = await documentApi.openControlledCopyPreview(
        id,
        token,
        passwordInput.trim(),
      );
      setManifest(response as PreviewManifest);
      setPreviewGrant((response as PreviewManifest).token);
      setShowPasswordInput(false);
    } catch (err: any) {
      setPasswordSubmitError(
        err?.response?.data?.message ||
          "Incorrect password. Please check the distribution email and try again.",
      );
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  // Load the full PDF for the embedded viewer once the manifest + password are both confirmed valid.
  useEffect(() => {
    if (!manifest || !id || !token || previewGrant === null) return;
    let active = true;
    setIsLoadingFile(true);
    setFileError(false);
    documentApi
      .getControlledCopyPreviewFile(id, previewGrant)
      .then((blob) => {
        if (!active) return;
        setBlobUrl(URL.createObjectURL(blob));
      })
      .catch((error) => {
        if (!active) return;
        setFileErrorState(documentStateFromError(error));
        setFileError(true);
      })
      .finally(() => {
        if (active) setIsLoadingFile(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest?.id, id, previewGrant]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      if (!allowDownload && !allowPrint) event.preventDefault();
    };
    document.addEventListener("contextmenu", handleContextMenu);
    return () => document.removeEventListener("contextmenu", handleContextMenu);
  }, [allowDownload, allowPrint]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const blocked =
        (key === "p" && !allowPrint) ||
        (key === "s" && !allowDownload) ||
        ["c", "a"].includes(key);
      if ((event.ctrlKey || event.metaKey) && blocked) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [allowDownload, allowPrint]);

  // Record the viewing session (open→close duration) for audit purposes.
  useEffect(() => {
    const close = () => {
      if (!manifest?.id || !token) return;
      const spent = Math.max(Date.now() - startedAtRef.current, 0);
      void documentApi.closeControlledCopyPreview(
        manifest.id,
        previewGrant || "",
        spent,
      );
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") close();
    };
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      close();
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [manifest?.id, previewGrant]);

  if (sessionEnded && !unavailable) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div
          role="alert"
          aria-live="assertive"
          className="max-w-lg w-full bg-white border-2 border-amber-300 rounded-xl shadow-sm p-6 space-y-4"
        >
          <div className="mx-auto h-14 w-14 rounded-full bg-amber-50 flex items-center justify-center">
            <Clock className="h-7 w-7 text-amber-600" />
          </div>
          <div className="text-center">
            <h1 className="text-xl font-semibold text-slate-900">{tr("Your viewing session has ended")}</h1>
            <p className="text-sm text-slate-700 mt-2">
              {tr("For security, a controlled copy can only be kept open for a limited time. The document has been closed on this page.")}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-left text-xs sm:text-sm text-slate-700 space-y-2">
            <p className="font-semibold text-slate-800">{tr("To view it again:")}</p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>{tr("Open the distribution email you received for this controlled copy.")}</li>
              <li>{tr("Click the link in the email.")}</li>
              <li>{tr("Enter the password that is included in the same email.")}</li>
            </ol>
          </div>
          <p className="text-center text-2xs sm:text-xs text-slate-400">
            {tr("If you cannot find the email, contact Document Control.")}
          </p>
        </div>
      </div>
    );
  }

  if (unavailable) {
    const danger = unavailable.tone === "danger";
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div
          role="alert"
          aria-live="assertive"
          className={`max-w-lg w-full bg-white border-2 rounded-xl shadow-sm p-6 text-center space-y-4 ${
            danger ? "border-red-300" : "border-amber-300"
          }`}
        >
          <DocumentStateMessage
            variant="no-access"
            title={unavailable.title}
            description={unavailable.message}
            compact
          >
            <div className="w-full rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-left text-xs sm:text-sm text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">{tr("This copy must no longer be used.")}</p>
              <p>
                {tr("The document you were viewing has been closed on this page. Do not rely on any printed or saved version of it. Contact Document Control if you need the current version.")}
              </p>
            </div>
            <p className="text-2xs sm:text-xs text-slate-400">{tr("Updated")} {displayDateTime(unavailable.at)}</p>
          </DocumentStateMessage>
        </div>
      </div>
    );
  }

  if (manifestError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6">
          <DocumentStateMessage
            variant="no-access"
            title={tr("Access Denied")}
            description={manifestError}
            compact
          />
        </div>
      </div>
    );
  }

  if (showPasswordInput || !manifest) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <form
          onSubmit={(event) => void handlePasswordSubmit(event)}
          className="max-w-md w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-4"
        >
          <div className="mx-auto h-12 w-12 rounded-full bg-emerald-50 flex items-center justify-center">
            <Lock className="h-6 w-6 text-emerald-600" />
          </div>
          <div className="text-center">
            <h1 className="text-lg font-semibold text-slate-900">
              {tr("Password Required")}
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              {tr("Enter the preview password from the distribution email to open this controlled copy.")}
            </p>
          </div>
          <div className="space-y-1.5">
            {/* <label
              htmlFor="preview-password"
              className="text-xs font-medium text-slate-700 capitalize"
            >
              Preview Password
            </label> */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-medium text-slate-700">
                {tr("Preview Password")}
              </span>
            </div>
            <div className="relative">
              <input
                id="preview-password"
                type={showPassword ? "text" : "password"}
                autoFocus
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordSubmitError(null);
                }}
                placeholder={tr("Enter password...")}
                className="w-full h-10 px-3 pr-10 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? tr("Hide password") : tr("Show password")}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {passwordSubmitError && (
              <p className="text-xs text-rose-600">{passwordSubmitError}</p>
            )}
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={isSubmittingPassword || !passwordInput.trim()}
          >
            {isSubmittingPassword ? "Verifying..." : tr("Open Preview")}
          </Button>
        </form>
      </div>
    );
  }

  const subtitle = [
    manifest.documentNumber,
    manifest.revisionNumber && `Rev ${manifest.revisionNumber}`,
    manifest.controlledCopyNumber,
  ]
    .filter(Boolean)
    .join(" · ");

  const expiryDate = manifest.expiryDate ? new Date(manifest.expiryDate) : null;
  const isExpired = expiryDate ? expiryDate.getTime() <= Date.now() : false;

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50">
      <div className="relative shrink-0 border-b border-slate-200 bg-white px-3 md:px-6 py-2.5 md:py-3 flex items-center justify-between gap-2 md:gap-4">
        <img
          src={logo}
          alt="Ngoc Thien"
          className="hidden sm:block h-7 md:h-8 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        />
        <div className="relative z-10 min-w-0 flex items-center gap-2 md:gap-3 max-w-[55%] sm:max-w-[38%]">
          <div className="h-8 w-8 md:h-9 md:w-9 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
            <IconFiles className="h-4 w-4 md:h-4.5 md:w-4.5 text-emerald-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs md:text-sm font-semibold text-slate-900 truncate">
              {manifest.documentTitle}
            </p>
            <p className="text-2xs md:text-xs text-slate-500 truncate">
              {subtitle}
            </p>
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-2 shrink-0">
          {expiryDate && (
            <div
              className={`hidden md:flex items-center gap-1.5 text-2xs md:text-xs px-2.5 py-1 rounded-full ${
                isExpired
                  ? "bg-rose-50 text-rose-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {isExpired ? "Expired" : "Expires"} {displayDateTime(expiryDate)}
            </div>
          )}
          {downloadOnce && allowDownload && (
            <Button
              variant="outline-emerald"
              size="sm"
              onClick={() => void downloadOnceFromServer()}
              disabled={isActionRunning}
            >
              <Download className="h-4 w-4 mr-1.5" /> {tr("Download")}
            </Button>
          )}
          {printOnce && allowPrint && (
            <Button
              variant="outline-emerald"
              size="sm"
              onClick={() => void printOnceFromServer()}
              disabled={isActionRunning}
            >
              <Printer className="h-4 w-4 mr-1.5" /> {tr("Print")}
            </Button>
          )}
          {actionError && (
            <span role="alert" className="text-xs font-medium text-red-500">
              {actionError}
            </span>
          )}
        </div>
      </div>

      <div className="relative flex-1 min-h-0">
        {fileError || (!isLoadingFile && !blobUrl) ? (
          <div className="h-full overflow-y-auto flex items-center justify-center">
            {fileErrorState === "no-access" ? (
              <DocumentStateMessage
                variant="no-access"
                title={tr("You can no longer open this controlled copy")}
                description={tr("Access to it was withdrawn or it is no longer valid. Contact Document Control if you need the current version.")}
              />
            ) : (
              <DocumentStateMessage
                variant="no-document"
                title={tr("Unable to load this controlled copy's preview")}
                description={tr("The document could not be found or opened. Please try again later.")}
              />
            )}
          </div>
        ) : isLoadingFile || !blobUrl ? (
          <FullPageLoading text="Loading preview..." />
        ) : (
          <DocumentPdfViewer
            fileUrl={blobUrl}
            withFrame={false}
            allowDownload={downloadOnce ? false : allowDownload}
            allowPrint={printOnce ? false : allowPrint}
            allowContextMenu={
              (downloadOnce ? false : allowDownload) ||
              (printOnce ? false : allowPrint)
            }
          />
        )}
        {blobUrl && !isLoadingFile && (
          <div
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              backgroundImage: `url("${watermarkUrl}")`,
              backgroundRepeat: "repeat",
            }}
          />
        )}
      </div>
    </div>
  );
};
