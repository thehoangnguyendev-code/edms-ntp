import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Tooltip } from "../Tooltip";

describe("Tooltip", () => {
  it("shows its words on hover and leaves the click to the control", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Tooltip label="Notification settings">
        <button type="button" aria-label="Settings" onClick={onClick}>x</button>
      </Tooltip>,
    );
    expect(screen.queryByText("Notification settings")).toBeNull();

    await user.hover(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByText("Notification settings")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("says why a disabled button is disabled", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip label="Pinning needs a wider window" disabled>
        <button type="button" aria-label="Pin" disabled style={{ pointerEvents: "none" }}>x</button>
      </Tooltip>,
    );

    await user.hover(screen.getByRole("button", { name: "Pin" }).parentElement as HTMLElement);
    expect(await screen.findByText("Pinning needs a wider window")).toBeTruthy();
  });
});
