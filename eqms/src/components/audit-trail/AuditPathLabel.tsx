import React from "react";
import { ChevronRight } from "lucide-react";

const SEPARATOR = " > ";

/** Shows a server path such as "Monitoring Alert > User" with an arrow icon between the parts. */
export const AuditPathLabel: React.FC<{ text: string }> = ({ text }) => {
  const parts = text.split(SEPARATOR);
  if (parts.length < 2) return <>{text}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      {parts.map((part, index) => (
        <React.Fragment key={index}>
          {index > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-label=">" />}
          <span>{part}</span>
        </React.Fragment>
      ))}
    </span>
  );
};
