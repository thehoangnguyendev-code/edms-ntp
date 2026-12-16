import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { PermissionSetFormView } from "../PermissionSetFormView";

const api = vi.hoisted(() => ({ getPermissionSet: vi.fn(), updatePermissionSet: vi.fn() }));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/api/settings", () => ({ settingsApi: api }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => toast }));
vi.mock("@/hooks/useSecurityESign", () => ({ useSecurityESign: () => ({ requestSignature: vi.fn(), signatureModal: null }) }));
vi.mock("@/features/security-authorization/shared/useSodBlockedCodes", () => ({ useSodBlockedCodes: () => ({}) }));
vi.mock("@/features/security-authorization/shared/usePermissionCatalog", () => ({ usePermissionCatalog: () => ({ permissionGroups: [] }) }));
vi.mock("@/features/security-authorization/shared/explorer/PermissionSplitExplorer", () => ({ PermissionSplitExplorer: () => null }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ actions }: { actions: React.ReactNode }) => actions }));

it("prevents editing after a load failure and respects the system lock after retry", async () => {
  api.getPermissionSet.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({
    id: "p1", name: "Locked set", code: "SET", active: true, system: true, permissionCodes: [],
  });
  render(<MemoryRouter initialEntries={["/sets/p1"]}><Routes><Route path="/sets/:id" element={<PermissionSetFormView />} /></Routes></MemoryRouter>);
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(retry);
  expect(await screen.findByDisplayValue("Locked set")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  expect(api.updatePermissionSet).not.toHaveBeenCalled();
});
