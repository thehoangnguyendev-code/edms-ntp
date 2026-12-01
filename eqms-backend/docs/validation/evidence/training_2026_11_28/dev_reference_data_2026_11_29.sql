-- DEV only (2026-11-29), owner request: Business Units, Departments, Document Types and Sub Types as the owner listed them.
-- Rows that thousands of records still point at (documents, revisions, training, users) are DEACTIVATED, not deleted; see the report to the owner. Backup taken first: .dev-backups/before_bu_types_2026_11_29.dump
begin;

-- ---------------------------------------------------------------- Business Units: Quality Unit, Production Unit
update business_units set name = 'Production Unit', code = 'PROD', is_active = true, updated_at = now() where id = 'c88c2b14-26be-42bb-a548-c221f3a3f613';   -- was Operation Unit
update business_units set is_active = true, updated_at = now() where id = '6bef6278-c513-45e6-ae92-236cdf303ac5';                                              -- Quality Unit
update business_units set is_active = false, updated_at = now() where id not in ('c88c2b14-26be-42bb-a548-c221f3a3f613', '6bef6278-c513-45e6-ae92-236cdf303ac5');
update app_users set business_unit = 'Production Unit' where business_unit = 'Operation Unit';

-- ---------------------------------------------------------------- Departments
update departments set code = 'HRA', business_unit_id = 'c88c2b14-26be-42bb-a548-c221f3a3f613', is_active = true, updated_at = now() where name = 'Human Resources & Administrator';
update departments set code = 'ME',  business_unit_id = 'c88c2b14-26be-42bb-a548-c221f3a3f613', is_active = true, updated_at = now() where name = 'Mechanical and Electrical';
update departments set code = 'LG',  business_unit_id = 'c88c2b14-26be-42bb-a548-c221f3a3f613', is_active = true, updated_at = now() where name = 'Logistics';
update departments set code = 'INJ', business_unit_id = 'c88c2b14-26be-42bb-a548-c221f3a3f613', is_active = true, updated_at = now() where name = 'Injection WS';
update departments set code = 'TSD', business_unit_id = 'c88c2b14-26be-42bb-a548-c221f3a3f613', is_active = true, updated_at = now() where name = 'Technology Service';
update departments set business_unit_id = '6bef6278-c513-45e6-ae92-236cdf303ac5', is_active = true, updated_at = now() where name in ('Quality Assurance', 'Quality Control', 'Regulatory Affairs');
update departments set is_active = false, updated_at = now() where name not in ('Human Resources & Administrator', 'Mechanical and Electrical', 'Logistics', 'Injection WS', 'Technology Service', 'Quality Assurance', 'Quality Control', 'Regulatory Affairs');

-- ---------------------------------------------------------------- Document Types
-- renamed in place (their documents keep pointing at them): FORM -> FRM, QM -> QMA, QRM -> CCR, SPEC -> SPC
update document_types set short_code = 'FRM', name = 'Forms',                                 is_active = true, updated_at = now() where short_code = 'FORM' and not exists (select 1 from document_types x where x.short_code = 'FRM');
update document_types set short_code = 'QMA', name = 'Quality Manual',                        is_active = true, updated_at = now() where short_code = 'QM' and not exists (select 1 from document_types x where x.short_code = 'QMA');
update document_types set short_code = 'CCR', name = 'Cross contamination Risk Management Program', is_active = true, updated_at = now() where short_code = 'QRM' and not exists (select 1 from document_types x where x.short_code = 'CCR');
update document_types set short_code = 'SPC', name = 'Specifications',                        is_active = true, updated_at = now() where short_code = 'SPEC' and not exists (select 1 from document_types x where x.short_code = 'SPC');
update document_types set name = 'Addendum or Annex or Appendix',                              is_active = true, updated_at = now() where short_code = 'APD';
update document_types set name = 'Instruction as Working Instruction, Drafting Instruction',  is_active = true, updated_at = now() where short_code = 'INS';
update document_types set name = 'User requirement specification',                            is_active = true, updated_at = now() where short_code = 'URS';
update document_types set is_active = true, updated_at = now() where short_code in ('CCS', 'SMF', 'SOP', 'GUI', 'REC');
-- new
insert into document_types(id, short_code, name, current_sequence, description, is_active, name_format_id, created_at, updated_at)
select gen_random_uuid(), v.code, v.name, 0, null, true, '00000000-0000-0000-0000-000000000101', now(), now()
  from (values ('VMP', 'Validation Master Plan'), ('COP', 'Operating and cleaning procedures'), ('MAP', 'Maintenance procedures'), ('WOR', 'Worksheet'),
               ('QTA', 'Technical agreement'), ('PRO', 'Protocol'), ('REP', 'Report'), ('TRN', 'Training')) as v(code, name)
 where not exists (select 1 from document_types t where t.short_code = v.code);
-- every other type is hidden
update document_types set is_active = false, updated_at = now()
 where short_code not in ('QMA', 'VMP', 'CCS', 'CCR', 'SMF', 'SOP', 'INS', 'FRM', 'COP', 'MAP', 'WOR', 'APD', 'SPC', 'URS', 'GUI', 'QTA', 'PRO', 'REP', 'REC', 'TRN');

-- ---------------------------------------------------------------- Sub Types: every old one hidden, then the new ones (NA = none)
update document_sub_types set is_active = false, updated_at = now();
insert into document_sub_types(id, document_type_id, name, is_active)
select gen_random_uuid(), t.id, s.name, true
  from (values
    ('WOR', 'Batch record'), ('WOR', 'Analytical worksheet'), ('WOR', 'Batch Preparation and Microbiological Environmental Monitoring Records'), ('WOR', 'Reagent and Chemical Preparation Records'),
    ('PRO', 'Design Qualification protocol'), ('PRO', 'Installation qualification protocol'), ('PRO', 'Operational qualification protocol'), ('PRO', 'Performance qualification protocol'),
    ('PRO', 'Process Validation Protocol'), ('PRO', 'Cleaning Validation Protocol'), ('PRO', 'Analytical method Validation Protocol'), ('PRO', 'Stability study protocol'), ('PRO', 'Protocol for other types of validation'),
    ('REP', 'Design Qualification report'), ('REP', 'Installation qualification report'), ('REP', 'Operational qualification report'), ('REP', 'Performance qualification report'), ('REP', 'Overall qualification report'),
    ('REP', 'Process Validation report'), ('REP', 'Cleaning Validation report'), ('REP', 'Analytical method report'), ('REP', 'Stability study report'), ('REP', 'Other type or report'),
    ('TRN', 'Training matrix')) as s(code, name)
  join document_types t on t.short_code = s.code
on conflict (document_type_id, name) do update set is_active = true, updated_at = now();

commit;
