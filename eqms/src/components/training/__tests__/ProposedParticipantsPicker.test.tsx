import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ queryPeople: vi.fn(), peopleGroups: vi.fn(), peopleInGroups: vi.fn() }));
vi.mock("@/api/trainingActivities", () => ({ trainingProposalApi: api }));

import { ProposedParticipantsPicker } from "@/components/training/ProposedParticipantsPicker";

const anne = { id: "a", fullName: "Anne Tran", employeeCode: "E-001", department: "QA", position: "Specialist", businessUnit: "Plant" };
const bob = { id: "b", fullName: "Bob Le", employeeCode: "E-002", department: "QC", position: "Analyst", businessUnit: "Plant" };

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.peopleGroups.mockResolvedValue([]);
  api.queryPeople.mockResolvedValue({ data: [anne, bob], pagination: { total: 2, totalPages: 1 } });
});
afterEach(cleanup);

describe("ProposedParticipantsPicker", () => {
  it("lists people on one screen, selects all shown at once and reports the ids", async () => {
    const onChange = vi.fn();
    render(<ProposedParticipantsPicker initialIds={[]} onChange={onChange} />);

    expect(await screen.findByText("Anne Tran")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Select all the people/));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(["a", "b"], expect.any(Array)));
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("opens with the people already proposed ticked, and unticking one takes the person off", async () => {
    const onChange = vi.fn();
    render(<ProposedParticipantsPicker initialIds={["a", "b"]} onChange={onChange} />);

    await screen.findByText("Anne Tran");
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByText("Anne Tran"));
    expect(onChange).toHaveBeenLastCalledWith(["b"], expect.any(Array));
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("clears everybody with the header box when all are ticked", async () => {
    const onChange = vi.fn();
    render(<ProposedParticipantsPicker initialIds={["a", "b"]} onChange={onChange} />);

    await screen.findByText("Anne Tran");
    fireEvent.click(screen.getByLabelText(/Select all the people/));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([], expect.any(Array)));
  });

  /** The header box ticks everybody who matches, on all the pages, not only the rows shown; a second click clears them. */
  it("ticks everybody that matches on every page, not only the page shown, and clears them with a second click", async () => {
    const everyone = Array.from({ length: 120 }, (_v, i) => ({ id: `p${i + 1}`, fullName: `Person ${i + 1}`, employeeCode: `E-${i + 1}`, department: "QA", position: "Specialist", businessUnit: "Plant" }));
    api.queryPeople.mockImplementation((params: { page: number; limit: number }) => {
      const size = Math.min(params.limit, 50);
      return Promise.resolve({ data: everyone.slice((params.page - 1) * size, params.page * size), pagination: { total: 120, totalPages: Math.ceil(120 / size) } });
    });
    const onChange = vi.fn();
    render(<ProposedParticipantsPicker initialIds={[]} onChange={onChange} />);
    await screen.findByText("Person 1");

    fireEvent.click(screen.getByLabelText(/Select all the people/));
    await screen.findByText("120 selected");
    expect(onChange.mock.lastCall?.[0]).toHaveLength(120);
    expect(api.queryPeople).toHaveBeenCalledWith(expect.objectContaining({ page: 3, limit: 50 }));

    fireEvent.click(screen.getByLabelText(/Select all the people/));
    await screen.findByText("0 selected");
  });

  it("searches on the server by name or employee ID when no group is chosen", async () => {
    render(<ProposedParticipantsPicker initialIds={[]} onChange={vi.fn()} />);
    await screen.findByText("Anne Tran");

    fireEvent.change(screen.getByLabelText("Search people"), { target: { value: "E-002" } });

    await waitFor(() => expect(api.queryPeople).toHaveBeenLastCalledWith({ search: "E-002", businessUnit: undefined, department: undefined, page: 1, limit: 20 }));
  });
});
