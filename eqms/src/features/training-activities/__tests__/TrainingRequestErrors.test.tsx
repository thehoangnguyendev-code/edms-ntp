import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TrainingSpecimenView } from "@/features/training-activities/specimens/TrainingSpecimenView";
import { TrainingRequirementListView } from "@/features/training-activities/requirements/TrainingRequirementListView";
import { TrainingNumberAllocationLogView } from "@/features/training-activities/records/TrainingNumberAllocationLogView";
import { TrainingLegacyEvidenceView } from "@/features/training-activities/records/TrainingLegacyEvidenceView";
import { ExportsPersonalTab } from "@/features/training-activities/records/tabs/ExportsPersonalTab";
import { ExportsDeliveriesTab } from "@/features/training-activities/records/tabs/ExportsDeliveriesTab";
import { ExportsBatchesTab } from "@/features/training-activities/records/tabs/ExportsBatchesTab";
import { TrainingRecordsTable } from "@/features/training-activities/records/components/TrainingRecordsTable";
import { TrainingActivityListView } from "@/features/training-activities/activities/TrainingActivityListView";
import { TrainingMatrixVersionsPanel } from "@/features/training-activities/matrices/TrainingMatrixVersionsPanel";
import { TrainingMatrixListView } from "@/features/training-activities/matrices/TrainingMatrixListView";
import { TrainingJobListView } from "@/features/training-activities/jobs/TrainingJobListView";
import { PersonJobRolesPanel } from "@/features/training-activities/jobs/PersonJobRolesPanel";
import { ComplianceGapsTab } from "@/features/training-activities/compliance/tabs/ComplianceGapsTab";
import { ComplianceRetentionTab } from "@/features/training-activities/compliance/tabs/ComplianceRetentionTab";
import { ComplianceSuspensionsTab } from "@/features/training-activities/compliance/tabs/ComplianceSuspensionsTab";
import { TrainingJobRolesView } from "@/features/settings/training-administration/job-roles/TrainingJobRolesView";
import { ReviewChecklistsView } from "@/features/settings/training-administration/review-checklists/ReviewChecklistsView";

const list = vi.hoisted(() => vi.fn());
const compare = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/api/trainingActivities", async (original) => ({
  ...(await original<object>()),
  trainingError: () => "Request failed",
  trainingSpecimenApi: { list },
  trainingRequirementsApi: { list, listPeople: async () => [] },
  trainingMatrixApi: { list, versions: () => list, compare, positions: async () => [], personPositions: list },
  trainingRecordsApi: { list, numberAllocationLog: list },
  trainingLegacyApi: { queue: list },
  trainingExportsApi: { list },
  trainingRecordDeliveriesApi: { list },
  trainingBatchExportsApi: { list },
  trainingJobsApi: { list },
  trainingJobRoleApi: { list },
  trainingReviewTemplatesApi: { list },
  trainingActivitiesApi: { list },
  trainingComplianceApi: { coverage: list, gapTrainings: async () => ({ data: [] }) },
  trainingFollowUpApi: { suspensions: list, retention: list },
}));
vi.mock("@/api/myTraining", () => ({ myTrainingApi: { records: list } }));
vi.mock("@/api/dictionary", () => ({ dictionaryApi: { getDepartments: async () => [], getPositions: async () => [] } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => false }) }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/hooks/useWaitingForMe", () => ({
  useWaitingForMe: () => ({ params: {}, on: false, count: 0, showCount: true, select: () => undefined, assignedFilter: { id: "assigned", label: "Assigned to", value: "", options: [{ label: "All", value: "" }], onChange: () => undefined } }),
}));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("../shared/useOwnDepartment", async (original) => ({
  ...(await original<object>()), useOwnDepartment: () => ({ loaded: true, id: "qa" }),
}));

const department = { departmentId: "qa", departmentFilter: { id: "department", label: "Department", options: [], value: "qa", onChange: vi.fn() } };
const exportsProps = { creating: false, setCreating: vi.fn() };
const pagination = { page: 1, limit: 10, total: 0, totalPages: 1 };
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  list.mockReset();
});

it.each([
  ["Specimens", <TrainingSpecimenView />],
  ["Requirements", <TrainingRequirementListView />],
  ["Records", <TrainingRecordsTable mine={false} />],
  ["My Records", <TrainingRecordsTable mine />],
  ["Legacy Evidence", <TrainingLegacyEvidenceView />],
  ["Personal exports", <ExportsPersonalTab {...exportsProps} />],
  ["Batch exports", <ExportsBatchesTab {...exportsProps} />],
  ["Deliveries", <ExportsDeliveriesTab />],
  ["Job assignments", <TrainingJobListView />],
  ["Person jobs", <PersonJobRolesPanel />],
  ["Roles", <TrainingJobRolesView />],
  ["Checklists", <ReviewChecklistsView />],
  ["Gap List", <ComplianceGapsTab {...department} />],
  ["Suspensions", <ComplianceSuspensionsTab {...department} />],
  ["Retention", <ComplianceRetentionTab {...department} />],
  ["Activities", <TrainingActivityListView />],
  ["Matrix", <TrainingMatrixListView />],
  ["Numbers", <TrainingNumberAllocationLogView />],
] as const)("%s keeps the list error until a successful search, including zero matches", async (_, view) => {
  list.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ data: [], pagination, retentionYears: 5, canSubmit: false });
  render(<MemoryRouter>{view}</MemoryRouter>);
  await screen.findByText("Request failed");
  fireEvent.change(screen.getAllByPlaceholderText(/^(Search |Matrix,)/i)[0], { target: { value: "GMP" } });
  await waitFor(() => expect(list.mock.calls.at(-1)?.[0].search).toBe("GMP"));
  await waitFor(() => expect(screen.queryByText("Request failed")).toBeNull());
});

it("removes a comparison error when comparing the same versions succeeds", async () => {
  list.mockResolvedValue({ data: [{ id: "v2", previousId: "v1", status: "EFFECTIVE", versionNo: 2 }], pagination: { ...pagination, total: 1 } });
  compare.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ from: 1, to: 2, positions: [], added: [], removed: [], changed: [] });
  render(<MemoryRouter><TrainingMatrixVersionsPanel matrixId="m" currentVersionId="v2" /></MemoryRouter>);
  const attempt = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByText("Compare With Previous"));
  };
  await attempt();
  await screen.findByText("Request failed");
  await attempt();
  await screen.findByText(/What Changed from Version 1 to Version 2/i);
  expect(compare).toHaveBeenLastCalledWith("v1", "v2");
  expect(screen.queryByText("Request failed")).toBeNull();
});
