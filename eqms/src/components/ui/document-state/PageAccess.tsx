import React, { createContext, useCallback, useContext, useState } from "react";
import { useLocation } from "react-router-dom";
import { tr } from "@/i18n";
import { DocumentStateMessage } from "./DocumentStateMessage";

const PageAccessContext = createContext<((pathname: string) => void) | null>(null);

/** The server refused to let this person read the record (HTTP 403). */
export const isAccessRefused = (error: unknown): boolean =>
  (error as { response?: { status?: number } } | null)?.response?.status === 403;

/** What a page shows when the person may not open it. */
export const AccessDenied: React.FC = () => (
  <DocumentStateMessage
    variant="no-access"
    title={tr("Access Denied")}
    description={tr("You don't have permission to access this page.")}
  />
);

/** Holds the page of the current address, and shows Access Denied in its place once a screen reports that it was refused. */
export const PageAccessBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const [refusedPath, setRefusedPath] = useState<string | null>(null);
  // Another address is another page: what was refused is forgotten, and opening it again asks the server again.
  if (refusedPath !== null && refusedPath !== pathname) setRefusedPath(null);
  return (
    <PageAccessContext.Provider value={setRefusedPath}>
      {refusedPath === pathname ? <AccessDenied /> : children}
    </PageAccessContext.Provider>
  );
};

/**
 * For the request that loads what a page is about: <code>if (denyAccess(error)) return;</code> in its failure branch.
 * True when the server refused and the page is replaced; false for any other failure, which the screen reports itself.
 */
export const useDenyAccess = (): ((error: unknown) => boolean) => {
  const refuse = useContext(PageAccessContext);
  const { pathname } = useLocation();
  return useCallback(
    (error: unknown) => {
      if (!refuse || !isAccessRefused(error)) return false;
      refuse(pathname);
      return true;
    },
    [refuse, pathname],
  );
};
