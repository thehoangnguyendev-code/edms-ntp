/*
 * What counts as the person working, for the idle lock. The server decides the lock from the heartbeats; this only decides when the screen sends one
 * and when it shows the lock by itself.
 */

export const ACTIVITY_EVENTS = ["mousedown", "keydown", "scroll", "wheel", "touchstart", "pointerdown", "input", "click"] as const;

/** Sent by deploy/onlyoffice/eqms-activity-bridge.js from inside a document editor. It carries nothing else. */
export const EDITOR_ACTIVITY_MESSAGE = "eqms:editor-activity";

const SHARED_KEY = "eqms:last-activity";
const SHARE_EVERY_MS = 5_000;
let sharedAt = 0;

/** Tells the other tabs of this browser, which are the same session: an editor opens in its own tab and the tab left behind must not lock meanwhile. */
export function shareActivity(now = Date.now()) {
  if (now - sharedAt < SHARE_EVERY_MS) return;
  sharedAt = now;
  try {
    window.localStorage.setItem(SHARED_KEY, String(now));
  } catch {
    // without storage each tab counts on its own
  }
}

/** The latest of this tab's own activity and that of the other tabs. */
export function latestActivity(own: number) {
  let shared = 0;
  try {
    shared = Number(window.localStorage.getItem(SHARED_KEY)) || 0;
  } catch {
    shared = 0;
  }
  return Math.max(own, shared);
}

/**
 * An editor is a page of another origin, so its keys and mouse never reach this document: it says so by message. Only a frame of this page is believed.
 */
export function listenForEditorActivity(onActivity: () => void) {
  const handle = (event: MessageEvent) => {
    if ((event.data as { type?: unknown } | null)?.type !== EDITOR_ACTIVITY_MESSAGE || !event.source) return;
    if (Array.from(document.querySelectorAll("iframe")).some((frame) => frame.contentWindow === event.source)) onActivity();
  };
  window.addEventListener("message", handle);
  return () => window.removeEventListener("message", handle);
}
