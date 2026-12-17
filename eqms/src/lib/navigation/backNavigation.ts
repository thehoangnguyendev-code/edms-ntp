import { useCallback } from "react";
import { rememberedBackNavigation } from "@/lib/navigation/viewNavigation";

export interface BackNavigationLocationState {
  from?: string;
  returnTo?: string;
  workspaceReturnPath?: string;
  workspaceState?: {
    from?: string;
    returnTo?: string;
    workspaceReturnPath?: string;
  } | null;
}

export type BackNavigationHandler = (to: any, options?: any) => void;

const pickBackTarget = (state?: BackNavigationLocationState | null) => {
  const workspaceState = state?.workspaceState ?? null;
  const target =
    workspaceState?.workspaceReturnPath ||
    workspaceState?.returnTo ||
    workspaceState?.from ||
    state?.workspaceReturnPath ||
    state?.returnTo ||
    state?.from;

  return target && target.trim() ? target : null;
};

/**
 * Back goes UP, never along the browser history. It returns to the screen that sent the user here (with its
 * tab, filters and page), and when there is none - a link from an e-mail or a bookmark - to the fixed parent screen
 * the caller names. The browser's own Back button is the way to step through the history.
 */
export const navigateBack = (
  navigate: BackNavigationHandler,
  state: BackNavigationLocationState | null | undefined,
  fallbackRoute: string,
) => {
  const remembered = rememberedBackNavigation(pickBackTarget(state) ?? undefined);
  const target = remembered?.href;

  if (target) {
    if (remembered?.state) navigate(target, { state: remembered.state });
    else navigate(target);
    return;
  }

  const fallback = rememberedBackNavigation(fallbackRoute);
  navigate(fallback?.href ?? fallbackRoute, { replace: true, ...(fallback?.state ? { state: fallback.state } : {}) });
};

export const useBackNavigation = (
  navigate: BackNavigationHandler,
  state: BackNavigationLocationState | null | undefined,
  fallbackRoute: string,
) =>
  useCallback(() => {
    navigateBack(navigate, state, fallbackRoute);
  }, [navigate, state, fallbackRoute]);
