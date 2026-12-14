import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompletionColumn, CompletionPositionColumn } from "@/api/trainingActivities";
import { CompletionHeatmap } from "@/features/training-activities/compliance/components/CompletionHeatmap";

afterEach(cleanup);

const columns: CompletionColumn[] = [{ rowId: "r1", group: "SOP", code: "SOP.0003", title: "Training", annual: false }];
const positions: CompletionPositionColumn[] = [
  { positionId: "a", name: "QC Analyst", ticked: true, peopleCount: 2, done: 0, required: 1, cells: { r1: { status: "REQUIRED", done: 1, total: 2, people: [{ personId: "p1", fullName: "Le Van Toan", employeeCode: "NTP.0013", status: "REQUIRED" }, { personId: "p2", fullName: "Do Anh Tuan", employeeCode: "NTP.0014", status: "QUALIFIED" }] } } },
  { positionId: "b", name: "Production Manager", ticked: true, peopleCount: 1, done: 1, required: 1, cells: { r1: { status: "QUALIFIED", done: 1, total: 1, people: [{ personId: "p3", fullName: "Pham Thi Ha", employeeCode: "NTP.0015", status: "QUALIFIED" }] } } },
];

describe("CompletionHeatmap (the matrix of APD.0118)", () => {
  it("heads each column with a Work Position only, with no employee name or code", () => {
    render(<CompletionHeatmap positions={positions} columns={columns} onPick={vi.fn()} />);

    expect(screen.getByRole("columnheader", { name: "Work Position" })).toHaveAttribute("colspan", "2");
    expect(screen.getByRole("columnheader", { name: "QC Analyst" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Production Manager" })).toBeInTheDocument();
    expect(screen.queryByText("Le Van Toan")).toBeNull();
    expect(screen.queryByText("NTP.0013")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Annual training required" })).toBeInTheDocument();
  });

  it("opens the person at once when one holds the position, and names the people first when several do", () => {
    const pick = vi.fn();
    render(<CompletionHeatmap positions={positions} columns={columns} onPick={pick} />);

    fireEvent.click(screen.getByRole("button", { name: /Production Manager, Training/ }));
    expect(pick).toHaveBeenCalledWith("p3", "r1");

    fireEvent.click(screen.getByRole("button", { name: /QC Analyst, Training/ }));
    fireEvent.click(screen.getByRole("button", { name: /Le Van Toan/ }));
    expect(pick).toHaveBeenCalledWith("p1", "r1");
  });
});
