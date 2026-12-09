import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DocumentControlVisibilityPicker } from "@/features/security-authorization/access-profiles/shared/DocumentControlVisibilityPicker";
import { DOCUMENT_CONTROL_VIEW_ALL_CODES } from "@/features/security-authorization/access-profiles/shared/documentControlVisibility";

const none = new Set<string>();

describe("DocumentControlVisibilityPicker", () => {
  it("shows the two levels and marks the one the permissions grant", () => {
    render(<DocumentControlVisibilityPicker selectedCodes={new Set<string>(DOCUMENT_CONTROL_VIEW_ALL_CODES)} lockedCodes={none} onChoose={() => {}} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    expect(radios.map((r) => r.checked)).toEqual([false, true]);
  });

  it("reports the choice", () => {
    const onChoose = vi.fn();
    render(<DocumentControlVisibilityPicker selectedCodes={none} lockedCodes={none} onChoose={onChoose} />);
    fireEvent.click(screen.getAllByRole("radio")[1]);
    expect(onChoose).toHaveBeenCalledWith("VIEW_EVERYTHING");
  });

  it("does not let a level that comes from a shared set be lowered, and says which set grants it", () => {
    const all = new Set<string>(DOCUMENT_CONTROL_VIEW_ALL_CODES);
    const notes = new Map<string, string>(DOCUMENT_CONTROL_VIEW_ALL_CODES.map((c) => [c, "Granted by shared set: Document Control - View Everything"]));
    render(<DocumentControlVisibilityPicker selectedCodes={all} lockedCodes={all} lockedNotes={notes} onChoose={() => {}} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => r.getAttribute("aria-disabled") === "true")).toEqual([true, false]);
    expect(screen.getByText(/Document Control - View Everything/)).toBeTruthy();
  });

  it("warns about an incomplete bundle and leaves no level selected", () => {
    render(<DocumentControlVisibilityPicker selectedCodes={new Set(["documents.document.view_all"])} lockedCodes={none} onChoose={() => {}} />);
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).some((r) => r.checked)).toBe(false);
    expect(screen.getByText(/only part of/i)).toBeTruthy();
  });

  it("is read-only when the person may not edit", () => {
    render(<DocumentControlVisibilityPicker selectedCodes={none} lockedCodes={none} disabled onChoose={() => {}} />);
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).every((r) => r.getAttribute("aria-disabled") === "true")).toBe(true);
  });
});
