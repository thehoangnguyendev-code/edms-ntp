-- Assistant (ASSISTANT-HISTORY-2026-12-10): the conversations a person keeps with the assistant, and images in them. A conversation belongs to one person,
-- who alone reads or deletes it. It is a convenience record, not GMP evidence: the assistant only explains and never acts.
CREATE TABLE assistant_conversation (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
    title varchar(120) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_assistant_conversation_user ON assistant_conversation (user_id, updated_at DESC);
-- V890 / V930: no UUID in a browser address
SELECT eqms_register_public_url_table('assistant_conversation', 'id');

CREATE TABLE assistant_message (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id uuid NOT NULL REFERENCES assistant_conversation (id) ON DELETE CASCADE,
    question varchar(300) NOT NULL,
    -- the answer as it was given
    answer jsonb NOT NULL,
    image_type varchar(40),
    image bytea,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_assistant_message_conversation ON assistant_message (conversation_id, id);

-- Sending images to the AI service is a decision of its own: a screenshot can hold document content or personal data.
ALTER TABLE ai_assistant_settings ADD COLUMN images_allowed boolean NOT NULL DEFAULT false;
