import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClearFiltersButton, hasFilterValue } from "@/components/ui/filter/ClearFiltersButton";

describe("ClearFiltersButton", () => {
  it("is disabled by default when no filter is active", () => {
    render(<ClearFiltersButton onClearSearch={() => {}} onClear={() => {}} />);
    expect(screen.getByRole("button", { name: "Clear Filters" })).toBeDisabled();
  });

  it("is enabled only when the screen says a filter is active", () => {
    render(<ClearFiltersButton onClearSearch={() => {}} onClear={() => {}} disabled={false} />);
    expect(screen.getByRole("button", { name: "Clear Filters" })).toBeEnabled();
  });

  it("treats empty and default choices as inactive, and any real value as active", () => {
    expect(hasFilterValue("", null, undefined, "All", "ALL", "all", false)).toBe(false);
    expect(hasFilterValue("", "All", "DEPARTMENT")).toBe(true);
    expect(hasFilterValue(0)).toBe(true);
  });
});
