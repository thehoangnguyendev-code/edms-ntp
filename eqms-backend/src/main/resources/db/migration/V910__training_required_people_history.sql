-- DEC-TRAINING-2026-12-01-02: the list of the people to be trained that an assessment replaced is kept (the working list is rewritten by each assessment).
-- One row for each assessment that found a list (never changed); the new assessment is the one that replaced it.
CREATE TABLE IF NOT EXISTS training_required_people_history (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    distribution_id UUID NOT NULL REFERENCES document_distribution(id),
    assessment_id   UUID NOT NULL REFERENCES training_impact_assessments(id),
    people          JSONB NOT NULL,
    taken_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    taken_by        UUID NULL REFERENCES app_users(id)
);
CREATE INDEX IF NOT EXISTS ix_training_required_people_history ON training_required_people_history (distribution_id, taken_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS ux_training_required_people_history_assessment ON training_required_people_history (assessment_id);
DROP TRIGGER IF EXISTS trg_training_required_people_history_immutable_row ON training_required_people_history;
CREATE TRIGGER trg_training_required_people_history_immutable_row BEFORE DELETE OR UPDATE ON training_required_people_history
    FOR EACH ROW EXECUTE FUNCTION training_prevent_mutation();
DROP TRIGGER IF EXISTS trg_training_required_people_history_immutable_stmt ON training_required_people_history;
CREATE TRIGGER trg_training_required_people_history_immutable_stmt BEFORE TRUNCATE ON training_required_people_history
    FOR EACH STATEMENT EXECUTE FUNCTION training_prevent_mutation();
