# Security and Authorization: how access is decided

All of these screens are under the menu group Security & Authorization (User Management also lists the people).

## The chain
- A person (User Management) is assigned one or more Access Profiles. Everything adds up: with several profiles the person holds all of their permissions.
- An Access Profile gives permissions in two ways: ticked on its own [[Permissions]] tab, and through Shared Permission Sets
  ([[Shared Permission Sets (Advanced)]] tab). A permission that comes from a set shows locked on the Permissions tab; change it in the set, which
  changes every Access Profile that uses the set.
- [[Workflow Eligibility (Advanced)]] on the Access Profile lists the workflow roles its people have; a workflow policy may ask for one.
- Permissions are only part of the answer. Check, in this order, when somebody cannot do something:
  1. Account: Active (not Suspended, Terminated, Pending), not locked, and inside its time window if it is a Time-Limited User.
  2. Screen: the permission to enter the module and the screen (without it the menu does not show).
  3. Action: the permission of the action itself.
  4. Record visibility: whether the record is one the person may see at all.
  5. Workflow policy: the record is in a status that allows the action, and the person is the actor the policy asks for (Author, Co-author,
     Reviewer, Approver, Recipient, Trainer, a workflow role...).
  6. Segregation of Duties: the person is not forbidden because of what they already did on this record, or by a permission pair.
  7. For some administrative screens, the network the person connects from (administrative network restriction), when it is switched on.
- A refusal tells which layer: missing permission; outside the person's scope or department; not the actor the record needs; segregation of
  duties; no policy for this action in this status (or the policy is switched off); account not active.

## Record visibility (chosen on the Access Profile, tab Permissions, under the module)
- Document Control: [[Named in flow]] (default: only documents whose flow names the person - Author, Owner, Co-author, Reviewer, Approver - and for
  revisions and copies exactly that revision) or [[View everything]] (the three view-all permissions together; one or two of them show as
  [[Incomplete]]). There is no department level for Document Control.
- Training Management: the person's own Department (default) or [[All departments]] (read only; doing a step still needs a name in the flow or the
  own Department).
- Reports: only the runs the person started, or all runs of every user.
- Several profiles: the highest level wins.
- Whoever may see a record may preview its file. Download and print follow the policy of the record. The content of a controlled copy (the issued PDF,
  evidence files) is only for its recipient and people who see everything.
- A person removed from the flow of a new revision does not see the new revision (unless the Document Properties setting that retains visibility for
  removed participants is on) and still sees the older revision they were part of.

## Workflow Authorization
- One policy says: for this kind of record, this action, from this status: which permission, which actors, which relations on the record are required,
  and who must be a different person. A Document Type may have its own override.
- To see why: open the policy list, filter by action and status, open View Details. To test a person and a record: Engine Diagnostics (Advanced),
  Simulator; it explains which layer refuses.
- Changing a policy takes effect at the next action. A wider policy lets every qualifying person act at once; a deactivated policy stops everyone,
  administrators too. [[Reset Default]] returns a system policy to its shipped form. Saving asks for an electronic signature and is audited.

## Segregation of Duties (Advanced)
- [[Permission Conflict Rules]]: two permissions one person must not both hold. BLOCK stops saving an assignment that would give both; WARN only
  reports it. SoD Violation Review scans who holds conflicting pairs.
- [[Same Record Rules]]: on one record, the same person may not do two jobs (for example write and approve). They apply to everyone, administrators
  too, and they are checked when the action is done, even if the person holds both permissions.

## Giving someone access (the usual way)
1. Find the permission the action needs, and which Access Profiles give it (Access Explorer shows who holds a permission and through what).
2. Prefer assigning an existing Access Profile that fits the job over adding permissions to a profile used by many people.
3. Assign it: User Management > open the person > [[Edit Access Profile]]; or Access Profiles > open the profile > [[Assigned Users]]. Save, give the
   reason, sign.
4. If the action also needs the person on the record, add them on the record itself (for example as Reviewer of the document).
5. If the record is in the wrong status, no permission helps: the earlier step must be done first.
6. Verify: Engine Diagnostics > Simulator, or the person signs in again and opens the record.
- Changing what a profile grants: Access Profiles > open it > Permissions tab (or its Shared Permission Sets), or [[New Access Profile]] for a new
  job. This changes access for every person who holds the profile, so check [[Assigned Users]] first.
- Nobody can give themselves critical (security) permissions through their own Access Profile; another administrator has to do it.
- Temporary access: Time-Limited User limits when an account is active (a start and an end); outside the window the account is suspended. It is not a
  temporary permission.

## Periodic checks and leaving
- Access Review: a campaign takes a snapshot of every user's access; each line is Confirmed, Modify Requested or Revoke Requested; the campaign is
  completed with an electronic signature. A request to change or revoke still has to be carried out on the person or profile.
- Leaving or blocking: Suspend (temporary), Terminate (employment ended), Reinstate, Reset Password, Unlock Account, Force Logout (ends the session
  now).
- Every change of access is in the Audit Trail with old and new values.
