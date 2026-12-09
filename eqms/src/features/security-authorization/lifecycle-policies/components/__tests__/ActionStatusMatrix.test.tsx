import React from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionStatusMatrix } from "@/features/security-authorization/lifecycle-policies/components/ActionStatusMatrix";

const navigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => ({ ...(await importOriginal<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermissionAlias: () => true, hasPermission: () => true }) }));

const policy = (over: Record<string, unknown>) => ({
  id: "p1", moduleKey: "DOCUMENT_CONTROL", workflowKey: "REVISION", objectType: "REVISION", actionCode: "SUBMIT_REVIEW", fromStatus: "DRAFT",
  requiredPermissionCode: "documents.revision.submit", priority: 100, active: true, system: true, actors: [], relations: [], ...over,
});
vi.mock("@/features/security-authorization/api/workflowActionPolicy", () => ({
  workflowActionPolicyApi: {
    listPolicies: async () => [
      policy({ id: "p1", relations: [{ id: "r1", relationDefinitionId: "d1", relationCode: "AUTHOR", relationDisplayName: "Author", resolverCode: "X", priority: 1 }] }),
      policy({ id: "p2", actionCode: "CANCEL", requiredPermissionCode: "documents.revision.cancel",
        relations: [{ id: "r2", relationDefinitionId: "d2", relationCode: "REVIEWER", relationDisplayName: "Reviewer", resolverCode: "X", priority: 1, forbidden: true }] }),
    ],
  },
}));
vi.mock("@/features/security-authorization/api/lifecycleStatePolicy", () => ({ lifecycleStatePolicyApi: { list: async () => [
  { id: "s1", moduleKey: "documents", objectType: "DOCUMENT_REVISION", capabilityCode: "PREVIEW", statusCode: "PENDING_REVIEW", actorScope: "AUTHOR", requiredPermissionCode: "documents.revision.view", priority: 1, active: true, system: true },
  { id: "s2", moduleKey: "documents", objectType: "DOCUMENT_REVISION", capabilityCode: "PREVIEW", statusCode: "PENDING_REVIEW", actorScope: "PARTICIPANT", requiredPermissionCode: "documents.revision.view", priority: 1, active: true, system: true },
  { id: "s3", moduleKey: "documents", objectType: "DOCUMENT_REVISION", capabilityCode: "VIEW", statusCode: "EFFECTIVE", actorScope: "ANY", requiredPermissionCode: "documents.revision.view", priority: 1, active: true, system: true },
] } }));

afterEach(() => { cleanup(); navigate.mockClear(); });

const renderMatrix = () => render(<MemoryRouter><ActionStatusMatrix /></MemoryRouter>);

describe("Action matrix: who can do what, and when", () => {
  it("writes who may act inside the cell, 'Permission only' when no relation is needed", async () => {
    renderMatrix();
    await waitFor(() => expect(screen.getAllByText("Author").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Permission only").length).toBeGreaterThan(0);
  });

  it("opens a drawer with the permission, the relation, the exception, and links to the policy and the Simulator", async () => {
    renderMatrix();
    await waitFor(() => expect(screen.getAllByText("Author").length).toBeGreaterThan(0));
    fireEvent.click(within(screen.getByText("Submit Review").closest("tr")!).getByText("Author").closest("button")!);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("documents.revision.submit")).toBeTruthy();
    fireEvent.click(within(drawer).getByRole("button", { name: /Open policy/ }));
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/\/p1\/edit$/));
    fireEvent.click(within(drawer).getByRole("button", { name: /Test in Simulator/ }));
    expect(navigate).toHaveBeenCalledWith("/security/authorization-diagnostics?tab=simulator");
  });

  it("lists a relation the person must NOT hold under 'But not'", async () => {
    renderMatrix();
    await waitFor(() => expect(screen.getAllByText("Permission only").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("Permission only")[0].closest("button")!);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("But not")).toBeTruthy();
    expect(within(drawer).getByText("Reviewer")).toBeTruthy();
  });

  it("shows who may preview a Revision's review snapshot (state rows) in the same matrix, and leaves out VIEW rows that no check reads", async () => {
    renderMatrix();
    await waitFor(() => expect(screen.getByText("Flow participant")).toBeTruthy());
    expect(screen.getAllByText("Author").length).toBeGreaterThan(1);
    expect(screen.queryByText("View")).toBeNull();
  });
});
