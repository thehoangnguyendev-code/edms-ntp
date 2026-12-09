import { useLayoutEffect, type RefObject } from 'react';

const START_MS = 120; // the panel is still sliding in
const STEP_MS = 45;
const MAX_STEPS = 12; // a long list does not keep the person waiting
const TALL_PX = 200;
const CONTAINERS = new Set(['DIV', 'SECTION', 'FORM', 'UL', 'OL', 'FIELDSET']);

/**
 * The pieces of a drawer body that appear one after the other. A lone layout wrapper, or a tall list, is opened up so that its
 * rows come in one by one instead of as one slab.
 */
export function revealBlocks(body: HTMLElement): HTMLElement[] {
  const open = (element: HTMLElement, alone: boolean, depth: number): HTMLElement[] => {
    const children = Array.from(element.children) as HTMLElement[];
    const split = depth < 3 && CONTAINERS.has(element.tagName) && children.length > 0
      && (alone || (children.length > 1 && element.offsetHeight > TALL_PX));
    return split ? children.flatMap(child => open(child, children.length === 1, depth + 1)) : [element];
  };
  const top = Array.from(body.children) as HTMLElement[];
  const content = top.filter(element => element.tagName !== 'P'); // the description paragraph does not count as company
  return top.flatMap(element => open(element, content.length === 1 && content[0] === element, 0));
}

/**
 * Shows the content of a drawer body from top to bottom when it opens, and does the same for content that arrives later (data
 * still loading). It stops at the person's first click or key press, so that working in the drawer never replays it.
 */
export function useRevealFromTop(body: RefObject<HTMLElement | null>, reduced: boolean) {
  useLayoutEffect(() => {
    const root = body.current;
    if (!root || reduced || typeof root.animate !== 'function') return;
    const seen = new WeakSet<Element>();
    const reveal = (start: number) => {
      const fresh = revealBlocks(root).filter(block => !seen.has(block));
      fresh.forEach((block, index) => {
        seen.add(block);
        // `translate`, not `transform`: a block that positions itself with a transform is not moved
        block.animate([{ opacity: 0, translate: '0 -10px', offset: 0 }],
          { duration: 320, delay: start + Math.min(index, MAX_STEPS) * STEP_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
      });
    };
    reveal(START_MS);
    const observer = new MutationObserver(() => reveal(0));
    observer.observe(root, { childList: true, subtree: true });
    const stop = () => observer.disconnect();
    root.addEventListener('pointerdown', stop, { once: true });
    root.addEventListener('keydown', stop, { once: true });
    return () => {
      stop();
      root.removeEventListener('pointerdown', stop);
      root.removeEventListener('keydown', stop);
    };
  }, [body, reduced]);
}
