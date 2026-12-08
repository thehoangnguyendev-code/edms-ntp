import React from "react";
import { cn } from "@/components/ui/utils";
import { tr } from "@/i18n";

export type BannerVariant = "warning" | "error" | "info" | "success";

export interface WarningBannerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  /** The variant of the banner determining the color scheme. Default: 'warning' */
  variant?: BannerVariant;
  /** Title text shown above the description */
  title?: string;
  /** Main message text or paragraph content */
  description?: React.ReactNode;
  /** Retained for backwards compatibility; banners intentionally do not render icons. */
  icon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<BannerVariant, string> = {
  warning: "border-amber-100 bg-amber-50 text-amber-800",
  error: "border-red-100 bg-red-50 text-red-800",
  info: "border-blue-100 bg-blue-50 text-blue-800",
  success: "border-emerald-100 bg-emerald-50 text-emerald-800",
};

/**
 * The inline notice box of the whole application: a soft tinted box with a light border, in the colour of its meaning.
 * Layout classes (margins, flex, alignment) may be passed; colour, padding and text size are decided here.
 */
export const WarningBanner: React.FC<WarningBannerProps> = ({
  variant = "warning",
  title,
  description,
  icon: _icon,
  className,
  children,
  ...rest
}) => (
  <div {...rest} className={cn("animate-fade-in rounded-lg border p-4 text-sm leading-relaxed", VARIANT_CLASSES[variant], className)}>
    {title && <span className="font-semibold">{tr(title)}</span>}
    {title && description && " "}
    {description}
    {/* Children under a title or a description are set apart; children alone are laid out by the box itself. */}
    {children && (title || description ? <div className={description ? "mt-2" : "mt-1"}>{children}</div> : children)}
  </div>
);
