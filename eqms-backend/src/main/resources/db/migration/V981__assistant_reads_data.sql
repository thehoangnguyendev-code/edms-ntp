-- The assistant may read data of the system with the permissions of the person who asks. Off until an administrator allows it, because what is read
-- is sent to the AI service.
ALTER TABLE ai_assistant_settings ADD COLUMN lookups_allowed boolean NOT NULL DEFAULT false;
