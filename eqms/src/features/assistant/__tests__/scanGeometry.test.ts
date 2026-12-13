import { describe, expect, it } from "vitest";
import { blocksOf, halfWayRound } from "../scanGeometry";

describe("halfWayRound", () => {
  it("meets at the middle of the bottom from either side", () => {
    expect(halfWayRound(1, 200, 100, 4)).toBe("M100 4H196V96H100");
    expect(halfWayRound(-1, 200, 100, 4)).toBe("M100 4H4V96H100");
  });
});

describe("blocksOf", () => {
  it("never lights what the assistant does not read, nor a part inside a lit one", () => {
    document.body.innerHTML = `
      <div id="root">
        <h1>Title</h1>
        <p>Text <button>inside</button></p>
        <input type="password" />
        <input autocomplete="one-time-code" />
        <div data-assistant-skip><p>skipped</p></div>
        <div aria-hidden="true"><button>hidden</button></div>
      </div>`;
    const rect = { top: 10, bottom: 30, left: 10, right: 90, width: 80, height: 20 } as DOMRect;
    Element.prototype.getBoundingClientRect = () => rect;
    const blocks = blocksOf(document.getElementById("root")!, { top: 0, left: 0, width: 200, height: 200 } as DOMRect);
    expect(blocks).toHaveLength(2);
  });
});
