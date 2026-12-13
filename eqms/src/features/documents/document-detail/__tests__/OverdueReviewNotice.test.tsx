import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { isReviewOverdue, OverdueReviewNotice } from "@/features/documents/document-detail/OverdueReviewNotice";

afterEach(cleanup);

describe("isReviewOverdue", () => {
  it("is true only for an Effective document whose review date is before today", () => {
    expect(isReviewOverdue("ACTIVE", "2026-11-30", "2026-12-01")).toBe(true);
    expect(isReviewOverdue("ACTIVE", "2026-12-01", "2026-12-01")).toBe(false);   // due today is not yet overdue
    expect(isReviewOverdue("ACTIVE", "2026-12-31T00:00:00Z", "2026-12-01")).toBe(false);
    expect(isReviewOverdue("ACTIVE", "2026-11-30T00:00:00Z", "2026-12-01")).toBe(true);
    expect(isReviewOverdue("DRAFT", "2020-01-01", "2026-12-01")).toBe(false);     // only an Effective document has a periodic review
    expect(isReviewOverdue("ACTIVE", null, "2026-12-01")).toBe(false);
    expect(isReviewOverdue(undefined, "2020-01-01", "2026-12-01")).toBe(false);
  });

  it("reads the date the way the server sends it to the screen (dd/MM/yyyy)", () => {
    expect(isReviewOverdue("ACTIVE", "13/12/2029", "2026-12-14")).toBe(false);
    expect(isReviewOverdue("ACTIVE", "30/11/2026", "2026-12-14")).toBe(true);
    expect(isReviewOverdue("ACTIVE", "14/12/2026", "2026-12-14")).toBe(false);
  });
});

describe("OverdueReviewNotice", () => {
  it("warns that the review is overdue, and the person can close it and keep reading", async () => {
    render(<OverdueReviewNotice statusCode="ACTIVE" reviewDate="2020-01-01" documentNumber="SOP.0001" />);

    expect(screen.getByText("Periodic Review Overdue")).toBeTruthy();
    expect(screen.getByText(/SOP\.0001/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByText("Periodic Review Overdue")).toBeNull());
  });

  it("says nothing for a document whose review is not overdue, and nothing while the document is still loading", () => {
    const { rerender } = render(<OverdueReviewNotice statusCode="ACTIVE" reviewDate="2999-01-01" />);
    expect(screen.queryByText("Periodic Review Overdue")).toBeNull();

    rerender(<OverdueReviewNotice statusCode="ACTIVE" reviewDate="2020-01-01" isLoading />);
    expect(screen.queryByText("Periodic Review Overdue")).toBeNull();
  });
});
