/**
 * A table row that is really deleted leaves the table the way a removed topic does: its left part slides to the left, its right part to the right, they fade, and the rows
 * below close up. Nothing waits for it: the screen takes the row out as it always did, and a still copy of the row plays the leaving where the row was, so it is seen
 * after the confirmation dialog has closed. Rows are found by `data-table-row` (DataTable sets it).
 */
const SLIDE = 280;
const CLOSE = 180;
/** Long enough for a confirmation dialog to fade away first. */
const AFTER_DIALOG = 240;
/** A delete whose row the screen does not take out within this time (the record is only marked, or the list is not read again) is forgotten. */
const FORGET = 8000;

type Picture = { copy: HTMLElement; row: HTMLElement; body: HTMLElement | null; offset: number; left: number; top: number; width: number; height: number; below: [HTMLElement, number][] };

const still = () => typeof document === "undefined" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** The rows with that key, or the row the pressed button is in. */
function rowsOf(target: string | Element): HTMLElement[] {
  const found = typeof target === "string"
    ? Array.from(document.querySelectorAll<HTMLElement>("[data-table-row]")).filter((row) => row.getAttribute("data-table-row") === target)
    : [target.closest<HTMLElement>("tr")];
  return found.filter((row): row is HTMLElement => !!row && typeof row.animate === "function" && row.getBoundingClientRect().height > 0);
}

/**
 * The id of the record a request deletes: DELETE .../{id}, or POST .../{id}/remove or /delete. Null for anything else, so that nothing moves when the row stays
 * (DELETE .../{id}/favorite names "favorite", which is no row).
 */
export function deletedRecordId(method: string | undefined, url: string | undefined): string | null {
  const verb = method?.toLowerCase();
  const parts = (url ?? "").split("?")[0].split("/").filter(Boolean);
  if (verb === "post") {
    if (!["remove", "delete"].includes(parts.pop() ?? "")) return null;
  } else if (verb !== "delete") return null;
  const last = parts.pop();
  return last ? decodeURIComponent(last) : null;
}

/** The server has accepted the delete of this record: when the screen takes its row out, the row is seen leaving. */
export function rowWasDeleted(key: string): void {
  if (still()) return;
  for (const row of rowsOf(key)) {
    const picture = take(row);
    let timer = 0;
    const observer = new MutationObserver(() => {
      if (row.isConnected) return;
      forget();
      play(picture);
    });
    const forget = () => { observer.disconnect(); window.clearTimeout(timer); };
    observer.observe(document.body, { childList: true, subtree: true });
    timer = window.setTimeout(forget, FORGET);
  }
}

/** For a line the screen takes out by itself (a form that is not saved yet): the same leaving. `remove` runs at once. */
export function removeRow(target: string | Element, remove: () => void): void {
  const rows = still() ? [] : rowsOf(target);
  const pictures = rows.map(take);
  // the real row may stay a moment longer (a table with its own fade): it is out of sight while its copy leaves
  rows.forEach((row) => { row.style.visibility = "hidden"; });
  remove();
  pictures.forEach(play);
  if (rows.length) window.setTimeout(() => rows.forEach((row) => { row.style.visibility = ""; }), 1500);
}

/** What the row looks like and where it is, kept while it is still on the page. */
function take(row: HTMLElement): Picture {
  const box = row.getBoundingClientRect();
  const body = row.parentElement;
  const below: [HTMLElement, number][] = [];
  for (let next = row.nextElementSibling as HTMLElement | null; next; next = next.nextElementSibling as HTMLElement | null) below.push([next, next.getBoundingClientRect().top]);
  const copy = row.cloneNode(true) as HTMLElement;
  const cells = Array.from(row.children) as HTMLElement[];
  Array.from(copy.children as HTMLCollectionOf<HTMLElement>).forEach((cell, i) => {
    const width = `${cells[i].getBoundingClientRect().width}px`;
    Object.assign(cell.style, { width, minWidth: width, maxWidth: width, position: "static" });
  });
  copy.removeAttribute("data-table-row");
  copy.querySelectorAll("[id], [name], [data-testid]").forEach((element) => ["id", "name", "data-testid"].forEach((name) => element.removeAttribute(name)));
  return { copy, row, body, offset: body ? box.top - body.getBoundingClientRect().top : 0, left: box.left, top: box.top, width: box.width, height: box.height, below };
}

function play({ copy, row, body, offset, left, top, width, height, below }: Picture) {
  const holder = document.createElement("div");
  holder.setAttribute("data-row-leaving", "");
  holder.setAttribute("aria-hidden", "true");
  holder.setAttribute("inert", "");
  const y = body?.isConnected ? body.getBoundingClientRect().top + offset : top;
  Object.assign(holder.style, { position: "fixed", left: `${left}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, overflow: "hidden", pointerEvents: "none", zIndex: "40" });
  const table = document.createElement("table");
  table.className = row.closest("table")?.className ?? "";
  Object.assign(table.style, { width: `${width}px`, tableLayout: "fixed", borderCollapse: "collapse" });
  const tbody = document.createElement("tbody");
  tbody.appendChild(copy);
  table.appendChild(tbody);
  holder.appendChild(table);
  document.body.appendChild(holder);

  const cells = Array.from(copy.children) as HTMLElement[];
  const middle = cells.length / 2;
  cells.forEach((cell, i) => cell.animate([{ transform: `translateX(${i < middle ? "-" : ""}56px)`, opacity: 0 }], { duration: SLIDE, delay: AFTER_DIALOG, easing: "ease-in", fill: "forwards" }));
  // the rows that have already moved up wait where they were, then close the gap
  for (const [other, was] of below) {
    if (!other.isConnected) continue;
    const moved = was - other.getBoundingClientRect().top;
    if (moved > 0) other.animate([{ transform: `translateY(${moved}px)` }, { transform: "translateY(0)" }], { duration: CLOSE, delay: AFTER_DIALOG + SLIDE, easing: "ease-out", fill: "backwards" });
  }
  window.setTimeout(() => holder.remove(), AFTER_DIALOG + SLIDE + 40);
}
