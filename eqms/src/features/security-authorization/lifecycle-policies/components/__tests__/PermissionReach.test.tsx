import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PermissionReach, PermissionReachChange } from "@/features/security-authorization/lifecycle-policies/components/PermissionReach";

const can = vi.hoisted(() => ({ value: true }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => can.value }) }));
vi.mock("@/api/settings", () => ({
  settingsApi: { getAccessExplorerHolders: async (code: string) => ({ activeHolderCount: code === "a.old" ? 3 : code === "a.new" ? 8 : 1 }) },
}));

afterEach(() => { cleanup(); can.value = true; });

describe("Permission reach", () => {
  it("shows how many active people hold a permission, linking to who they are", async () => {
    render(<MemoryRouter><PermissionReach code="a.old" /></MemoryRouter>);
    const link = await screen.findByRole("link");
    expect(link.textContent).toContain("3");
    expect(link.getAttribute("href")).toContain("access-explorer/a.old");
  });

  it("shows before and after when the permission of a rule is changed", async () => {
    render(<MemoryRouter><PermissionReachChange before="a.old" after="a.new" /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/3.*8/)).toBeTruthy());
  });

  it("shows nothing to a person who may not view access", () => {
    can.value = false;
    const { container } = render(<MemoryRouter><PermissionReach code="a.old" /></MemoryRouter>);
    expect(container.textContent).toBe("");
  });
});
