import { useCallback, useState, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, NavigateOptions } from 'react-router-dom';
import { beginPreparation, headerBar } from '@/lib/navigation/headerProgress';

export interface UseNavigateWithLoadingReturn {
  /** Whether a navigation is in progress (show FullPageLoading when true) */
  isNavigating: boolean;
  /**
   * Navigate to a route after a brief loading delay.
   * @param to      Route path or delta (same signature as react-router navigate)
   * @param options NavigateOptions (replace, state, etc.)
   * @param delay   Loading animation duration in ms (default: 600)
   */
  navigateTo: (to: string | number, options?: NavigateOptions, delay?: number) => void;
  navigateToPrepared: <TState = unknown>(
    to: string | number,
    prepare: () => Promise<TState>,
    options?: NavigateOptions,
  ) => Promise<TState>;
}

/**
 * Centralizes the "show loading overlay → navigate" pattern that was
 * copy-pasted in ~20 feature views.
 *
 * When the header shows the navigation progress, the current page stays as it is:
 * `isNavigating` is never set and the bar is the only loading sign.
 *
 * @example
 * ```tsx
 * const { navigateTo, isNavigating } = useNavigateWithLoading();
 *
 * // Trigger navigation
 * <Button onClick={() => navigateTo(ROUTES.SETTINGS.USERS)}>Back</Button>
 *
 * // Render overlay
 * {isNavigating && <FullPageLoading text="Loading..." />}
 * ```
 */
export function useNavigateWithLoading(): UseNavigateWithLoadingReturn {
  const navigate = useNavigate();
  const [isNavigating, setIsNavigating] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const navigateTo = useCallback(
    (to: string | number, options?: NavigateOptions, delay = 600) => {
      if (headerBar) {
        if (typeof to === 'number') navigate(to);
        else navigate(to, options);
        return;
      }
      setIsNavigating(true);

      timeoutRef.current = setTimeout(() => {
        // React Router 7 keeps the old screen until its transition commits. Hiding the
        // loading overlay in the same batch would reveal that old screen for a moment.
        // Committing the navigation first means the next paint is already the new route.
        flushSync(() => {
          if (typeof to === 'number') {
            navigate(to);
          } else {
            navigate(to, options);
          }
        });
        setIsNavigating(false);
      }, delay);
    },
    [navigate]
  );

  const navigateToPrepared = useCallback(
    async <TState = unknown>(
      to: string | number,
      prepare: () => Promise<TState>,
      options?: NavigateOptions,
    ) => {
      const go = (preparedState: TState) => {
        if (typeof to === "number") {
          navigate(to);
        } else {
          navigate(to, {
            ...options,
            state:
              preparedState === undefined
                ? options?.state
                : {
                    ...(options?.state as Record<string, unknown> | undefined),
                    ...((preparedState as Record<string, unknown>) || {}),
                  },
          });
        }
      };

      // With the header bar, a later choice or move makes this one stale: it then neither
      // navigates nor fails, so a late answer cannot pull the person back.
      const isCurrent = beginPreparation();
      if (isCurrent) {
        try {
          const preparedState = await prepare();
          if (isCurrent()) go(preparedState);
          return preparedState;
        } catch (error) {
          if (isCurrent()) throw error;
          return undefined as TState;
        }
      }

      setIsNavigating(true);

      try {
        const preparedState = await prepare();
        flushSync(() => go(preparedState));
        setIsNavigating(false);
        return preparedState;
      } catch (error) {
        setIsNavigating(false);
        throw error;
      }
    },
    [navigate],
  );

  return { isNavigating, navigateTo, navigateToPrepared };
}
