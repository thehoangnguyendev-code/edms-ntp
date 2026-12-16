import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), navigation: vi.fn(), layout: "DOUBLE" as string | undefined,
}));
vi.mock("@/hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));
vi.mock("@/components/branding/BrandLogo", () => ({
  BrandLogo: () => <span>logo</span>, useBranding: () => ({ showSidebarUserProfile: false, sidebarLayout: state.layout }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "rail-user", permissions: ["*"] }, logout: vi.fn() }),
}));
vi.mock("@/api/navigation", () => ({
  invalidateNavigationCache: vi.fn(),
  navigationApi: { getNavigation: state.navigation, getTaskCounts: vi.fn(async () => ({ counts: {}, shared: {} })) },
}));
vi.mock("@/api/notifications", () => ({ notificationApi: { getSummary: vi.fn(async () => ({})) } }));
vi.mock("@/lib/realtime/notificationEvents", () => ({ subscribeNotificationsChanged: () => () => undefined }));
vi.mock("@/api/userUiPreferences", async (original) => ({
  ...(await original<typeof import("@/api/userUiPreferences")>()), userUiPreferencesApi: state,
}));

import { Sidebar } from "@/app/layout/sidebar/Sidebar";

const authorized = [
  { id: "self-service", label: "Self-Service", children: [{ id: "dashboard", label: "Dashboard" }] },
  { id: "doc-control", label: "Document Control", children: [{ id: "doc-all", label: "All Documents" }, { id: "doc-owned-me", label: "Documents Owned By Me" }] },
];
const onNavigate = vi.fn();
const mount = (isCollapsed = false, path = "/dashboard", activeId = "dashboard") => render(<MemoryRouter initialEntries={[path]}>
  <Sidebar isCollapsed={isCollapsed} activeId={activeId} onNavigate={onNavigate} isMobileOpen={false} onClose={vi.fn()} onToggleSidebar={vi.fn()} />
</MemoryRouter>);
const rail = () => screen.getByRole("navigation", { name: "Main menu" });
const menu = () => screen.getByRole("navigation", { name: "Sidebar navigation" });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  state.layout = "DOUBLE";
  state.navigation.mockResolvedValue(authorized);
  state.get.mockResolvedValue({});
});
afterEach(cleanup);

describe("sidebar in two levels", () => {
  it("lists the modules as icons and only the entries of the current module beside them", async () => {
    mount();
    await waitFor(() => expect(within(rail()).queryByRole("button", { name: "Document Control" })).not.toBeNull());
    expect(within(rail()).getByRole("button", { name: "Self-Service" })).toHaveAttribute("aria-pressed", "true");
    expect(within(menu()).getByRole("button", { name: /^Dashboard/ })).toBeInTheDocument();
    expect(within(menu()).queryByRole("button", { name: /^All Documents/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /All Items/ })).toBeNull();
  });

  it("opens every group of a module by default and still lets one be closed", async () => {
    state.navigation.mockResolvedValue([...authorized, { id: "training-management", label: "Training Management", children: [
      { id: "training-planning", label: "Training Programme", children: [{ id: "training-matrices", label: "Training Matrix" }] },
      { id: "training-people", label: "Personnel Qualification", children: [{ id: "training-job-assignments", label: "Job Assignments" }] },
    ] }]);
    mount();
    fireEvent.click(await within(rail()).findByRole("button", { name: "Training Management" }));
    expect(await within(menu()).findByRole("button", { name: /^Training Matrix/ })).toBeInTheDocument();
    expect(within(menu()).getByRole("button", { name: /^Job Assignments/ })).toBeInTheDocument();
    const group = within(menu()).getByRole("button", { name: /^Training Programme/ });
    expect(group).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(group);
    await waitFor(() => expect(group).toHaveAttribute("aria-expanded", "false"));
    expect(within(menu()).getByRole("button", { name: /^Job Assignments/ })).toBeInTheDocument();
  });

  it("shows another module on its icon without leaving the page", async () => {
    mount();
    fireEvent.click(await within(rail()).findByRole("button", { name: "Document Control" }));
    expect(within(menu()).getByRole("button", { name: /^All Documents/ })).toBeInTheDocument();
    expect(within(menu()).queryByRole("button", { name: /^Dashboard/ })).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(within(menu()).getByRole("button", { name: /^All Documents/ }));
    expect(onNavigate).toHaveBeenCalledWith("doc-all");
  });

  it("searches every module, not only the open one", async () => {
    mount();
    await within(rail()).findByRole("button", { name: "Document Control" });
    fireEvent.change(screen.getByRole("textbox", { name: "Search..." }), { target: { value: "All d" } });
    expect(within(menu()).getByRole("button", { name: /^All Documents/ })).toBeInTheDocument();
  });

  // a record page is no entry of the menu: MainLayout then gives no activeId
  it.each([
    ["a controlled copy", "/documents/controlled-copies/0f1e", "Document Control"],
    ["a document", "/documents/0f1e", "Document Control"],
    ["a page outside every section", "/profile", "Self-Service"],
  ])("stays in the module of %s", async (_name, path, module) => {
    state.navigation.mockResolvedValue([{ id: "notifications", label: "Notifications" }, ...authorized]);
    mount(false, path, "");
    await waitFor(() => expect(within(rail()).queryByRole("button", { name: "Document Control" })).not.toBeNull());
    await waitFor(() => expect(within(rail()).getByRole("button", { name: module })).toHaveAttribute("aria-pressed", "true"));
  });

  it("keeps the icon column when collapsed, with the list beside it out of reach", async () => {
    mount(true);
    await waitFor(() => expect(within(rail()).queryByRole("button", { name: "Document Control" })).not.toBeNull());
    expect(screen.getByRole("navigation", { name: "Sidebar navigation" }).closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
  });

  it("has no icon column when set to one level", async () => {
    state.layout = undefined;
    mount(false);
    await screen.findByRole("button", { name: /^Document Control/ });
    expect(screen.queryByRole("navigation", { name: "Main menu" })).toBeNull();
  });
});
