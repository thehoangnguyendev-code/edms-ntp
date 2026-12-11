-- The assistant can be given the text of the screen the person is looking at. That text holds record data and goes to the AI service, so it is
-- turned off until an administrator turns it on. A turn keeps only the name of the screen, never its text.
ALTER TABLE ai_assistant_settings ADD COLUMN screen_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE assistant_message ADD COLUMN screen_title varchar(200);
