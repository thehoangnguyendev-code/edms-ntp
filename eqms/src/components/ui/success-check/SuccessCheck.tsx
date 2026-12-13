import React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/components/ui/utils";

interface SuccessCheckProps {
  /** Size and spacing of the circle, "h-4 w-4" when left out. */
  className?: string;
  /** Read out by screen readers. Left out when the text beside it already says it. */
  label?: string;
  /** The same shape for a step that failed: red with a white cross. */
  failed?: boolean;
}

/** The mark of something passed or done: a filled emerald circle with a white tick. */
export const SuccessCheck: React.FC<SuccessCheckProps> = ({ className, label, failed }) => {
  const Mark = failed ? X : Check;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("inline-grid h-4 w-4 shrink-0 place-items-center rounded-full text-white", failed ? "bg-red-600" : "bg-emerald-600", className)}
    >
      <Mark className="h-[65%] w-[65%]" strokeWidth={3.5} aria-hidden="true" />
    </span>
  );
};
