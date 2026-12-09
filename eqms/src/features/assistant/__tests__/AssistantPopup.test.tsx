import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantPopup } from "@/features/assistant/AssistantPopup";

const state = vi.hoisted(() => ({ can: true, ask: vi.fn() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (code: string) => state.can && code === "security.assistant.use" }) }));
vi.mock("@/api/assistant", () => ({ assistantApi: { ask: (q: string) => state.ask(q) } }));

afterEach(() => { cleanup(); state.can = true; state.ask.mockReset(); });

describe("Assistant popup", () => {
  it("is not shown to a person without the permission", () => {
    state.can = false;
    const { container } = render(<AssistantPopup />);
    expect(container.textContent).toBe("");
  });

  it("opens, asks, and shows what is needed and whether the person holds it", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [{ moduleKey: "DOCUMENT_CONTROL", objectType: "REVISION", actionCode: "COMPLETE_APPROVAL", statuses: ["PENDING_APPROVAL"],
      permissionCode: "documents.revision.approve", permissionName: "Approve Revision", held: false, relationMatchRule: "ANY", requiredRelations: ["Assigned approver"], forbiddenRelations: ["Author"], grantingProfiles: [], basis: "Workflow policy REVISION / COMPLETE_APPROVAL" }] });
    render(<AssistantPopup />);
    fireEvent.click(screen.getByRole("button", { name: "Assistant" }));
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "I want to approve" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByText("Approve Revision")).toBeTruthy());
    expect(state.ask).toHaveBeenCalledWith("I want to approve");
    expect(screen.getByText("You do not hold it")).toBeTruthy();
    expect(screen.getByText(/Assigned approver/)).toBeTruthy();
    expect(screen.getByText(/Author/)).toBeTruthy();
  });

  it("says plainly when it has no information", async () => {
    state.ask.mockResolvedValue({ status: "NO_MATCH", items: [] });
    render(<AssistantPopup />);
    fireEvent.click(screen.getByRole("button", { name: "Assistant" }));
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "bake a cake" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByText(/I have no information/)).toBeTruthy());
  });

  const ask = async (question: string) => {
    render(<AssistantPopup />);
    fireEvent.click(screen.getByRole("button", { name: "Assistant" }));
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  };
  const item = (over: object = {}) => ({ moduleKey: "DOCUMENT_CONTROL", objectType: "REVISION", actionCode: "COMPLETE_APPROVAL", statuses: ["PENDING_APPROVAL"], permissionCode: "documents.revision.approve",
    permissionName: "Approve Revision", held: false, relationMatchRule: "ANY", requiredRelations: [], forbiddenRelations: [], grantingProfiles: [], basis: "x", ...over });

  it("lists what an Access Profile gives, one line per action", async () => {
    state.ask.mockResolvedValue({ status: "OK", kind: "PROFILE", subject: "Approver", items: [item({ held: true })] });
    await ask("what can Approver do");
    await waitFor(() => expect(screen.getByText(/Approver$/)).toBeTruthy());
    expect(screen.getByText(/Complete Approval/)).toBeTruthy();
  });

  it("says plainly when the person may not see a profile or a person", async () => {
    state.ask.mockResolvedValue({ status: "NOT_ALLOWED", kind: "PERSON", subject: "x", items: [] });
    await ask("what can x do");
    await waitFor(() => expect(screen.getByText(/do not have permission to see/)).toBeTruthy());
  });

  it("answers a why question with the reason", async () => {
    state.ask.mockResolvedValue({ status: "OK", explain: true, items: [item()] });
    await ask("why can't I approve");
    await waitFor(() => expect(screen.getByText(/do not hold this permission/)).toBeTruthy());
  });
});
