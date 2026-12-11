# Change record: AI providers and AI help of the assistant (V973)

- **Request (owner, 10/12/2026):** an "API Key" tab under Configuration > Integrations to add API keys of any AI service provider, with a
  connection test, used by the assistant.
- **What it does:** provider accounts (16 presets, including self-hosted and "other, OpenAI compatible") with an encrypted key; connection test;
  one account marked for the assistant; AI help **off by default**.
- **What the AI may do:** only when the fixed rules do not understand a question, it names one line of the action catalogue. The server checks the
  number and writes the answer from the live rules. The answer is marked "Matched with AI help".
- **Data sent to the provider:** the question as typed (at most 300 characters), and action code, record type and permission name of each catalogue
  line. No records, documents or user lists. A name the person types into the question is sent with it.
- **Key handling:** AES-GCM, sub-key derived from `NOTIFICATION_OUTBOX_ENCRYPTION_KEY`, bound to provider and address; never returned, audited or
  logged (last four characters only). Changing that environment key makes the saved API keys unreadable: they must be entered again.
- **Outbound calls:** named services have a fixed address; typed addresses are checked (no link-local, HTTPS on public hosts, internal addresses only
  for self-hosted / other); redirects are not followed.
- **Permissions:** view `settings.config_integrations.view`; every change, test and model list `settings.config_integrations.manage`. Using the
  assistant stays `security.assistant.use`. No electronic signature (same as the other Integrations settings).
- **Audit:** old and new values under Integrations history (`SYSTEM_CONFIGURATION_INTEGRATIONS`).
- **Limits:** questions per person per day (default 20), waiting time (default 15 s), no retries; any failure falls back to "no match".
- **New dependency:** `com.anthropic:anthropic-java:3.16.0` (official SDK, used for Claude only).
- **Not covered:** the name check after saving resolves the host name before each call but does not pin the address (DNS rebinding by a holder of the
  Manage permission remains possible for self-hosted / other). Claude calls were not tried with a valid key; no provider was tried with a valid key.
- **Needs a QA / IT / legal decision before turning AI help on:** which provider may receive the questions, and its data retention and training terms.
- **Rollback:** turn "Use AI in the assistant" off; the tables of V973 are additive.
- **Evidence:** `AiProviderSecurityTest`, `AiProviderIntegrationTest` (stand-in AI service, throwaway database), `AssistantServiceTest`,
  `ApiKeyTab.test.tsx`.

## Follow-up: V974 (public URL identifier of `ai_provider`)

- The full backend run (3606 tests) had one failure: `PublicUrlRegistrationMigrationTest`, `ai_provider` was not registered.
- DEV had already applied V973 without the registration (checksum 191252098), so V973 is left exactly as applied and V974 registers the table.
- The convention test now accepts the registration in the same migration or a later one. It still fails for a table that no migration registers.
- Re-run: `PublicUrlRegistrationMigrationTest` and `AiProviderIntegrationTest` passed. The full suite was not run again after V974.

## Follow-up: greeting, waiting indicator, provider without a model (owner request, 2026-12-10)

- A question that is only a greeting is answered with a fixed text (`GREETING`); it is never sent to the AI service and not counted.
- `GET /assistant/state` (permission `security.assistant.use`) says whether AI help may be asked; the panel shows moving dots while an answer is on its way and "Thinking" when it may be. An answer is held at least 450 ms.
- A provider whose last test passed but that has no model shows "No model chosen" instead of "Last test passed".
- A failed test shows the provider's own error sentence once, at the step that failed.
- No change to what is sent to a provider, to permissions or to audit records. No migration.

## Follow-up V975: conversations kept, and images (2026-12-10)

Requested by the owner: chat as bubbles, several conversations with history, and an image in a question that the AI can read.

What changed
- `V975__assistant_history_and_images.sql`: tables `assistant_conversation`, `assistant_message`; `ai_assistant_settings.images_allowed` (default off).
- API: `POST /assistant/ask` takes `conversationId` and `image`; `GET /assistant/state`, `GET /assistant/conversations`, `GET|DELETE /assistant/conversations/{id}`, `GET /assistant/messages/{id}/image`.
- One image per question, PNG/JPEG/WebP up to 4 MB, type read from the bytes, scanned by ClamAV before it is kept or sent.
- The AI still only points at a catalogue action; the server writes the answer. If the image cannot be read the answer says so.

Access and data
- A conversation is read and deleted only by its owner.
- An old answer about a person or a profile is hidden when the reader no longer holds the permission to see it.
- Deleting is permanent. Conversations are not in the audit trail and have no retention limit.
- With the images setting on, the image leaves the system to the configured provider. The setting is off by default.

Evidence
- Backend: 3622 tests, 0 failures, 92 skipped; `AssistantHistoryIntegrationTest` (ownership, redaction, image checks, infected file).
- Frontend: `tsc` clean; vitest 2613/2615 on the full run, the 2 failures passed after the settings index was rebuilt; related files 40/40 after the last layout change.
- Screens checked on an isolated clone with a stand-in AI service (bubbles, history, delete, attach, phone sheet). No question was sent through the owner's provider key.
- DEV: V975 applied, backend healthy, images setting off.

Open for QA / owner
- Whether images may go to the provider at all, and which provider.
- Retention period for conversations; whether they belong in the audit trail.

## Follow-up: where an action is done, and follow-up questions (2026-12-10)

Reported by the owner from a real conversation: the answer to "how do I create a new document" did not say on which screen, and "I meant on which screen is it" was answered with an unrelated action.

- An answer now names the menu screen (linked, only when in the person's menu) and the button. Source: `assistant/places.json` (13 actions, written by hand); for a permission-only action without an entry, the buttons of the settings search. Other actions name no screen.
- A question that names no record of its own is read as being about the last action answered in the same conversation (`AssistantService.Previous`). The AI service is not given the history.
- No database change.
- Evidence: `AssistantServiceTest`, `AssistantHistoryIntegrationTest`, `AssistantPrerequisitesIntegrationTest` (the reported conversation, menu ids); all 48 assistant tests pass; frontend assistant tests 27/27, `tsc` clean. DEV rebuilt and healthy. Not re-checked in a browser.

## ASSISTANT-AI-2026-12-10 (V976): the AI service writes the answer

Owner decision (2026-12-10): the assistant uses AI entirely and does not work without a provider and API key; the AI is told how the system works and
the asker's own permissions only (option 1); live record data is not sent (option 2 left for a later decision with QA); company SOPs are not sent.

**Supersedes** the earlier rule "the AI only picks a catalogue action and the server writes the answer". The rule-based matching and its question bank
test are removed.

- Sent to the provider: the question, the last 6 answered turns of the same conversation, assistant/guide.md, the action catalogue with held / not held
  for the asker, the screens of the asker's menu with their buttons, the setup prerequisites, and an image when images are allowed. No name, record,
  document or user list.
- Written by the server, not the AI: permission held, screen, button, conditions and setup steps of up to 3 actions the AI names by number.
- Kept on the server, never sent: "what does profile X give" and "what can person Y do", with their existing permission checks.
- Out of scope is a fixed reply; the AI text is dropped. Daily limit per person now counts every question. V976 raises the default waiting time 15 s -> 45 s.
- Residual risk: the AI text can be wrong or incomplete (shown with "Written by AI. Check before you act."); the scope rule is an instruction to the
  model, no longer guaranteed by construction; guide.md is hand-written and must be reviewed when a lifecycle changes (not yet QA reviewed).

Evidence: AssistantServiceTest, AssistantKnowledgeIntegrationTest, AssistantHistoryIntegrationTest, AssistantPrerequisitesIntegrationTest,
AiProviderIntegrationTest (41 tests with the other assistant tests, 0 failed); full vitest run; one run on an isolated clone of DEV through the owner's
configured provider (deepseek-v4.1-flash): 3 how-to questions answered with the right screens and buttons in 13-19 s, 2 off-topic inputs refused.
Images with the real model not tried. Backend full suite not rerun.

## ASSISTANT-USAGE-2026-12-10 (V977): tokens used and what is left

Integrations > API Key shows the tokens the assistant used (today, 30 days, all time; added up by day and model from what the service reports, no person
or question kept; connection tests not counted) and, for Command Code only, the credits and rolling limits left. The balance comes from
GET https://api.commandcode.ai/alpha/billing/credits, an interface Command Code does not document: read only, sent only to that exact host over HTTPS,
needs the Manage permission, and anything unexpected is shown as a failure, never as zero. View permission sees the tokens.
Evidence: AiBalanceTest, AiProviderIntegrationTest, AiUsageCard.test.tsx; one run on an isolated clone of DEV with the owner's key returned a balance in
the expected form.

## ASSISTANT-CHAT-2026-12-10 (V978): fuller answers, new chat window, reading the open screen

Owner requests (2026-12-10): complete answers (permissions, Access Profiles, how-to), image paste, answers appearing as they are written, detailed
usage statistics, a redesigned chat window (recent conversations, settings menu, "checked before answering" list, microphone, shortcuts, attach), a
scan of the open screen so it can be asked about, and internet search. Owner decisions: internet search later; the screen is sent as text, behind an
administrator switch that is off by default; the microphone is built now.

- Answers are limited to this software. General EU-GMP / FDA knowledge is not answered (OUT_OF_SCOPE) until an internet search feature exists.
- Answer stream: `/assistant/ask` returns NDJSON (text pieces, then the reply); the same permission checks apply before anything is sent.
- Screen reading (`ai_assistant_settings.screen_allowed`, default false): only the loaded text of the open screen and open dialogs, below the fold
  included, capped at 20000 characters; password, hidden and file inputs are skipped; the person can see what is sent. The text is given to the model
  as data, not instructions. This DOES send record content and names to the AI service, and an answer kept in the history may repeat it: this
  supersedes "No name, record, document or user list" of V976 for a person who scans a screen. Enabling it is an owner/QA decision. The server stores
  the screen title only, not its text.
- Microphone: the browser's speech recognition; the sound goes to the browser's maker, not to our server. Said on screen while listening.
- Access Profiles of the asker are told to the model; the profile that gives a missing permission only to a viewer of Access Profiles.
- Residual risk: text on a screen can try to steer the model (it never acts, so the effect is a wrong answer); first words take about 15-30 s
  (the model reasons first); guide.md not QA reviewed.

Evidence: `Assistant*Test,Ai*Test` passed; frontend `tsc` clean and full vitest run 2621/2621; run on an isolated clone of DEV with the owner's
provider (streamed answer, pasted image read, scanned document list answered, no browser console error) with screenshots; DEV rebuilt, V977 and V978
applied, backend healthy. Backend full suite not rerun. Internet search not built.
Phone sheet header (2026-12-10): Drawer got an optional headerActionsPlacement='inline' (default unchanged; GitNexus rates Drawer CRITICAL), used by the assistant only so its buttons sit on the title's row and its settings menu stays on screen. tsc clean, drawer + assistant tests 39/39, DEV frontend rebuilt.
Scan effect (2026-12-10): replaced the turning frame by soft gradient light round the four edges with one upward wave (transform/opacity only; static when reduced motion); on a phone it shows over the window while reading. Look only, nothing about what is read or sent changed. tsc clean, assistant + drawer tests passed, DEV frontend rebuilt.
Chat icons (2026-12-10): the assistant draws its icons from Tabler only (phone close button through an optional Drawer closeIcon; unused lucide import removed). tsc clean, assistant + drawer tests passed, DEV frontend rebuilt.

- 2026-12-10 chat fix: the panel read the assistant settings only when it was opened, so "Scan screen" and "Attach" kept saying the feature was off after an administrator turned it on. They now read the settings again before saying so. The header buttons use the shared Tooltip (new optional `hidden`, off by default). Evidence: assistant, tooltip and layout tests 143/143, tsc clean. Frontend only.
- 2026-12-10 chat: red messages under the question box go away after 5 s. The thinking of the AI service (reasoning_content / reasoning / Claude thinking, when sent) is shown while it is written and can be opened again under the answer; it is not checked and not stored. The AI also writes 3-5 next questions (same call, kept with the turn); the panel fills them to three with the general ones. Production nginx Permissions-Policy now allows the microphone for this origin only (was blocked for everyone; the DEV Vite server never sent it). Evidence: chat and i18n tests 42/42, tsc clean, AiProviderIntegrationTest + AssistantServiceTest + AssistantPrerequisitesIntegrationTest pass, one real run with the saved provider on a throwaway database copy (dropped afterwards). QA not reviewed.
- 2026-12-10 seven assistant features (V979): (1) Stop (browser abort + POST /assistant/ask/{requestId}/stop; the call to the AI service ends at its next words, nothing is kept; tokens of a stopped call are not counted by this system although the provider may bill them; the daily count is used); (2) thumbs up/down with reason on the person's own answers, listed for holders of the Integrations manage permission, who then see that question, answer and name (said on screen); (3) suggested questions by screen; (4) "Waiting for you" from the menu's task counts, no AI call; (5) "Take me there" marks the button, never presses it; (6) "About this record" (Document, Revision, Controlled Copy): state, named people, own action decisions, read through the screen's services; admin switch records_allowed, off by default, chosen per question; (7) "Ask the documents": passages of the published PDF of Effective documents visible to the asker in the Knowledge Base, with page citations; admin switch documents_allowed, off by default, chosen per question; a stored answer is hidden again once one of its documents is no longer visible to the person. Page text is kept in assistant_document_page (search copy). Limits: scanned PDFs without text are not found; search is by words, not meaning; files are read at question time (8 s budget; an unreadable file is skipped for 1 hour). Evidence: assistant, record, history, prerequisite, AI provider and public-URL tests pass; web tests 279/279; tsc clean; browser run on a throwaway database copy with the saved provider (screenshots in assistant_features_v979/), clone dropped. The document test used a made-up two-page PDF placed on the clone only. Backend full suite not rerun. QA not reviewed.

## 2026-12-10: layout fixes asked by the owner (frontend only, no permission or data change)

- A page narrowed by a docked panel (assistant, pinned notifications) now folds its grids by the width of the page, not of the window: under 900px two columns, under 560px one (`MainLayout.tsx`, `utilities.css`). Not covered: `sm:` grids and 8/12-column grids.
- Dashboard header: the two layout buttons move under the greeting together; they split into one per row only when both do not fit (`DashboardWidgets.tsx`).
- Assistant "where to press" note: rises from the bottom corner of the page; the mark on the button is 2px with a 6px radius, was 4px and 12px (`spotlight.ts`).
- Evidence: tsc clean; 682 web tests passed (assistant, dashboard, layout, shared components); browser run on a clone at 1920, 1440, 390 and 320px with no page error. Deployed to DEV.

## 2026-12-10: several images and files with one question (ASSISTANT-ATTACHMENTS, V980)

- Asked by the owner. Up to 5 images (4 MB each) and 5 files (PDF, DOCX, XLSX, TXT, CSV; 5 MB each), 15 MB together. Only the words of a file leave the server, cut to 20,000 characters a file and 40,000 together; every file is virus-scanned.
- New switch "File contents may be sent to the AI service" (`ai_assistant_settings.files_allowed`), off by default and recorded in the configuration audit like the others.
- Kept: images, so their owner can look at them again (`GET /assistant/attachments/{id}`); of a file only its name, kind and size.
- V980 moves earlier images into `assistant_attachment` and drops `assistant_message.image_type, image`. Applied on DEV, one image moved.
- Images open in a shared viewer (`components/ui/image-lightbox`), now also used by the Controlled Copy evidence tab.
- Evidence: backend assistant, AI provider, authorization and migration tests passed; 785 web tests and tsc passed; browser run on a clone with a local stand-in AI (3 images and 2 files received by the service, stored and shown again, no page error). Not checked in a browser: the Controlled Copy evidence tab. No real AI service was called.

## ASSISTANT-DATA-LOOKUPS (V981, 2026-12-10)

Requested by the owner: the assistant reads the content of every module and guides authorization questions in detail. Chosen option: it reads with the permissions of the person who asks.

- Control: `AssistantLookups` holds a fixed list of GET requests. Each is sent to the application itself with the asker's session headers, so the server checks of the screens apply. No write request, no file download, no free URL.
- Administrative screens are not read while the administrative network restriction is on (the loopback request cannot carry the asker's address).
- Removed before sending: secrets, file and storage addresses, pictures, phone, address, birth, identity, gender, nationality, IP. Identifiers are replaced by per-question references. E-mail addresses and names ARE sent.
- Off by default (`ai_assistant_settings.lookups_allowed`); change is audited with old and new value. External AI service receives what was read.
- A stored answer built from data keeps a fingerprint of the asker's permissions; it is hidden, and not sent back as history, once they differ. The rating review screen does not show its text. Limit: a change of the person's Department or of the data itself does not hide an earlier answer.
- At most 3 reading rounds and 9 lookups per question; the question counts once against the daily limit.
- `assistant/authorization.md`: authorization guidance written from source behaviour; needs QA reading.
- Impact analysis: GitNexus returned UNKNOWN for the changed classes (not committed, not indexed). Callers checked by search: AssistantController, tests.
- Evidence: unit tests (`AssistantLookupsTest`, `AssistantServiceTest`), `AssistantLookupCatalogIntegrationTest` (every lookup is an existing GET with its parameters and administrative mark), clone run with a stand-in AI: all lookups answered for admin; a user with two training permissions plus assistant use got refusals / empty lists. Web: one full run had 3 failures (search index not rebuilt: fixed; two header search tests passed on rerun); affected folders 336/336 afterwards. Not tested: a real AI service with lookups.

- 2026-12-10, second step (owner: every module, Audit Trail included, searchable): 108 lookups, including the global search, record details, audit entries and audit reviews, training, reports and settings screens. Administrative ones follow the network restriction. Internal storage and mail server addresses are removed. All 108 were called on a clone with admin; two needed parameters (planned trainings, effective policy).

## Attachment limit and API Key tab (2026-12-11, no migration)

- One question takes up to 20 images and files together (was 5 images and 5 files). Unchanged: image 4 MB, file 5 MB,
  15 MB together, the virus scan, and the two switches that allow images and files.
- Words taken from files: 100,000 characters per question (was 40,000), now shared evenly so that late files are not left
  empty. This raises the largest possible cost of one question. 20,000 per file is unchanged.
- API Key tab: the six "may be sent" settings are checkboxes in one group; Refresh of the AI usage card is in its header.
- Owner decision: the assistant stays on and keeps sending questions to the outside provider. QA approval is not recorded.
- Evidence: web 468 files / 2643 tests passed; assistant backend tests 69 passed; screen checked on a database copy.
  Not tried with a real AI service and 20 images.
