/*
 * EQMS signature box bridge. Added by deploy/onlyoffice/Dockerfile to the document editor page of this Document Server.
 *
 * The connector of the Document Server (a page typing into the editor) is not part of the edition used here. This script does the one thing EQMS needs from it: when the page
 * that embeds the editor asks, it types one signature box ({{SIGN:n}}, nothing else) at the place of the cursor, and says whether it did. It reads nothing of the document and
 * accepts messages from its parent window only. It calls the editor's own "InputText" method, so it is tied to the pinned ONLYOFFICE_VERSION: if the method is gone it answers
 * "not inserted" and EQMS says so.
 */
(function () {
  "use strict";
  var CHANNEL = "eqms-insert";
  var BOX = /^\{\{SIGN:\d{1,2}\}\}$/;

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent || !event.data || event.data.channel !== CHANNEL || event.data.kind !== "box") return;
    var editor = window.Asc && window.Asc.editor;
    var text = event.data.text;
    var done = false;
    if (typeof text === "string" && BOX.test(text) && editor && typeof editor.pluginMethod_InputText === "function") {
      try {
        editor.pluginMethod_InputText(text);
        done = true;
      } catch (failure) {
        done = false;
      }
    }
    window.parent.postMessage({ channel: CHANNEL, kind: "inserted", done: done }, event.origin);
  });
})();
