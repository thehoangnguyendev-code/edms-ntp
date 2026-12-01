import React from "react";
import { tr } from "@/i18n";

/** One fact of a section: a muted label beside its value, the same rows as the Controlled Copy request screen. */
export const Fact: React.FC<{ label: string; children: React.ReactNode; /** Room for a long label on one line (from the small breakpoint up). */ wide?: boolean }> = ({ label, children, wide }) => (
  <div className="flex items-start gap-3">
    <label className={`w-36 shrink-0 text-xs font-medium text-slate-500 sm:text-sm capitalize ${wide ? "sm:w-80 sm:whitespace-nowrap" : ""}`}>{tr(label)}</label>
    <div className="min-w-0 flex-1 break-words text-xs font-semibold text-slate-900 sm:text-sm">{children}</div>
  </div>
);
