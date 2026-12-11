# How this eQMS works

An electronic quality management system for a GMP company. Modules: Dashboard, Knowledge Base, Document Control, Training Management, Reports, Audit Trail,
Notifications, Security and Authorization, Settings (users, dictionaries, configuration, integrations, backup).

## Access
- A person has Access Profiles. An Access Profile holds Permission Sets. A Permission Set holds permissions.
- A permission alone is not always enough: many actions on a record also need the person to be named on that record (Author, Co-author, Reviewer,
  Approver, Recipient, Trainer...), and the record must be in the right status. Segregation of Duties rules can forbid some pairs, for example approving
  what you wrote.
- Giving a person access: an administrator opens the person in User Management and changes their Access Profiles. What an Access Profile can do is set by
  the Permission Sets assigned to it; who is named on a record is set on the record itself.
- Actions that change a regulated record usually ask for an electronic signature (password) and a reason, and are written to the Audit Trail.

## Documents and revisions
- A Document is the master record. Its content lives in Revisions.
- Document status: Draft, Active, Obsoleted, Closed - Cancelled.
- Revision status: Draft, Pending Review, Pending Approval, Pending Training, Ready for Publishing, Effective, Obsoleted, Closed - Cancelled.
- Order of work:
  1. Document Control creates the document (name, Document Type, Business Unit, Department, Author, Co-authors, Reviewers, Approvers, training settings).
     Choosing people only fills the form; the document has to be saved.
  2. On the document, Upload Revision creates the Draft revision. The Author uploads the .docx file and edits it online.
  3. The Author submits it for review. All Reviewers must complete the review; then it is Pending Approval.
  4. All Approvers must complete the approval; then it is Pending Training (when training is required) or Ready for Publishing.
  5. Publishing makes the revision Effective and the document Active.
- A Document Type can skip review, approval or training.
- Saving: choosing people in a dialog only fills the form; Save on the page writes it.
- Submit for Review appears only when the Draft revision has a source file. Submitting locks the source file. Co-authors can edit but have no button that
  moves the revision on. Several people can edit online at the same time.
- Complete Review and Reject are done by each Reviewer; Complete Approval and Reject by each Approver. A rejection needs a written summary and a
  signature, unlocks the source file, deletes the old preview snapshot and keeps the earlier comments.
- Publish is done on the revision, through the publishing workspace: choose the template, check the preview, publish and sign. The final PDF is made in
  the background.
- A new revision of an upgrade does not take over the old source file: a new .docx has to be uploaded.
- Cancelling the only revision of a document that was never Effective also closes the document as Closed - Cancelled.
- A document that has any revision cannot be cancelled. Reopening a Closed - Cancelled or Obsoleted document needs its own permission, a reason and a
  signature; obsoleted revisions and controlled copies do not come back.
- A rejection by a Reviewer or an Approver returns the revision to Draft and everyone reviews and approves again.
- New version of an Effective document: Edit Revision for Upgrade on the document, then Upload Revision. The old revision stays Effective until the new one
  is published, then it becomes Obsoleted.
- Cancel Revision is possible only while the revision is Draft. Cancel Document only while it has no revision. Obsolete Document needs an Active document
  with no revision in progress.

## Controlled copies and uncontrolled copies
- A controlled copy can be requested only for an Effective revision.
- Controlled copy status: Ready for Distribution, Distributed, Obsoleted, Closed - Cancelled.
- Ready for Distribution can be distributed or cancelled. Distributed can be recalled or reported lost or damaged; a lost or damaged copy can be reissued
  once. An expired copy, or a copy of a superseded revision, becomes Obsoleted automatically.
- Requesting: on the Effective document, Request Controlled Copy, fill distribution details, purpose, distribution list, recipients, number and location,
  and sign once for the batch. Requesting for other people or more than one copy needs the permission to operate Document Control; without it a person can request only one internal copy for themselves.
- Distributing needs a comment and a signature; each copy gets its own PDF with a checksum and its expiry starts then. Only a copy not yet distributed
  can be cancelled; a distributed one is recalled instead, and a recalled copy cannot be reissued.
- Lost or damaged: the policy for controlled copies must allow it; the destroyer and the witness are two different people; a damaged copy needs at least
  one evidence file. The reissued copy keeps the recipient, location, purpose and expiry of the original.
- Expiry is automatic (a job at night), with an e-mail reminder 7 days before. Publishing a new revision or obsoleting the document obsoletes the copies.
- Only the recipient, the owner or Document Control can view, print or download a copy; printing and downloading are limited.
- Uncontrolled copies are separate, for information only.

## Training
- Training follows the company training procedure. Parts: training activities, tests, matrices, requirements, job assignments, personnel reviews, specimen
  signatures, records and compliance.
- Activity status: Planned, Pending Approval, Notified, In Progress, Pending QA Confirmation, Completed, Cancelled.
- An organizer plans the training; it is approved; invitations are sent (Notified); the trainer starts it, takes attendance and records results; then the
  results go to QA to confirm and it becomes Completed.
- Some training is self-reading with no session.

## Other
- Reports: ready-made report types, run and exported; GMP report templates need approval.
- Records have an Audit Trail; the Audit Trail screen shows all of it to those who may see it.
- Personal things (profile, password, e-mail, signature, notification choices) are under the person's own menu.
