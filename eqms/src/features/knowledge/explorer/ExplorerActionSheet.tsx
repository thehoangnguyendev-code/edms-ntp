import React from "react";
import { cn } from "@/components/ui/utils";
import type { ContextMenuAction } from "@/features/knowledge/explorer/ExplorerContextMenu";
import { FOCUS_RING } from "@/features/knowledge/explorer/explorerStyles";
import { useLanguage } from "@/i18n";
import { Drawer } from "@/components/ui/drawer/Drawer";

interface ExplorerActionSheetProps {
  open: boolean;
  title: string;
  actions: ContextMenuAction[];
  onClose: () => void;
}

/**
 * The actions of a tile or a row, on a small screen: a bottom sheet instead of a right-click menu. Right-click is not a touch
 * gesture people can rely on, so every item also carries a visible "actions" button that opens this sheet.
 */
export const ExplorerActionSheet: React.FC<ExplorerActionSheetProps> = ({ open, title, actions, onClose }) => {
  const { t } = useLanguage();

  return (
    <Drawer
      open={open}
      mobileOnly
      autoHeight
      title={title}
      ariaLabel={title ? `${t("knowledge.actionsFor", "Actions for")} ${title}` : t("knowledge.actions", "Actions")}
      bodyClassName="bg-white p-0 pb-2"
      onClose={onClose}
    >
      <div className="p-2" role="menu" aria-label={t("knowledge.actions", "Actions")}>
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            role="menuitem"
            onClick={() => { onClose(); action.onSelect(); }}
            className={cn(
              "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors",
              FOCUS_RING,
              action.separatorBefore && "mt-1 border-t border-slate-100 pt-2",
              "text-slate-700 hover:bg-slate-50 active:bg-slate-100",
            )}
          >
            <span className="grid h-5 w-5 shrink-0 place-items-center text-slate-500" aria-hidden="true">{action.icon}</span>
            {action.label}
          </button>
        ))}
      </div>
      <div className="px-2 pb-1 pt-1">
        <button
          type="button"
          onClick={onClose}
          className={cn("min-h-12 w-full rounded-lg text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50", FOCUS_RING)}
        >
          {t("knowledge.cancel", "Cancel")}
        </button>
      </div>
    </Drawer>
  );
};
