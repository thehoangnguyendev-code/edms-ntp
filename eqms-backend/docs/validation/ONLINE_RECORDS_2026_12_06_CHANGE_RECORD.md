# Change record: online records (DEC-DOC-2026-12-06-01)

Environment: DEV only. Not committed. Not approved for GMP use.

## Invariants held by the server
- The Effective document and its file are never written.
- Only a named maintainer opens a working version; only that person edits and submits it; one working version per record (database index).
- Submission: reason, basis, electronic signature, and a file that differs from the one it started from.
- Decision: the named approver only, never the editor, with a signature; the file's checksum is verified at approval.
- Every stored file is a new object in the `forms` domain of object storage.

## Evidence
- Unit: `OnlineRecordServiceRulesTest` (6 refusals).
- Live on DEV: `evidence/online_record_2026_12_06/` — `step2_setup.py` 4/4, `step4_create_update.py` 11/11, `step5_reject_approve.py` 13/13, `step6_second_update.py` 5/5, screens 01–26. Test document APD.2375, record APD.2375-R01.
- Data fix on DEV test data: see `NOTES.txt` in the evidence folder.

## Defects found by the run and fixed
1. Storage refused the key (outside the registered domains): moved to `forms/online-records/`.
2. "Show the Changes" never loaded: the document server waited for a file whose making needed the same server. The comparison is now made before the viewer opens.
3. "Show the Changes" opened without marks, so the approver saw no difference: the comparison viewer now shows markup.
4. The comparison held a database connection while waiting.
5. The selected version button looked disabled.

## Not verified
Excel files; "one record for each object" and "a new record each time" in the browser; two people editing attempts at the same moment; a new revision of the template ("Update from the New Template"); narrow screens; e-mail content of the three notices.

## Rollback
Remove the menu permission, or revert the code; the V927 tables hold records and are not dropped.

## Second change the same day (DEC-DOC-2026-12-06-02): change review and editor tab
- V928, `OnlineRecordChanges`, `GET /online-records/versions/{id}/changes`, `changeReasons` on submit; editor page `/documents/online-records/{id}/edit`.
- Tests: `OnlineRecordChangesTest` (6) and `OnlineRecordServiceRulesTest` pass; frontend 2524/2525 (the known time-of-day dashboard test).
- Live on DEV: `step7_tab_and_changes.py` 10/10, `step8_audit_and_setup.py` 3/3, screens 27–35. For step 7 "Additions only" was switched on for the test document by SQL (the setup of an Effective document is locked) and switched off again.
- Not verified: Excel in the live system (unit test only); saving "Additions only" from the screen; a refused change on a document set up through the screen.
- Impact analysis: the GitNexus index does not hold the new online-record files; callers were checked by search. `AppRoutes` (one route added): LOW.

## Third change the same day: "How the document is used" is a tab, saved by the screen's Save
- `useOnlineRecordSetup` holds the choice in the New/Edit Document and Document Details screens; no Save of its own. It can be chosen before the document exists and is saved right after creation.
- Found by the run and fixed: on Document Details the new tab did not open (the tab id was missing from the list of tabs accepted from the address).
- Tests: frontend 2525/2525; `step9_usage_tab.py` 7/7, `step10_create.py` 4/4 (created test document SOP.10616 on DEV), screens 36–41.
- Observed rule (unchanged): the setup is per document, not per revision. A change made while an upgrade draft exists applies at once to existing records, before that revision is approved. Open for the owner.

## Fourth change (DEC-DOC-2026-12-06-03 and follow-ups)
- V929, V930, `OnlineRecordSetups`, version comparison (`view-config?baseVersionId`, `difference`), list filters and actions, shared radio cards (`VisibilityBox` moved to `components/ui/radio`).
- Defects found and fixed: the menu was never listed by `NavigationService` (hidden from everyone); UUIDs in the addresses of new tables.
- Tests: frontend 2525/2525; online record, navigation and public URL tests pass; `step12` (its three red lines: two because APD.2376 had not reached Effective, one a wrong column name in the script), `step13` PASS 2/2 (setup in force at Effective, audited), `step14`, screens 42–48. Test document APD.2376 created on DEV.
- Not verified live: cancelling a draft with a waiting setup (unit test only); a legacy import; comparison for Excel.

## Fifth change (DEC-DOC-2026-12-06-06): signature chain with boxes in the Word file
- **What:** V932 (`chain_status`, version `kind`, `online_record_chain_steps`, `online_record_version_signatures`, three signature meanings). `OnlineRecordSignatureBoxes` finds `{{SIGN:n}}`, writes the signature (text of `ElectronicSignatureService.renderSignatureBlock`, the E-Sign Configuration frame) into the box, and turns the signatures of a version back into boxes from the text kept with it (V934 `block`); V933 removes the per-box meaning. `OnlineRecordService`: `startChainSetup`, `boxes`, `saveChain`, `activateChain`, `sign`, `replaceSigner`, `exportPdf`; `submit`, `reject`, `approve`, `openForUpdate`, `discard`, the list flags and the readers follow the chain. Screens: tab *Signatures* (set up, activate, status, replace signer), *Insert Signature Box* in the editor of the setup file, *Sign*, *Export PDF* (only when all have signed). `deploy/onlyoffice/eqms-insert-bridge.js` (the connector of the Document Server is not in this edition; the bridge types one `{{SIGN:n}}` at the cursor when the EQMS page asks; the Document Server image was rebuilt).
- **Source impact (GitNexus index does not hold these files; callers by search):** `OnlineRecordService` is called by `OnlineRecordController` and its tests only; `OnlineRecordChanges.clean` only inside the comparison; `AuditTrailService.severityFor` is a switch (new labels only). No other module calls the changed methods. Risk: low for the rest of the system, high inside the online record (state machine of a regulated record): covered by the checks below.
- **Tests:** unit `OnlineRecordSignatureBoxesTest` 6 (box cut into runs, stamp, revert, comparison ignores stamps, text typed beside the boxes is a change), `OnlineRecordServiceRulesTest` 17 (turn order, editor cannot sign a later box, permission to approve, approve refused with a chain, discard of the setup, who may set up and who may export), `PublicUrlRegistrationMigrationTest` (V932 registers its two tables explicitly; the first draft of V932 used a generic loop, the test refused it; the DEV schema history row of V932 was removed and the two triggers dropped so that the final V932 ran again on DEV). Frontend: tsc, eslint, vitest 284/284 on the touched areas.
- **Run on DEV with the real file `docs/APD.0021.02 Computerised system list.docx`** (document APD.2379, record APD.2379-R01 (a first run on APD.2377/2378 with an earlier stamp format is kept in `chain_old/`); scripts `step22…step28`, screens `chain/screens/01…39`, PDF `chain/APD.2379-R01-v3.pdf`): document created, one-record setup saved, approved, Effective; the DCO created the record, opened the setup file, inserted four boxes with the button, the system read four boxes and nothing else changed; chose who signs (updater, DCO, QA, QM), saved, activated with a signature; the updater added a system, submitted and signed box 1; signing out of turn refused for three people; the second signer saw the whole file and signed; the third sent it back (stamps became boxes, signatures of the round removed, reason kept); the updater submitted again; four signatures; the last approved the update; the PDF shows the four stamps in their boxes; a second update started with the stamps as boxes (no difference, no stamp counted as a change; history lists only the added row); a deleted box refused at submission with its own reason, then the work discarded; the DCO replaced the QA Manager before that person signed (the replaced person refused, the new one signed, the earlier approved version keeps the original name); permissions and negative calls (14 checks).
- **Not verified / open:** Excel records (a chain is refused: Word only); restart of a chain after a new template revision (refused); a person holding two boxes (refused); notice wording for the new waiting-for-signature message is English only; every box reads "Electronically online record update signed" (box 1: "...submitted") because the meaning is the one of the e-signature made, set in the E-Sign Configuration; APD.2377 and APD.2378 (earlier test records) hold signatures without the stored text and cannot be reverted; PDF conversion uses the Document Server and was run once; no view-only account exists on DEV, so the "view only sees no button" rule for the chain is covered by unit tests and by `capabilities`, not by a live account; a record whose signer account is later suspended is not handled except by *Replace Signer*.
- **Rollback:** V932 is additive; a record with `chain_status = 'NONE'` behaves as before. Setting `chain_status` back to `NONE` and deleting its steps removes the chain (the approved file keeps the stamps as text).

- **Follow-up (V935):** the meanings of the online record signatures are short (Submitted, Signed, Approved, Rejected, ...) in the E-Sign Configuration table, so a signature in a document reads "Electronically submitted" / "Electronically signed"; the Box column of the Signatures tab reads "Box n" (the text `{{SIGN:n}}` is only inside the file being set up). Run `step29_short_meanings.py` 7/7: PDF of APD.2379-R01 checked.


## Sixth change (DEC-DOC-2026-12-06-07): records are made one by one from an Effective document

- **What:** "Create Record" on the Effective document (permission manage + Document Type flag "Allow online records"); people who update, "additions only" and the signature chain belong to the record; the tab "How the document is used", the document-level settings and their calls in the revision lifecycle are removed; a record whose revision is no longer the Effective one is stopped; replacing the person who updates is done on the record (reason + e-signature).
- **Evidence (DEV, record APD.2381/APD.2383 runs):** screens h01-h08 and f01-f07, g01-g04 in chain/screens; scripts step30a/b, step31, step32a/b/c. Checks passed: creation by the DCO with and without warning, name required from the second record, additions only per record, refusal of a person without the permission, stop by a real new revision, refusal by the server of opening a stopped record, new record from the new revision.
- **Unit tests:** OnlineRecordServiceRulesTest (20), DocumentTypeAdminServiceTest, RecordsNavigationTest, PublicUrlRegistrationMigrationTest passed.
- **Not verified:** the Document Type screen checkbox on the screen (typecheck only); old records APD.2375/2377/2378 after V937 (they keep their document's approver; whether they are stopped depends on their revision); notices to a newly named updater.
- **Rollback:** the V937 columns and table can stay unused; revert the code and redeploy.
