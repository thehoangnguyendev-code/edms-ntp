import { expectLatestRoute } from "@/__tests__/expectLatestRoute";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/api/trainingActivities", () => ({ trainingReviewsApi: api, trainingActivitiesApi: {}, trainingError: () => "" }));
const toast = vi.hoisted(() => ({ showToast: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ actions }: { actions?: React.ReactNode }) => <div>{actions}</div> }));
vi.mock("@/features/training-activities/shared/TrainingPersonRelatedCard", () => ({ TrainingPersonRelatedCard: () => null }));
vi.mock("@/components/audit-trail/AuditTrailTab", () => ({ AuditTrailTab: () => null }));

import { PersonnelReviewDetailView } from "@/features/training-activities/personnel-reviews/PersonnelReviewDetailView";

const review = {
  id: "rv1", reviewNo: 1, personUserId: "p1", fullName: "User A", kind: "NEW_HIRE", status: "OPEN", capabilities: { editItems: true }, workflow: undefined,
  items: [{ itemCode: "SPECIMEN", label: "Specimen signature", hint: "Hint", status: "PENDING", canLink: false,
    systemCheck: { found: true, parts: [{ template: "Specimen signature record, version {version}, effective {date}.", values: { version: 7, date: "29/10/2026" } }] } }],
};

afterEach(cleanup);

it("keeps the current PersonnelReviewDetailView when the previous request resolves last", async () => {
  await expectLatestRoute(
    <PersonnelReviewDetailView />, "reviewId", api.get,
    { ...review, id: "a" }, { ...review, id: "b", fullName: "Current record" },
  );
});

describe("PersonnelReviewDetailView checklist", () => {
  it("writes the system check from its sentences and keeps the actions of a row in a menu", async () => {
    api.get.mockResolvedValue(review);
    render(<MemoryRouter initialEntries={["/r/rv1"]}><Routes><Route path="/r/:reviewId" element={<PersonnelReviewDetailView />} /></Routes></MemoryRouter>);

    fireEvent.click(await screen.findByRole("tab", { name: /Checklist/ }));

    expect(await screen.findByText("Specimen signature record, version 7, effective 29/10/2026.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByText("Update")).toBeTruthy();
    expect(screen.queryByText("View scanned tests")).toBeNull();
  });

  it("has its commands in the footer on the Checklist tab only, shows the last training of a line, and no Job Role line, Matrix Gaps tab or refresh", async () => {
    api.get.mockResolvedValue({ ...review, jobRoles: [{ id: "j1", name: "QC Analyst" }], items: [
      { itemCode: "T1", checkType: "TRAINING", label: "SOP.0001 — Gowning", status: "PENDING", lastDone: "2026-01-05", requirementStatus: "UPDATE_NEEDED" },
    ] });
    render(<MemoryRouter initialEntries={["/r/rv1"]}><Routes><Route path="/r/:reviewId" element={<PersonnelReviewDetailView />} /></Routes></MemoryRouter>);

    await screen.findByRole("tab", { name: /Checklist/ });
    expect(screen.queryByRole("button", { name: "Arrange training" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change Job Role" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Checklist/ }));

    // at the foot only: the header holds Back alone
    expect((await screen.findAllByRole("button", { name: "Arrange training" })).length).toBe(1);
    expect(screen.getAllByRole("button", { name: "Change Job Role" }).length).toBe(1);
    expect(screen.queryByText("QC Analyst")).toBeNull();
    expect(screen.getByText("05/01/2026")).toBeTruthy();
    expect(screen.getByText("New revision not trained")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Matrix Gaps/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Refresh/ })).toBeNull();
  });
});
