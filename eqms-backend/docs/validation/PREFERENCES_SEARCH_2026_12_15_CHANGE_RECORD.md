# Preferences, search and conversation state (2026-12-15)

Scope requested by the user covers seven reported defects. Main Layout is excluded.

## Invariants

Only the current user's existing authentication flow may change personal settings. Preserve password and OTP verification, failed attempt accounting, lockout, trusted-device revocation, audit and notification handling. No changes to document access, lifecycle, signatures, files or asynchronous generation. Search and chat continue to use the existing authorized data sources.

## Source and evidence

| Defect | Source under eqms/src/features | Regression evidence |
|---|---|---|
| 1 | preferences/components/SecuritySettingsTab.tsx | SecuritySettingsTab.test.tsx checks deferred submission, rejection, clearing and retry |
| 2 | preferences/components/SecuritySettingsTab.tsx and ../api/auth.ts | SecuritySettingsTab.test.tsx checks combined enable, rejected disable and preferences alone |
| 3 | global-search/useGlobalSearch.ts | GlobalSearch.test.tsx covers Enter during debounce and a pending request, and out-of-order results |
| 4 | global-search/useGlobalSearch.ts | GlobalSearch.test.tsx checks failure, keyboard selection and reuse of a successful cached result |
| 5 | assistant/AssistantPanel.tsx | AssistantPanel.test.tsx resolves a history request after starting a new conversation |
| 6 | assistant/AssistantHistory.tsx | AssistantPanel.test.tsx rejects a new search after returning earlier results |
| 7 | knowledge/explorer/KnowledgeExplorerView.tsx | KnowledgeExplorerView.test.tsx changes the query on page two via debounce and Enter |

Vitest passed 239 tests in 35 files for global search, preferences, assistant, knowledge and auth. TypeScript no-emit passed. GlobalSearchServiceTest passed 13 tests. The settings index generator added the two missing Training Properties assessment labels. The final Vitest run verified the generated index against source without the update flag.

## MFA transaction and deployment

EnableMfaRequest and DisableMfaRequest accept optional settings. AuthService applies them to the current user inside the existing app enable or disable transaction after verification. The existing updateMfaSettings path records preference changes. InvalidSetupCode preserves failed-attempt accounting while later exceptions trigger rollback. Deploy the backend before the frontend so the new optional settings are understood.

AuthServiceMfaSetupTest, MfaRequiredByAdminTest and SettingsUserControllerResetMfaTest passed 16 tests. RateLimitFilterTest, RateLimiterServiceTest, AuthServiceReauthenticationTest, AuthServiceProfileSelfServiceTest and AuthServiceUnknownUserTimingTest passed 35 tests. The injected failure test uses a Spring transaction interceptor and a mock transaction manager to check commit and rollback decisions. It does not inspect committed database rows or audit entries on a live account. No deployed settings changed.
