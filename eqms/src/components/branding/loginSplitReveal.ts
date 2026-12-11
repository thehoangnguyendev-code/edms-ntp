/*
 * Leaving the Split sign-in screen: a still copy of it is laid over the window as two halves (the form and the picture panel); the app is built
 * underneath, then the halves slide out to their own sides and the app settles into place. The copy holds no password.
 */

const OPEN_MS = 950;
const OPEN_EASE = "cubic-bezier(0.76, 0, 0.24, 1)";
const SETTLE_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Longest wait for the app shell; then the screen opens on whatever is there (a first-sign-in step has no shell). */
const MAX_WAIT_MS = 2500;
/** The screen that says the sign-in succeeded stays this long, so that it can be read before it leaves. */
const ACCEPTED_HOLD_MS = 650;
const SHELL = "[data-app-shell]";

export type SplitSnapshot = { page: HTMLElement; seam: number | null; panelLeft: boolean; background: string };

let removeCurrent: (() => void) | null = null;

/** A copy that only looks like the screen: nothing in it can be typed into, found by id, or read by a password manager. */
function stillCopy(source: HTMLElement) {
  const copy = source.cloneNode(true) as HTMLElement;
  const originalInputs = source.querySelectorAll("input");
  copy.querySelectorAll("input").forEach((input, index) => {
    if (input.type === "password") {
      const length = originalInputs[index]?.value.length ?? 0;
      input.type = "text";
      input.value = "•".repeat(length);
      input.setAttribute("value", input.value);
    }
    input.removeAttribute("name");
    input.removeAttribute("autocomplete");
    input.removeAttribute("autofocus");
  });
  copy.querySelectorAll("[id]").forEach((element) => {
    if (!element.closest("svg")) element.removeAttribute("id"); // gradients inside a picture are found by id
  });
  copy.querySelectorAll("form").forEach((form) => form.setAttribute("novalidate", ""));
  // taken while the button is working: show the screen as it was, not faded
  copy.querySelectorAll("[disabled]").forEach((element) => element.removeAttribute("disabled"));
  // a copied video would start again from an empty frame: keep the picture it shows now
  const videos = source.querySelectorAll("video");
  copy.querySelectorAll("video").forEach((video, index) => {
    const playing = videos[index];
    if (!playing?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = playing.videoWidth;
    canvas.height = playing.videoHeight;
    canvas.getContext("2d")?.drawImage(playing, 0, 0);
    canvas.className = video.className;
    canvas.style.cssText = video.style.cssText;
    if (!canvas.style.objectFit) canvas.style.objectFit = "cover";
    video.replaceWith(canvas);
  });
  return copy;
}

/** Call while the sign-in screen is still shown. Null when it is not the Split screen, or when the person asked for less motion. */
export function captureSplitScreen(): SplitSnapshot | null {
  const source = document.querySelector<HTMLElement>('[data-login-layout="SPLIT"]');
  if (!source || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
  const panel = source.querySelector<HTMLElement>("[data-login-panel-side]");
  const panelLeft = panel?.dataset.loginPanelSide === "LEFT";
  const rect = panel?.getBoundingClientRect();
  // below lg the picture panel is not shown: the screen then leaves as one piece
  const seam = rect && rect.width > 0 ? (panelLeft ? rect.right : rect.left) : null;
  const page = stillCopy(source);
  const box = source.getBoundingClientRect();
  Object.assign(page.style, { position: "absolute", top: `${box.top}px`, width: `${box.width}px`, minHeight: `${box.height}px`, margin: "0" });
  page.removeAttribute("data-login-layout");
  page.removeAttribute("data-auth-layout");
  page.removeAttribute("role");
  return { page, seam, panelLeft, background: window.getComputedStyle(source).backgroundColor || "#fff" };
}

/** The copy was taken while the server was still checking: before it is shown, its button says the answer. */
function showAccepted(page: HTMLElement, label: string) {
  const button = page.querySelector("[data-sign-in]");
  if (!button) return;
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [name, value] of Object.entries({ viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "2.5", "stroke-linecap": "round", "stroke-linejoin": "round" })) {
    icon.setAttribute(name, value);
  }
  const tick = document.createElementNS("http://www.w3.org/2000/svg", "path");
  tick.setAttribute("d", "M20 6 9 17l-5-5");
  icon.appendChild(tick);
  const content = document.createElement("span");
  content.className = "flex items-center justify-center gap-2";
  content.append(icon, label);
  button.replaceChildren(content);
  page.querySelector("[data-slow-note]")?.replaceChildren();
}

export function startSplitReveal(snapshot: SplitSnapshot | null, acceptedLabel: string) {
  if (!snapshot) return;
  showAccepted(snapshot.page, acceptedLabel);
  removeCurrent?.();
  const width = window.innerWidth;
  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("inert", "");
  overlay.dataset.splitReveal = "";
  Object.assign(overlay.style, { position: "fixed", inset: "0", zIndex: "10000", overflow: "hidden" });

  const doors = (snapshot.seam == null ? [[0, width]] : [[0, snapshot.seam], [snapshot.seam, width]]).map(([from, to], index) => {
    const door = document.createElement("div");
    Object.assign(door.style, {
      position: "absolute", top: "0", bottom: "0", left: `${from}px`, width: `${to - from}px`,
      overflow: "hidden", background: snapshot.background, willChange: "transform",
    });
    const page = (index === 0 ? snapshot.page : snapshot.page.cloneNode(true)) as HTMLElement;
    page.style.left = `${-from}px`;
    door.appendChild(page);
    overlay.appendChild(door);
    return door;
  });
  document.body.appendChild(overlay);

  let frame = 0;
  let timer = 0;
  const remove = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
    overlay.remove();
    if (removeCurrent === remove) removeCurrent = null;
  };
  removeCurrent = remove;

  const open = () => {
    if (typeof overlay.animate !== "function") return remove();
    const moves = doors.map((door, index) => {
      const toLeft = doors.length === 1 || index === 0;
      door.style.boxShadow = "0 0 48px rgba(15, 23, 42, 0.18)";
      return door.animate(
        [{ transform: "translateX(0)" }, { transform: `translateX(${toLeft ? "-104%" : "104%"})` }],
        { duration: OPEN_MS, easing: OPEN_EASE, fill: "forwards" },
      );
    });
    document.querySelector<HTMLElement>(SHELL)?.animate?.(
      [{ transform: "scale(0.955)", opacity: 0.35 }, { transform: "scale(1)", opacity: 1 }],
      { duration: OPEN_MS, delay: 120, easing: SETTLE_EASE, fill: "backwards" },
    );
    void Promise.all(moves.map((move) => move.finished)).catch(() => {}).finally(remove);
  };

  const startedAt = Date.now();
  const waitForApp = () => {
    if (document.querySelector(SHELL) || Date.now() - startedAt > MAX_WAIT_MS) {
      // let the shell paint once before it is uncovered, and the answer be read
      timer = window.setTimeout(open, Math.max(180, ACCEPTED_HOLD_MS - (Date.now() - startedAt)));
      return;
    }
    frame = requestAnimationFrame(waitForApp);
  };
  frame = requestAnimationFrame(waitForApp);
}
