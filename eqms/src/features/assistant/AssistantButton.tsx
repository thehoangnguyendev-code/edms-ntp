import React, { useEffect } from "react";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { usePermissions } from "@/hooks/usePermissions";
import { tr } from "@/i18n";
import { IconMessageCircleSpark } from "@tabler/icons-react";

/** The speech bubble of the top bar, between search and the bell. Shown only with security.assistant.use. */
export const AssistantButton: React.FC<{ open: boolean; onToggle: () => void }> = ({ open, onToggle }) => {
  const { hasPermission } = usePermissions();
  const may = hasPermission("security.assistant.use");
  // Ctrl+J from anywhere (Ctrl+K is the search of the system)
  useEffect(() => {
    if (!may) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "j") return;
      event.preventDefault();
      onToggle();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [may, onToggle]);
  if (!may) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onToggle}
      aria-label={tr("Assistant")}
      aria-pressed={open}
      title={`${tr("Assistant")} (Ctrl+J)`}
      className={cn("transition-colors hover:bg-transparent hover:text-emerald-600", open ? "text-emerald-600" : "text-slate-600")}
    >
      <IconMessageCircleSpark className="h-5 w-5 md:h-6 md:w-6" />
    </Button>
  );
};
