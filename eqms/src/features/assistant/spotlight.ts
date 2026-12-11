import { tr } from "@/i18n";
import { screenRoot } from "./screenText";

const PRESSABLE = 'button, a, [role="button"], [role="tab"], [role="menuitem"]';
const LOOK_EVERY_MS = 250;
const WAIT_MS = 60_000;
const SHOW_MS = 8_000;

let stop: (() => void) | null = null;

const shown = (element: HTMLElement) => {
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};

const named = (element: HTMLElement, label: string) =>
  [element.textContent, element.getAttribute("aria-label")].some((words) => words?.replace(/\s+/g, " ").trim().toLowerCase() === label);

/** The screen first; then what lies over it, such as an opened actions menu. Never the assistant itself. */
const find = (label: string) => {
  for (const root of [screenRoot(), document.body]) {
    const found = [...root.querySelectorAll<HTMLElement>(PRESSABLE)].find((element) => !element.closest("[data-assistant-skip]") && named(element, label) && shown(element));
    if (found) return found;
  }
  return null;
};

const add = (className: string) => {
  const element = document.createElement("div");
  element.className = className;
  element.setAttribute("data-assistant-skip", "");
  document.body.appendChild(element);
  return element;
};

/**
 * Marks the button with these words on the screen, as soon as it is there: the person may first have to open a record or a menu. It only points; nothing is
 * pressed. Returns a function that takes the mark away.
 */
export const spotlight = (label: string) => {
  stop?.();
  const wanted = label.replace(/\s+/g, " ").trim().toLowerCase();
  let ring: HTMLElement | null = null;
  let hint: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  let waited = 0;
  let marked = 0;

  const end = () => {
    window.clearInterval(timer);
    document.removeEventListener("click", pressed, true);
    ring?.remove();
    hint?.remove();
    if (stop === end) stop = null;
  };
  const pressed = (event: Event) => { if (target?.contains(event.target as Node)) end(); };
  const look = () => {
    waited += LOOK_EVERY_MS;
    const found = find(wanted);
    if (!found) {
      ring?.remove();
      ring = null;
      target = null;
      if (waited >= 1500 && !hint) {
        hint = add("assistant-hint-in fixed bottom-4 z-[100] w-max max-w-[min(90vw,32rem)] rounded-xl bg-slate-900 px-4 py-2 text-xs text-white shadow-lg");
        hint.setAttribute("role", "status");
        // The bottom corner of the page itself: left of the docked assistant, not under it.
        const page = document.querySelector('[data-testid="page-column"]')?.getBoundingClientRect();
        hint.style.right = `${Math.max(16, page?.width ? Math.round(window.innerWidth - page.right) + 16 : 16)}px`;
        hint.textContent = `${tr("Open the record or its actions menu; the button will be marked:")} ${label}`;
      }
      if (waited >= WAIT_MS) end();
      return;
    }
    hint?.remove();
    hint = null;
    if (found !== target) {
      target = found;
      found.scrollIntoView?.({ block: "center", inline: "nearest" });
    }
    ring ??= add("pointer-events-none fixed z-[100] rounded-md ring-2 ring-emerald-500 ring-offset-2 motion-safe:animate-pulse");
    ring.setAttribute("data-testid", "assistant-spotlight");
    const box = found.getBoundingClientRect();
    Object.assign(ring.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    marked += LOOK_EVERY_MS;
    if (marked >= SHOW_MS) end();
  };

  const timer = window.setInterval(look, LOOK_EVERY_MS);
  document.addEventListener("click", pressed, true);
  stop = end;
  return end;
};
