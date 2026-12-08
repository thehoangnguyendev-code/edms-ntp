/*
 * EQMS idle-lock bridge. Added by deploy/onlyoffice/Dockerfile to every editor page of this Document Server.
 *
 * The EQMS page locks a session that is idle, but it cannot see the keys and mouse inside an editor of another origin. This script tells the page that embeds the
 * editor that the person is working, at most once in 5 seconds. The message holds only its type: nothing of the document, the keys or the pointer.
 */
(function () {
  "use strict";
  if (window.parent === window) return;
  var EVENTS = ["keydown", "mousedown", "pointerdown", "wheel", "touchstart", "input", "compositionupdate"];
  var EVERY_MS = 5000;
  var sentAt = 0;

  function report(event) {
    if (!event.isTrusted) return; // only what a person does, not what a script raises
    var now = Date.now();
    if (now - sentAt < EVERY_MS) return;
    sentAt = now;
    window.parent.postMessage({ type: "eqms:editor-activity" }, "*");
  }

  /* The editor keeps its text input and its plugins (draw.io) in inner frames, which receive the events instead of this page. */
  function watch(target) {
    if (!target || target.eqmsActivityWatched) return;
    target.eqmsActivityWatched = true;
    EVENTS.forEach(function (name) {
      target.addEventListener(name, report, { capture: true, passive: true });
    });
  }

  function watchFrames(win) {
    var frames = win.document.getElementsByTagName("iframe");
    for (var i = 0; i < frames.length; i++) {
      try {
        var inner = frames[i].contentWindow;
        watch(inner.document);
        watchFrames(inner);
      } catch (e) {
        // a frame of another origin cannot be watched
      }
    }
  }

  watch(document);
  window.setInterval(function () { watchFrames(window); }, 3000);
})();
