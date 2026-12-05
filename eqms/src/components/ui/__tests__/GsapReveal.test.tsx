import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { GsapReveal } from "@/components/ui/GsapReveal";

beforeEach(() => {
  // reduce motion: the block appears and leaves at once
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }) as never;
});

describe("GsapReveal", () => {
  it("shows its content from the start and removes it when show turns false", () => {
    const { rerender } = render(<GsapReveal show>content</GsapReveal>);
    expect(screen.getByText("content")).toBeTruthy();
    rerender(<GsapReveal show={false}>content</GsapReveal>);
    expect(screen.queryByText("content")).toBeNull();
  });

  it("mounts the content when show turns true", () => {
    const { rerender } = render(<GsapReveal show={false}>content</GsapReveal>);
    expect(screen.queryByText("content")).toBeNull();
    rerender(<GsapReveal show>content</GsapReveal>);
    expect(screen.getByText("content")).toBeTruthy();
  });
});
