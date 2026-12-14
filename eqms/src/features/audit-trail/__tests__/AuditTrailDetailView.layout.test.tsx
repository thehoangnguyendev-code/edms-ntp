import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { detail } = vi.hoisted(() => ({ detail: { current: {} as Record<string, unknown> } }));
vi.mock("@/api/auditTrail", () => ({ auditTrailApi: { getAuditRecordById: () => Promise.resolve(detail.current) } }));
vi.mock("@/components/ui/document-state/PageAccess", () => ({ useDenyAccess: () => () => false }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/ui/breadcrumb/breadcrumbs.config", () => ({ auditTrailDetail: () => [] }));
vi.mock("@/components/audit-trail/AuditExportModal", () => ({ AuditExportModal: () => null }));

import { AuditTrailDetailView } from "@/features/audit-trail/AuditTrailDetailView";

const base = {
  id: "1", entityId: "2", timestamp: "2026-12-14T03:42:07Z", module: "Document", actionType: "APPROVE", action: "Approve",
  entityName: "Training procedure", ipAddress: "10.20.4.118",
  user: { id: "3", fullName: "Thao Nguyen", employeeCode: "EMP-0042", position: "QA Head", department: "Quality Assurance" },
  changes: [{ field: "Effective Date", oldValue: "", newValue: "01/01/2027" }],
};

const signed = {
  ...base, electronicSignatureApplied: true, signatureId: "4",
  metadata: {
    auditNumber: "AUD-000123", objectCodeLabel: "SOP.0001", menuModule: "Document Control", objectTypeLabel: "Document",
    userReason: "Content reviewed", userEmail: "thao@example.com", signatureCode: "ESIG-2026-000156",
    signatureMeaning: "Approved as final", signatureSignerName: "Thao As Signed", signatureSignedAt: "14/12/2026 10:42:09",
  },
};

const open = async (record: Record<string, unknown>) => {
  detail.current = record;
  const view = render(<MemoryRouter><AuditTrailDetailView record={record as never} /></MemoryRouter>);
  await screen.findByRole("button", { name: /Show more/ });
  return view;
};

const before = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

describe("Audit record page, one column", () => {
  it("reads in order: what was done to which object, the changes, the reason, the signature, then the rest", async () => {
    await open(signed);

    const title = screen.getByRole("heading", { level: 2, name: /Approve.*SOP\.0001/ });
    const changes = screen.getByText("What changed");
    const reason = screen.getByText("Content reviewed");
    const signature = screen.getByText("Electronic signature");
    const more = screen.getByRole("button", { name: /Show more/ });
    expect(before(title, changes) && before(changes, reason) && before(reason, signature) && before(signature, more)).toBe(true);
    expect(screen.getByText("AUD-000123")).toBeTruthy();
  });

  it("says what the signature means, who signed, when, and under which number", async () => {
    await open(signed);

    expect(screen.getByText("Approved as final")).toBeTruthy();
    expect(screen.getByText("Thao As Signed")).toBeTruthy();
    expect(screen.getByText("14/12/2026 10:42:09")).toBeTruthy();
    expect(screen.getByText("ESIG-2026-000156")).toBeTruthy();
  });

  it("keeps the supporting facts behind Show more, each written once", async () => {
    await open(signed);

    const more = screen.getByRole("button", { name: /Show more/ });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    for (const label of ["Module", "Object Type", "Action", "Position", "Department", "Email", "IP Address"]) {
      expect(screen.getAllByText(label)).toHaveLength(1);
      expect(before(more, screen.getByText(label))).toBe(true);
    }
    expect(screen.queryByText("Object Code")).toBeNull();
  });

  it("has no signature section for an unsigned record, and still shows the typed reason", async () => {
    await open({ ...base, metadata: { auditNumber: "AUD-000124", objectCodeLabel: "SOP.0001", userReason: "Typo corrected" } });

    expect(screen.queryByText("Electronic signature")).toBeNull();
    expect(screen.getByText("Reason")).toBeTruthy();
    expect(screen.getByText("Typo corrected")).toBeTruthy();
  });

  it("says whether a user or the system did it", async () => {
    const { unmount } = await open(signed);
    expect(screen.getByText("User action")).toBeTruthy();
    unmount();
    await open({ ...base, user: { fullName: "System" }, metadata: { actorType: "SYSTEM", objectCodeLabel: "SOP.0001" } });
    expect(screen.getByText("System action")).toBeTruthy();
    expect(screen.queryByText("User action")).toBeNull();
  });

  it("lists only what changed, not the details of the signature or values that stayed the same", async () => {
    await open({
      ...signed,
      changes: [
        { field: "Signature ID", oldValue: "", newValue: "ESIG-2026-000156" },
        { field: "Username", oldValue: "", newValue: "thao" },
        { field: "Meaning", oldValue: "", newValue: "PUBLISHED" },
        { field: "Auth Method", oldValue: "", newValue: "Password" },
        { field: "Old Status", oldValue: "", newValue: "Ready for Publishing" },
        { field: "New Status", oldValue: "", newValue: "Effective" },
        { field: "Title", oldValue: "Same", newValue: "Same" },
        { field: "Effective Date", oldValue: "", newValue: "01/01/2027" },
      ],
    });

    for (const gone of ["Username", "Old Status", "New Status", "Title"]) expect(screen.queryByText(gone)).toBeNull();
    expect(screen.queryByText("PUBLISHED")).toBeNull();
    expect(screen.getByText("Effective Date")).toBeTruthy();
    expect(screen.getByText("Status")).toBeTruthy();
    expect(screen.getByText("2 fields")).toBeTruthy();
    expect(screen.queryByText("—")).toBeNull();
    expect(screen.queryByText("Set")).toBeNull();
  });

  it("shows the reason the signer typed, never the system's own sentence", async () => {
    await open({ ...signed, reason: "Electronic signature applied: ESIG-2026-000156", metadata: { ...signed.metadata, userReason: "", signatureReason: "Publish for the new plan" } });

    expect(screen.getByText("Publish for the new plan")).toBeTruthy();
    expect(screen.queryByText(/Electronic signature applied/)).toBeNull();
  });

  it("leaves out what is empty", async () => {
    await open({ ...base, ipAddress: "", user: { fullName: "Thao Nguyen" }, metadata: { objectCodeLabel: "SOP.0001" } });
    fireEvent.click(screen.getByRole("button", { name: /Show more/ }));

    for (const label of ["Position", "Department", "Email", "IP Address"]) expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByText("-")).toBeNull();
  });
});
