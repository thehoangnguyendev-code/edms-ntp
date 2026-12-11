import React from "react";
import { MemoryRouter } from "react-router-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssistantPanel } from "@/features/assistant/AssistantPanel";
import { isRecordScreen, questionsFor } from "@/features/assistant/screenHints";
import { spotlight } from "@/features/assistant/spotlight";
import { waitingEntries } from "@/features/assistant/WaitingList";
import { setNavTaskCounts } from "@/lib/navTaskCounts";

const state = vi.hoisted(() => ({ records: false, documents: false, ask: vi.fn(), stop: vi.fn(() => Promise.resolve()), rate: vi.fn((_id: number, _body: unknown) => Promise.resolve()), turns: vi.fn(), conversations: vi.fn() }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/api/assistant", () => ({ assistantApi: {
  ask: async (q: string, options: unknown) => ({ conversationId: "c1", messageId: 7, answer: await state.ask(q, options) }),
  state: () => Promise.resolve({ available: true, images: false, screen: false, records: state.records, documents: state.documents, model: "m" }),
  conversations: () => state.conversations(),
  turns: (id: string) => state.turns(id),
  stop: () => state.stop(),
  rate: (id: number, body: unknown) => state.rate(id, body),
  attachment: () => Promise.resolve(new Blob()),
  remove: () => Promise.resolve(),
} }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  state.records = false;
  state.documents = false;
  state.ask.mockReset();
  state.stop.mockClear();
  state.rate.mockClear();
  setNavTaskCounts({ counts: {}, shared: {} });
});

const open = (at = "/") => render(<AssistantPanel open onClose={() => undefined} />, { wrapper: ({ children }) => <MemoryRouter initialEntries={[at]}>{children}</MemoryRouter> });
const askFor = (question: string) => {
  fireEvent.change(screen.getByLabelText("Ask the assistant"), { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
};
const answer = (over: object = {}) => ({ status: "OK", kind: "CATALOGUE", items: [], text: "Press Publish.", ...over });
const RECORD = "/documents/revisions/abc123ABC456";

describe("what the assistant offers on a screen", () => {
  it("suggests questions about that screen", () => {
    open("/documents/controlled-copies/all");
    expect(screen.getByRole("button", { name: "How do I recall a controlled copy?" })).toBeTruthy();
    expect(questionsFor("/documents/revisions/abc123ABC456")[0]).toBe("How do I submit a revision for review?");
    expect(questionsFor("/dashboard")[0]).toBe("How do I publish a document?");
  });

  it("knows an address that shows one record", () => {
    for (const address of [RECORD, "/documents/revisions/review/abc123ABC456", "/documents/controlled-copies/abc123ABC456", "/documents/8f14e45f-ceea-467f-a9ad-0123456789ab"]) {
      expect(isRecordScreen(address), address).toBe(true);
    }
    for (const address of ["/documents/all", "/documents/revisions/all", "/documents/revisions/pending-approval", "/documents/controlled-copies/distributed", "/dashboard"]) {
      expect(isRecordScreen(address), address).toBe(false);
    }
  });
});

describe("stopping an answer", () => {
  it("ends the request, tells the server and keeps nothing of the answer", async () => {
    let finish: (value: unknown) => void = () => undefined;
    state.ask.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    open();
    askFor("wrong question");

    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(state.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Stopped. This question is not kept.")).toBeTruthy();
    expect((state.ask.mock.calls[0][1] as { signal: AbortSignal }).signal.aborted).toBe(true);
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();

    await act(async () => finish(answer({ text: "Late answer." })));
    expect(screen.queryByText("Late answer.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Helpful" })).toBeNull();
  });
});

describe("rating an answer", () => {
  it("sends a thumb up, and asks what was wrong before a thumb down", async () => {
    state.ask.mockResolvedValue(answer());
    open();
    askFor("how do I publish");

    fireEvent.click(await screen.findByRole("button", { name: "Not helpful" }));
    const form = screen.getByRole("form", { name: "What was wrong?" });
    expect(within(form).getByText(/administrator sees your rating/)).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Wrong screen or button" }));
    fireEvent.change(within(form).getByLabelText("More detail (optional)"), { target: { value: "not that menu" } });
    fireEvent.click(within(form).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(state.rate).toHaveBeenCalledWith(7, { rating: "DOWN", reason: "WRONG_SCREEN", comment: "not that menu" }));

    fireEvent.click(screen.getByRole("button", { name: "Helpful" }));
    await waitFor(() => expect(state.rate).toHaveBeenLastCalledWith(7, { rating: "UP", reason: null, comment: null }));
  });
});

describe("what waits for the person", () => {
  const menu = [{ id: "documents", label: "Document Control", children: [{ id: "review", label: "Pending My Review", path: "/documents/revisions/pending-review" }] },
    { id: "training", label: "Training Management", path: "/training-management", children: [] }];

  it("lists the closest entry only, without asking the AI", () => {
    expect(waitingEntries(menu, { counts: { review: 3, documents: 3 }, shared: { training: 1 } })).toEqual([
      { id: "review", names: ["Document Control", "Pending My Review"], path: "/documents/revisions/pending-review", count: 3, shared: false },
      { id: "training", names: ["Training Management"], path: "/training-management", count: 1, shared: true },
    ]);
  });

  it("says when nothing waits", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Waiting for you" }));
    expect(screen.getByText("Nothing is waiting for you.")).toBeTruthy();
    expect(state.ask).not.toHaveBeenCalled();
  });
});

describe("asking about the open record and the documents", () => {
  it("offers neither while they are turned off", async () => {
    open(RECORD);
    await screen.findByText("m");
    expect(screen.queryByRole("button", { name: "About this record" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask the documents" })).toBeNull();
  });

  it("sends the record and asks for the documents only when the person chooses so", async () => {
    state.records = true;
    state.documents = true;
    state.ask.mockResolvedValue(answer({ text: "Kept five years (SOP.0001, page 2).", sources: [{ documentNumber: "SOP.0001", title: "Records", page: 2, path: "/documents/knowledge/preview/d1" }] }));
    open(RECORD);

    askFor("first");
    await screen.findByText(/Kept five years/);
    expect(state.ask.mock.calls[0][1]).not.toHaveProperty("record");
    expect(state.ask.mock.calls[0][1]).not.toHaveProperty("documents");

    fireEvent.click(screen.getByRole("button", { name: "About this record" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask the documents" }));
    expect(screen.getByText(/people named on it are sent/)).toBeTruthy();
    askFor("second");
    await waitFor(() => expect(state.ask).toHaveBeenCalledTimes(2));
    expect(state.ask.mock.calls[1][1]).toMatchObject({ record: RECORD, documents: true });
    await waitFor(() => expect(screen.getAllByRole("link", { name: "SOP.0001" })[0].getAttribute("href")).toBe("/documents/knowledge/preview/d1"));
  });
});

describe("pointing at the button", () => {
  it("marks the button once it is on the screen, and not the assistant's own", () => {
    vi.useFakeTimers();
    const box = { width: 80, height: 30, left: 10, top: 20 } as DOMRect;
    const rects = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(box);
    document.body.innerHTML = '<div data-assistant-skip><button>Publish</button></div>';
    const end = spotlight("Publish");
    vi.advanceTimersByTime(2000);
    expect(document.querySelector('[data-testid="assistant-spotlight"]')).toBeNull();
    expect(document.querySelector('[role="status"]')?.textContent).toContain("Publish");

    const button = document.body.appendChild(document.createElement("button"));
    button.textContent = " Publish ";
    vi.advanceTimersByTime(250);
    const ring = document.querySelector<HTMLElement>('[data-testid="assistant-spotlight"]');
    expect(ring?.style.width).toBe("80px");
    expect(document.querySelector('[role="status"]')).toBeNull();
    fireEvent.click(button);
    expect(document.querySelector('[data-testid="assistant-spotlight"]')).toBeNull();

    end();
    rects.mockRestore();
    document.body.innerHTML = "";
    vi.useRealTimers();
  });
});
