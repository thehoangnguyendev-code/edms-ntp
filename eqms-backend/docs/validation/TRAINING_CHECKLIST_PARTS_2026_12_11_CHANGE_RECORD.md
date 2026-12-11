# Training checklist (APD.0009 case 2): parts, instructions and scoring

Date: 2026-12-11. Environment: DEV.

## Requested
The owner gave a filled paper form (COP.0002, TRN/QC/26-0006) with instructions, three parts by role (A Operator, B Admin/IT, C Maintenance), ten lines each, "each right answer is one point", qualified at 7 of 10, the trainee does one part. The owner chose: the trainee ticks the part on paper and the trainer picks that part when typing the score.

## Superseded decision
The decision of 2026-10-24 ("a checklist is passed only when every line is correct", TRAINING_PAPER_BATCH_2026_10_18_CHANGE_RECORD) is replaced: a checklist is now passed with the pass mark of Training Properties, as a test is. Results already recorded keep their stored pass mark and result. **QA approval of this replacement is not recorded: PENDING_DECISION.**

## Changed
- V984: `section_title` on assessment lines, `instructions` on assessments, `part` on results and on transcription lines.
- A split checklist: every line is in a part, the lines of a part are together, titles are different. Lines number from 1 in each part. An effective assessment stays immutable.
- Form APD.0009: instructions above the table, one title row per part, column headings repeated on each page; the number of questions is written only when all parts have the same number of lines.
- Result and transcription: with parts, the part is required, the score is a whole number out of the lines of that part (`TRAINING_ASSESSMENT_PART_REQUIRED`, `TRAINING_SCORE_INVALID`). The part is stored with the attempt and written in the Audit Trail.
- Screens: editor (parts, instructions), results table (part and correct lines), typing from paper (part).
- Permissions, signatures and workflow: not changed.

## Impact analysis
GitNexus upstream: `recordAssessment` and `TrainingAssessmentForm` CRITICAL (direct callers of `recordAssessment`: the controller and the verification of a transcription). Existing request shapes still work (new fields are optional).

## Evidence
- Backend unit tests of the assessment classes: 46 pass (new: title rows, numbering, instructions, count of questions, part rules).
- Frontend: tsc clean; Training and i18n tests pass (new: scoring by part, editor with parts). `TrainingExamBlock` failed once in the combined run and passed alone.
- A three-part sample form was converted to PDF with the OnlyOffice converter and looked at.
- V984 applied on DEV.

## Not verified
- No run on the DEV system through the screens (no sign-in in this session): creating a split checklist, approving it, choosing it in an activity, recording and verifying results.
- No integration test of the server refusing a missing part or a wrong maximum.
- A person who does two parts (several roles) has one result per attempt, on one part.
