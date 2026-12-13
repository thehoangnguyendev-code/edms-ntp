import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FilterDateRange } from "@/components/ui/filter/FilterDateRange";
import { DateRangePicker } from "@/components/ui/datetime-picker/DateRangePicker";
import { FilterDrawerContext } from "@/components/ui/filter/FilterDrawerContext";
import { rangeSummary, selectionSummary } from "@/components/ui/filter/filterSummary";

function Harness({ start = "", end = "" }: { start?: string; end?: string }) {
  const [from, setFrom] = React.useState(start);
  const [to, setTo] = React.useState(end);
  return <><FilterDateRange label="Created" startDate={from} endDate={to} onStartDateChange={setFrom} onEndDateChange={setTo} /><output data-testid="range">{from}|{to}</output></>;
}
const day = (n: number) => screen.getByRole("button", { name: new RegExp("^" + n + " [A-Za-z]+ 2026$") });

describe("the date range of the filter drawer", () => {
  it("picks a start, then an end, then starts again", () => {
    render(<Harness start="05/12/2026" end="11/12/2026" />);
    fireEvent.click(day(3));
    expect(screen.getByTestId("range").textContent).toBe("03/12/2026|");
    fireEvent.click(day(9));
    expect(screen.getByTestId("range").textContent).toBe("03/12/2026|09/12/2026");
    fireEvent.click(day(20));
    expect(screen.getByTestId("range").textContent).toBe("20/12/2026|");
  });
  it("an end before the start restarts the range instead of inverting it", () => {
    render(<Harness start="10/12/2026" />);
    fireEvent.click(day(4));
    expect(screen.getByTestId("range").textContent).toBe("04/12/2026|");
  });
  it("Reset clears both dates", () => {
    render(<Harness start="05/12/2026" end="11/12/2026" />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByTestId("range").textContent).toBe("|");
  });
  it("a quick range sets both dates and is shown as chosen", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
    const [from, to] = screen.getByTestId("range").textContent!.split("|");
    expect(from).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(to).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(screen.getByRole("button", { name: "Last 7 days" })).toHaveAttribute("aria-pressed", "true");
  });
  it("replaces the popover of DateRangePicker inside the filter drawer only", () => {
    const props = { startDate: "", endDate: "", onStartDateChange: vi.fn(), onEndDateChange: vi.fn() };
    const { unmount } = render(<FilterDrawerContext.Provider value><DateRangePicker {...props} /></FilterDrawerContext.Provider>);
    expect(screen.getByRole("button", { name: "Last 30 days" })).toBeInTheDocument();
    unmount();
    render(<DateRangePicker {...props} />);
    expect(screen.queryByRole("button", { name: "Last 30 days" })).toBeNull();
  });
});

describe("what a field of the filter drawer says on its row", () => {
  it("says All when nothing is chosen and the label when something is", () => {
    const options = [{ label: "All", value: "All" }, { label: "Effective", value: "EFFECTIVE" }];
    expect(selectionSummary("All", options)).toEqual({ summary: "All", summaryActive: false });
    expect(selectionSummary("EFFECTIVE", options)).toEqual({ summary: "Effective", summaryActive: true });
  });
  it("never shows a value it cannot name (it can be an id)", () => {
    expect(selectionSummary("9f1c0f0e-0000-4000-8000-000000000000", [])).toEqual({ summary: "Selected", summaryActive: true });
  });
  it("reads a range, an open start and an open end", () => {
    expect(rangeSummary("", "")).toEqual({ summary: "All", summaryActive: false });
    expect(rangeSummary("03/12/2026", "09/12/2026").summary).toBe("03/12/2026 – 09/12/2026");
    expect(rangeSummary("03/12/2026", "").summary).toBe("From 03/12/2026");
    expect(rangeSummary("", "09/12/2026").summary).toBe("Until 09/12/2026");
  });
});
