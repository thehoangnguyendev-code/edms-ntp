import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScreenFrame } from "../ScreenFrame";

describe("ScreenFrame, flowing colours", () => {
  it("keeps the colours moving on all four edges, while reading and afterwards", () => {
    const view = render(<ScreenFrame scanning style="FLOW" />);
    expect(document.querySelectorAll("[data-flow]")).toHaveLength(4);
    expect(document.querySelector("[data-wave]")).not.toBeNull();
    view.rerender(<ScreenFrame scanning={false} style="FLOW" />);
    expect(document.querySelectorAll("[data-flow]")).toHaveLength(4);
    expect(document.querySelector("[data-wave]")).toBeNull();
  });

  it("leaves the other styles still after the reading", () => {
    render(<ScreenFrame scanning={false} style="TRACE" />);
    expect(document.querySelectorAll("[data-flow]")).toHaveLength(0);
  });
});
