/** A part of the screen that is lit while the screen is read, placed inside the frame. */
export interface Block {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PARTS = 'h1, h2, h3, p, li, tr, [role="row"], [role="tab"], input, textarea, select, button';
const SECRET = /password|one-time-code|cc-/i;
const MAX_BLOCKS = 60;

/** What the assistant does not read is not lit either: passwords, codes, files and whatever is marked to be skipped. */
const unread = (element: Element) =>
  Boolean(element.closest('[hidden], [aria-hidden="true"], [data-assistant-skip]')) ||
  SECRET.test(element.getAttribute("autocomplete") ?? "") ||
  (element instanceof HTMLInputElement && ["password", "hidden", "file"].includes(element.type));

/** The parts of the screen in view, top to bottom. A part inside another chosen part is not lit twice. */
export function blocksOf(root: Element, box: DOMRect): Block[] {
  const chosen: Element[] = [];
  const blocks: Block[] = [];
  for (const element of root.querySelectorAll(PARTS)) {
    if (blocks.length >= MAX_BLOCKS) break;
    if (unread(element) || chosen.some((outer) => outer.contains(element))) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8 || rect.bottom < box.top || rect.top > box.top + box.height || rect.right < box.left || rect.left > box.left + box.width) continue;
    chosen.push(element);
    blocks.push({ top: rect.top - box.top - 3, left: rect.left - box.left - 3, width: rect.width + 6, height: rect.height + 6 });
  }
  return blocks.sort((a, b) => a.top - b.top);
}

/** An SVG path from the middle of the top edge to the middle of the bottom edge, down the right (1) or the left (-1) side. */
export function halfWayRound(way: 1 | -1, width: number, height: number, inset: number): string {
  const middle = width / 2;
  return `M${middle} ${inset}H${way === 1 ? width - inset : inset}V${height - inset}H${middle}`;
}
