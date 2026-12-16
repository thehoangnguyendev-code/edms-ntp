import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/api/auditTrail", () => ({ auditTrailApi: { getAuditRecordById: () => Promise.reject(new Error("not used")) } }));
vi.mock("@/components/ui/document-state/PageAccess", () => ({ useDenyAccess: () => () => false }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/ui/breadcrumb/breadcrumbs.config", () => ({ auditTrailDetail: () => [] }));
vi.mock("@/components/audit-trail/AuditExportModal", () => ({ AuditExportModal: () => null }));

import { AuditTrailDetailView } from "@/features/audit-trail/AuditTrailDetailView";
import { buildChangeSummary } from "@/components/audit-trail/utils/recordSummary";

// owner 2026-12-16: a date with no time is shown as a date, never with 07:00:00 nor as 2026-12-15
const changes = [
  { field: "Due Date", oldValue: "2026-12-15", newValue: "2027-01-31" },
  { field: "Scheduled On", oldValue: null, newValue: "2026-12-20" },
];
const record = { id: "1", timestamp: "2026-11-16T03:00:00Z", module: "Training Management", action: "Updated", changes, metadata: {} } as never;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

describe("dates with no time in the Audit Trail", () => {
  it("shows the day only on the record page", async () => {
    const { container } = render(<MemoryRouter><AuditTrailDetailView record={record} /></MemoryRouter>);
    await screen.findAllByText(/15\/12\/2026/);
    expect(container.textContent).toContain("31/01/2027");
    expect(container.textContent).toContain("20/12/2026");
    expect(container.textContent).not.toContain("07:00:00");
    expect(container.textContent).not.toContain("2026-12-");
  });

  it("shows the day only in the audit tab of a record", () => {
    expect(buildChangeSummary(record)).toBe("Due Date: 15/12/2026 → 31/01/2027\nScheduled On: 20/12/2026");
  });
});
