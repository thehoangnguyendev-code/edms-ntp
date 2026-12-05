import type { BreadcrumbItem } from "@/components/ui/breadcrumb/Breadcrumb";
import { dashboard } from "./shared";
import { ROUTES } from "@/config/routes";

type NavigateFn = (path: string) => void;

export const equipmentManagement = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Equipment Management", isActive: true },
];

export const changeControl = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Change Controls", isActive: true },
];

export const auditTrail = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Audit Trail", onClick: () => navigate?.(ROUTES.AUDIT_TRAIL) },
  { label: "All Records", isActive: true },
];

export const backupRestore = (navigate?: NavigateFn, title = "Backup History", parent?: { label: string; path: string }, group?: "Backup" | "Restore"): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Backup & Restore" },
  ...(group ? [{ label: group }] : []),
  ...(parent ? [{ label: parent.label, onClick: () => navigate?.(parent.path) }] : []),
  { label: title, isActive: true },
];

export const auditTrailDetail =(navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Audit Trail", onClick: () => navigate?.(ROUTES.AUDIT_TRAIL) },
  { label: "All Records", onClick: () => navigate?.(ROUTES.AUDIT_TRAIL) },
  { label: "Audit Trail Detail", isActive: true },
];

export const auditTrailReview = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Audit Trail", onClick: () => navigate?.(ROUTES.AUDIT_TRAIL) },
  { label: "Periodic Review", isActive: true },
];

export const auditTrailReviewCampaignDetail = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Audit Trail", onClick: () => navigate?.(ROUTES.AUDIT_TRAIL) },
  { label: "Periodic Review", onClick: () => navigate?.(ROUTES.AUDIT_TRAIL_REVIEW) },
  { label: "Periodic Review Details", isActive: true },
];

export const report = (navigate?: NavigateFn, subLabel?: string): BreadcrumbItem[] => {
  const items = [dashboard(navigate)];
  if (subLabel) {
    items.push({ label: "Reports", onClick: () => navigate?.(ROUTES.REPORT.TEMPLATES) });
    items.push({ label: subLabel, isActive: true });
  } else {
    items.push({ label: "Reports", isActive: true });
  }
  return items;
};

export const deviations = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Deviations & Nonconformances", isActive: true },
];

export const capa = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "CAPA Management", isActive: true },
];

export const complaints = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Complaints Management", isActive: true },
];

export const supplier = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Supplier Management", isActive: true },
];

export const product = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Product Management", isActive: true },
];

export const regulatory = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Regulatory Management", isActive: true },
];

export const riskManagement = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Risk Management", isActive: true },
];

export const notifications = (navigate?: NavigateFn): BreadcrumbItem[] => [
  dashboard(navigate),
  { label: "Notifications", isActive: true },
];
