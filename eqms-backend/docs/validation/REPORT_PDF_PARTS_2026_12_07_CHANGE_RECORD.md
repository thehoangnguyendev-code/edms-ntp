# Change record: large PDF reports in parts (2026-12-07)

**Decision:** DEC-REPORT-2026-12-07-02, Q2-B. **Status:** built and run on DEV; not committed; not QA approved.

## Change
- Before: a PDF run above the row limit of one PDF (10,000) was refused.
- After: the run writes several PDF files of at most that many rows in one ZIP file. One run still has one artifact, one checksum and one retention.
- Each part states "Part i of n: rows a to b of total"; row numbers continue across parts; charts are in part 1 only. The ZIP stays under the artifact size limit or the run fails.
- The preview screen says to download the ZIP.
- Source: `ReportPdfParts`, `ReportPlatformService`, `ReportPresentationRenderer.withRowNumbers`, `ReportArtifactPreview.tsx`.

## Impact (GitNexus)
`ReportPresentationRenderer.withRowNumbers`: HIGH (16). An overload was added; the original behaves as before.

## Evidence
- `ReportPdfPartsTest` (4): every row in exactly one part, in order; numbering continues; part names; size limit refused.
- Isolated stack, 11,280-row Sign-in Sessions: 2 parts (677 and 89 pages), 10/10 checks; screens 3/3.
- Full backend suite after the change: 3472 tests, 0 failures, 0 errors, 64 skipped.
- `validation/evidence/report_english_only_2026_12_07/` (`q2_parts.py`, `q2_ui.py`, screens 13 to 16).

## Not tested
E-mail delivery of a ZIP report.

## Rollback
Revert the source. ZIP files already made stay readable.
