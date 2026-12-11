-- Assistant (ASSISTANT-ATTACHMENTS-2026-12-10): a question may carry several images and files. Sending the words of a file to the AI service is a decision
-- of its own, off until an administrator turns it on.
ALTER TABLE ai_assistant_settings ADD COLUMN files_allowed boolean NOT NULL DEFAULT false;

-- What went with a question. An image is kept so the person can look at it again; of a file only its name and size are kept, never what it holds.
CREATE TABLE assistant_attachment (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    message_id bigint NOT NULL REFERENCES assistant_message (id) ON DELETE CASCADE,
    kind varchar(5) NOT NULL CHECK (kind IN ('IMAGE', 'FILE')),
    name varchar(200),
    media_type varchar(100) NOT NULL,
    size integer NOT NULL,
    data bytea,
    CHECK ((kind = 'IMAGE') = (data IS NOT NULL))
);
CREATE INDEX ix_assistant_attachment_message ON assistant_attachment (message_id, id);

INSERT INTO assistant_attachment (message_id, kind, media_type, size, data)
SELECT id, 'IMAGE', image_type, length(image), image FROM assistant_message WHERE image IS NOT NULL;
ALTER TABLE assistant_message DROP COLUMN image_type, DROP COLUMN image;
