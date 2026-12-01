-- DEC-DOC-2026-11-28-02 and DEC-TRAINING-2026-11-28-04: the Distribution List of a document and the lists of people to be trained.
-- The Document Control Officer no longer ticks "Requires Training": the departments the document is distributed to assess its impact on the training matrix (SOP.0003 5.3.1),
-- each department head says whether training is needed, and the department that needs it sends to Document Control the list of the people to be trained (SOP.0003 5.3.4).

-- One row for each department a document (or one of its revisions) is distributed to. A document that has no revision yet carries its list with revision_id null; the list moves to the first
-- revision when it is created, and is copied to each later revision. The department that owns the document is always on the list (locked).
CREATE TABLE IF NOT EXISTS document_distribution (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id   UUID NOT NULL REFERENCES documents(id),
    revision_id   UUID NULL REFERENCES document_revisions(id),
    department_id UUID NOT NULL REFERENCES departments(id),
    locked        BOOLEAN NOT NULL DEFAULT FALSE,
    added_by      UUID NULL REFERENCES app_users(id),
    added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    added_reason  TEXT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_document_distribution ON document_distribution (document_id, COALESCE(revision_id, '00000000-0000-0000-0000-000000000000'::uuid), department_id);
CREATE INDEX IF NOT EXISTS ix_document_distribution_revision ON document_distribution (revision_id);
CREATE INDEX IF NOT EXISTS ix_document_distribution_department ON document_distribution (department_id);

-- An assessment belongs to a line of the distribution list. The earlier ones (the rows are immutable and are not touched) keep their activity and are matched to the line through it.
ALTER TABLE training_impact_assessments ALTER COLUMN activity_id DROP NOT NULL;
ALTER TABLE training_impact_assessments ADD COLUMN IF NOT EXISTS distribution_id UUID NULL REFERENCES document_distribution(id);
CREATE INDEX IF NOT EXISTS ix_training_impact_distribution ON training_impact_assessments (distribution_id, assessed_at DESC);

-- The working list of the people a department must have trained on a document: filled from the positions named in the assessment, changed by the head, then sent to Document Control.
CREATE TABLE IF NOT EXISTS training_required_people (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    distribution_id UUID NOT NULL REFERENCES document_distribution(id) ON DELETE CASCADE,
    person_user_id  UUID NOT NULL REFERENCES app_users(id),
    source          VARCHAR(10) NOT NULL CHECK (source IN ('POSITION', 'ADDED')),
    reason          TEXT NULL,
    created_by      UUID NULL REFERENCES app_users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (distribution_id, person_user_id)
);

-- What was sent to Document Control: a signed snapshot of the list, never changed. A change after sending needs a new submission.
CREATE TABLE IF NOT EXISTS training_list_submissions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    distribution_id UUID NOT NULL REFERENCES document_distribution(id),
    people          JSONB NOT NULL,
    people_hash     VARCHAR(64) NOT NULL,
    submitted_by    UUID NOT NULL REFERENCES app_users(id),
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    signature_id    UUID NULL
);
CREATE INDEX IF NOT EXISTS ix_training_list_submissions ON training_list_submissions (distribution_id, submitted_at DESC);
DROP TRIGGER IF EXISTS trg_training_list_submissions_immutable_row ON training_list_submissions;
CREATE TRIGGER trg_training_list_submissions_immutable_row BEFORE DELETE OR UPDATE ON training_list_submissions
    FOR EACH ROW EXECUTE FUNCTION training_prevent_mutation();
DROP TRIGGER IF EXISTS trg_training_list_submissions_immutable_stmt ON training_list_submissions;
CREATE TRIGGER trg_training_list_submissions_immutable_stmt BEFORE TRUNCATE ON training_list_submissions
    FOR EACH STATEMENT EXECUTE FUNCTION training_prevent_mutation();

INSERT INTO electronic_signature_meanings (id, code, display_name)
SELECT gen_random_uuid(), 'TRAINING_LIST_SUBMITTED', 'Training List Submitted'
WHERE NOT EXISTS (SELECT 1 FROM electronic_signature_meanings m WHERE m.code = 'TRAINING_LIST_SUBMITTED');

-- The lines that already exist (new documents and new versions with a training activity) become lines of the distribution list: the department that owns the document, and the related
-- departments the owner had named. Nothing else is created: a document that never required training has no line.
INSERT INTO document_distribution (document_id, revision_id, department_id, locked, added_at)
SELECT a.document_id, a.revision_id, a.organizer_department_id, TRUE, a.created_at
  FROM training_activities a
 WHERE a.document_id IS NOT NULL AND a.parent_activity_id IS NULL AND a.status <> 'CANCELLED' AND a.kind_reason IN ('NEW_SOP', 'SOP_VERSION') AND a.organizer_department_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO document_distribution (document_id, revision_id, department_id, locked, added_by, added_at)
SELECT a.document_id, a.revision_id, t.department_id, FALSE, t.added_by, a.created_at
  FROM training_impact_departments t JOIN training_activities a ON a.id = t.activity_id
 WHERE a.document_id IS NOT NULL AND a.parent_activity_id IS NULL AND a.status <> 'CANCELLED' AND a.kind_reason IN ('NEW_SOP', 'SOP_VERSION')
ON CONFLICT DO NOTHING;
