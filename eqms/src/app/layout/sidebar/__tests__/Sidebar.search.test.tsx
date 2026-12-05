import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), navigation: vi.fn(), searchNavigation: vi.fn(), permissions: ["*"] as string[], mobile: false,
}));
vi.mock("@/hooks/useMediaQuery", () => ({ useMediaQuery: () => state.mobile }));
vi.mock("@/components/branding/BrandLogo", () => ({
  BrandLogo: () => <span>logo</span>, useBranding: () => ({ showSidebarUserProfile: false }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "search-user", permissions: state.permissions }, logout: vi.fn() }),
}));
vi.mock("@/api/navigation", async (importOriginal) => {
  const all: any = await ((() => ({
  navigationApi: { getNavigation: state.navigation, searchNavigation: state.searchNavigation },
  documentApi: { getPendingCounts: vi.fn(async () => ({})) },
})) as (...args: any[]) => any)(importOriginal);
  return { invalidateNavigationCache: vi.fn(), navigationApi: { ...all.navigationApi, getTaskCounts: vi.fn(async () => ({ counts: {}, shared: {} })) } };
});
vi.mock("@/api/documents", async (importOriginal) => {
  const all: any = await ((() => ({
  navigationApi: { getNavigation: state.navigation, searchNavigation: state.searchNavigation },
  documentApi: { getPendingCounts: vi.fn(async () => ({})) },
})) as (...args: any[]) => any)(importOriginal);
  return { documentApi: all.documentApi };
});
vi.mock("@/api/notifications", () => ({ notificationApi: { getSummary: vi.fn(async () => ({})) } }));
vi.mock("@/lib/realtime/notificationEvents", () => ({ subscribeNotificationsChanged: () => () => undefined }));
vi.mock("@/api/userUiPreferences", async (original) => ({
  ...(await original<typeof import("@/api/userUiPreferences")>()), userUiPreferencesApi: state,
}));
vi.mock("@/app/layout/header/SearchDropdown", () => ({ SearchDropdown: () => { throw new Error("Sidebar must not mount a dropdown"); } }));

import { Sidebar } from "@/app/layout/sidebar/Sidebar";
import { useReportUnsavedChanges } from "@/hooks/useReportUnsavedChanges";

const authorized = [
  { id: "self-service", label: "Self-Service", children: [{ id: "dashboard", label: "Dashboard" }] },
  { id: "doc-control", label: "Document Control", children: [{ id: "doc-all", label: "All Documents" }, { id: "doc-owned-me", label: "Documents Owned By Me" }] },
];
const onNavigate = vi.fn();
const onClose = vi.fn();
const DirtyPage = () => { useReportUnsavedChanges("sidebar-search-test", true); return null; };
const mount = (dirty = false, mobileOpen = false) => render(<MemoryRouter initialEntries={["/dashboard"]}>
  {dirty && <DirtyPage />}
  <Sidebar isCollapsed={false} activeId="" onNavigate={onNavigate} isMobileOpen={mobileOpen} onClose={onClose} onToggleSidebar={vi.fn()} />
</MemoryRouter>);
const input = () => screen.getByRole("textbox", { name: "Search..." });
const panel = () => screen.getByRole("tabpanel");

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  state.permissions = ["*"];
  state.mobile = false;
  state.navigation.mockResolvedValue(authorized);
  state.get.mockResolvedValue({});
  state.save.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("sidebar inline search", () => {
  it("filters every keystroke in the tree and opens ancestors without a dropdown or search API", async () => {
    mount();
    await screen.findByRole("button", { name: /^Document Control/ });
    fireEvent.change(input(), { target: { value: "All d" } });
    expect(within(panel()).getByRole("button", { name: /^All Documents/ })).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: /^Document Control/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(panel()).queryByRole("button", { name: /^Self-Service/ })).toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(state.searchNavigation).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(within(panel()).getByRole("button", { name: /^All Documents/ }));
    expect(onNavigate).toHaveBeenCalledWith("doc-all");
  });

  it("restores the prior expansion after clear and uses a separate search collapse state", async () => {
    mount();
    const group = await screen.findByRole("button", { name: /^Document Control/ });
    expect(group).toHaveAttribute("aria-expanded", "false");
    fireEvent.change(input(), { target: { value: "all doc" } });
    fireEvent.click(within(panel()).getByRole("button", { name: /^Document Control/ }));
    expect(within(panel()).getByRole("button", { name: /^Document Control/ })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input()).toHaveValue("");
    expect(within(panel()).getByRole("button", { name: /^Document Control/ })).toHaveAttribute("aria-expanded", "false");
    expect(within(panel()).getByRole("button", { name: /^Self-Service/ })).toBeInTheDocument();
    fireEvent.click(within(panel()).getByRole("button", { name: /^Document Control/ }));
    fireEvent.change(input(), { target: { value: "all doc" } });
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(input()).toHaveValue("");
    expect(within(panel()).getByRole("button", { name: /^Document Control/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("filters only server-exposed nodes even for a wildcard user and reports no results", async () => {
    state.navigation.mockResolvedValue([authorized[0]]);
    mount();
    await screen.findByRole("button", { name: /^Self-Service/ });
    await waitFor(() => expect(within(panel()).queryByRole("button", { name: /^Document Control/ })).toBeNull());
    fireEvent.change(input(), { target: { value: "all doc" } });
    expect(within(panel()).getByRole("status")).toHaveTextContent("No results found");
    expect(within(panel()).queryByRole("button", { name: /^All Documents/ })).toBeNull();
    expect(state.searchNavigation).not.toHaveBeenCalled();
  });

  it("keeps the menu's own names whatever label the server sends (Navigation Labels removed) and keeps favourite branch behavior while searching", async () => {
    state.navigation.mockResolvedValue([authorized[0], { ...authorized[1], label: "Document Library" }]);
    mount();
    await screen.findByRole("button", { name: /^Document Control/ });
    expect(screen.queryByRole("button", { name: /^Document Library/ })).toBeNull();
    fireEvent.change(input(), { target: { value: "all doc" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Document Control to favourites" }));
    expect(state.save).toHaveBeenCalledWith("sidebar-favorites", { ids: expect.arrayContaining(["doc-control", "doc-all", "doc-owned-me"]) });
    fireEvent.click(screen.getByRole("tab", { name: /Favourite/ }));
    expect(within(panel()).getByRole("button", { name: /^All Documents/ })).toBeInTheDocument();
    expect(within(panel()).queryByRole("button", { name: /^Self-Service/ })).toBeNull();
  });

  it("drops a search result when a refreshed server navigation no longer exposes it", async () => {
    mount();
    await screen.findByRole("button", { name: /^Document Control/ });
    fireEvent.change(input(), { target: { value: "all doc" } });
    expect(within(panel()).getByRole("button", { name: /^All Documents/ })).toBeInTheDocument();
    state.navigation.mockResolvedValue([authorized[0]]);
    fireEvent(window, new Event("eqms:branding-updated"));
    await waitFor(() => expect(within(panel()).getByRole("status")).toHaveTextContent("No results found"));
    expect(within(panel()).queryByRole("button", { name: /^All Documents/ })).toBeNull();
  });

  it("Enter uses the existing unsaved-changes guard rather than navigating directly", async () => {
    mount(true);
    await screen.findByRole("button", { name: /^Document Control/ });
    fireEvent.change(input(), { target: { value: "all doc" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("clears search on the first Escape and closes the mobile drawer only on the next", async () => {
    state.mobile = true;
    mount(false, true);
    await screen.findByRole("button", { name: /^Document Control/ });
    fireEvent.change(input(), { target: { value: "all doc" } });
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(input()).toHaveValue("");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps expansion through a shell toggle but removes revoked children even while collapsed", async () => {
    const Controlled = () => {
      const [collapsed, setCollapsed] = React.useState(false);
      return <Sidebar isCollapsed={collapsed} activeId="" onNavigate={onNavigate} isMobileOpen={false} onClose={onClose} onToggleSidebar={() => setCollapsed((value) => !value)} />;
    };
    render(<MemoryRouter initialEntries={["/dashboard"]}><Controlled /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /^Document Control/ }));
    expect(await screen.findByRole("button", { name: /^All Documents/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^All Documents/ })).toBeNull());
    state.navigation.mockResolvedValue([{ ...authorized[1], children: [authorized[1].children![1]] }]);
    fireEvent(window, new Event("eqms:branding-updated"));
    await waitFor(() => expect(screen.queryByText("All Documents", { exact: true })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(await screen.findByRole("button", { name: /^Documents Owned By Me/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^All Documents/ })).toBeNull();
  });
});
