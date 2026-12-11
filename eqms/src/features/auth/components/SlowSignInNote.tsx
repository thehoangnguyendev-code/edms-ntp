import React, { useEffect, useState } from "react";
import { tr } from "@/i18n";

const SLOW_SIGN_IN_MS = 5000;

/** The line under the sign-in button when the server takes long to answer. */
export const SlowSignInNote: React.FC<{ busy: boolean }> = ({ busy }) => {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => setIsSlow(true), SLOW_SIGN_IN_MS);
    return () => {
      window.clearTimeout(timer);
      setIsSlow(false);
    };
  }, [busy]);

  return (
    <div role="status" data-slow-note="">
      {isSlow && <p className="mt-3 text-center text-xs text-slate-500">{tr("The system is still working, please wait.")}</p>}
    </div>
  );
};
