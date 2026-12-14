import React, { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";

const mocks = vi.hoisted(() => ({ getAuditTrail: vi.fn(), getAuditTrailUsers: vi.fn() }));
vi.mock("@/api/auditTrail", () => ({ auditTrailApi: { getAuditTrail: mocks.getAuditTrail, getAuditTrailUsers: mocks.getAuditTrailUsers } }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/ui/breadcrumb/breadcrumbs.config", () => ({ auditTrail: () => [] }));
// the column layout of the table is kept per person on the server; these tests are about the address only
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/api/tablePreferences", () => ({ tablePreferencesApi: { get: vi.fn().mockResolvedValue([]), save: vi.fn(), reset: vi.fn() } }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import { AuditTrailView } from "@/features/audit-trail/AuditTrailView";

const Location: React.FC = () => <span data-testid="url">{useLocation().search}</span>;
const open = (address: string) => render(
  <StrictMode>
    <MemoryRouter initialEntries={[address]}>
      <Link to="/audit-trail">menu</Link>
      <AuditTrailView />
      <Location />
    </MemoryRouter>
  </StrictMode>,
);
const lastQuery = () => mocks.getAuditTrail.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined;
const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  mocks.getAuditTrailUsers.mockReset().mockResolvedValue([]);
  mocks.getAuditTrail.mockReset().mockImplementation(({ page }: { page: number }) =>
    Promise.resolve({ data: [{ id: `a${page}`, timestamp: "2026-11-16T03:00:00Z", module: "Document", action: "Update", metadata: { objectCodeLabel: `DOC-${page}` } }], pagination: { total: 40, totalPages: 4, page, limit: 10 } }));
});

describe("Audit Trail and the address of the page", () => {
  it("comes back from the menu with the filters kept for the tab, and writes them to the address once", async () => {
    window.sessionStorage.setItem("eqms.list.anonymous.view:/audit-trail:AuditTrailView.actionFilter", JSON.stringify("Update"));
    window.sessionStorage.setItem("eqms.list.anonymous.view:/audit-trail:AuditTrailView.dateFrom", JSON.stringify("01/11/2026 00:00:00"));
    open("/audit-trail");
    await settle();

    expect(lastQuery()).toMatchObject({ action: "Update", dateFrom: "01/11/2026 00:00:00" });
    expect(screen.getByTestId("url").textContent).toContain("action=Update");
    expect(mocks.getAuditTrail.mock.calls.length).toBeLessThan(6);
  });

  it("takes the address when it changes while the screen is open (the menu entry pressed again), without writing the old choices back", async () => {
    open("/audit-trail?action=Update");
    await waitFor(() => expect(lastQuery()).toMatchObject({ action: "Update" }));

    fireEvent.click(screen.getByText("menu"));
    await settle();

    expect(lastQuery()).toMatchObject({ action: "All", page: 1 });
    expect(screen.getByTestId("url").textContent).not.toContain("action=");
  });

  it("opens a shared link as the link says, over the filters kept for the tab", async () => {
    window.sessionStorage.setItem("eqms.list.anonymous.view:/audit-trail:AuditTrailView.actionFilter", JSON.stringify("Create"));
    open("/audit-trail?action=Update");
    await settle();

    expect(lastQuery()).toMatchObject({ action: "Update" });
    expect(screen.getByTestId("url").textContent).toContain("action=Update");
  });
});
