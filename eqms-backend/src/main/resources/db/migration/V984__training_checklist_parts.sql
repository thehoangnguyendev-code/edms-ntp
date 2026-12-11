-- A checklist assessment (APD.0009 case 2) may be split in parts, one for each role. A trainee does one part; the result says which.
ALTER TABLE training_assessment_def_items ADD COLUMN IF NOT EXISTS section_title VARCHAR(200);
ALTER TABLE training_assessment_defs ADD COLUMN IF NOT EXISTS instructions VARCHAR(2000);
ALTER TABLE training_assessments ADD COLUMN IF NOT EXISTS part VARCHAR(200);
ALTER TABLE training_transcription_lines ADD COLUMN IF NOT EXISTS part VARCHAR(200);
