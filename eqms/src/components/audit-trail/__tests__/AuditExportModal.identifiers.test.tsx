import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/ui/modal/FormModal", () => ({
  FormModal: ({ children, onConfirm }: { children: React.ReactNode; onConfirm: () => void }) => <div>{children}<button onClick={onConfirm}>Confirm</button></div>,
}));
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({
  ESignatureModal: ({ isOpen, onConfirm }: { isOpen: boolean; onConfirm: (reason: string) => void }) => (isOpen ? <button onClick={() => onConfirm("x")}>Sign</button> : null),
}));

import { AuditExportModal } from "@/components/audit-trail/AuditExportModal";

const ids = ["0cecad7d-0839-4cec-82d0-6c5b59fd8716", "67ad36fb-f2dd-4f7d-b882-d2dba69a574b", "d93035d0-7b6a-443b-a1cd-0f147e3bd110", "394b7735-baa9-49b5-820b-685fdfee6e3a"];
const record = {
  id: ids[0], entityId: ids[1], signatureId: ids[2], timestamp: "2026-11-16T03:00:00Z", module: "Document", action: "Approve",
  user: { id: ids[3], fullName: "Admin" }, changes: [],
  metadata: { auditNumber: "AUD.000123", signatureCode: "ESIG-2026-000156", userId: ids[3], signatureId: ids[2] },
} as never;

const exported = async (format: "JSON" | "TXT") => {
  const blobs: Blob[] = [];
  URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return "blob:x"; }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  render(<AuditExportModal isOpen onClose={vi.fn()} record={record} />);
  fireEvent.click(screen.getByText(`Export as ${format}`));
  fireEvent.click(screen.getByText("Confirm"));
  fireEvent.click(screen.getByText("Sign"));
  await waitFor(() => expect(blobs).toHaveLength(1));
  return new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(blobs[0]); });
};

describe("Exporting one audit record", () => {
  it.each(["JSON", "TXT"] as const)("writes the audit number and no identifier in the %s file", async (format) => {
    const file = await exported(format);

    expect(file).toContain("AUD.000123");
    expect(file).toContain("ESIG-2026-000156");
    for (const id of ids) expect(file).not.toContain(id);
  });
});
