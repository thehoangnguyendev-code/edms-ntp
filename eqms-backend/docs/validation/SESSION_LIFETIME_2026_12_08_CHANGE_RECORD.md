# Change record: overall session limit and editor activity (2026-12-08)

Decision: SESSION-MAX-LIFETIME-2026-12-08. Environment: DEV only. Not committed.

## Change
1. Overall session limit from the sign-in (`security.sessionMaxLifetimeHours`, V943, default 12, 0 = off). Enforced in `AuthTokenFilter` (all authenticated requests, including unlock) and `AuthService.refresh`.
2. Idle lock: `deploy/onlyoffice/eqms-activity-bridge.js` in every editor page; `lib/session/idleActivity.ts` (frame-of-this-page check, activity shared between tabs, wheel and inner-panel scrolling counted), used by `MainLayout` and `SessionTimeoutGuard`.

## Risk and impact
- GitNexus upstream: `SystemConfigurationService` CRITICAL (44 direct dependents; change is additive: one getter, one range check, one default). `AuthTokenFilter`, `AuthService` LOW.
- On deployment, any session signed in more than 12 hours earlier ends at its next request.
- A person who reaches the limit while filling a form loses what is not saved. There is no warning beforehand.
- The activity message is a client signal; the server still decides the idle lock from heartbeats of the signed-in session, and the overall limit does not depend on any client signal.
- A session past its limit that makes no further request still shows as open in session lists until its refresh expiry.

## Evidence
- Backend: AuthTokenFilterTest 18, AuthServiceReauthenticationTest 13, SessionTimeoutConfigurationTest 4 and the related configuration, maintenance, signature and concurrent-session tests: 122 run, 0 failed. Negative cases: old active session, old locked session at unlock, refresh after the limit, later request, values out of range.
- Frontend: `tsc` clean; auth, configuration, layout, i18n and new tests 408/408. Negative cases: message from outside the page's frames, other message kinds.
- Real editor (DEV Document Server, temporary text file): typing only inside the editor sent the signal; no signal while idle.
- Copy of the DEV database: field shows 12; saving 8 stored it and wrote the Audit Trail; a session made 13 hours old was ended, audited, and the sign-in page explained it in Vietnamese. That run showed an empty old value for the first change, which led to V943 (applied on DEV: value 12).

## Not verified
- A lock-free 30-minute editing session end to end with a real controlled document; the mobile editor, spreadsheet and presentation editors (script present, not exercised).
- Concurrent requests at the exact limit (single audit entry relies on the conditional update; not load-tested).
