import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { BreadcrumbProvider } from "@/contexts/BreadcrumbContext";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), overview: vi.fn(), participantPage: vi.fn(), people: vi.fn() }));
vi.mock("@/api/trainingActivities", async (importOriginal) => ({ ...(await importOriginal<object>()), trainingActivitiesApi: api, trainingDocumentSourcesApi: { get: async () => ({ documents: [], sessionDefaults: null }) } }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true, hasPermissionAlias: () => true }) }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/audit-trail/AuditTrailTab", () => ({ AuditTrailTab: () => <div>audit</div> }));
import { withParticipantSummary } from "./trainingQueryFixture";
import { TrainingActivityDetailView } from "@/features/training-activities/activities/TrainingActivityDetailView";

const session = (trainerUserId: string | null) => ({
  id: "s1", activityId: "a1", sessionNo: 1, method: "CLASSROOM", assessmentMethod: "TEST", trainerUserId, trainerName: trainerUserId ? "Head" : null,
  status: "PLANNED", locationType: "ONSITE", topics: [{ id: "t1", topicText: "SOP.1" }],
});
const planned = (trainerUserId: string | null) => ({
  id: "a1", trainingNumber: "TRN/QC/26-176", trainingTopics: "SOP.1", status: "PLANNED", kind: "UNPLANNED", kindReason: "NEW_SOP", version: 2, departmentName: "QC", createdAt: "2026-12-16T00:34:00Z", createdByName: "Head",
  approvedOn: null, completedOn: null, sessions: [session(trainerUserId)], participants: [], approvers: [] as unknown[], confirmations: [] as unknown[], qaList: null, resultsToQa: null, passPercent: 70,
  capabilities: { planSessions: true, edit: true } as Record<string, unknown>,
});

const open = async (a: Record<string, unknown>) => {
  api.get.mockResolvedValue(a);
  api.overview.mockImplementation(async () => withParticipantSummary(await api.get()));
  render(
    <BreadcrumbProvider>
      <MemoryRouter initialEntries={["/training-management/activities/a1/edit"]}>
        <Routes><Route path="/training-management/activities/:activityId/edit" element={<TrainingActivityDetailView mode="edit" />} /></Routes>
      </MemoryRouter>
    </BreadcrumbProvider>,
  );
};

beforeEach(() => {
  window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.values(api).forEach((f) => f.mockReset());
  api.participantPage.mockResolvedValue({ data: [], pagination: { total: 0, totalPages: 1 } });
  api.people.mockResolvedValue([]);
});
afterEach(cleanup);

describe("The first step of Prepare this training", () => {
  it("is not ticked while a session has no trainer (the drafting department has no head)", async () => {
    await open(planned(null));
    const step = await screen.findByText(/Add the session: topic, method, trainer and date/);
    expect(step.className).not.toContain("line-through");
  });

  it("is ticked once every session has a trainer", async () => {
    await open(planned("u1"));
    const step = await screen.findByText(/Add the session: topic, method, trainer and date/);
    expect(step.className).toContain("line-through");
  });
});
