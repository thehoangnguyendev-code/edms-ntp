import React, { createContext, useRef } from "react";
import { cn } from "@/components/ui/utils";
import { useRadioCardFrame } from "./useRadioCardFrame";

/** A presentational frame owner. Inputs and their callbacks keep owning selection. */
export const RadioCardFrameContext = createContext(false);

interface RadioCardGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string | number;
  frameClassName?: string;
}
export const RadioCardGroup: React.FC<RadioCardGroupProps> = ({ value, className, frameClassName, children, ...props }) => {
  const group = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  useRadioCardFrame(group, frame, value, React.Children.count(children));
  return (
    <RadioCardFrameContext.Provider value={true}>
      <div {...props} ref={group} data-radio-card-group="" role={props.role ?? "radiogroup"} className={cn("relative", className)}>
        {children}
        <div ref={frame} data-testid="radio-card-frame" aria-hidden="true"
          className={cn("pointer-events-none absolute left-0 top-0 z-10 rounded-lg border-2 border-emerald-500 ring-1 ring-emerald-500/20", frameClassName)}
          style={{ position: "absolute", left: 0, top: 0, margin: 0, pointerEvents: "none", opacity: 0, visibility: "hidden" }} />
      </div>
    </RadioCardFrameContext.Provider>
  );
};
