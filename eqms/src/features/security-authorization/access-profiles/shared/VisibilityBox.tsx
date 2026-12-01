import React from "react";
import { Eye } from "lucide-react";
import { cn } from "@/components/ui/utils";
import { Popover } from "@/components/ui/popover";
import { tr } from "@/i18n";

/**
 * The frame of a record-visibility picker, shown at the top of the permissions of its module (Document Control, Training Management, Reports): a title, the
 * choice (the children), and a "Details" trigger that opens the long explanation in the shared popover. The details are closed by default so that the
 * permissions of the module stay on the screen.
 */
export const VisibilityBox: React.FC<{
  title: string;
  description: string;
  testId: string;
  /** The long explanation: shown only when the person opens "Details". */
  details?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, description, testId, details, className, children }) => {

  return (
    <section className={cn("rounded-xl border border-slate-300 bg-slate-100 p-3 sm:p-4", className)} data-testid={testId}>
      <div className="flex items-start gap-2">
        <Eye className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        {details && (
          <Popover
            title={title}
            trigger={<span>{tr("Details")}</span>}
            triggerAriaLabel={tr("Details")}
            triggerClassName="shrink-0 px-1 py-2 text-xs font-medium text-emerald-700 hover:text-emerald-800"
            contentClassName="w-96"
            content={<div className="space-y-2 text-xs leading-relaxed">{details}</div>}
          />
        )}
      </div>
      <div className="mt-2.5 space-y-2.5">{children}</div>

    </section>
  );
};

/** The bullets inside "Details": a bold lead and the sentence. */
export const DetailList: React.FC<{ items: readonly { lead: string; text: string }[] }> = ({ items }) => (
  <ul className="list-disc space-y-1 pl-4">
    {items.map((item) => (
      <li key={item.lead}>
        <b>{item.lead}</b> {item.text}
      </li>
    ))}
  </ul>
);
