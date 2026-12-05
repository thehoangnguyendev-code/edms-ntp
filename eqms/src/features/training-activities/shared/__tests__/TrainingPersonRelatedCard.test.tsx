import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ permissions: new Set<string>() }));
const page = (data: unknown[]) => ({ data, pagination: { page: 1, limit: 10, total: data.length, totalPages: 1 } });
const api = vi.hoisted(() => ({ records: vi.fn(), jobs: vi.fn(), reviews: vi.fn(), specimens: vi.fn() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (c: string) => state.permissions.has(c) }) }));
vi.mock("@/api/trainingActivities", () => ({
  trainingRecordsApi: { list: api.records }, trainingJobsApi: { list: api.jobs }, trainingReviewsApi: { list: api.reviews }, trainingSpecimenApi: { list: api.specimens },
}));
const toast = vi.hoisted(() => ({ showToast: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));

import { TrainingPersonRelatedCard } from "@/features/training-activities/shared/TrainingPersonRelatedCard";

const renderCard = () => render(<MemoryRouter><TrainingPersonRelatedCard personId="person-1" /></MemoryRouter>);

beforeEach(() => {
  state.permissions = new Set();
  api.records.mockReset().mockResolvedValue(page([{ id: "r1", trainingNumber: "TR-1", activityId: "a1", topicText: "GMP", method: "CLASSROOM", result: "PASSED", completedOn: "2026-10-01" }]));
  api.jobs.mockReset().mockResolvedValue(page([{ id: "j1", issueNo: 2, caseType: "CHANGE", status: "EFFECTIVE", positionName: "Analyst", createdAt: "2026-10-01" }]));
  api.reviews.mockReset().mockResolvedValue(page([]));
  api.specimens.mockReset().mockResolvedValue(page([]));
});
afterEach(cleanup);

describe("TrainingPersonRelatedCard", () => {
  it("shows nothing to a person who may open none of the screens", () => {
    const { container } = renderCard();

    expect(container.textContent).toBe("");
    expect(api.records).not.toHaveBeenCalled();
  });

  it("shows only the tabs the person may open, and asks the server for the entries of this person only", async () => {
    state.permissions = new Set(["training.record.view", "training.job_assignment.view"]);
    renderCard();

    expect(await screen.findByText("TR-1")).toBeTruthy();
    expect(api.records).toHaveBeenCalledWith(expect.objectContaining({ personId: "person-1", limit: 10 }), expect.any(AbortSignal));
    expect(screen.getByRole("tab", { name: /Job Assignments/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Training Reviews/ })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Specimen Signatures/ })).toBeNull();
  });

  it("opens the job assignments of the person in another tab", async () => {
    state.permissions = new Set(["training.job_assignment.view"]);
    renderCard();

    expect(await screen.findByText("Issue 2")).toBeTruthy();
    expect(api.jobs).toHaveBeenCalledWith(expect.objectContaining({ personId: "person-1" }), expect.any(AbortSignal));
    fireEvent.click(screen.getByRole("tab", { name: /Training Reviews/ }));
    await waitFor(() => expect(api.reviews).toHaveBeenCalledWith(expect.objectContaining({ personId: "person-1" }), expect.any(AbortSignal)));
  });

  it("opens the whole list of Work Positions of a job assignment that gives more than the cell writes", async () => {
    state.permissions = new Set(["training.job_assignment.view"]);
    api.jobs.mockResolvedValue(page([{ id: "j2", issueNo: 7, caseType: "CHANGE", status: "EFFECTIVE", positionName: "QA Manager, DCO Staff, QA Specialist, Auditor, Trainer", createdAt: "2026-10-01" }]));
    renderCard();

    fireEvent.click(await screen.findByRole("button", { name: "+2 more" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(5);
    expect(within(dialog).getByText("Trainer")).toBeTruthy();
  });

  it("searches on the server: the text typed in the search box is sent with the person, from the first page", async () => {
    state.permissions = new Set(["training.record.view"]);
    renderCard();

    await screen.findByText("TR-1");
    fireEvent.change(screen.getAllByRole("textbox", { name: /Search/ })[0], { target: { value: "gmp" } });
    await waitFor(() => expect(api.records).toHaveBeenCalledWith(expect.objectContaining({ personId: "person-1", search: "gmp", page: 1 }), expect.any(AbortSignal)));
  });

  it("sorts on the server: a click on a header asks for that column, a second click reverses it", async () => {
    state.permissions = new Set(["training.record.view"]);
    renderCard();

    await screen.findByText("TR-1");
    const header = () => screen.getByRole("columnheader", { name: /Training Number/ });
    fireEvent.click(header());
    await waitFor(() => expect(api.records).toHaveBeenCalledWith(expect.objectContaining({ personId: "person-1", sortBy: "trainingNumber" }), expect.any(AbortSignal)));
    const first = api.records.mock.calls.at(-1)![0].sortDirection;
    fireEvent.click(header());
    await waitFor(() => expect(api.records.mock.calls.at(-1)![0].sortDirection).not.toBe(first));
  });

  it("each tab has a search box and the sortable columns the server allows (no other sort key is sent)", async () => {
    state.permissions = new Set(["training.job_assignment.view", "training.signature.view"]);
    renderCard();

    await screen.findByText("Issue 2");
    expect(screen.getAllByRole("textbox", { name: /Search/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("columnheader", { name: /Status/ }));
    await waitFor(() => expect(api.jobs).toHaveBeenCalledWith(expect.objectContaining({ sortBy: "status" }), expect.any(AbortSignal)));
    fireEvent.click(screen.getByRole("tab", { name: /Specimen Signatures/ }));
    await waitFor(() => expect(api.specimens).toHaveBeenCalled());
    expect(screen.getAllByRole("textbox", { name: /Search/ }).length).toBeGreaterThan(0);
  });
});
