# Change record — only the Administrator assigns permissions; super administrator removed (V983)

Date 2026-12-11. Environment: DEV. Not an approval: QA review is open.

## Decision (system owner, in session, 2026-12-11)
1. Only the Administrator assigns permissions; only the Administrator signs in during maintenance.
2. Administrator is held by `admin` and `admin.thehoang` (both "Nguyen The Hoang"). Other administrator profiles are removed.
3. No hard lock: the rights are removed from the others, the Administrator may grant them again on screen.
4. The super administrator concept is removed.

## Change
- V983: creates the Administrator profile where missing; it takes over the permissions of AP_SYS_ADMIN and AP_USER_ADMIN; removes the profiles
  ADMIN_NO_BYPASS, AP_SYS_ADMIN, AP_UAT_DOCUMENT_SECURITY_ADMIN, AP_USER_ADMIN, DCV_SECURITY, DCV_SEC_NO_USER_VIEW, DCV_SEC_UPDATE_ONLY
  (report scopes move to Administrator); removes seven rights from every permission set Administrator does not use:
  security.permission_sets.update, security.access_profiles.update/assign, security.workflow_authorization.manage, security.sod.manage,
  security.object_rules.manage, security.maintenance.bypass; assigns Administrator to the two accounts.
- Creating a user with Access Profiles now needs security.access_profiles.assign (before: settings.user.create was enough, so a DCO could create an
  Administrator). Add User hides the profile picker without that right.
- Super administrator flag removed from permission evaluation, capabilities, access review and screens. The column
  access_review_items.is_super_admin and the report column stay, for the campaigns already recorded (one row on DEV).
- Appendix B baseline rewritten on purpose (adds ADMINISTRATOR, drops AP_SYS_ADMIN, AP_USER_ADMIN). This departs from the approved 19-profile matrix.

## Evidence
- Backend 3661 tests, 0 failures, 92 skipped. Web 2644 tests passed. New: createUser denied without the assign right (seen failing first).
- V983 run on a clone of DEV: the seven rights are held by ADMINISTRATOR only; holders `admin`, `admin.thehoang`.
- GitNexus impact: CRITICAL for the permission evaluation symbols (shared path); only the always-false flag was removed.
- `dev_before_V983.sql` = the permission tables of DEV before the migration. Screenshot `adm_adduser_dco.png` (DCO on the clone).

## Open
- Accounts with no profile now: sys.admin2 (suspended), dcv.secadmin, dcv.sec.nouser, dcv.sec.upd.
- A fresh installation creates the account `admin` after the migrations, so it holds no profile until assigned (was already so before V983).
- On DEV Administrator also gained the training configuration permissions of AP_SYS_ADMIN, including training.scope.view_all.
- Access Profile matrix workbook (APD) still lists the two removed profiles.
