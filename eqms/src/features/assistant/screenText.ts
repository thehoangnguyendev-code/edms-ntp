/**
 * The words of the screen the person is looking at, read from the page as it is: the whole of it, also what has to be scrolled to. What was never loaded
 * (other pages of a list, other tabs, closed menus) is not there. Passwords, one-time codes, files and hidden fields are never read.
 */
export interface ScreenContent {
  title: string;
  text: string;
}

export const MAX_SCREEN_TEXT = 20_000;

const SKIP = new Set(["SCRIPT", "STYLE", "SVG", "NOSCRIPT", "TEMPLATE", "CANVAS", "IFRAME", "IMG", "VIDEO"]);
const BLOCK = new Set(["DIV", "P", "LI", "UL", "OL", "SECTION", "ARTICLE", "HEADER", "FOOTER", "NAV", "FORM", "FIELDSET", "TABLE", "THEAD", "TBODY", "TR", "BR", "DT", "DD", "H1", "H2", "H3", "H4", "H5", "H6", "LABEL", "ASIDE"]);
const SECRET = /password|one-time-code|cc-/i;

const hidden = (element: Element) => {
  if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true" || element.hasAttribute("data-assistant-skip")) return true;
  const style = getComputedStyle(element);
  return style.display === "none" || style.visibility === "hidden";
};

const fieldText = (field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) => {
  if (SECRET.test(field.getAttribute("autocomplete") ?? "")) return "";
  if (field instanceof HTMLSelectElement) return field.selectedOptions[0]?.textContent?.trim() ?? "";
  if (field instanceof HTMLInputElement) {
    if (["password", "hidden", "file"].includes(field.type)) return "";
    if (field.type === "checkbox" || field.type === "radio") return field.checked ? "[x]" : "[ ]";
  }
  if (field.value) return field.value;
  return field.placeholder ? `(empty: ${field.placeholder})` : "";
};

function walk(node: Node, out: string[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const words = node.textContent?.replace(/\s+/g, " ") ?? "";
    if (words.trim()) out.push(words);
    return;
  }
  if (!(node instanceof Element)) return;
  const tag = node.tagName.toUpperCase();
  if (SKIP.has(tag) || hidden(node)) return;
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) {
    const value = fieldText(node);
    if (value) out.push(` ${value} `);
    return;
  }
  if (tag === "BUTTON" || node.getAttribute("role") === "button" || node.getAttribute("role") === "tab") {
    const inside: string[] = [];
    node.childNodes.forEach((child) => walk(child, inside));
    // a button with only an icon is still something the person can do
    const name = inside.join("").replace(/\s+/g, " ").trim() || node.getAttribute("aria-label") || node.getAttribute("title") || "";
    if (name) out.push(` [${node.getAttribute("role") === "tab" ? "tab" : "button"}: ${name}${(node as HTMLButtonElement).disabled ? " (disabled)" : ""}] `);
    return;
  }
  const block = BLOCK.has(tag);
  if (block) out.push("\n");
  if (/^H[1-6]$/.test(tag)) out.push("## ");
  node.childNodes.forEach((child) => {
    walk(child, out);
    if (child instanceof Element && (child.tagName === "TD" || child.tagName === "TH")) out.push(" | ");
  });
  if (block) out.push("\n");
}

const textOf = (root: Element) => {
  const out: string[] = [];
  if (!hidden(root)) root.childNodes.forEach((child) => walk(child, out));
  return out.join("").split("\n").map((line) => line.replace(/[ \t]+/g, " ").replace(/(\s*\|\s*)+$/, "").trim()).filter(Boolean).join("\n");
};

/** The part of the page that holds the function the person is working in. */
export const screenRoot = (): HTMLElement => document.getElementById("main-scroll-container") ?? document.querySelector("main") ?? document.body;

export function readScreen(): ScreenContent {
  const root = screenRoot();
  const title = root.querySelector("h1")?.textContent?.trim() || document.title;
  // a dialog or a drawer that is open lies over the screen and is part of what is seen
  const dialogs = [...document.querySelectorAll('[role="dialog"], [data-drawer-overlay]')]
    .filter((dialog) => !root.contains(dialog) && !dialog.querySelector('[data-testid="assistant-panel"]') && !dialog.closest("[data-assistant-skip]"))
    .map(textOf).filter(Boolean);
  const text = [...dialogs.map((dialog) => `## Open dialog\n${dialog}`), textOf(root)].join("\n").trim();
  return { title, text: text.slice(0, MAX_SCREEN_TEXT) };
}
