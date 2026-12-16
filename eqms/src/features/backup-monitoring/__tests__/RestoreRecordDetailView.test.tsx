import { act, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { RestoreRecordDetailView } from "../views/RestoreRecordDetailView";

const api = vi.hoisted(() => ({ record: vi.fn(), decide: vi.fn() }));
vi.mock("@/api/backupMonitoring", () => ({ backupMonitoringApi: api }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("../components/MonitoringPage", () => ({
  MonitoringPage: ({ actions, children }: React.PropsWithChildren<{ actions: React.ReactNode }>) => <>{actions}{children}</>,
}));

it("does not show an old record or its decision controls after changing routes", async () => {
  let finish!: () => void;
  const result = { status: "PENDING_APPROVAL", result: "SUCCESS", rowCounts: {}, reportNumber: "B1", finishedAt: "2026-12-01T10:00:00Z" };
  api.record.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ...result, recordNumber: "R1", canDecide: true });
  })).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ...result, recordNumber: "R2", canDecide: false });
  render(<MemoryRouter initialEntries={["/restore/R1"]}>
    <Link to="/restore/R2">Next</Link>
    <Routes><Route path="/restore/:recordNumber" element={<RestoreRecordDetailView />} /></Routes>
  </MemoryRouter>);
  fireEvent.click(screen.getByText("Next"));
  const retry = await screen.findByRole("button", { name: "Retry" });
  await act(async () => finish());
  expect(screen.queryByText("R1")).toBeNull();
  expect(screen.queryByText("Approve")).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("R2");
  expect(api.record).toHaveBeenLastCalledWith("R2");
  expect(screen.queryByText("Approve")).toBeNull();
  expect(api.decide).not.toHaveBeenCalled();
});
