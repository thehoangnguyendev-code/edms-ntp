import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkPositionBadges } from "@/components/training/RequiredPeopleDialog";

const positions = (count: number, named: string[] = []) => [
  ...named.map((name) => ({ name, named: true })),
  ...Array.from({ length: count }, (_v, i) => ({ name: `Role ${String(i + 1).padStart(2, "0")}`, named: false })),
];
const person = (workPositions: unknown) => ({ fullName: "Binh Tran", email: "binh@example.com", workPositions: JSON.stringify(workPositions) as never });

beforeEach(() => {
  window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList);
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

describe("WorkPositionBadges", () => {
  it("shows the positions the assessment named and only counts the others", () => {
    render(<WorkPositionBadges person={person(positions(37, ["DCO Staff"]))} />);

    expect(screen.getByText("DCO Staff")).toBeTruthy();
    expect(screen.getByText("+37")).toBeTruthy();
    expect(screen.queryByText("Role 01")).toBeNull();
  });

  it("opens a drawer with every position when the count is pressed, the named ones first", async () => {
    render(<WorkPositionBadges person={person(positions(12, ["DCO Staff"]))} />);
    fireEvent.click(screen.getByRole("button", { name: /Show the 13 Work Positions of Binh Tran/ }));

    expect(await screen.findByText("Role 12")).toBeTruthy();
    expect(screen.getByText("Named in the assessment")).toBeTruthy();
    expect(screen.getByText("Other Work Positions of the person")).toBeTruthy();
    expect(screen.getByText(/binh@example.com/)).toBeTruthy();
  });

  it("can be searched when the person holds many positions", async () => {
    render(<WorkPositionBadges person={person(positions(15))} />);
    fireEvent.click(screen.getByRole("button", { name: /Show the 15 Work Positions/ }));
    fireEvent.change(await screen.findByPlaceholderText("Search Work Positions…"), { target: { value: "Role 07" } });

    await waitFor(() => expect(screen.queryByText("Role 08")).toBeNull());
    expect(screen.getByText("Role 07")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search Work Positions…"), { target: { value: "zzz" } });
    expect(await screen.findByText("No Work Position matches the search.")).toBeTruthy();
  });

  it("offers nothing to open when every position is named or the person holds none", () => {
    render(<WorkPositionBadges person={person(positions(0, ["DCO Staff"]))} />);
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    render(<WorkPositionBadges person={person([])} />);
    expect(screen.getByText("—")).toBeTruthy();
  });
});
