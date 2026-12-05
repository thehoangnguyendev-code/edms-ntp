import { cleanup, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModalExitMarker } from "@/components/ui/modal/ModalExit";

const animate = vi.fn();
beforeEach(() => { vi.useFakeTimers(); HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate; });
// the copy is made in a microtask: let it happen and clear it before the stub of animate is taken away
afterEach(async () => { cleanup(); await Promise.resolve(); vi.runAllTimers(); vi.useRealTimers(); delete (HTMLElement.prototype as { animate?: unknown }).animate; document.body.innerHTML = ""; animate.mockClear(); });

const Dialog = () => createPortal(<div className="overlay"><ModalExitMarker /><div /><div role="dialog" id="d"><input defaultValue="typed" name="n" /></div></div>, document.body);
const ghosts = () => document.querySelectorAll("[data-modal-leaving]");

describe("ModalExitMarker", () => {
  it("keeps a still, untouchable copy of an overlay its screen takes away, fades it and removes it", async () => {
    const view = render(<><Dialog /></>);
    view.rerender(<></>);
    await Promise.resolve();

    expect(ghosts()).toHaveLength(1);
    const ghost = ghosts()[0] as HTMLElement;
    expect(ghost.hasAttribute("inert")).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ghost.querySelector("input")?.value).toBe("typed");
    expect(ghost.querySelector("[id], [name]")).toBeNull();
    expect(animate).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(250);
    expect(ghosts()).toHaveLength(0);
  });

  it("adds nothing around the overlay, so the order of the overlays on the page is not changed", () => {
    render(<Dialog />);
    expect(document.body.querySelector(":scope > .overlay")).not.toBeNull();
  });

  it("makes no copy while the overlay is still there (Strict Mode runs effects twice)", async () => {
    render(<StrictMode><Dialog /></StrictMode>);
    await Promise.resolve();

    expect(ghosts()).toHaveLength(0);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});
