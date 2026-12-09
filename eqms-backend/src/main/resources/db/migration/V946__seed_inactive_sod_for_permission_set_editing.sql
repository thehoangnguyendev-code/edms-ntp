-- Owner decision D8 (2026-12-09): whoever edits Permission Sets or assigns Access Profiles must not also approve GMP records.
-- Seeded INACTIVE and as WARN: QA confirms the list of approval permissions (Decision Log) and then switches the rows on from the SoD screen.
-- A system row can only have its Active flag changed, which is all QA needs.

INSERT INTO sod_constraints (name, description, permission_code_a, permission_code_b, severity, regulation_ref, active, system)
SELECT v.name, v.description, v.a, v.b, v.severity, v.ref, false, true
FROM (VALUES
    ('Edit Permission Sets vs Approve Document Revision',
     'The person who edits Permission Sets must not also approve GMP records (approve document revision): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.permission_sets.update', 'documents.revision.approve', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Edit Permission Sets vs Approve Training Matrix',
     'The person who edits Permission Sets must not also approve GMP records (approve training matrix): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.permission_sets.update', 'training.matrix.approve', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Edit Permission Sets vs Approve Training Content',
     'The person who edits Permission Sets must not also approve GMP records (approve training content): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.permission_sets.update', 'training.content.approve', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Edit Permission Sets vs Approve GMP Report Template',
     'The person who edits Permission Sets must not also approve GMP records (approve gmp report template): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.permission_sets.update', 'reports.definition.approve_gmp', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Assign Access Profiles vs Approve Document Revision',
     'The person who assigns Access Profiles must not also approve GMP records (approve document revision): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.access_profiles.assign', 'documents.revision.approve', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Assign Access Profiles vs Approve Training Matrix',
     'The person who assigns Access Profiles must not also approve GMP records (approve training matrix): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.access_profiles.assign', 'training.matrix.approve', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Assign Access Profiles vs Approve Training Content',
     'The person who assigns Access Profiles must not also approve GMP records (approve training content): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.access_profiles.assign', 'training.content.approve', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)'),
    ('Assign Access Profiles vs Approve GMP Report Template',
     'The person who assigns Access Profiles must not also approve GMP records (approve gmp report template): they could grant themselves the right to approve. Seeded inactive; QA confirms the list of approval permissions before it is switched on.',
     'security.access_profiles.assign', 'reports.definition.approve_gmp', 'WARN',
     'EU-GMP Annex 11 (draft 2025) 11.10 · 21 CFR Part 11 §11.10(d), (g)')
) AS v(name, description, a, b, severity, ref)
WHERE NOT EXISTS (
    SELECT 1 FROM sod_constraints s
    WHERE (s.permission_code_a = v.a AND s.permission_code_b = v.b)
       OR (s.permission_code_a = v.b AND s.permission_code_b = v.a)
);
