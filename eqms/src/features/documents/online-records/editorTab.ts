import { ROUTES } from "@/config/routes";

/**
 * The tab of the editor is taken at the click, because a browser blocks one opened after waiting for the server. The returned call sends it to the editor, or closes it
 * when nothing was opened; without a tab the fallback goes there in this one.
 */
export const takeEditorTab = (recordId: string, fallback: (path: string) => void) => {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  return (go: boolean) => {
    if (!go) tab?.close();
    else if (tab) tab.location.href = ROUTES.DOCUMENTS.ONLINE_RECORD_EDIT(recordId);
    else fallback(ROUTES.DOCUMENTS.ONLINE_RECORD_EDIT(recordId));
  };
};
