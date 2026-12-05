import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ people: vi.fn(), peopleGroups: vi.fn(), peopleInGroups: vi.fn(), queryPeople: vi.fn() }));
vi.mock("@/api/trainingActivities", () => ({ trainingProposalApi: api, trainingError: (e: unknown) => String(e) }));

import { ProposedParticipantsField } from "@/components/training/ProposedParticipantsField";

const person = { personId: "p1", fullName: "Anne Tran", employeeCode: "E-001", department: "QA", position: "Specialist", avatar: null };
const labels = {
  title: "Persons who were trained", description: "The people who were at the paper training.", localNotice: "Kept with the import.",
  emptyTitle: "Nobody chosen", emptyDescription: "Use Add Participants to choose the people.", modalTitle: "Persons who were trained",
};

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); api.peopleGroups.mockResolvedValue([]); api.people.mockResolvedValue([]); api.queryPeople.mockResolvedValue({ data: [], pagination: { total: 0, totalPages: 1 } }); });
afterEach(cleanup);

describe("ProposedParticipantsField (the people chosen on a form)", () => {
  it("shows the people the form keeps, with the words of the screen that uses it", () => {
    render(<ProposedParticipantsField pending={[person]} onPendingChange={vi.fn()} labels={labels} />);

    expect(screen.getByText("Persons who were trained (1)")).toBeTruthy();
    expect(screen.getByText("Kept with the import.")).toBeTruthy();
    expect(screen.getByText("Anne Tran")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Edit Participants/ })).toBeTruthy();
  });

  it("takes a person off the list the form keeps, and asks the server for nothing", () => {
    const onPending = vi.fn();
    render(<ProposedParticipantsField pending={[person]} onPendingChange={onPending} labels={labels} />);

    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByText("Remove"));

    expect(onPending).toHaveBeenCalledWith([]);
    expect(api.queryPeople).not.toHaveBeenCalled();
  });

  it("offers Add Participants while nobody is on the list, and Edit Participants once somebody is", () => {
    const empty = render(<ProposedParticipantsField pending={[]} onPendingChange={vi.fn()} labels={labels} />);

    expect(screen.getByRole("button", { name: /Add Participants/ })).toBeTruthy();
    expect(screen.getByText("Nobody chosen")).toBeTruthy();
    empty.unmount();

    render(<ProposedParticipantsField pending={[person]} onPendingChange={vi.fn()} labels={labels} />);
    expect(screen.getByRole("button", { name: /Edit Participants/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Add Participants/ })).toBeNull();
  });

  it("shows ten people a page", () => {
    const many = Array.from({ length: 12 }, (_v, i) => ({ ...person, personId: `p${i}`, fullName: `Person ${String(i + 1).padStart(2, "0")}` }));
    render(<ProposedParticipantsField pending={many} onPendingChange={vi.fn()} labels={labels} />);

    expect(screen.getByText("Person 10")).toBeTruthy();
    expect(screen.queryByText("Person 11")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Person 11")).toBeTruthy();
  });
});
