import React from "react";
import { AssistantHistory } from "../AssistantHistory";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MemoryRouter } from "react-router-dom";
import { act, cleanup, fireEvent, render as renderPage, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantPanel } from "@/features/assistant/AssistantPanel";
import { AssistantButton } from "@/features/assistant/AssistantButton";
import { VI_LABELS } from "@/i18n";

const state = vi.hoisted(() => ({ requestId: undefined as string | undefined, signal: undefined as AbortSignal | undefined, stop: vi.fn(() => Promise.resolve()), rate: vi.fn(() => Promise.resolve()), records: false, documents: false, onText: undefined as undefined | ((written: string) => void), onThought: undefined as undefined | ((thought: string) => void), can: true, ask: vi.fn(), available: true, images: false, files: false, screen: false, conversations: vi.fn(), turns: vi.fn(), remove: vi.fn() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (code: string) => state.can && code === "security.assistant.use" }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
// the server answers with the conversation the turn was kept in; the tests give only the answer
vi.mock("@/api/assistant", () => ({ assistantApi: {
  ask: async (q: string, { onText, onThought, requestId, signal, ...options }: { requestId?: string; signal?: AbortSignal; onText?: (written: string) => void; onThought?: (thought: string) => void }) => {
    state.requestId = requestId;
    state.signal = signal;
    state.onText = onText;
    state.onThought = onThought;
    return { conversationId: "c1", messageId: 1, answer: await state.ask(q, options) };
  },
  state: () => Promise.resolve({ available: state.available, images: state.images, files: state.files, screen: state.screen, records: state.records, documents: state.documents, model: "vendor/model-x" }),
  conversations: (params: unknown) => state.conversations(params),
  turns: (id: string) => state.turns(id),
  remove: (id: string) => state.remove(id),
  attachment: () => Promise.resolve(new Blob()),
  stop: (id: string) => (state.stop as (id: string) => Promise<void>)(id),
  rate: (id: number, body: unknown) => (state.rate as (id: number, body: unknown) => Promise<void>)(id, body),
} }));

afterEach(() => { cleanup(); localStorage.clear(); state.can = true; state.available = true; state.images = false; state.files = false; state.screen = false; state.records = false; state.documents = false; state.stop.mockClear(); state.rate.mockClear(); state.ask.mockReset(); state.conversations.mockReset(); state.turns.mockReset(); state.remove.mockReset(); });

// the panel is always inside the application's router
const render = (page: React.ReactElement) => renderPage(page, { wrapper: MemoryRouter });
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

  it("names the buttons of its header with the shared tooltip, which gives way to an open menu", async () => {
    const user = userEvent.setup();
    render(<AssistantPanel open side onClose={() => undefined} />);
    for (const name of ["Recent conversations", "Keep at the side", "New conversation", "Chat settings", "Close"]) {
      const button = screen.getByRole("button", { name });
      expect(button.getAttribute("title"), name).toBeNull();
      await user.hover(button);
      expect(await screen.findByText(name, { selector: "[data-open]" }), name).toBeTruthy();
      await user.unhover(button);
    }

    await user.click(screen.getByRole("button", { name: "Chat settings" }));
    await waitFor(() => expect(screen.queryByText("Chat settings", { selector: "[data-open]" })).toBeNull());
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

  const askAndWait = () => {
    state.ask.mockReturnValue(new Promise(() => undefined));
    render(<Panel />);
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "move it on" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  };

  it("shows that an answer is being written", async () => {
    askAndWait();

    expect(screen.getByRole("status", { name: "Writing the answer" })).toBeTruthy();
    expect(screen.getByText("Thinking")).toBeTruthy();
  });

  const type = (text: string) => {
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  };
  const listed = { data: [{ id: "c9", title: "publish a document", updatedAt: "2026-12-09T03:00:00Z" }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } };
  const stored = [{ id: 7, question: "publish a document", answer: { status: "OUT_OF_SCOPE", items: [] }, attachments: [], createdAt: "2026-12-09T03:00:00Z" }];

  it("shows both sides as bubbles", async () => {
    state.ask.mockResolvedValue({ status: "OUT_OF_SCOPE", items: [] });
    render(<Panel />);
    type("zzz");

    await waitFor(() => expect(screen.getByText(/only answer questions about using/).closest("[data-bubble]")?.getAttribute("data-bubble")).toBe("assistant"));
    // the question is also the title of the conversation
    expect(screen.getAllByText("zzz").map((found) => found.closest("[data-bubble]")?.getAttribute("data-bubble"))).toContain("user");
  });

  it("keeps asking in the same conversation until a new one is started", async () => {
    state.ask.mockResolvedValue({ status: "OUT_OF_SCOPE", items: [] });
    render(<Panel />);
    type("one");
    await waitFor(() => expect(screen.getAllByText(/only answer questions about using/)).toHaveLength(1));
    type("two");
    await waitFor(() => expect(screen.getAllByText(/only answer questions about using/)).toHaveLength(2));
    expect(state.ask).toHaveBeenLastCalledWith("two", { conversationId: "c1", images: [], files: [] });

    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(screen.queryByText("one")).toBeNull();
    type("three");
    await waitFor(() => expect(state.ask).toHaveBeenLastCalledWith("three", { conversationId: null, images: [], files: [] }));
  });

  it("ignores an earlier conversation arriving after New conversation", async () => {
    let finish!: (rows: typeof stored) => void;
    const pending = new Promise<typeof stored>((resolve) => { finish = resolve; });
    state.conversations.mockImplementation(params => Promise.resolve(params.latest ? { data: [] } : {
      ...listed, data: [{ ...listed.data[0], title: "Earlier discussion" }],
    }));
    state.turns.mockReturnValue(pending);
    render(<Panel />);
    fireEvent.click(screen.getByRole("button", { name: "Recent conversations" }));
    fireEvent.click(await screen.findByRole("button", { name: /Earlier discussion/ }));
    expect(state.turns).toHaveBeenCalledWith("c9");
    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    await act(async () => { finish(stored); await pending; });
    expect(screen.queryByText(/only answer questions about using/)).toBeNull();
  });

  it("drops earlier results when a new history search fails", async () => {
    state.conversations.mockResolvedValueOnce(listed).mockRejectedValueOnce(new Error("Offline"));
    render(<AssistantHistory current={null} onOpen={vi.fn()} onDeleted={vi.fn()} />);
    await screen.findByText("publish a document");
    fireEvent.change(screen.getByPlaceholderText("Search conversations"), { target: { value: "xyz" } });
    await screen.findByText("Try again");
    expect(screen.queryByText("publish a document")).toBeNull();
  });

  it("opens an earlier conversation from the history", async () => {
    state.conversations.mockResolvedValue(listed);
    state.turns.mockResolvedValue(stored);
    render(<Panel />);

    fireEvent.click(screen.getByRole("button", { name: "Recent conversations" }));
    fireEvent.click(await screen.findByRole("button", { name: /publish a document/ }));

    await waitFor(() => expect(screen.getByText(/only answer questions about using/)).toBeTruthy());
    expect(state.turns).toHaveBeenCalledWith("c9");
  });

  it("deletes a conversation only after it is confirmed", async () => {
    state.conversations.mockResolvedValue(listed);
    state.remove.mockResolvedValue(undefined);
    localStorage.setItem("eqms.assistant.start.u1", "new");
    render(<Panel />);
    fireEvent.click(screen.getByRole("button", { name: "Recent conversations" }));
    fireEvent.click(screen.getByRole("button", { name: "Search all conversations" }));

    fireEvent.click(await screen.findByRole("button", { name: "Delete publish a document" }));
    expect(state.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(state.remove).toHaveBeenCalledWith("c9"));
  });

  it("says why an image cannot be added while images may not be sent to the AI service", async () => {
    render(<Panel />);
    fireEvent.click(await screen.findByRole("button", { name: "Add images or files" }));
    expect(await screen.findByText(/Sending images to the AI service is turned off/)).toBeTruthy();

    const file = new File([new Uint8Array([137, 80, 78, 71])], "screen.png", { type: "image/png" });
    fireEvent.paste(screen.getByLabelText("Ask the assistant"), { clipboardData: { files: [file], items: [] } });
    expect(screen.queryByRole("img", { name: "The image to send" })).toBeNull();
  });

  it("shows what the AI service is thinking while it thinks, then folds it away under the answer", async () => {
    let finish: (answer: unknown) => void = () => undefined;
    state.ask.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<Panel />);
    type("create a document");

    act(() => state.onThought?.("The person asks about creating."));
    expect(screen.getByText("The person asks about creating.")).toBeTruthy();
    expect(screen.getByText("Thinking")).toBeTruthy();

    await act(async () => finish({ status: "OK", text: "Open All Documents.", items: [] }));
    await waitFor(() => expect(screen.queryByText("The person asks about creating.")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Thought process" }));
    expect(screen.getByText("The person asks about creating.")).toBeTruthy();
  });

  it("takes a red message away after five seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<Panel />);
      fireEvent.click(await screen.findByRole("button", { name: /Scan screen/ }));
      await screen.findByRole("alert");
      await act(async () => {}); // the effect that starts the timer has run

      act(() => { vi.advanceTimersByTime(4000); });
      expect(screen.queryByRole("alert")).toBeTruthy();
      act(() => { vi.advanceTimersByTime(1100); });
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers at least three next questions under the newest answer, and asks the one clicked", async () => {
    state.ask.mockResolvedValue({ status: "OK", text: "Open it.", items: [], followUps: ["Who approves it?", "Where is [[All Documents]]?"] });
    render(<Panel />);
    type("how");

    const next = await screen.findByRole("group", { name: "Suggested questions" });
    expect(within(next).getAllByRole("button").length).toBe(3);
    fireEvent.click(within(next).getByRole("button", { name: "Where is All Documents?" }));
    await waitFor(() => expect(state.ask).toHaveBeenLastCalledWith("Where is All Documents?", { conversationId: "c1", images: [], files: [] }));
    await waitFor(() => expect(screen.getAllByRole("group", { name: "Suggested questions" })).toHaveLength(1));
  });

  it("shows the words while they arrive, without the brackets of a half-arrived name, then the checked answer", async () => {
    let finish: (answer: unknown) => void = () => undefined;
    state.ask.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<Panel />);
    type("create a document");

    act(() => state.onText?.("**Steps**\n1. Open [[All Docu"));
    await waitFor(() => expect(screen.getByText("Steps")).toBeTruthy());
    await waitFor(() => expect(screen.getByRole("listitem").textContent).toBe("Open"));
    expect(screen.queryByText(/Written by AI/)).toBeNull();

    await act(async () => finish({ status: "OK", text: "**Steps**\n1. Open [[All Documents]].", items: [] }));
    await waitFor(() => expect(screen.getByText("All Documents")).toBeTruthy());
    expect(await screen.findByText("Written by AI. Check before you act.")).toBeTruthy();
  });

  it("opens on the latest conversation, or on a new one when the person chose so", async () => {
    state.conversations.mockResolvedValue(listed);
    state.turns.mockResolvedValue(stored);
    const { unmount } = render(<Panel />);
    await waitFor(() => expect(screen.getAllByText("publish a document").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Chat settings" }));
    fireEvent.click(screen.getByRole("radio", { name: "New conversation" }));
    unmount();

    state.turns.mockClear();
    render(<Panel />);
    await waitFor(() => expect(screen.getByLabelText("Ask the assistant")).toBeTruthy());
    expect(screen.queryByText("publish a document")).toBeNull();
    expect(state.turns).not.toHaveBeenCalled();
    expect(localStorage.getItem("eqms.assistant.start.u1")).toBe("new");
  });

  it("sends a pasted image, saying that it goes to the AI service", async () => {
    state.images = true;
    state.ask.mockResolvedValue({ status: "AI_FAILED", items: [] });
    render(<Panel />);
    await screen.findByRole("button", { name: "Add images or files" });

    const file = new File([new Uint8Array([137, 80, 78, 71])], "screen.png", { type: "image/png" });
    fireEvent.paste(screen.getByLabelText("Ask the assistant"), { clipboardData: { files: [file], items: [] } });
    await screen.findByText("Attached images and files are sent to the AI service.");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(state.ask).toHaveBeenCalledWith("", { conversationId: null, images: ["iVBORw=="], files: [] }));
    await waitFor(() => expect(screen.getByText(/did not answer/)).toBeTruthy());
  });

  it("sends several images and files with one question, and takes away the one removed", async () => {
    state.images = true;
    state.files = true;
    state.ask.mockResolvedValue({ status: "AI_FAILED", items: [] });
    render(<Panel />);
    await screen.findByRole("button", { name: "Add images or files" });
    const picture = (name: string) => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
    fireEvent.paste(screen.getByLabelText("Ask the assistant"), { clipboardData: { files: [picture("a.png"), picture("b.png")], items: [] } });
    fireEvent.change(screen.getByTestId("attach-picker"), { target: { files: [new File(["lot,1"], "lots.csv", { type: "text/csv" }), new File(["x"], "note.txt", { type: "text/plain" })] } });
    expect(await screen.findByRole("button", { name: "View b.png" })).toBeTruthy();
    expect(await screen.findByText("note.txt")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remove note.txt" }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(state.ask).toHaveBeenCalledWith("", { conversationId: null, images: ["iVBORw==", "iVBORw=="], files: [{ name: "lots.csv", data: "bG90LDE=" }] }));
  });

  it("takes twenty images and files together and says so when more are chosen", async () => {
    state.images = true;
    state.files = true;
    state.ask.mockResolvedValue({ status: "AI_FAILED", items: [] });
    render(<Panel />);
    await screen.findByRole("button", { name: "Add images or files" });
    const notes = (count: number, from = 0) => Array.from({ length: count }, (_, index) => new File(["x"], `note${from + index}.txt`, { type: "text/plain" }));
    const picture = new File([new Uint8Array([137, 80, 78, 71])], "a.png", { type: "image/png" });

    fireEvent.change(screen.getByTestId("attach-picker"), { target: { files: [picture, ...notes(18)] } });
    expect(await screen.findByText("note17.txt")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByTestId("attach-picker"), { target: { files: notes(3, 18) } });

    expect((await screen.findByRole("alert")).textContent).toBe("No more than 20 images and files may be added to a question");
    expect(await screen.findByText("note18.txt")).toBeTruthy();
    expect(screen.queryByText("note19.txt")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(state.ask).toHaveBeenCalled());
    const sent = state.ask.mock.calls.at(-1)![1] as { images: string[]; files: unknown[] };
    expect(sent.images.length + sent.files.length).toBe(20);
  });

  it("opens an attached image large, moves between the images and closes without closing the panel", async () => {
    state.images = true;
    const onClose = vi.fn();
    render(<AssistantPanel open onClose={onClose} />);
    await screen.findByRole("button", { name: "Add images or files" });
    const picture = (name: string) => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
    fireEvent.paste(screen.getByLabelText("Ask the assistant"), { clipboardData: { files: [picture("a.png"), picture("b.png")], items: [] } });

    fireEvent.click(await screen.findByRole("button", { name: "View a.png" }));
    expect(screen.getByText("1 / 2")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(screen.getByText("2 / 2")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(screen.queryByRole("button", { name: "Close image viewer" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  const page = () => {
    const root = document.createElement("div");
    root.id = "main-scroll-container";
    root.innerHTML = '<h1>All Documents</h1><table><tbody><tr><td>SOP.0001</td><td>Effective</td></tr></tbody></table><button aria-label="Export"></button>'
      + '<input type="password" value="hunter2"><input value="typed value"><div style="display:none">not shown</div>';
    document.body.appendChild(root);
    return root;
  };

  it("says why the screen cannot be read while it may not be sent", async () => {
    render(<Panel />);
    fireEvent.click(await screen.findByRole("button", { name: /Scan screen/ }));
    expect(await screen.findByText(/Reading the screen is turned off/)).toBeTruthy();
    expect(screen.queryByTestId("screen-frame")).toBeNull();
  });

  it("uses what an administrator turned on while the panel was already open", async () => {
    const root = page();
    try {
      render(<Panel />);
      await waitFor(() => expect(screen.getByText(/model-x/)).toBeTruthy());
      state.screen = true;
      state.images = true;

      fireEvent.click(screen.getByRole("button", { name: /Scan screen/ }));
      await screen.findByText("Reading the screen: All Documents", undefined, { timeout: 3000 });
      const file = new File([new Uint8Array([137, 80, 78, 71])], "screen.png", { type: "image/png" });
      fireEvent.paste(screen.getByLabelText("Ask the assistant"), { clipboardData: { files: [file], items: [] } });
      await screen.findByText("Attached images and files are sent to the AI service.");

      expect(screen.queryByText(/is turned off/)).toBeNull();
    } finally {
      root.remove();
    }
  });

  it("scans the screen, shows what will be sent without secrets or hidden words, and sends it with the question", async () => {
    state.screen = true;
    state.ask.mockResolvedValue({ status: "OUT_OF_SCOPE", items: [] });
    const root = page();
    try {
      render(<Panel />);
      await waitFor(() => expect(screen.getByText(/model-x/)).toBeTruthy());
      fireEvent.click(screen.getByRole("button", { name: /Scan screen/ }));
      expect(screen.getByTestId("screen-frame")).toBeTruthy();
      await screen.findByText("Reading the screen: All Documents", undefined, { timeout: 3000 });
      fireEvent.click(screen.getByRole("button", { name: "What is sent" }));
      const sent = document.querySelector("pre")!.textContent!;
      expect(sent).toContain("## All Documents");
      expect(sent).toContain("SOP.0001 | Effective");
      expect(sent).toContain("[button: Export]");
      expect(sent).toContain("typed value");
      expect(sent).not.toContain("hunter2");
      expect(sent).not.toContain("not shown");

      type("what is on this screen");
      await waitFor(() => expect(state.ask).toHaveBeenCalledWith("what is on this screen", { conversationId: null, images: [], files: [], screen: { title: "All Documents", text: sent } }));
      expect(await screen.findByText("Read the screen")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Stop reading the screen" }));
      await waitFor(() => expect(screen.queryByTestId("screen-frame")).toBeNull());
    } finally {
      root.remove();
    }
  });

  it("hides the sources when the person turns them off", async () => {
    state.ask.mockResolvedValue({ status: "OK", kind: "CATALOGUE", text: "Press the button.", items: [item()] });
    render(<Panel />);
    fireEvent.click(screen.getByRole("button", { name: "Chat settings" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show sources" }));
    type("how");
    await screen.findByText("Press the button.");
    expect(screen.queryByText("Approve Revision")).toBeNull();
    expect(localStorage.getItem("eqms.assistant.sources.u1")).toBe("off");
  });

  it("shows what the AI wrote, with the names of the screens translated, and says it was written by AI", async () => {
    state.ask.mockResolvedValue({ status: "OK", text: "1. Open [[All Documents]].\n2. Press [[New Document]].", items: [] });
    render(<Panel />);
    type("create a document");

    expect((await screen.findByText("All Documents")).tagName).toBe("B");
    expect(screen.getByText("New Document").tagName).toBe("B");
    expect(screen.queryByText(/\[\[/)).toBeNull();
    expect(screen.getByText("Written by AI. Check before you act.")).toBeTruthy();
  });

  it("cannot be asked while no AI provider is set up", async () => {
    state.available = false;
    render(<Panel />);

    await screen.findByText(/is not set up yet/);
    expect(screen.queryByLabelText("Ask the assistant")).toBeNull();
  });

  it("opens, asks, and shows what is needed and whether the person holds it", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [{ moduleKey: "DOCUMENT_CONTROL", objectType: "REVISION", actionCode: "COMPLETE_APPROVAL", statuses: ["PENDING_APPROVAL"],
      permissionCode: "documents.revision.approve", permissionName: "Approve Revision", held: false, relationMatchRule: "ANY", requiredRelations: ["Assigned approver"], forbiddenRelations: ["Author"], grantingProfiles: [], basis: "Workflow policy REVISION / COMPLETE_APPROVAL" }] });
    render(<Panel />);
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "I want to approve" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByText("Approve Revision")).toBeTruthy());
    expect(state.ask).toHaveBeenCalledWith("I want to approve", { conversationId: null, images: [], files: [] });
    expect(screen.getByText("You do not hold it")).toBeTruthy();
    expect(screen.getByText(/Assigned approver/)).toBeTruthy();
    expect(screen.getByText(/Author/)).toBeTruthy();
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

  it("names the screen and the button where the action is done", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [item({ places: [{ screen: ["Document Control", "Pending My Approval"], path: "/documents/pending-approval", button: "Complete Approval", open: true }] })] });
    render(<Panel />);
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "where do I approve" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const link = await screen.findByRole("link", { name: "Document Control › Pending My Approval" });
    expect(link.getAttribute("href")).toBe("/documents/pending-approval");
    expect(screen.getByText(/Open the record, then press/).textContent).toContain("Complete Approval");
  });

  const step = (over: object = {}) => ({ text: "An active Document Type. The Document Number is made from it.", screen: ["Settings", "Document Types"], path: "/documents/administration/document-types", nothingSetUp: false, ...over });
  const askWithRouter = (question: string) => {
    render(<Panel />);
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  };

  it("shows what must be set up first, with a link only where there is one", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [item({ setup: [step({ nothingSetUp: true }), step({ text: "An active Business Unit.", screen: [], path: null })] })] });
    askWithRouter("how do I create a document");
    fireEvent.click(await screen.findByText("What must be set up first"));
    expect(screen.getByText(/An active Document Type/)).toBeTruthy();
    expect(screen.getByText("None is set up yet.")).toBeTruthy();
    expect(screen.getByText(/An active Business Unit/)).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/documents/administration/document-types");
  });

  it("keeps the setup steps closed until opened", async () => {
    state.ask.mockResolvedValue({ status: "OK", items: [item({ setup: [step()] })] });
    askWithRouter("create a document");
    await waitFor(() => expect(screen.getByText("What must be set up first")).toBeTruthy());
    expect(screen.queryByText(/An active Document Type/)).toBeNull();
  });

  it("has Vietnamese wording for every setup step the server can send", () => {
    const file = path.resolve(__dirname, "../../../../../eqms-backend/src/main/resources/assistant/prerequisites.json");
    const entries = JSON.parse(readFileSync(file, "utf8")) as { steps: { text: string }[] }[];
    expect(entries.flatMap((e) => e.steps.map((s) => s.text)).filter((text) => !VI_LABELS[text])).toEqual([]);
  });
});

describe("Assistant panel, editing a question", () => {
  const ok = (text: string) => ({ status: "OK", items: [], kind: "CATALOGUE", text });
  const put = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const askQuestion = async (question: string, answer: string) => {
    state.ask.mockResolvedValueOnce(ok(answer));
    put("Ask the assistant", question);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText(answer);
  };

  it("asks the edited question with Enter, in place of its turn and the later ones", async () => {
    render(<Panel />);
    await askQuestion("first question", "first answer");
    await askQuestion("second question", "second answer");

    fireEvent.click(screen.getAllByRole("button", { name: "Edit question" })[0]);
    const box = screen.getByLabelText("Edit question", { selector: "textarea" }) as HTMLTextAreaElement;
    expect(box.value).toBe("first question");
    expect(screen.getByText("The messages after this one will be replaced.")).toBeTruthy();
    state.ask.mockResolvedValueOnce(ok("new answer"));
    fireEvent.change(box, { target: { value: "first question, corrected" } });
    fireEvent.keyDown(box, { key: "Enter" });

    await screen.findByText("new answer");
    expect(state.ask).toHaveBeenLastCalledWith("first question, corrected", expect.objectContaining({ replaceFrom: 1 }));
    expect(screen.queryByText("second question")).toBeNull();
    expect(screen.queryByText("first answer")).toBeNull();
  });

  it("leaves the question as it was with Escape, without closing the assistant", async () => {
    const onClose = vi.fn();
    render(<AssistantPanel open side onClose={onClose} />);
    await askQuestion("first question", "first answer");

    fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
    fireEvent.keyDown(screen.getByLabelText("Edit question", { selector: "textarea" }), { key: "Escape" });

    expect(screen.queryByLabelText("Edit question", { selector: "textarea" })).toBeNull();
    expect(screen.getByText("first question", { selector: "p" })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(state.ask).toHaveBeenCalledTimes(1);
  });

  it("copies the question", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<Panel />);
    await askQuestion("first question", "first answer");

    fireEvent.click(screen.getByRole("button", { name: "Copy question" }));

    expect(writeText).toHaveBeenCalledWith("first question");
  });
});
