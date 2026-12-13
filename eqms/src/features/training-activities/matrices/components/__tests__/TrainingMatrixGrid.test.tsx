import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrainingMatrixRow, TrainingPosition } from "@/api/trainingActivities";
import { CompletionHeatmap } from "@/features/training-activities/compliance/components/CompletionHeatmap";
import { TrainingMatrixGrid } from "@/features/training-activities/matrices/components/TrainingMatrixGrid";

afterEach(cleanup);

const positions: TrainingPosition[] = [{ id: "p1", code: "OP", name: "Operator" }, { id: "p2", code: "QC", name: "QC Analyst" }];
const rows: TrainingMatrixRow[] = [
  { rowGroup: "FACTORY_GENERAL", topicText: "GMP overview", annualRequired: true, positionIds: ["p1"] },
  { rowGroup: "SOP", documentId: "d1", documentNumber: "SOP.0003", documentName: "Training", annualRequired: false, positionIds: ["p1", "p2"] },
];

describe("TrainingMatrixGrid (APD.0011 layout)", () => {
  it("offers the three training units on every row, chosen by the content (SOP.0003 5.1.1), and no GMP mark (GMP training is marked on the activity)", () => {
    const onUnit = vi.fn();
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} onUnit={onUnit} />);
    fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[0]);
    expect(screen.getAllByText(/Training unit:/)).toHaveLength(3);
    expect(screen.queryByText(/GMP topic/)).toBeNull();
    expect(screen.queryByText(/Lock for QA|Unlock/)).toBeNull();
    fireEvent.click(screen.getByText(/Training unit: Related department/));
    expect(onUnit).toHaveBeenCalledWith(0, "RELATED");
    fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[1]);
    expect(screen.getAllByText(/Training unit:/)).toHaveLength(3);
  });

  it("shows No, SOP No, title, the positions under Work position, and Annual Yes/No, in groups", () => {
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);

    expect(screen.getAllByText("Work Position").length).toBeGreaterThan(0);
    expect(screen.getByText("Code")).toBeTruthy();
    expect(screen.getByText("Subject / Title")).toBeTruthy();
    expect(screen.getByText("General training of the whole factory")).toBeTruthy();
    expect(screen.getByText("SOP for each Work Position")).toBeTruthy();
    expect(screen.getByText("GMP overview")).toBeTruthy();
    expect(screen.getByText("Yes")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Operator" })).toBeTruthy();
  });

  it("shows only the rows of the chosen position and collapses and expands a group", async () => {
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);

    fireEvent.click(screen.getByRole("combobox", { name: "Work Position" }));
    fireEvent.click(await screen.findByRole("option", { name: "QC Analyst" }));
    expect(screen.queryByText("GMP overview")).toBeNull();
    expect(screen.getByText("Training")).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Operator" })).toBeNull();
    expect(screen.getByRole("columnheader", { name: "QC Analyst" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Collapse SOP for each Work Position" }));
    expect(screen.queryByText("Training")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand SOP for each Work Position" }));
    expect(screen.getByText("Training")).toBeTruthy();
  });

  it("marks what was added, removed and changed against the version before", async () => {
    const before: TrainingMatrixRow[] = [
      { rowGroup: "SOP", documentId: "d1", documentNumber: "SOP.0003", documentName: "Training", annualRequired: false, positionIds: ["p1"] },
      { rowGroup: "SOP", documentId: "d9", documentNumber: "SOP.0009", documentName: "Gone", annualRequired: false, positionIds: ["p1"] },
    ];
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} baseline={before} baselineNo={1} />);

    expect(screen.getByText(/Compared with version 1: 1 added, 1 removed, 1 changed/)).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    expect(screen.getByText(/Removed: SOP.0009 Gone/)).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Changes" }));
    fireEvent.click(await screen.findByRole("option", { name: "Changed since the previous version" }));
    expect(screen.queryByText("GMP overview")).toBeTruthy();
  });

  it("toggles a position and the annual flag only when editing, and counts the rows per position", () => {
    const onToggle = vi.fn();
    const onAnnual = vi.fn();
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing onToggle={onToggle} onAnnual={onAnnual} onRemove={vi.fn()} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "GMP overview — QC Analyst" }));
    expect(onToggle).toHaveBeenCalledWith(0, "p2");
    fireEvent.click(screen.getByRole("switch", { name: "Annual training required: Training" }));
    expect(onAnnual).toHaveBeenCalledWith(1, true);
    const footer = screen.getByText("Rows required of the Work Position").closest("tr") as HTMLElement;
    expect(within(footer).getAllByText("2").length).toBeGreaterThan(0);
    expect(screen.getByRole("checkbox", { name: "GMP overview — Operator" }).getAttribute("aria-checked")).toBe("true");
  });

  it("has no checkboxes when it is only being read", () => {
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);
    // the only checkbox is the choice of what is shown, no cell can be ticked
    expect(screen.queryAllByRole("checkbox")).toHaveLength(1);
    expect(within(screen.getByRole("table")).queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("shows only the Work Positions with a requirement while it is read, every position while it is edited", () => {
    const three = [...positions, { id: "p3", code: "WH", name: "Warehouse" }];
    const { unmount } = render(<TrainingMatrixGrid rows={rows} positions={three} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.queryByText("Warehouse")).toBeNull();
    expect(screen.getByText(/2 of 3 work positions shown/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText("Warehouse")).toBeTruthy();
    unmount();

    render(<TrainingMatrixGrid rows={rows} positions={three} editing onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText("Warehouse")).toBeTruthy();
  });

  it("keeps a position in view when its requirement was taken away since the previous version", () => {
    const before: TrainingMatrixRow[] = [{ ...rows[0], positionIds: ["p1", "p3"] }, rows[1]];
    render(<TrainingMatrixGrid rows={rows} positions={[...positions, { id: "p3", code: "WH", name: "Warehouse" }]} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} baseline={before} baselineNo={1} />);
    expect(screen.getByText("Warehouse")).toBeTruthy();
  });

  it("numbers the rows in the order they are shown, group by group", () => {
    const mixed: TrainingMatrixRow[] = [rows[1], rows[0]];
    render(<TrainingMatrixGrid rows={mixed} positions={positions} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);
    const numbers = within(screen.getByRole("table")).getAllByRole("row").map((row) => row.firstElementChild?.textContent).filter((text) => /^\d+$/.test(text ?? ""));
    expect(numbers).toEqual(["1", "2"]);
  });

  it("drags the matrix horizontally without taking over checkbox clicks", async () => {
    const onToggle = vi.fn();
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing onToggle={onToggle} onAnnual={vi.fn()} onRemove={vi.fn()} />);
    const scroller = screen.getByRole("table").parentElement as HTMLDivElement;
    fireEvent.mouseDown(scroller, { button: 0, clientX: 300, clientY: 10 });
    fireEvent.mouseMove(scroller, { clientX: 200, clientY: 10 });
    // the hook writes the scroll position once per paint (requestAnimationFrame)
    await waitFor(() => expect(scroller.scrollLeft).toBe(100));
    expect(scroller.className).toContain("cursor-grabbing");
    fireEvent.mouseUp(scroller, { clientX: 200, clientY: 10 });
    fireEvent.click(scroller);
    const checkbox = screen.getByRole("checkbox", { name: "GMP overview — QC Analyst" });
    fireEvent.mouseDown(checkbox, { button: 0, clientX: 300, clientY: 10 });
    fireEvent.mouseMove(scroller, { clientX: 100, clientY: 10 });
    fireEvent.click(checkbox);
    expect(onToggle).toHaveBeenCalledWith(0, "p2");
    expect(scroller.scrollLeft).toBe(100);
  });

  it("uses a sticky, centered Work Position label without a scroll position handler", () => {
    render(<TrainingMatrixGrid rows={rows} positions={positions} editing={false} onToggle={vi.fn()} onAnnual={vi.fn()} onRemove={vi.fn()} />);
    const scroller = screen.getByRole("table").parentElement as HTMLDivElement;
    const roleHeader = screen.getByRole("columnheader", { name: "Work Position" });
    const label = within(roleHeader).getByText("Work Position");
    expect(scroller.className).toContain("[container-type:inline-size]");
    expect(label.className).toContain("sticky");
    expect(label.className).toContain("text-center");
    expect(label.className).toContain("md:w-[min(100%,calc(100cqw-540px))]");
    fireEvent.scroll(scroller);
    expect(label.style.left).toBe("");
  });
});

describe("CompletionHeatmap", () => {
  const columns = [
    { rowId: "r1", group: "FACTORY_GENERAL" as const, code: "GMP", title: "GMP overview", annual: true },
    { rowId: "r2", group: "SOP" as const, code: "SOP.0003", title: "Training", annual: false },
  ];
  const people = [{ personId: "u1", fullName: "Nguyen Van An", employeeCode: "NTP.0005", done: 1, required: 2, eligibleForAssignment: false, cells: { r1: { status: "QUALIFIED" as const }, r2: { status: "REQUIRED" as const } } }];

  it("lays the matrix rows against the people, in the groups of the matrix, and opens the cell that is pressed", () => {
    const onPick = vi.fn();
    render(<CompletionHeatmap people={people} columns={columns} onPick={onPick} />);

    expect(screen.getByText("Nguyen Van An")).toBeTruthy();
    expect(screen.getByText("General training of the whole factory")).toBeTruthy();
    expect(screen.getByText("SOP for each Work Position")).toBeTruthy();
    expect(screen.getByText("GMP overview")).toBeTruthy();
    expect(screen.getByText("1 / 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Required: Nguyen Van An, Training" }));
    expect(onPick).toHaveBeenCalledWith(people[0], columns[1], { status: "REQUIRED" });
    expect(screen.getByRole("button", { name: "Qualified: Nguyen Van An, GMP overview" })).toBeTruthy();
  });

  it("asks for the next people when those loaded do not fill the frame", async () => {
    const onNearEnd = vi.fn();
    render(<CompletionHeatmap people={people} columns={columns} onPick={vi.fn()} onNearEnd={onNearEnd} />);

    await waitFor(() => expect(onNearEnd).toHaveBeenCalled());
  });
});

describe("TrainingMatrixGrid for the matrix of one person", () => {
  const person: TrainingPosition[] = [{ id: "r1", code: "SM-QM", name: "Quality Manager (Do Anh Tuan)" }];
  const own: TrainingMatrixRow[] = [
    { rowGroup: "DEPARTMENT_GENERAL", topicText: "Orientation", annualRequired: false, positionIds: ["r1"] },
    { rowGroup: "SOP", documentId: "d1", documentNumber: "SOP.0003", documentName: "Training", annualRequired: false, positionIds: ["r1"] },
  ];
  const show = (editing: boolean, onToggle = vi.fn()) =>
    render(<TrainingMatrixGrid person rows={own} positions={person} editing={editing} onToggle={onToggle} onAnnual={vi.fn()} onRemove={vi.fn()} />);

  it("shows the department table with one column for the person, in one list numbered through", () => {
    show(false);
    expect(screen.getByText("Work Position")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Quality Manager (Do Anh Tuan)" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: /All\s*employees/ })).toBeNull();
    expect(screen.queryByText("General training of the department")).toBeNull();
    expect(screen.queryByText("SOP for each Work Position")).toBeNull();
    expect(screen.queryByText("Only Work Positions with a requirement")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Work Position" })).toBeNull();
    const body = screen.getAllByRole("row").filter((r) => r.hasAttribute("data-table-row"));
    expect(body.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["1", "2"]);
  });

  it("keeps every tick of the person fixed while editing, and still removes a row", () => {
    const onToggle = vi.fn();
    show(true, onToggle);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByLabelText("Required")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[0]);
    expect(screen.getByText("Remove row")).toBeTruthy();
    expect(screen.queryByText(/Training unit:/)).toBeNull();
    expect(onToggle).not.toHaveBeenCalled();
  });
});
