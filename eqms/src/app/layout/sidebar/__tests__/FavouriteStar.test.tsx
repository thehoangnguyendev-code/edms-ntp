import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gsap } from "@/lib/gsap";
import { FavouriteStar } from "@/app/layout/sidebar/FavouriteStar";

const motion = (reduce: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce"), media: query }));
const props = { ariaLabel: "star", title: "star", className: "btn" };
const icon = (container: HTMLElement) => container.querySelector("[data-star-icon]") as HTMLElement;
const rays = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>("[data-star-ray]"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("favourite star", () => {
  it("hops and sends out eight rays when it is pressed to add, then leaves no inline style", () => {
    motion(false);
    const onToggle = vi.fn();
    const { container } = render(<FavouriteStar starred={false} onToggle={onToggle} {...props} />);
    expect(rays(container)).toHaveLength(8);

    fireEvent.click(screen.getByRole("button"));

    expect(onToggle).toHaveBeenCalledTimes(1);
    // the animation is looked up and run to its end instead of being watched: it lasts under a second and a busy machine can miss it
    const hop = gsap.getTweensOf(icon(container));
    expect(hop).toHaveLength(2); // up, then the landing
    expect(rays(container).every((ray) => gsap.getTweensOf(ray).length === 1)).toBe(true);
    hop[0].parent!.progress(1);
    expect(gsap.isTweening(icon(container))).toBe(false);
    expect(Number(gsap.getProperty(icon(container), "scale"))).toBe(1);
    // the rays are hidden by their own class again (the test DOM has no stylesheet, so only the inline opacity is checked)
    expect(rays(container).every((ray) => ray.style.opacity === "")).toBe(true);
  });

  it("is quiet when it removes a favourite, and when a favourite only arrives as a prop", () => {
    motion(false);
    const onToggle = vi.fn();
    const { container, rerender } = render(<FavouriteStar starred={false} onToggle={onToggle} {...props} />);
    rerender(<FavouriteStar starred onToggle={onToggle} {...props} />); // loaded from storage: no press
    expect(gsap.isTweening(icon(container))).toBe(false);

    fireEvent.click(screen.getByRole("button")); // remove
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(gsap.isTweening(icon(container))).toBe(false);
  });

  it("still toggles but does not move with reduced motion", () => {
    motion(true);
    const onToggle = vi.fn();
    const { container } = render(<FavouriteStar starred={false} onToggle={onToggle} {...props} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(gsap.isTweening(icon(container))).toBe(false);
  });

  it("keeps its accessible name and pressed state", () => {
    motion(false);
    render(<FavouriteStar starred onToggle={() => {}} ariaLabel="Remove X from favourites" title="t" className="btn" />);
    const button = screen.getByRole("button", { name: "Remove X from favourites" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });
});
