import React from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render as renderPage, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantButton } from "@/features/assistant/AssistantButton";
import { AssistantHistory } from "@/features/assistant/AssistantHistory";
import { AssistantPanel } from "@/features/assistant/AssistantPanel";

const state = vi.hoisted(() => ({ ask: vi.fn(), conversations: vi.fn(), turns: vi.fn(), change: vi.fn(), download: vi.fn() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/api/assistant", () => ({ assistantApi: {
  ask: (question: string, options: unknown) => state.ask(question, options),
  state: () => Promise.resolve({ available: true, images: false, files: false, screen: false, model: "vendor/model-x" }),
  conversations: (params: unknown) => state.conversations(params),
  turns: (id: string) => state.turns(id),
  change: (id: string, body: unknown) => state.change(id, body),
  download: (id: string, format: string, names: unknown) => state.download(id, format, names),
  remove: () => Promise.resolve(),
  attachment: () => Promise.resolve(new Blob()),
  stop: () => Promise.resolve(),
  rate: () => Promise.resolve(),
} }));

const render = (page: React.ReactElement) => renderPage(page, { wrapper: MemoryRouter });
const page = (rows: unknown[]) => ({ data: rows, pagination: { page: 1, limit: 20, total: rows.length, totalPages: 1 } });
const answer = (text: string, more: object = {}) => ({ status: "OK", kind: "CATALOGUE", items: [], text, ...more });
const stored = [
  { id: 1, question: "how to print a copy", answer: answer("Open [[All Documents]] and print.", { lookups: ["All Documents", "Search"] }), attachments: [], createdAt: "2026-12-13T03:00:00Z" },
  { id: 2, question: "who may print", answer: answer("A person with the print permission."), attachments: [], createdAt: "2026-12-13T03:01:00Z" },
];

beforeEach(() => {
  state.conversations.mockResolvedValue(page([{ id: "c1", title: "how to print a copy", updatedAt: "2026-12-13T03:01:00Z", pinned: false }]));
  state.turns.mockResolvedValue(stored);
  state.change.mockResolvedValue(undefined);
  state.download.mockResolvedValue(undefined);
  state.ask.mockResolvedValue({ conversationId: "c1", messageId: 3, answer: answer("Fine.") });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

const opened = async () => {
  render(<AssistantPanel open side onClose={() => undefined} />);
  await screen.findByText("who may print", { selector: "p" });
};

describe("Search in the conversation", () => {
  it("counts the places the words are found, steps through them, and Escape ends the search only", async () => {
    const onClose = vi.fn();
    render(<AssistantPanel open side onClose={onClose} />);
    await screen.findByText("who may print", { selector: "p" });
    fireEvent.click(screen.getByRole("button", { name: "Search in conversation" }));
    const box = screen.getByRole("textbox", { name: "Search in conversation" });
    fireEvent.change(box, { target: { value: "PRINT" } });

    // two questions and two answers, each once
    await screen.findByText("1/4");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByText("2/4")).toBeTruthy();
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
    expect(screen.getByText("4/4")).toBeTruthy();

    fireEvent.change(box, { target: { value: "nothing like this" } });
    await screen.findByText("0/0");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Search in conversation" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens with Ctrl+F while the assistant has the keyboard", async () => {
    await opened();
    fireEvent.keyDown(screen.getByLabelText("Ask the assistant"), { key: "f", ctrlKey: true });
    expect(screen.getByRole("textbox", { name: "Search in conversation" })).toBeTruthy();
  });
});

describe("Shortcuts", () => {
  it("opens and closes the assistant with Ctrl+J", () => {
    const onToggle = vi.fn();
    render(<AssistantButton open={false} onToggle={onToggle} />);
    fireEvent.keyDown(document, { key: "j", ctrlKey: true });
    fireEvent.keyDown(document, { key: "j" });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("edits the last question with the up arrow in an empty question box", async () => {
    await opened();
    const box = screen.getByLabelText("Ask the assistant");
    fireEvent.change(box, { target: { value: "typed" } });
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(screen.queryByRole("textbox", { name: "Edit question" })).toBeNull();

    fireEvent.change(box, { target: { value: "" } });
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect((screen.getByRole("textbox", { name: "Edit question" }) as HTMLTextAreaElement).value).toBe("who may print");
  });
});

describe("Saving a conversation as a file", () => {
  it("asks for the chosen format of the open conversation", async () => {
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Chat settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Export as PDF" }));
    await waitFor(() => expect(state.download).toHaveBeenCalledWith("c1", "PDF", expect.any(Object)));
  });

  it("says so when the file could not be made", async () => {
    state.download.mockRejectedValue(new Error("no"));
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Chat settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Export as Word" }));
    expect(await screen.findByText("The file could not be made. Try again.")).toBeTruthy();
  });
});

describe("Renaming and pinning", () => {
  it("renames with Enter, leaves the name with Escape, and pins", async () => {
    render(<AssistantHistory current={null} onOpen={() => undefined} onDeleted={() => undefined} />);
    fireEvent.click(await screen.findByRole("button", { name: "Rename how to print a copy" }));
    const box = screen.getByRole("textbox", { name: "Conversation name" });
    fireEvent.change(box, { target: { value: "  Printing  " } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(state.change).toHaveBeenCalledWith("c1", { title: "Printing" }));

    fireEvent.click(await screen.findByRole("button", { name: "Rename how to print a copy" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Conversation name" }), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Conversation name" })).toBeNull();
    expect(state.change).toHaveBeenCalledTimes(1);

    fireEvent.click(await screen.findByRole("button", { name: "Pin how to print a copy" }));
    await waitFor(() => expect(state.change).toHaveBeenLastCalledWith("c1", { pinned: true }));
  });

  it("opens the latest conversation by time, not the pinned one", async () => {
    await opened();
    expect(state.conversations).toHaveBeenCalledWith({ search: "", page: 1, limit: 1, latest: true });
  });
});

describe("Length of the answer", () => {
  it("goes with the question and is remembered", async () => {
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Answer length" }));
    fireEvent.click(screen.getByRole("radio", { name: "Short" }));
    fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: "again" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(state.ask).toHaveBeenCalledWith("again", expect.objectContaining({ length: "SHORT" })));
    expect(localStorage.getItem("eqms.assistant.length.u1")).toBe("SHORT");
  });
});

describe("Sources", () => {
  it("links the screens whose data was read, where the menu has them", async () => {
    await opened();
    const list = screen.getByRole("list", { name: "Screens read" });
    expect(within(list).getByRole("link", { name: "All Documents" }).getAttribute("href")).toBe("/documents/all");
    // not a screen of the menu: named, not linked
    expect(within(list).getByText("Search")).toBeTruthy();
    expect(within(list).queryByRole("link", { name: "Search" })).toBeNull();
  });
});
