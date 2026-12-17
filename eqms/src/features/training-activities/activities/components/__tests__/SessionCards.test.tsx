import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionCards, type SessionCardData } from "@/features/training-activities/activities/components/SessionCards";

const state = vi.hoisted(() => ({ layout: undefined as string | undefined }));
vi.mock("@/components/branding/BrandLogo", () => ({ useBranding: () => ({ sessionCardLayout: state.layout }) }));

const session: SessionCardData = {
  key: "s1", no: 2, topics: ["Company rules"], trainer: "Nguyen Van An", date: "24/11/2026", place: "Training room 1", heldOn: "24/11/2026", people: 3,
  content: { materials: 0, materialsNeeded: true, materialsOk: false, assessmentNeeded: true, assessmentOk: true, assessmentLabel: "SOP test", assessmentWord: "Test" },
};

afterEach(cleanup);

describe("SessionCards", () => {
  it("draws the calendar card, with a bar of what the session has, unless the administrator chose the rail", () => {
    state.layout = undefined;
    render(<SessionCards sessions={[session]} />);
    expect(screen.getByText("24")).toBeTruthy();
    expect(screen.getByText("2026")).toBeTruthy();
    expect(screen.getByText("3 people")).toBeTruthy();
    expect(screen.getByText("No material yet")).toBeTruthy();
    expect(screen.getByText("Test: SOP test")).toBeTruthy();
    expect(screen.queryByText("Date")).toBeNull();
  });

  it("draws the rail card, with the facts in a grid, when the administrator chose it", () => {
    state.layout = "RAIL";
    render(<SessionCards sessions={[session]} />);
    expect(screen.getByText("Date")).toBeTruthy();
    expect(screen.getByText("Venue")).toBeTruthy();
    expect(screen.getByText("Training room 1")).toBeTruthy();
    expect(screen.getByText("Nguyen Van An")).toBeTruthy();
    expect(screen.getByText("No material yet")).toBeTruthy();
  });

  it("does not stop at a date that is not in the usual form, and keeps a session with nothing known yet", () => {
    state.layout = "CALENDAR";
    render(<SessionCards sessions={[{ key: "s2", no: 1, topics: [], date: "soon" }]} />);
    expect(screen.getByText("soon")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });
});
