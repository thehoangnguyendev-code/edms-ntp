import React, { useEffect, useState } from "react";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { PUBLIC_URL_ERROR_EVENT, type PublicUrlErrorDetail } from "@/lib/navigation/publicBrowserRouter";
import { tr } from "@/i18n";

/** A transient address lookup failure leaves the current form and its state mounted. */
export function PublicUrlErrorNotice() {
  const [failure, setFailure] = useState<PublicUrlErrorDetail | null>(null);
  useEffect(() => {
    const listener = (event: Event) => setFailure((event as CustomEvent<PublicUrlErrorDetail>).detail);
    window.addEventListener(PUBLIC_URL_ERROR_EVENT, listener);
    return () => window.removeEventListener(PUBLIC_URL_ERROR_EVENT, listener);
  }, []);
  return <AlertModal isOpen={!!failure} type="error" title={tr("Unable to open page")} description={tr("The page address could not be resolved. Your current work has been kept. Please try again.")}
    confirmText={tr("Try Again")} onClose={() => setFailure(null)} onConfirm={() => { const retry = failure?.retry; setFailure(null); retry?.(); }} />;
}

export function PublicUrlStartError() {
  return <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
    <p role="alert">{tr("Unable to open this page. Please check your connection and try again.")}</p>
    <button type="button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium" onClick={() => window.location.reload()}>{tr("Try Again")}</button>
  </main>;
}
