import { expectLatestRoute } from "@/__tests__/expectLatestRoute";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BreadcrumbProvider } from "@/contexts/BreadcrumbContext";

const api = vi.hoisted(() => ({ get: vi.fn(), revisions: vi.fn(), image: vi.fn() }));
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingSpecimenApi: api }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/audit-trail/AuditTrailTab", () => ({ AuditTrailTab: () => <div>audit</div> }));

import { TrainingSpecimenDetailView } from "@/features/training-activities/specimens/TrainingSpecimenDetailView";

const specimen = (over: Record<string, unknown> = {}) => ({
  id: "s2", personUserId: "u1", fullName: "Nguyen Van An", employeeCode: "NTP.0005", department: "Quality Assurance", versionNo: 2, status: "APPROVED", effectiveDate: "2026-10-24",
  contentType: "image/png", sizeBytes: 100, createdAt: "2026-10-24T08:00:00Z", uploadedByName: "An", confirmedByName: null, hasSecond: true,
  capabilities: { viewImage: true }, ...over,
});
const revisionPage = {
  data: [
    { id: "s2", versionNo: 2, status: "APPROVED", effectiveDate: "2026-10-24", createdAt: "2026-10-24T08:00:00Z", uploadedByName: "An", confirmedByName: null, current: true },
    { id: "s1", versionNo: 1, status: "OBSOLETED", effectiveDate: "2026-10-18", createdAt: "2026-10-18T08:00:00Z", uploadedByName: "An", confirmedByName: "Binh", current: false },
  ],
  pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
};

const renderPage = () => render(
  <BreadcrumbProvider>
    <MemoryRouter initialEntries={["/training-management/specimen-signatures/s2"]}>
      <Routes>
        <Route path="/training-management/specimen-signatures/:specimenId" element={<TrainingSpecimenDetailView />} />
      </Routes>
    </MemoryRouter>
  </BreadcrumbProvider>,
);

beforeEach(() => {
  window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.values(api).forEach((f) => f.mockReset());
  api.get.mockResolvedValue(specimen());
  api.revisions.mockResolvedValue(revisionPage);
});
afterEach(cleanup);

it("keeps the current TrainingSpecimenDetailView when the previous request resolves last", async () => {
  await expectLatestRoute(
    <TrainingSpecimenDetailView />, "specimenId", api.get,
    specimen({ id: "a" }), specimen({ id: "b", fullName: "Current record" }),
  );
});

describe("TrainingSpecimenDetailView", () => {
  it("shows the facts of the version as a record to look up, with no step to confirm", async () => {
    renderPage();

    expect(await screen.findByDisplayValue("Nguyen Van An")).toBeTruthy();
    expect(screen.getByDisplayValue("Current")).toBeTruthy();
    expect(screen.getByRole("button", { name: /View Image/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Reject/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Upload Again/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /FRM.0007/ })).toBeNull();
  });

  it("shows an earlier version as Superseded and a scan left unconfirmed by the earlier workflow as such", async () => {
    api.get.mockResolvedValue(specimen({ status: "OBSOLETED" }));
    const { unmount } = renderPage();
    expect(await screen.findByDisplayValue("Superseded")).toBeTruthy();
    unmount();

    api.get.mockResolvedValue(specimen({ status: "PENDING_CONFIRMATION", effectiveDate: null }));
    renderPage();
    expect(await screen.findByDisplayValue("Not confirmed (earlier workflow)")).toBeTruthy();
  });

  it("lists every version of the person in the sub-tab under the footer, newest first, and marks the one that is open", async () => {
    renderPage();

    expect(await screen.findByRole("tab", { name: "Specimen Signature Revision" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Viewing")).toBeTruthy());
    expect(screen.getByRole("button", { name: "1" })).toBeTruthy();
    expect(api.revisions).toHaveBeenCalledWith("s2", expect.objectContaining({ sortBy: "versionNo", sortDirection: "desc", page: 1 }));
  });

  it("opens the images of the version when View Image is pressed", async () => {
    api.image.mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /View Image/ }));
    await waitFor(() => expect(api.image).toHaveBeenCalledWith("s2", 2, "shown"));
  });

  it("offers the original only when a watermark was stamped, and opens it as the original", async () => {
    api.image.mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    api.get.mockResolvedValue(specimen({ watermarked: true }));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /View Image/ }));
    expect(await screen.findByText(/Showing the pictures with the watermark/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show Original" }));
    await waitFor(() => expect(api.image).toHaveBeenCalledWith("s2", 1, "original"));
    expect(await screen.findByText(/Showing the pictures as they were uploaded/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show With Watermark" })).toBeTruthy();
  });

  it("does not offer an original when no watermark was stamped", async () => {
    api.image.mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /View Image/ }));
    await waitFor(() => expect(api.image).toHaveBeenCalledWith("s2", 1, "shown"));
    expect(screen.queryByRole("button", { name: "Show Original" })).toBeNull();
  });
});
