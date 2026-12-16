-- "Waiting for me" holds a test that was sent back to the person who submitted it, until they submit it again.
-- submitted_by is cleared by the return, so who it went back to is kept here. Tests returned before this are not filled in.
ALTER TABLE training_assessment_defs ADD COLUMN returned_to UUID REFERENCES app_users(id);
