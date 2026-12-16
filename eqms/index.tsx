import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { createPublicBrowserRouter } from './src/lib/navigation/publicBrowserRouter';
import { PublicUrlErrorNotice, PublicUrlStartError } from './src/app/navigation-guards/PublicUrlErrorNotice';
import { LoadingFallback } from './src/app/routes/LoadingFallback';
import { UnsavedChangesPopGuard } from './src/app/navigation-guards/UnsavedChangesPopGuard';
import App from './src/app/App';
import { forProgressDisplay, loadPage, shouldLoadPage } from './src/app/routes/navigationProgress';
import { AppProviders } from './src/contexts';
import { RedrawOnLanguage } from './src/i18n';
import { PwaBranding } from './src/components/branding/PwaBranding';
import { ReadonlyFocusIndicator } from './src/components/ui/form/ReadonlyFocusIndicator';

// Import Global Styles
import './src/styles/globals.css';
import './src/styles/utilities.css';

// After a new deployment the hashed chunk a lazy route points at may no longer exist, which would leave a
// blank screen. Reload once to pick up the new index.html; the flag stops a reload loop if the chunk is
// genuinely unreachable (then the error boundary shows its fallback).
window.addEventListener('vite:preloadError', (event) => {
  const key = 'eqms.chunkReloadedAt';
  try {
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last > 30_000) {
      sessionStorage.setItem(key, String(Date.now()));
      event.preventDefault();
      window.location.reload();
    }
  } catch {
    // sessionStorage unavailable: let the error surface to the error boundary.
  }
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
// A data router (not <BrowserRouter>) so that the browser's Back button can be intercepted while a screen holds unsaved changes (useBlocker, UnsavedChangesPopGuard).
// One splat route holds the whole app; the route tree stays in AppRoutes (<Routes>), unchanged.
const router = createPublicBrowserRouter([
  {
    path: '*',
    loader: loadPage,
    shouldRevalidate: shouldLoadPage,
    hydrateFallbackElement: <LoadingFallback />,
    element: (
      <AppProviders>
        {/* a language switch draws all of this again but keeps it mounted */}
        <RedrawOnLanguage
          render={() => (
            <>
              <PwaBranding />
              <ReadonlyFocusIndicator />
              <PublicUrlErrorNotice />
              <UnsavedChangesPopGuard />
              <App />
            </>
          )}
        />
      </AppProviders>
    ),
  },
]);

root.render(<LoadingFallback />);
// useTransitions={false}: by default the router moves to a new page inside a React transition, which keeps the old page on screen,
// with no sign that anything happens, until the code of the new page has loaded. Without it the loading indicator of the new page
// shows at once (see the Suspense boundaries of the routes) and goes away when the new page is drawn.
void router.then(readyRouter => root.render(<RouterProvider router={forProgressDisplay(readyRouter)} useTransitions={false} />))
  .catch(() => root.render(<PublicUrlStartError />));
