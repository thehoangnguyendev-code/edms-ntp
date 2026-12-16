import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadonlyField, ReadonlyGrid } from "./TrainingDetailLayout";

describe("ReadonlyGrid", () => {
  afterEach(() => vi.restoreAllMocks());

  it("gives each cell its own key when a group of fields sits in a fragment", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ReadonlyGrid>
        <ReadonlyField label="Employee" value="A" />
        <ReadonlyField label="Department" value="B" />
        <>
          <ReadonlyField label="Absent from" value="C" />
          <ReadonlyField label="Absent until" value="D" />
        </>
      </ReadonlyGrid>,
    );
    expect(screen.getAllByRole("textbox")).toHaveLength(4);
    expect(error.mock.calls.filter((call) => String(call[0]).includes("same key"))).toEqual([]);
  });
});
