import React from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionStatusMatrix, describeRule } from "@/features/security-authorization/lifecycle-policies/components/ActionStatusMatrix";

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
      policy({ id: "p3", actionCode: "UPGRADE_REVISION", fromStatus: "EFFECTIVE", requiredPermissionCode: "documents.revision.upgrade",
        relations: [{ id: "r3", relationDefinitionId: "d3", relationCode: "P", relationDisplayName: "Holds permission documents.workspace.operate", resolverCode: "PERMISSION_RESOLVER", priority: 1 }] }),
    ],
    getOptions: async () => ({ permissions: [{ code: "documents.workspace.operate", name: "Operate the document workspace" }] }),
  },
}));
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

  it("in words: every rule is one sentence under its status, naming who may and who may not", async () => {
    render(<MemoryRouter><ActionStatusMatrix view="sentences" /></MemoryRouter>);
    const draft = await screen.findByRole("region", { name: "Draft" });
    expect(within(draft).getByText("A person who holds documents.revision.submit and is Author can submit review while the record is draft.")).toBeTruthy();
    expect(within(draft).getByText("A person who holds documents.revision.cancel can cancel while the record is draft. Not allowed for: Reviewer.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("in words: when one of several is enough, a held permission is joined with 'or', not 'and'", () => {
    const relation = (name: string, resolverCode = "X") => ({ id: name, relationDefinitionId: name, relationCode: name, relationDisplayName: name, resolverCode, priority: 1 });
    const sentence = describeRule(policy({
      requiredPermissionName: "Cancel Revision", relationMatchRule: "ANY",
      relations: [relation("Author"), relation("Co-Author"), relation("Holds permission documents.workspace.operate", "PERMISSION_RESOLVER")],
    }) as never, "CANCEL", "DRAFT");
    expect(sentence).toBe("A person who holds Cancel Revision and is Author or Co-Author or holds documents.workspace.operate can cancel while the record is draft.");
  });

  const held = (code: string) => ({ id: code, relationDefinitionId: code, relationCode: code, relationDisplayName: `Holds permission ${code}`, resolverCode: "PERMISSION_RESOLVER", priority: 1 });

  it("in words: a second permission is called by its name, not by its code", () => {
    const sentence = describeRule(policy({ requiredPermissionName: "Cancel Revision", relationMatchRule: "ANY", relations: [held("documents.workspace.operate")] }) as never,
      "CANCEL", "DRAFT", (code) => (code === "documents.workspace.operate" ? "Operate the document workspace" : undefined));
    expect(sentence).toBe("A person who holds Cancel Revision and holds Operate the document workspace can cancel while the record is draft.");
  });

  it("in words: the permission the rule already asks for is not said twice", () => {
    const author = { id: "a", relationDefinitionId: "a", relationCode: "AUTHOR", relationDisplayName: "Author", resolverCode: "X", priority: 1 };
    const own = held("documents.revision.submit");
    // one of several is enough, and one of them is the permission everybody here already holds: nothing more is asked
    expect(describeRule(policy({ requiredPermissionName: "Submit", relationMatchRule: "ANY", relations: [author, own] }) as never, "SUBMIT_REVIEW", "DRAFT"))
      .toBe("A person who holds Submit can submit review while the record is draft.");
    // all are needed: only the repeated one is left out
    expect(describeRule(policy({ requiredPermissionName: "Submit", relationMatchRule: "ALL", relations: [author, own] }) as never, "SUBMIT_REVIEW", "DRAFT"))
      .toBe("A person who holds Submit and is Author can submit review while the record is draft.");
  });

  it("in words: the screen asks the server for the permission names", async () => {
    render(<MemoryRouter><ActionStatusMatrix view="sentences" /></MemoryRouter>);
    await screen.findByText("A person who holds documents.revision.upgrade and holds Operate the document workspace can upgrade revision while the record is effective.");
  });

  it("lists a relation the person must NOT hold under 'But not'", async () => {
    renderMatrix();
    await waitFor(() => expect(screen.getAllByText("Permission only").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText("Permission only")[0].closest("button")!);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("But not")).toBeTruthy();
    expect(within(drawer).getByText("Reviewer")).toBeTruthy();
  });
});
