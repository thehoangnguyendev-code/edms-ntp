import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { auditTrailApi } from "@/api/auditTrail";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/api/auditTrail", () => ({ auditTrailApi: { getAuditRecordById: (id: string) => Promise.resolve({ id, entityId: "67ad36fb-f2dd-4f7d-b882-d2dba69a574b", signatureId: "d93035d0-7b6a-443b-a1cd-0f147e3bd110", electronicSignatureApplied: true, timestamp: "2026-11-16T03:00:00Z", module: "Document", action: "Approve", changes: [], metadata: { auditNumber: "AUD.000123", signatureCode: "ESIG-2026-000156", objectCodeLabel: "SOP.0001" } }) } }));
vi.mock("@/components/ui/document-state/PageAccess", () => ({ useDenyAccess: () => () => false }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ title, actions }: { title: string; actions: React.ReactNode }) => <><h1>{title}</h1>{actions}</> }));
vi.mock("@/components/ui/breadcrumb/breadcrumbs.config", () => ({ auditTrailDetail: () => [] }));
vi.mock("@/components/audit-trail/AuditExportModal", () => ({ AuditExportModal: () => null }));

import { AuditTrailDetailView } from "@/features/audit-trail/AuditTrailDetailView";

const RECORD_ID = "0cecad7d-0839-4cec-82d0-6c5b59fd8716";
const ENTITY_ID = "67ad36fb-f2dd-4f7d-b882-d2dba69a574b";
const SIGNATURE_ID = "d93035d0-7b6a-443b-a1cd-0f147e3bd110";

const record = {
  id: RECORD_ID, entityId: ENTITY_ID, signatureId: SIGNATURE_ID, electronicSignatureApplied: true,
  timestamp: "2026-11-16T03:00:00Z", module: "Document", action: "Approve", changes: [],
  metadata: { auditNumber: "AUD.000123", signatureCode: "ESIG-2026-000156", objectCodeLabel: "SOP.0001" },
} as never;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

describe("Audit record page", () => {
  it("does not export the summary while detail is pending or unavailable", async () => {
    const request = vi.spyOn(auditTrailApi, "getAuditRecordById").mockRejectedValueOnce(new Error("Detail unavailable"));
    const view = render(<MemoryRouter><AuditTrailDetailView record={record} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
    await screen.findByText("Detail unavailable");
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
    request.mockRestore();
    view.unmount();
  });
  it("cites the record by its audit number and the signature by its number, and shows no identifier", async () => {
    const { container } = render(<MemoryRouter><AuditTrailDetailView record={record} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Show more/ }));

    expect(screen.getByText("AUD.000123")).toBeTruthy();
    expect(screen.getByText("ESIG-2026-000156")).toBeTruthy();
    expect(screen.queryByText("Record ID")).toBeNull();
    expect(screen.queryByText("Entity ID")).toBeNull();
    for (const id of [RECORD_ID, ENTITY_ID, SIGNATURE_ID]) expect(container.innerHTML).not.toContain(`>${id}<`);
    expect(container.innerHTML).not.toContain("Full UUID");
  });
});
