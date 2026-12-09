import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFindOnPage } from "@/hooks/useFindOnPage";

const Page = () => {
  useFindOnPage();
  return (
    <main>
      <div role="tablist"><span>Session Timeout</span></div>
      <div hidden><label>Session Timeout</label></div>
      <div><label>Session Timeout *</label><input /></div>
    </main>
  );
};

afterEach(cleanup);

describe("opening a result of the global search on its page", () => {
  it("lights up the shown field of that name, not the tab and not a hidden one", async () => {
    const flashed: Element[] = [];
    (HTMLElement.prototype as { animate?: unknown }).animate = function (this: Element) { flashed.push(this); return {}; };
    render(<MemoryRouter initialEntries={["/x?find=Session+Timeout"]}><Page /></MemoryRouter>);
    await waitFor(() => expect(flashed).toHaveLength(1));
    // what moves is a frame of its own around the field; the field itself is not animated
    expect(flashed[0]).toHaveAttribute("data-find-frame");
    expect(flashed[0].parentElement?.querySelector("input")).not.toBeNull();
  });

  it("does nothing without a name to look for", async () => {
    const animate = vi.fn();
    (HTMLElement.prototype as { animate?: unknown }).animate = animate;
    render(<MemoryRouter initialEntries={["/x?tab=a"]}><Page /></MemoryRouter>);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(animate).not.toHaveBeenCalled();
  });
});
