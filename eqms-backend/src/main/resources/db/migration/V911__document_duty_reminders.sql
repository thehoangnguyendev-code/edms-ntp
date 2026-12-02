-- DC-DUTY-REMINDERS-2026-12-01: the recurring duties of Document Control (the review plan, the yearly list of Effective documents, the list of all controlled copies) are told to the
-- Document Control Officers on the interval the Admin sets in Document Properties (documents_config.documentDutyReminders). One row for each duty: the day counting started and the day the
-- last notice was claimed, so that two servers or two passes never tell the same due day twice.
CREATE TABLE IF NOT EXISTS document_duty_state (
    duty_code     VARCHAR(40) PRIMARY KEY,
    anchor_on     DATE        NOT NULL,
    last_sent_on  DATE,
    last_count    INTEGER     NOT NULL DEFAULT 0,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_document_duty_code CHECK (duty_code IN ('REVIEW_PLAN', 'EFFECTIVE_LIST', 'CONTROLLED_COPY_LIST'))
);
