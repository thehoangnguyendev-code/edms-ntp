import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { TrainingAnnexView } from "@/features/settings/training-administration/annex/TrainingAnnexView";
import { TrainingVendorsView } from "@/features/settings/training-administration/vendors/TrainingVendorsView";
import { TrainingAssessmentListView } from "../assessments/TrainingAssessmentListView";

const list = vi.hoisted(() => vi.fn());
vi.mock("@/api/trainingActivities", async (original) => ({
  ...(await original<object>()),
  trainingVendorsApi: { list, approvers: async () => [] },
  trainingAssessmentsApi: { list, editors: async () => [] },
  trainingAnnexApi: { page: list },
}));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => false }) }));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  list.mockReset();
});

it.each([
  ["Annex", TrainingAnnexView, /Search document number/],
  ["Vendors", TrainingVendorsView, /Search vendor/],
  ["Assessments", TrainingAssessmentListView, /Search test number/],
] as const)("clears the load error after a successful empty search for %s", async (_, View, placeholder) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  list.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({
    data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
  });
  render(<MemoryRouter><View /></MemoryRouter>);
  await screen.findByRole("alert");
  fireEvent.change(screen.getAllByPlaceholderText(placeholder)[0], { target: { value: "GMP" } });
  await waitFor(() => expect(list.mock.calls.at(-1)?.[0].search).toBe("GMP"));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});
