import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ControlledCopiesView } from "../controlled-copies/ControlledCopiesView";
import { UncontrolledCopiesView } from "../uncontrolled-copies/UncontrolledCopiesView";

const list = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/api/documents", async (original) => ({ ...(await original<object>()), documentApi: {
  getControlledCopyFilters: async () => ({ statuses: [] }), getControlledCopyDistributionBatches: list,
} }));
vi.mock("@/features/documents/api/uncontrolledCopy", async (original) => ({ ...(await original<object>()), uncontrolledCopyApi: {
  getUncontrolledCopyFilters: async () => ({ statuses: [] }), getUncontrolledCopies: list,
} }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/components/branding/BrandLogo", async (original) => ({ ...(await original<object>()), useBranding: () => ({}) }));
vi.mock("@/hooks/useNavigateWithLoading", () => ({ useNavigateWithLoading: () => ({ navigateTo: vi.fn() }) }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermissionAlias: () => false, hasPermission: () => false }) }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/components/ui/table/DataTable", async (original) => ({
  ...(await original<object>()),
  useCustomColumnLayout: (_key: string, columns: unknown[]) => ({ layout: { columns }, control: null }),
  DataTable: ({ rows, pagination }: { rows: unknown[]; pagination: React.ReactElement<{ totalItems: number; totalPages: number }> | null }) =>
    <div data-testid="table-state">{rows.length}/{pagination?.props.totalItems ?? 0}/{pagination?.props.totalPages ?? 1}</div>,
}));

afterEach(() => { cleanup(); list.mockReset(); vi.unstubAllGlobals(); });

it.each([
  ["controlled", <ControlledCopiesView />, /Document #, Name|Search copies/],
  ["uncontrolled", <UncontrolledCopiesView />, /Copy #, document|Search uncontrolled copies/],
] as const)("clears %s rows and counts when a filter request fails", async (_, view, placeholder) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  list.mockResolvedValueOnce({ data: [{ id: "c1", documentNumber: "SOP.01", batchNumber: "B1", capabilities: { canDistribute: false } }], pagination: { page: 1, total: 50, totalPages: 3, limit: 20 } })
    .mockRejectedValue(new Error("offline"));
  render(<MemoryRouter>{view}</MemoryRouter>);
  await screen.findByText(/^1\/50\//);
  fireEvent.change(screen.getAllByPlaceholderText(placeholder)[0], { target: { value: "quality" } });
  await waitFor(() => expect(list.mock.lastCall?.[0].search).toBe("quality"));
  await waitFor(() => expect(screen.getByTestId("table-state")).toHaveTextContent("0/0/1"));
});
