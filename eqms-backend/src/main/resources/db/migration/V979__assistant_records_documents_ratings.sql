-- Assistant (ASSISTANT-FEATURES-2026-12-10). Two new kinds of data may leave the server, each only after an administrator turns it on and only when the
-- person asks for it with a question: what the open record says, and passages of Effective documents the person may read in the Knowledge Base.
ALTER TABLE ai_assistant_settings ADD COLUMN records_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE ai_assistant_settings ADD COLUMN documents_allowed boolean NOT NULL DEFAULT false;

-- A person may say whether an answer was useful. Rating one shows that question and answer to the administrator of the assistant.
ALTER TABLE assistant_message ADD COLUMN rating varchar(4) CHECK (rating IN ('UP', 'DOWN'));
ALTER TABLE assistant_message ADD COLUMN rating_reason varchar(20) CHECK (rating_reason IN ('WRONG_SCREEN', 'WRONG_STEPS', 'INCOMPLETE', 'NOT_UNDERSTOOD', 'OTHER'));
ALTER TABLE assistant_message ADD COLUMN rating_comment varchar(500);
ALTER TABLE assistant_message ADD COLUMN rated_at timestamptz;
CREATE INDEX ix_assistant_message_rated ON assistant_message (rated_at DESC) WHERE rating IS NOT NULL;

-- The words of the published PDF of a revision, page by page, so that a passage can be found. A copy for searching only: it is never shown without the
-- document itself being visible to the person, and it is read again when the revision gets another published file.
CREATE TABLE assistant_document_page (
    revision_id uuid NOT NULL REFERENCES document_revisions (id) ON DELETE CASCADE,
    page integer NOT NULL,
    source varchar(1000) NOT NULL,
    content text NOT NULL,
    words tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
    PRIMARY KEY (revision_id, page)
);
CREATE INDEX ix_assistant_document_page_words ON assistant_document_page USING gin (words);
