import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StatGroup } from "../StatCard";

const branding = vi.hoisted(() => ({ statCardStyle: undefined as string | undefined }));
vi.mock("@/components/branding/BrandLogo", () => ({ useBranding: () => branding }));

const items = [
  { label: "not trained", value: 11, tone: "danger" as const },
  { label: "Open reviews", value: 0 },
];
const cards = () => within(screen.getByRole("list", { name: "Figures" })).getAllByRole("listitem");

describe("StatGroup", () => {
  beforeEach(() => { branding.statCardStyle = undefined; });

  it.each([[undefined, "STRIP"], ["STRIP", "STRIP"], ["TINT", "TINT"]])("draws the look the administrator chose (%s)", (chosen, drawn) => {
    branding.statCardStyle = chosen;
    render(<StatGroup label="Figures" items={items} />);
    expect(screen.getByRole("list", { name: "Figures" })).toHaveAttribute("data-style", drawn);
    const [first, second] = cards();
    expect(first).toHaveTextContent("not trained");
    expect(first).toHaveTextContent("11");
    expect(second).toHaveTextContent("0");
    expect(first.classList.contains("bg-red-50")).toBe(drawn === "TINT");
  });

  it("shows a hint, and is a button only for a figure that leads somewhere", () => {
    const open = vi.fn();
    render(<StatGroup label="Figures" items={[{ label: "Assigned Users", value: 3, onClick: open, actionLabel: "Open Assigned Users" }, { label: "Documents", value: 9, hint: "2 featured" }]} />);
    screen.getByRole("button", { name: /Assigned Users/ }).click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText("2 featured")).toBeInTheDocument();
  });

  it("mutes a zero beside the main figures only", () => {
    const { rerender } = render(<StatGroup items={items} size="sm" />);
    expect(screen.getByText("0")).toHaveClass("text-slate-400");
    rerender(<StatGroup items={items} />);
    expect(screen.getByText("0")).not.toHaveClass("text-slate-400");
  });
});
