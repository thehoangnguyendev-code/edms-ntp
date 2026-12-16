import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ list: vi.fn(), send: vi.fn(), receive: vi.fn(), remind: vi.fn() }));
vi.mock("@/api/trainingActivities", () => ({ trainingCopyApi: api, trainingError: (e: unknown) => (e as Error).message || "" }));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import { TrainingCopyBlock } from "@/features/training-activities/shared/TrainingCopyBlock";
import { formatDateTime } from "@/utils/format";

afterEach(() => { cleanup(); document.body.innerHTML = ""; });

describe("TrainingCopyBlock", () => {
  it("allows retry after a failed request without exposing send actions", async () => {
    api.list.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ canSend: false, rows: [] });
    render(<TrainingCopyBlock type="requirement" objectId="r1" title="" />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No copy sent yet.")).toBeInTheDocument();
    expect(screen.queryByText("Send a Copy")).toBeNull();
  });

  it("shows the sender and the full sent timestamp in separate cells", async () => {
    const sentAt = "2026-12-14T02:37:40Z";
    api.list.mockResolvedValue({ canSend: false, rows: [
      { id: "c1", departmentId: "d1", departmentName: "Quality Assurance", sentByName: "Anne Tran", sentAt, canReceive: false },
    ] });
    render(<TrainingCopyBlock type="requirement" objectId="r1" title="" />);
    expect(await screen.findByRole("columnheader", { name: "Sent By" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Sent On" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Anne Tran" }).nextElementSibling).toHaveTextContent(formatDateTime(sentAt));
    expect(screen.getByRole("cell", { name: "Not yet" }).nextElementSibling).toHaveTextContent("—");
  });

  it("shows the recipient and receipt timestamp in separate cells for a received copy", async () => {
    const receivedAt = "2026-12-14T03:25:10Z";
    api.list.mockResolvedValue({ canSend: false, rows: [
      { id: "c2", departmentId: "d2", departmentName: "Quality Control", sentByName: "Anne Tran",
        sentAt: "2026-12-14T02:37:40Z", receivedByName: "Carol Pham", receivedAt, canReceive: false },
    ] });
    render(<TrainingCopyBlock type="job-assignment" objectId="j1" title="" />);
    expect(await screen.findByRole("columnheader", { name: "Received By" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Received On" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Carol Pham" }).nextElementSibling).toHaveTextContent(formatDateTime(receivedAt));
    expect(screen.queryByText("Not yet")).not.toBeInTheDocument();
  });

  it("puts Send a Copy in the command row of the screen when the screen gives it a place", async () => {
    api.list.mockResolvedValue({ canSend: true, rows: [] });
    const slot = document.body.appendChild(document.createElement("span"));

    render(<TrainingCopyBlock type="requirement" objectId="r1" title="" actionSlot={slot} />);

    const button = await screen.findByRole("button", { name: "Send a Copy" });
    expect(slot).toContainElement(button);
    expect(button.className).toContain("border-emerald-600");
    expect(screen.getAllByRole("button", { name: "Send a Copy" })).toHaveLength(1);
  });

  it("reminds the head of a department that has not confirmed, and says when there is no head to remind", async () => {
    const row = { sentByName: "Anne Tran", sentAt: "2026-12-14T02:37:40Z", canReceive: false };
    const log = { canSend: false, rows: [
      { ...row, id: "c1", departmentId: "d1", departmentName: "Logistics", headMissing: false, canRemind: true },
      { ...row, id: "c2", departmentId: "d2", departmentName: "Warehouse", headMissing: true, canRemind: false },
    ] };
    api.list.mockResolvedValue(log);
    api.remind.mockResolvedValue(log);

    render(<TrainingCopyBlock type="requirement" objectId="r1" title="" />);

    expect(await screen.findByText("No Department Head")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "Remind" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(api.remind).toHaveBeenCalledWith("c1"));
  });

  it("lists each department with its Department Head, and only a department that has one can be chosen", async () => {
    api.list.mockResolvedValue({ canSend: true, rows: [], recipients: [
      { departmentId: "d1", departmentName: "Logistics", headName: "Lan Nguyen", headUsername: "lannt", headEmail: "lan@site.test", sendable: true },
      { departmentId: "d2", departmentName: "Warehouse", headName: null, headUsername: null, headEmail: null, sendable: false },
    ] });
    api.send.mockResolvedValue({ canSend: true, rows: [] });

    render(<TrainingCopyBlock type="requirement" objectId="r1" title="" />);
    fireEvent.click(await screen.findByRole("button", { name: "Send a Copy" }));

    const headed = (await screen.findByRole("cell", { name: "Lan Nguyen" })).closest("tr")!;
    expect(headed).toHaveTextContent("lannt");
    expect(headed).toHaveTextContent("lan@site.test");
    expect(screen.getByRole("cell", { name: "No Department Head" })).toBeInTheDocument();
    expect(screen.getByText("1 department(s) have no Department Head and cannot be chosen. Add one in Settings > Dictionaries > Departments.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Warehouse" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Record sending" })).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: "Logistics" }));
    fireEvent.click(screen.getByRole("button", { name: "Record sending" }));
    await waitFor(() => expect(api.send).toHaveBeenCalledWith("requirement", "r1", ["d1"]));
  });

  it("is not blank under a tab for someone who cannot send, and tells the tab how many copies there are", async () => {
    api.list.mockResolvedValue({ canSend: false, rows: [] });
    const onCount = vi.fn();

    render(<TrainingCopyBlock type="requirement" objectId="r1" title="" onCount={onCount} />);

    expect(await screen.findByText("No copy sent yet.")).toBeInTheDocument();
    expect(onCount).toHaveBeenCalledWith(0);
  });

  it("keeps the window open when a copy is not sent, says why in the window, and sends again with the same choice", async () => {
    const recipients = [{ departmentId: "d1", departmentName: "Logistics", headName: "Head One", headUsername: "h1", headEmail: "h1@x.vn", sendable: true }];
    api.list.mockResolvedValue({ canSend: true, rows: [], recipients });
    api.send.mockReset();
    api.send.mockRejectedValueOnce(new Error("This department has no active Department Head.")).mockResolvedValueOnce({ canSend: true, rows: [], recipients: [] });
    render(<TrainingCopyBlock type="job-assignment" objectId="j1" title="" />);

    fireEvent.click(await screen.findByRole("button", { name: "Send a Copy" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Logistics" }));
    fireEvent.click(screen.getByRole("button", { name: "Record sending" }));

    expect(await screen.findByText("This department has no active Department Head.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Logistics" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.send).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("This department has no active Department Head.")).toBeNull());
  });
});
