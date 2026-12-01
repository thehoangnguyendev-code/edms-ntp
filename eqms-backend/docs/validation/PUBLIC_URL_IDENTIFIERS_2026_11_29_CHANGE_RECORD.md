# Public URL identifiers — 2026-11-29

## Decision and scope

Owner request: stable 12-character public codes for browser URLs across the system,
retain internal UUIDs, open legacy UUID links, preserve business rules, permissions
and regression behavior. Explicit owner approval permits anonymous lookup of the
identifier pair only. See DEC-URL-2026-11-29-01 in ../governance/DECISION_LOG.md.
This is an engineering change record, not a GMP-compliance claim.

The prescribed 08_ONE_CHANGE_RECORD_TEMPLATE.md and system/00_EVIDENCE_CONVENTIONS.md
are absent in this checkout (searched before implementation). This record captures
the requested scope, invariants, source, risk, evidence and deployment limits.

## Invariants

- Actor/permission/object scope: domain endpoints, object authorization, server
  capabilities and route guards remain. Identifier lookup conveys no access grant,
  record contents, role, lifecycle status or permission. API requests still use UUIDs.
- Domain lifecycle/parent-child effects: no transition, cascade, participant,
  distribution, training or eligibility code is changed.
- Artefacts: storage paths, MinIO IDs/versions/checksums, OnlyOffice document keys,
  preview callbacks, signed file URLs and generation identifiers remain internal.
- Audit/e-signature: business audit object IDs and signature meanings/tokens stay
  unchanged; address lookup does not consume or issue a signature/token or create
  a duplicate domain view action. Async/outbox/worker payloads are untouched.
- Identity: one immutable code per UUID, globally unique and case sensitive. Codes
  are not secrets, hashes or encryption. Deleting a domain row reserves its mapping;
  an old code never points to a different UUID. Restart does not regenerate codes.
- Navigation: data router, dirty-screen POP blocker, history index/key/user state,
  Back/Forward, list filters/tab/page, relative navigation and new-tab behavior stay.
  Only address fields inside existing Back state are normalized to internal UUID
  form; filter/draft/selection objects are preserved.
- Capability tokens, business codes and numeric report revisions are not aliases.
  Token query bytes/ordering/duplicates and hash contents are preserved exactly.

## Source and design

- V890__public_url_identifiers.sql: mapping table with UUID PK and C-collated unique
  varchar(12). CSPRNG is PostgreSQL gen_random_uuid, reserved version/variant bytes
  discarded, rejection sampling removes Base62 modulo bias. At least one digit
  distinguishes generated codes from ordinary static route words.
- Allocation retries code collisions and converges concurrent same-UUID inserts.
  INSERT/PK-update triggers allocate within the domain transaction. Migration
  introspects every single-column UUID or UUID-shaped textual primary key,
  backfills existing rows, and registers triggers. UUIDs/FKs are not replaced.
- PublicUrlIdentifierController: bounded (64) validated POST, prepared parameters,
  indexed SELECT only, no allocation, no-store response, unknown values return no
  pair. SecurityConfig permits only POST /public-identifiers/resolve; the existing
  filter chain, rate limiter and all domain authorization remain.
- publicIdentifiers.ts: representation cache/bounded deduped lookups; URL-token
  exceptions and explicit opaque business-code routes from the actual route tree.
- publicBrowserRouter.ts: createBrowserRouter's supported Window option adapts
  history writes and router reads. Global Window/history are not monkey patched.
  The route tree/screens/DTOs keep UUID locations/params. Existing links from
  notifications, email, new windows, editor and old bookmarks resolve at startup.
- Each data-router history entry carries bounded identifier-pair metadata outside
  usr state. POP after reload can decode synchronously before the existing blocker
  runs. This client metadata is untrusted, validated and never an authorization
  source; a fresh bookmark resolves against the server. Conflicts cannot overwrite
  an already-known mapping.
- Existing createHref uses a public address when cached. An uncached literal href
  or window.open/email can still contain a legacy UUID, then canonicalizes before
  the destination screen mounts. This scope shortens the browser address, not all
  API/notification/email payloads. No asynchronous window.open changes introduce
  popup blocking.
- PublicUrlErrorNotice keeps the current form mounted on lookup failure and offers
  retry; initial lookup failure offers reload. Cached/static navigation stays
  synchronous, with no added network round trip.
- ControlledCopyPreviewView's existing query-to-fragment token cleanup formats the
  address with the same cache so it cannot restore a UUID into the browser URL.

## Impact and review

The stale GitNexus index failed incremental refresh with inconsistent FTS data;
forced analysis rebuilt it successfully (57,712 symbols / 157,081 edges). Exact
upstream checks for the index router constant, SecurityConfig.securityFilterChain
and ControlledCopyPreviewView reported LOW / 0 direct indexed callers / 0 flows.
The new helpers were initially UNKNOWN/unindexed; source tracing and regression
coverage, not a LOW claim, establish their global navigation reach. PublicIdentifiers
visit was LOW with 3 direct helper callers and no indexed execution flow. Scope is
still cross-system because every browser navigation passes this adapter.

Only three existing runtime files are changed by this work: eqms/index.tsx,
SecurityConfig.java and ControlledCopyPreviewView.tsx. Other existing working-tree
changes (training, notifications, documents, UI) belong to prior/other work and
were preserved. No domain service/controller behavior was edited to accept aliases.

## Verification

- PostgreSQL 17, a disposable schema-only clone of the current application DB:
  12 checks passed (evidence/public_urls_2026_11_29/migration_results.json), covering
  backfill, format, stable lookup, original-row preservation, new-row trigger,
  transaction rollback, tombstones, 32 concurrent same-UUID allocations, case
  sensitivity, 10,000 unique codes, actual schema PK coverage and forced collision.
  The disposable DB was dropped; no source rows were copied or modified.
- PublicUrlIdentifierControllerTest: 4 tests passed, actual SecurityConfig chain
  plus mocked existing filters/JDBC. Valid anonymous lookup reveals only the pair;
  anonymous/unauthorized document requests remain denied, an existing permission
  remains required, malformed/oversized requests do not query DB, unrelated
  paths/methods remain protected. Not a claim of an end-to-end domain controller.
- URL codec/data-router tests: legacy/public paths, actual centralized route
  builders, multiple IDs, ID queries, token bytes, opaque business codes, case,
  concurrent lookup, transient failure/retry, history state and POP guards.
- Chrome fixture at 1440/768/375: legacy canonicalization, internal UUID params and
  record API paths, Back Stay/Leave preserving draft, tab/page/state, new tab,
  reload and standalone OnlyOffice-editor route all passed, no JS errors. HTTP
  identifier/domain responses are mocked here; this is browser/router evidence,
  not domain-authorization evidence (browser_results.json).
- Broad BE unit/mock run, final stable source: **3,118 tests, 0 failures, 0 errors,
  61 skipped**, 434 reports. 35 live-DB/external-context classes were deliberately
  excluded from the shared DEV stack. The first run observed the previously known
  email test failure; another chat corrected the expected greeting assertion.
  Re-running that class and then the complete unit selection passed. No email or
  business source/test was edited by this task (backend_results.json).
- Final TypeScript, production build, frontend-wide run and runtime rollout:
  results are recorded below. Raw console logs in Windows temp
  use prefix eqms-public-id-. No credentials or tokens are included in evidence.

## Rollout and maintenance

1. Backend first: Flyway V890 creates/backfills the registry atomically. Confirm
   migration success and read-only resolver health, then update frontend.
2. Keep mapping table in DB backups/restores. Never delete/regenerate the registry
   to roll back application code; existing short bookmarks depend on it.
3. Future migrations adding UUID/text-UUID-key tables must call
   eqms_register_public_url_table(table::regclass, key_column). The schema coverage
   regression check flags tables lacking the trigger. Ordinary new records need
   no UI-specific allocation path or API DTO change.
4. UUID APIs remain compatible with integrations and existing clients. Literal
   business-code routes and capability links are intentional exceptions, not
   pending UUID conversion work.

## Final results

- TypeScript no-emit passed. Production frontend build and archive passed.
- Feature-specific final regression: 20 tests passed (including obsolete-request
  failure suppression, Back addresses from the real Window, bounded history
  metadata, every centralized route builder and business-code collisions).
- GitNexus compare against main was run. It reports CRITICAL over 106 files / 323
  indexed symbols / 48 flows in the entire shared working tree, including the
  other chats' Document/Training/notification work. This is not an attribution of
  all changes to this feature. The three existing runtime-file diffs and all new
  feature files were reviewed separately; no commit/push is performed here.
- The other process updated backend/frontend at 2026-11-29 10:43 ICT, applying
  V890 successfully (29,449ms). Runtime checksum 500630564 matches current SQL.
  Registry contains more than 500,000 mappings. Live identifier lookup is correct;
  anonymous domain requests and non-public lookup methods remain denied (403).
- Read-only CUA observation of an existing signed-in Chrome tab confirmed a real
  Document Details view, SOP.10533, loaded its General Information and revision
  list at /documents/dqV6WmC3ALeT (12-character code). No workflow action or form
  edit was performed. Real UI evidence complements the mocked browser fixture.
- Owner confirmed the other chats were complete and Docker could be updated.
  Backend already matches this feature; only frontend is rebuilt/recreated to
  include the final stale-request handling correction. Completion checks follow.
- **Frontend-wide final: 2531/2531 tests passed across 429 files, 0 failures**, on the source after
  the other chats completed. The earlier two filter-test ambiguity failures were
  corrected by the other chat; their rerun and the complete final run passed.
  This task did not modify those tests (frontend_results.json).
- Frontend image rebuilt and only frontend container recreated. GET application,
  same-origin resolver POST and served final adapter checks all passed. Backend
  stayed healthy and was not restarted by this task. Runtime/migration source
  checksums remained unchanged during final verification.
- Final unit/frontend/browser/schema evidence is green. The 35 old integration
  classes touching live DB/MinIO/mail/external contexts were not rerun against the
  shared working environment; this limitation is explicit, not an all-system
  regulated-workflow validation claim. No GitHub commit/push was requested.

