import { describe, expect, it } from "vitest";
import { day } from "../trainingLabels";

// D2 (2026-12-16), TC-TR-1117/1107: a moment sent by the server (UTC, "...Z") is shown as the date it is in the zone of the site (UTC+7), not the first ten characters of the text.
describe("day", () => {
  it("shows a date-only value as it is", () => {
    expect(day("2026-12-15")).toBe("15/12/2026");
  });
  it("shows a moment of the evening in UTC as the next day in the zone of the site", () => {
    expect(day("2026-12-15T17:39:42.886683Z")).toBe("16/12/2026");
  });
  it("shows a moment of the morning in UTC as the same day", () => {
    expect(day("2026-12-15T02:00:00Z")).toBe("15/12/2026");
  });
  it("keeps a local date-time without a zone on its own date", () => {
    expect(day("2026-12-15T23:30:00")).toBe("15/12/2026");
  });
  it("shows a dash when there is no value", () => {
    expect(day(null)).toBe("—");
  });
});
