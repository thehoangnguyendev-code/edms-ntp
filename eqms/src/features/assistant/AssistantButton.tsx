import React from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { usePermissions } from "@/hooks/usePermissions";
import { tr } from "@/i18n";
import { IconMessageCircleSpark } from "@tabler/icons-react";

/** The speech bubble of the top bar, between search and the bell. Shown only with security.assistant.use. */
export const AssistantButton: React.FC<{ open: boolean; onToggle: () => void }> = ({ open, onToggle }) => {
  const { hasPermission } = usePermissions();
  if (!hasPermission("security.assistant.use")) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onToggle}
      aria-label={tr("Assistant")}
      aria-pressed={open}
      title={tr("Assistant")}
      className={cn("transition-colors hover:bg-transparent hover:text-emerald-600", open ? "text-emerald-600" : "text-slate-600")}
    >
      <IconMessageCircleSpark className="h-5 w-5 md:h-6 md:w-6" />
    </Button>
  );
};
