import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ impactLines: vi.fn() }));
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingActivitiesApi: api }));
vi.mock("@/features/training-activities/matrices/DocumentImpactAssessmentView", () => ({
  IMPACT_COLOR: { PENDING: "red", MATRIX_UPDATE_PENDING: "amber", DONE: "emerald" },
  IMPACT_LABEL: { PENDING: "Pending Impact Assessment", MATRIX_UPDATE_PENDING: "Pending Matrix Update", DONE: "Done" },
}));

import { TrainingDepartmentsPanel } from "@/features/training-activities/activities/components/TrainingDepartmentsPanel";

const Where = () => <div>at {useLocation().pathname}</div>;
const line = (over: Record<string, unknown>) => ({ id: "l1", departmentName: "Quality Assurance", ownerDepartment: true, impactStatus: "DONE", outcome: "MATRIX_UPDATE_NEEDED", needsTraining: true, requiredCount: 4, listSubmittedAt: "2026-11-22T03:00:00Z", listPending: false, stage: "DONE", canOpen: true, ...over });

const open = () => render(<MemoryRouter initialEntries={["/training-management/activities/a1"]}><Routes><Route path="/training-management/activities/:id" element={<TrainingDepartmentsPanel activityId="a1" />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter>);

beforeEach(() => { api.impactLines.mockReset(); });
afterEach(cleanup);

describe("TrainingDepartmentsPanel", () => {
  it("shows where each department of the document stands and opens the ones the person may open", async () => {
    api.impactLines.mockResolvedValue([
      line({}),
      line({ id: "l2", departmentName: "Quality Control", ownerDepartment: false, impactStatus: "PENDING", needsTraining: false, requiredCount: 0, listSubmittedAt: null, stage: "ASSESSMENT_PENDING", canOpen: false }),
      line({ id: "l3", departmentName: "Production", ownerDepartment: false, listPending: true, listSubmittedAt: null, stage: "LIST_PENDING" }),
    ]);
    open();

    expect(await screen.findByText("Quality Assurance")).toBeTruthy();
    expect(screen.getByText("Pending Impact Assessment")).toBeTruthy();          // Quality Control did not assess yet
    expect(screen.getByText("Not sent")).toBeTruthy();                           // Production needs training and has not sent its list
    expect(screen.getAllByRole("button", { name: "Open" })).toHaveLength(2);     // QA and Production; Quality Control is another department
    expect(screen.getByText("Another department")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Open" })[0]);
    expect(await screen.findByText("at /training-management/document-impact-assessment/l1")).toBeTruthy();
  });

  it("says a list changed after it was sent, so that nobody trusts the old list", async () => {
    api.impactLines.mockResolvedValue([line({ listPending: true, stage: "LIST_PENDING" })]);
    open();

    expect(await screen.findByText("Changed after it was sent")).toBeTruthy();
  });

  it("shows nothing for a training that is not from a document, and a warning when it cannot be read", async () => {
    api.impactLines.mockResolvedValue([]);
    const { container } = open();
    await waitFor(() => expect(api.impactLines).toHaveBeenCalledWith("a1"));
    expect(container.querySelector("section")).toBeNull();
    cleanup();

    api.impactLines.mockRejectedValue(new Error("offline"));
    open();
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
