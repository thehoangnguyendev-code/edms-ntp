-- SOP.0003 5.3.10 (owner decision 2026-11-30, option B): QA keeps the personal training record (APD.0014) up to date, sends the soft file to the unit when it changes, and prints it every year.
--   PRINTED   the record of the person was printed (the batch of the department and year was downloaded); counts for the year of the batch
--   EMAILED   the record was sent as a soft file to the head of the unit; records_through = the newest record the file contained
CREATE TABLE IF NOT EXISTS training_record_deliveries (
    id              uuid PRIMARY KEY,
    person_user_id  uuid NOT NULL REFERENCES app_users(id),
    kind            varchar(10) NOT NULL CHECK (kind IN ('PRINTED', 'EMAILED')),
    record_year     integer,
    records_through timestamptz,
    sent_to_user_id uuid REFERENCES app_users(id),
    done_by         uuid REFERENCES app_users(id),
    batch_id        uuid,
    note            varchar(500),
    done_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_training_record_deliveries_person ON training_record_deliveries (person_user_id, kind, record_year);

-- The month of the yearly reminder to print (1 to 12) and whether a changed record is sent to the head of the unit.
ALTER TABLE training_settings ADD COLUMN IF NOT EXISTS record_print_reminder_month integer NOT NULL DEFAULT 1;
ALTER TABLE training_settings DROP CONSTRAINT IF EXISTS ck_training_settings_print_month;
ALTER TABLE training_settings ADD CONSTRAINT ck_training_settings_print_month CHECK (record_print_reminder_month BETWEEN 1 AND 12);
ALTER TABLE training_settings ADD COLUMN IF NOT EXISTS record_email_to_head boolean NOT NULL DEFAULT true;

-- Only the records that come after this migration are sent: what exists now counts as sent.
INSERT INTO training_record_deliveries (id, person_user_id, kind, records_through, note)
SELECT gen_random_uuid(), r.person_user_id, 'EMAILED', max(r.created_at), 'Existing records at the start of the service'
  FROM training_records r GROUP BY r.person_user_id;
