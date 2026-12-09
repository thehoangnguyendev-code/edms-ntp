import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LifecyclePoliciesView } from "../LifecyclePoliciesView";

vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermissionAlias: () => true, hasPermission: () => true }) }));
vi.mock("@/features/security-authorization/lifecycle-policies/components/ActionStatusMatrix", () => ({ ActionStatusMatrix: () => <div>MATRIX VIEW</div> }));
vi.mock("../WorkflowTransitionsView", () => ({ WorkflowTransitionsView: React.forwardRef(() => <div>POLICY LIST VIEW</div>) }));
vi.mock("../WorkflowRolesView", () => ({ WorkflowRolesView: React.forwardRef(() => <div>ROLE LABELS VIEW</div>) }));

const Where = () => <span data-testid="where">{useLocation().search}</span>;
afterEach(cleanup);

describe("Workflow Authorization: the policy list is a view of the Action Matrix tab", () => {
  it("has two tabs only, and ?tab=transitions opens the list view of the first", () => {
    render(<MemoryRouter initialEntries={["/security/lifecycle-policies?tab=transitions"]}><LifecyclePoliciesView /><Where /></MemoryRouter>);
    expect(screen.queryByText("Transition Policies")).toBeNull();
    expect(screen.getByText("Role Labels")).toBeTruthy();
    expect(screen.getByText("POLICY LIST VIEW")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Policy list" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("switches between the matrix and the policy list without leaving the tab", () => {
    render(<MemoryRouter initialEntries={["/security/lifecycle-policies"]}><LifecyclePoliciesView /><Where /></MemoryRouter>);
    expect(screen.getByText("MATRIX VIEW")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Policy list" }));
    expect(screen.getByText("POLICY LIST VIEW")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toContain("tab=transitions");
    fireEvent.click(screen.getByRole("button", { name: "Action Matrix" }));
    expect(screen.getByText("MATRIX VIEW")).toBeTruthy();
  });

  it("does not show the view switch on the Role Labels tab", () => {
    render(<MemoryRouter initialEntries={["/security/lifecycle-policies?tab=roles"]}><LifecyclePoliciesView /></MemoryRouter>);
    expect(screen.getByText("ROLE LABELS VIEW")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Policy list" })).toBeNull();
  });
});
