import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantPanel } from "@/features/assistant/AssistantPanel";
import { AssistantButton } from "@/features/assistant/AssistantButton";
import { VI_LABELS } from "@/i18n";

const state = vi.hoisted(() => ({ can: true, ask: vi.fn() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (code: string) => state.can && code === "security.assistant.use" }) }));
vi.mock("@/api/assistant", () => ({ assistantApi: { ask: (q: string) => state.ask(q) } }));

afterEach(() => { cleanup(); state.can = true; state.ask.mockReset(); });

const Panel = () => <AssistantPanel open onClose={() => undefined} />;

describe("Assistant panel", () => {
  it("is not shown to a person without the permission", () => {
    state.can = false;
    const { container } = render(<><AssistantButton open={false} onToggle={() => undefined} /><Panel /></>);
    expect(container.textContent).toBe("");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("has a button that says whether the panel is open, and the panel is nowhere while closed", () => {
    const onToggle = vi.fn();
    render(<><AssistantButton open={false} onToggle={onToggle} /><AssistantPanel open={false} side onClose={() => undefined} /></>);
    const button = screen.getByRole("button", { name: "Assistant" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalled();
    expect(screen.queryByTestId("assistant-panel")).toBeNull();
  });

  it("closes from its own button and with Escape, as a column at the side", () => {
    const onClose = vi.fn();
    render(<AssistantPanel open side onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("is the shared bottom sheet on a phone, with the question box in its footer", () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("max-width: 767px"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
    try {
      render(<AssistantPanel open onClose={() => undefined} />);
      const sheet = screen.getByRole("dialog");
      expect(sheet.closest("[data-drawer-overlay]")).toBeTruthy();
      expect(sheet.querySelector("footer input")).toBeTruthy();
      expect(document.activeElement).not.toBe(screen.getByLabelText("Ask the assistant"));
    } finally {
      window.matchMedia = original;
    }
  });

  it("opens, asks, and shows what is needed and whether the person holds it", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [{ moduleKey: "DOCUMENT_CONTROL", objectType: "REVISION", actionCode: "COMPLETE_APPROVAL", statuses: ["PENDING_APPROVAL"],
      permissionCode: "documents.revision.approve", permissionName: "Approve Revision", held: false, relationMatchRule: "ANY", requiredRelations: ["Assigned approver"], forbiddenRelations: ["Author"], grantingProfiles: [], basis: "Workflow policy REVISION / COMPLETE_APPROVAL" }] });
    render(<Panel />);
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
    render(<Panel />);
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "bake a cake" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByText(/I have no information/)).toBeTruthy());
  });

  const ask = async (question: string) => {
    render(<Panel />);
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

  const step = (over: object = {}) => ({ text: "An active Document Type. The Document Number is made from it.", screen: ["Settings", "Document Types"], path: "/documents/administration/document-types", nothingSetUp: false, ...over });
  const askWithRouter = (question: string) => {
    render(<MemoryRouter><Panel /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  };

  it("shows what must be set up first, open when asked, with a link only where there is one", async () => {
    state.ask.mockResolvedValue({ status: "OK", asksSetup: true, items: [item({ setup: [step({ nothingSetUp: true }), step({ text: "An active Business Unit.", screen: [], path: null })] })] });
    askWithRouter("how do I create a document");
    await waitFor(() => expect(screen.getByText(/An active Document Type/)).toBeTruthy());
    expect(screen.getByText("None is set up yet.")).toBeTruthy();
    expect(screen.getByText(/An active Business Unit/)).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/documents/administration/document-types");
  });

  it("keeps the setup steps closed until opened when the question did not ask for them", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [item({ setup: [step()] })] });
    askWithRouter("create a document");
    await waitFor(() => expect(screen.getByText("What must be set up first")).toBeTruthy());
    expect(screen.queryByText(/An active Document Type/)).toBeNull();
    fireEvent.click(screen.getByText("What must be set up first"));
    expect(screen.getByText(/An active Document Type/)).toBeTruthy();
  });

  it("says plainly when an action has no setup information yet", async () => {
    state.ask.mockResolvedValue({ status: "OK", asksSetup: true, items: [item()] });
    askWithRouter("how do I approve");
    await waitFor(() => expect(screen.getByText("There is no setup information for this action yet.")).toBeTruthy());
  });

  it("has Vietnamese wording for every setup step the server can send", () => {
    const file = path.resolve(__dirname, "../../../../../eqms-backend/src/main/resources/assistant/prerequisites.json");
    const entries = JSON.parse(readFileSync(file, "utf8")) as { steps: { text: string }[] }[];
    expect(entries.flatMap((e) => e.steps.map((s) => s.text)).filter((text) => !VI_LABELS[text])).toEqual([]);
  });
});
