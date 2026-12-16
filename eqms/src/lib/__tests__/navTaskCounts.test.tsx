import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getTaskCounts: vi.fn() }));
vi.mock("@/api/navigation", () => ({ navigationApi: api }));
const server = vi.hoisted(() => ({ send: (_type: string) => {} }));
vi.mock("@/lib/realtime/notificationRealtime", () => ({
  subscribeNotificationRealtime: (listener: (event: { type: string; data: string }) => void) => {
    server.send = (type) => listener({ type, data: "{}" });
    return () => undefined;
  },
}));

import { DATA_CHANGED_EVENT, navBadge, setNavTaskCounts, useNavTaskCounts, useNavTaskCountsSync } from "@/lib/navTaskCounts";
import { useWaitingForMe } from "@/hooks/useWaitingForMe";
import { WaitingTabsFrame } from "@/components/ui/tabs/WaitingTabsFrame";

const tree = {
  id: "doc-control",
  children: [{ id: "revisions", children: [{ id: "pending-review" }, { id: "pending-approval" }] }, { id: "queue" }],
};

afterEach(() => {
  cleanup();
  act(() => setNavTaskCounts({ counts: {}, shared: {} }));
});

describe("navBadge", () => {
  it("sums everything under a group: the person's own work and the queues", () => {
    expect(navBadge(tree, { counts: { "pending-review": 2, "pending-approval": 1 }, shared: { queue: 5 } })).toBe(8);
  });

  it("gives an entry its own number, also when it is a queue", () => {
    expect(navBadge({ id: "queue" }, { counts: {}, shared: { queue: 5 } })).toBe(5);
  });

  it("adds up the entries of a module, also when nothing waits in one of them", () => {
    const module = { id: "training-management", children: [{ id: "my-tasks" }, { id: "training-activities" }, { id: "queue" }] };
    expect(navBadge(module, { counts: { "my-tasks": 0, "training-activities": 55 }, shared: { queue: 28 } })).toBe(83);
  });

  it("shows nothing for an entry that has no number", () => {
    expect(navBadge({ id: "dictionaries" }, { counts: {}, shared: {} })).toBeUndefined();
    expect(navBadge(tree, { counts: { "pending-review": 0 }, shared: { queue: 0 } })).toBeUndefined();
  });
});

describe("useNavTaskCountsSync", () => {
  it("reads again when the page changes and removes the numbers when the read fails", async () => {
    api.getTaskCounts.mockReset().mockResolvedValueOnce({ counts: { "my-tasks": 4 }, shared: {} }).mockRejectedValueOnce(new Error("down"));
    const { result, rerender } = renderHook(({ path }) => { useNavTaskCountsSync("u1", path); return useNavTaskCounts(); }, { initialProps: { path: "/a" } });

    await waitFor(() => expect(result.current.counts["my-tasks"]).toBe(4));
    rerender({ path: "/b" });
    await waitFor(() => expect(result.current.counts["my-tasks"]).toBeUndefined());
  });
});

describe("the counts after a change", () => {
  it("are read again, once, after the person's own requests change data", async () => {
    api.getTaskCounts.mockReset().mockResolvedValueOnce({ counts: { "cc-ready": 13 }, shared: {} }).mockResolvedValue({ counts: { "cc-ready": 12 }, shared: {} });
    const { result } = renderHook(() => { useNavTaskCountsSync("u1", "/a"); return useNavTaskCounts(); });
    await waitFor(() => expect(result.current.counts["cc-ready"]).toBe(13));

    act(() => { window.dispatchEvent(new Event(DATA_CHANGED_EVENT)); window.dispatchEvent(new Event(DATA_CHANGED_EVENT)); });

    // at once, without any timer; the second request arrived while the first read ran, so one more read follows it
    expect(api.getTaskCounts).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(result.current.counts["cc-ready"]).toBe(12));
    await waitFor(() => expect(api.getTaskCounts).toHaveBeenCalledTimes(3));
  });

  it("are read the moment the server announces a change, and not for other announcements", async () => {
    api.getTaskCounts.mockReset().mockResolvedValue({ counts: {}, shared: {} });
    renderHook(() => useNavTaskCountsSync("u1", "/a"));
    await act(async () => {});
    expect(api.getTaskCounts).toHaveBeenCalledTimes(1);

    await act(async () => server.send("branding-updated"));
    expect(api.getTaskCounts).toHaveBeenCalledTimes(1);

    for (const [index, type] of ["entity-changed", "task-counts-changed", "notification-updated"].entries()) {
      await act(async () => server.send(type));
      expect(api.getTaskCounts).toHaveBeenCalledTimes(2 + index);
    }
  });
});

describe("useWaitingForMe", () => {
  const Screen = ({ onChange }: { onChange: () => void }) => {
    const waiting = useWaitingForMe("training-activities", onChange);
    return (
      <WaitingTabsFrame waiting={waiting} allLabel="All" ariaLabel="Activities" idPrefix="t">
        <output>{String(waiting.params.waitingForMe)}</output>
        <output aria-label="assigned">{`${waiting.assignedFilter.value}|${waiting.assignedFilter.disabled}`}</output>
      </WaitingTabsFrame>
    );
  };

  it("always shows both tabs, with the person's own count", () => {
    act(() => setNavTaskCounts({ counts: { "training-activities": 4 }, shared: {} }));
    render(<Screen onChange={() => undefined} />);
    expect(screen.getByRole("tab", { name: /Waiting for me/ }).textContent).toContain("4");
    expect(screen.getByRole("tab", { name: "All" })).toBeTruthy();
  });

  it("asks the server for the waiting records only on its tab, locks the Assigned-to filter there, and goes back with All", () => {
    const onChange = vi.fn();
    act(() => setNavTaskCounts({ counts: { "training-activities": 2 }, shared: {} }));
    render(<Screen onChange={onChange} />);
    expect(screen.getByLabelText("assigned").textContent).toBe("|false");

    fireEvent.click(screen.getByRole("tab", { name: /Waiting for me/ }));
    expect(screen.getByText("true")).toBeTruthy();
    expect(screen.getByLabelText("assigned").textContent).toBe("mine|true");
    expect(onChange).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("tab", { name: "All" }));
    expect(screen.getByText("undefined")).toBeTruthy();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("shows 0 when the server says 0, and no number at all when it has not said", () => {
    act(() => setNavTaskCounts({ counts: { "training-activities": 0 }, shared: {} }));
    const { unmount } = render(<Screen onChange={() => undefined} />);
    expect(screen.getByRole("tab", { name: /Waiting for me/ }).textContent).toContain("0");
    unmount();
    act(() => setNavTaskCounts({ counts: {}, shared: {} }));
    render(<Screen onChange={() => undefined} />);
    expect(screen.getByRole("tab", { name: /Waiting for me/ }).textContent).not.toMatch(/\d/);
  });
});

describe("the counts when another person signs in", () => {
  it("clear the numbers of the person before at once, and ignore their late answer", async () => {
    let late: (value: unknown) => void = () => undefined;
    api.getTaskCounts.mockReset()
      .mockResolvedValueOnce({ counts: { "training-activities": 7 }, shared: {} })
      .mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }))
      .mockResolvedValue({ counts: { "training-activities": 1 }, shared: {} });
    const { result, rerender } = renderHook(({ id }) => { useNavTaskCountsSync(id, "/a"); return useNavTaskCounts(); }, { initialProps: { id: "u1" } });
    await waitFor(() => expect(result.current.counts["training-activities"]).toBe(7));

    act(() => window.dispatchEvent(new Event(DATA_CHANGED_EVENT))); // u1 asks again; the answer is slow
    rerender({ id: "u2" });
    expect(result.current.counts["training-activities"]).toBeUndefined(); // never u1's 7 under u2's name
    await waitFor(() => expect(result.current.counts["training-activities"]).toBe(1));
    await act(async () => { late({ counts: { "training-activities": 99 }, shared: {} }); });
    expect(result.current.counts["training-activities"]).toBe(1); // u1's late answer did not replace u2's
  });
});
