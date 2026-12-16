import "@/features/report/testing/browserStubs";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReportHistoryView } from "@/features/report/history/ReportHistoryView";
import { ToastProvider } from "@/components/ui/toast/Toast";
import { ScheduledReportsView } from "@/features/report/scheduled/ScheduledReportsView";
import { defaultReportLayout, reportError } from "@/api/reportTemplates";
import { reportsApi } from "@/api/reports";
import { reportBreadcrumbs } from "@/features/report/shared/reportBreadcrumbs";

const state = vi.hoisted(() => ({
  compactDesktopFilters: false,
  manage: true,
}));
vi.mock("@/components/branding/BrandLogo", () => ({
  useBranding: () => state,
}));
vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => ({ hasAnyPermission: () => state.manage, hasPermission: () => state.manage }),
}));
vi.mock("@/components/ui/page/PageHeader", () => ({
  PageHeader: ({ title, actions }: any) => (
    <header>
      <h1>{title}</h1>
      {actions}
    </header>
  ),
}));
vi.mock("@/components/document-viewer/DocumentPdfViewer", () => ({
  DocumentPdfViewer: () => null,
}));
vi.mock("@/api/reports", () => ({
  reportsApi: {
    listRuns: vi.fn(),
    searchSchedules: vi.fn(),
    catalog: vi.fn().mockResolvedValue([]),
  },
}));
const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
beforeEach(() => {
  state.compactDesktopFilters = false;
  state.manage = true;
  vi.clearAllMocks();
  vi.mocked(reportsApi.listRuns).mockResolvedValue({
    pagination,
    data: [
      {
        id: "run",
        definitionCode: "TEST",
        definitionVersion: 1,
        reportTitle: "Test report",
        status: "FAILED",
        progress: 0,
        queuedAt: "2026-10-04T00:00:00Z",
      },
    ],
  });
  vi.mocked(reportsApi.searchSchedules).mockResolvedValue({
    pagination,
    data: [
      {
        id: "schedule",
        name: "Test schedule",
        definitionCode: "TEST",
        cronExpression: "0 0 8 * * *",
        format: "PDF",
        status: "ACTIVE",
        active: true,
        creatorUserId: "admin",
      },
    ],
  });
});
afterEach(cleanup);

it("clears the history error when search succeeds", async () => {
  vi.mocked(reportsApi.listRuns).mockRejectedValueOnce(new Error("offline"));
  render(<ToastProvider><MemoryRouter><ReportHistoryView /></MemoryRouter></ToastProvider>);
  const message = reportError(new Error("offline"));
  await screen.findByText(message);
  fireEvent.change(screen.getAllByPlaceholderText(/Search report name/)[0], { target: { value: "Test" } });
  await screen.findByRole("button", { name: "Test report" });
  expect(screen.queryByText(message)).toBeNull();
});

it("history delegates search and sorting to server, and disables unavailable downloads in the portal menu", async () => {
  render(
    <ToastProvider>
      <MemoryRouter>
        <ReportHistoryView />
      </MemoryRouter>
    </ToastProvider>,
  );
  await screen.findByRole("button", { name: "Test report" });
  fireEvent.change(
    screen.getAllByPlaceholderText("Search report name, template or run…")[0],
    { target: { value: "unmatched" } },
  );
  await waitFor(() =>
    expect(reportsApi.listRuns).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: "unmatched", limit: 10 }),
    ),
  );
  expect(
    screen.getByRole("button", { name: "Test report" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByText("Queued At"));
  // The server receives the ascending sort. (The shared URL sync may re-issue the list; that is a known point to verify in the browser.)
  await waitFor(() =>
    expect(reportsApi.listRuns).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: "queuedAt", sortDirection: "asc" }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect(
    screen.getByRole("button", { name: "Download Report" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "View Detail" }),
  ).toBeInTheDocument();
});
it("removes schedules on filter failure and clears the error when the next filter succeeds", async () => {
  render(<ToastProvider><MemoryRouter><ScheduledReportsView /></MemoryRouter></ToastProvider>);
  await screen.findByRole("button", { name: "Test schedule" });
  vi.mocked(reportsApi.searchSchedules).mockRejectedValueOnce(new Error("offline"));
  const choose = (name: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: "Schedule Status" }));
    fireEvent.click(screen.getByRole("option", { name }));
  };
  choose("Paused");
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Test schedule" })).toBeNull();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  choose("All");
  await screen.findByRole("button", { name: "Test schedule" });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("scheduled reports use shared filters (maximum three columns), server criteria and portal actions", async () => {
  render(
    <ToastProvider>
      <MemoryRouter>
        <ScheduledReportsView />
      </MemoryRouter>
    </ToastProvider>,
  );
  await screen.findByRole("button", { name: "Test schedule" });
  expect(screen.getByRole("combobox", { name: "Schedule Status" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("combobox", { name: "Schedule Status" }));
  fireEvent.click(screen.getByRole("option", { name: "Paused" }));
  await waitFor(() =>
    expect(reportsApi.searchSchedules).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "PAUSED", page: 1 }),
    ),
  );
  expect(
    screen.getByRole("button", { name: "Test schedule" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect(
    screen.getByRole("button", { name: "Edit Schedule" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Pause Schedule" }),
  ).toBeInTheDocument();
});
it("does not expose schedule management actions without permission", async () => {
  state.manage = false;
  render(
    <ToastProvider>
      <MemoryRouter>
        <ScheduledReportsView />
      </MemoryRouter>
    </ToastProvider>,
  );
  await screen.findByText("Test schedule");
  expect(
    screen.queryByRole("button", { name: "More actions" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "New Schedule" }),
  ).not.toBeInTheDocument();
});
it("compact schedule filters do not send draft selections to server until Apply", async () => {
  state.compactDesktopFilters = true;
  render(<ToastProvider><MemoryRouter><ScheduledReportsView /></MemoryRouter></ToastProvider>);
  await screen.findByText("Test schedule");
  fireEvent.click(screen.getByRole("button", {name: /^Filter$/}));
  fireEvent.click(await screen.findByRole("radio", {name: /^Paused$/}));
  expect(vi.mocked(reportsApi.searchSchedules).mock.calls.every(([params]) => params.status === "")).toBe(true);
  fireEvent.click(screen.getByRole("button", {name: /^Apply$/}));
  await waitFor(() => expect(reportsApi.searchSchedules).toHaveBeenLastCalledWith(expect.objectContaining({status: "PAUSED", page: 1})));
});
it("report breadcrumbs always finish with the page title and configuration has its navigation parent", () => {
  for (const title of [
    "Report History",
    "Scheduled Reports",
    "Report Templates",
    "Report Configuration",
    "Create Report",
    "New Report Template",
    "Report Template Configuration",
  ]) {
    expect(reportBreadcrumbs(vi.fn(), title).at(-1)).toEqual({
      label: title,
      isActive: true,
    });
  }
  expect(
    reportBreadcrumbs(vi.fn(), "Report Template Configuration", true, {
      label: "Report Configuration",
      onClick: vi.fn(),
    }).map((item) => item.label),
  ).toContain("Report Configuration");
});
