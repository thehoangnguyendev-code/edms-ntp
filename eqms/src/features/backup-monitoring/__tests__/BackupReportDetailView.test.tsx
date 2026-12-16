import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { BackupReportDetailView } from "../views/BackupReportDetailView";

const api = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock("@/api/backupMonitoring", () => ({ backupMonitoringApi: api }));
vi.mock("../components/MonitoringPage", () => ({
  MonitoringPage: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));
afterEach(cleanup);

it("drops the previous report when the next report fails", async () => {
  api.report.mockResolvedValueOnce({
    reportNumber: "B1", kind: "DB", status: "SUCCESS", details: {},
    startedAt: "2026-11-01T10:00:00Z", finishedAt: "2026-11-01T11:00:00Z", receivedAt: "2026-11-01T12:00:00Z",
  }).mockRejectedValueOnce(new Error("offline"));
  render(<MemoryRouter initialEntries={["/reports/B1"]}>
    <Link to="/reports/B2">Next report</Link>
    <Routes><Route path="/reports/:reportNumber" element={<BackupReportDetailView />} /></Routes>
  </MemoryRouter>);
  await screen.findByText("B1");
  fireEvent.click(screen.getByText("Next report"));
  await screen.findByText(/offline|Unable to load the backup report/i);
  expect(api.report).toHaveBeenLastCalledWith("B2");
  expect(screen.queryByText("B1")).toBeNull();
});
