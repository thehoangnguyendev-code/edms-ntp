import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { TrainingComplianceView } from "@/features/training-activities/compliance/TrainingComplianceView";
import { TrainingRecordExportsView } from "@/features/training-activities/records/TrainingRecordExportsView";
import { AccessReviewView } from "@/features/security-authorization/access-review/AccessReviewView";

const mocks = vi.hoisted(() => ({ allowed: true, toast: { showToast: vi.fn() }, list: vi.fn(async () => ({ data: [] })) }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({
  hasPermission: () => false, hasPermissionAlias: (key: string) => mocks.allowed && key === "security.access_review.view",
}) }));
vi.mock("@/api/settings", () => ({ settingsApi: { listAccessReviewsPaged: mocks.list, getAccessReviewListOptions: async () => ({ statuses: [] }) } }));
vi.mock("@/api/dictionary", () => ({ dictionaryApi: { getDepartments: async () => [] } }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => mocks.toast }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/features/training-activities/shared/useOwnDepartment", () => ({
  useOwnDepartment: () => ({ loaded: true, id: "d1" }), departmentOptions: () => [],
}));
vi.mock("@/features/training-activities/compliance/tabs/ComplianceSummaryTab", () => ({ ComplianceSummaryTab: () => "summary data" }));
vi.mock("@/features/training-activities/compliance/tabs/ComplianceGapsTab", () => ({ ComplianceGapsTab: () => "gap data" }));
vi.mock("@/features/training-activities/records/tabs/ExportsPersonalTab", () => ({ ExportsPersonalTab: () => "personal data" }));
vi.mock("@/features/training-activities/records/tabs/ExportsBatchesTab", () => ({ ExportsBatchesTab: () => "batch data" }));
vi.mock("@/features/security-authorization/access-review/KnowledgeLinksPanel", () => ({ KnowledgeLinksPanel: () => "links data" }));

function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>History back</button>;
}

afterEach(() => { cleanup(); mocks.allowed = true; vi.clearAllMocks(); vi.unstubAllGlobals(); });

it.each([
  ["gaps", TrainingComplianceView, "gap data", "Summary"],
  ["batches", TrainingRecordExportsView, "batch data", "One person"],
  ["links", AccessReviewView, "links data", "Campaigns"],
] as const)("selects the default tab on bare navigation and restores ?tab=%s on Back", (tab, View, content, first) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  render(<MemoryRouter initialEntries={["/menu?tab=" + tab]}><Link to="/menu">Menu</Link><Back /><View /></MemoryRouter>);
  expect(screen.getByText(content)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Menu"));
  expect(screen.getByRole("tab", { name: first, selected: true })).toBeInTheDocument();
  expect(screen.queryByText(content)).toBeNull();
  fireEvent.click(screen.getByText("History back"));
  expect(screen.getByText(content)).toBeInTheDocument();
});

it("does not load access review data for a denied deep link", () => {
  mocks.allowed = false;
  render(<MemoryRouter initialEntries={["/menu?tab=links"]}><AccessReviewView /></MemoryRouter>);
  expect(screen.queryByText("links data")).toBeNull();
  expect(screen.queryByRole("tab")).toBeNull();
  expect(mocks.list).not.toHaveBeenCalled();
});
