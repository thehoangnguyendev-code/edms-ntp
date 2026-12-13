// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ParticipantSelectDialog } from "@/components/training/TrainingParticipantTab";

const people = [
  { id: "1", fullName: "Quality Head", role: "QUALITY_MANAGER" },
  { id: "2", fullName: "Other Approver", role: null },
];

afterEach(() => cleanup());

describe("ParticipantSelectDialog", () => {
  it("shows the note for the chosen person only when there is one, and does not block the choice", async () => {
    render(<ParticipantSelectDialog role="Approver" description="d" initial={null} onClose={vi.fn()} onSelect={vi.fn()}
      load={() => Promise.resolve(people)} warning={(p) => (p.role ? null : "Usually the Quality Manager approves.")} />);
    fireEvent.click(await screen.findByText("Quality Head"));
    expect(screen.queryByText("Usually the Quality Manager approves.")).toBeNull();
    fireEvent.click(screen.getByText("Other Approver"));
    expect(screen.getByText("Usually the Quality Manager approves.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Commit Selection" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
