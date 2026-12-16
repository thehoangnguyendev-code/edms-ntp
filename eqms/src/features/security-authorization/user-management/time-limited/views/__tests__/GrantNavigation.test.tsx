import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { BreadcrumbProvider } from "@/contexts/BreadcrumbContext";
import { ToastProvider } from "@/components/ui/toast/Toast";
import { TimeLimitedUserDetailView } from "../TimeLimitedUserDetailView";
import { TimeLimitedUserEditView } from "../TimeLimitedUserEditView";

const api = vi.hoisted(() => ({ getTimeLimitedUserGrant: vi.fn() }));
vi.mock("@/api/settings", () => ({ settingsApi: api }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermissionAlias: () => true }) }));
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({ ESignatureModal: () => null }));
afterEach(cleanup);

it.each([TimeLimitedUserEditView, TimeLimitedUserDetailView])("ignores a late grant in %s", async (View) => {
  const grant = {
    id: "g2", username: "second", fullName: "Second User", status: "ACTIVE", windowState: "ACTIVE",
    startAt: "2026-10-01T00:00:00Z", endAt: "2026-11-01T00:00:00Z", notifyEmailOnExpiry: false,
  };
  let finish!: (value: typeof grant) => void;
  api.getTimeLimitedUserGrant.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(grant);
  render(<MemoryRouter initialEntries={["/grant/g1"]}><BreadcrumbProvider><ToastProvider>
    <Link to="/grant/g2">Next grant</Link>
    <Routes><Route path="/grant/:id" element={<View />} /></Routes>
  </ToastProvider></BreadcrumbProvider></MemoryRouter>);
  fireEvent.click(screen.getByText("Next grant"));
  await screen.findAllByText("Second User");
  await act(async () => { finish({ ...grant, id: "g1", fullName: "First User" }); });
  expect(screen.queryByText("First User")).toBeNull();
  expect(screen.getAllByText("Second User").length).toBeGreaterThan(0);
});
