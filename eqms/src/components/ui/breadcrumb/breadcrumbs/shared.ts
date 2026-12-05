import type { BreadcrumbItem } from "@/components/ui/breadcrumb/Breadcrumb";

import { ROUTES } from "@/config/routes";

/** Dashboard root item — always the first breadcrumb */
export const dashboard = (_navigate?: (path: string) => void): BreadcrumbItem => ({
  label: "Dashboard",
  onClick: () => _navigate?.(ROUTES.DASHBOARD),
});
