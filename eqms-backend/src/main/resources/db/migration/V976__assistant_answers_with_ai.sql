-- Assistant (ASSISTANT-AI-2026-12-10): the AI service now writes the whole answer, which takes longer than choosing a number. The old default waiting
-- time of 15 seconds is raised; a waiting time an administrator has chosen is kept.
ALTER TABLE ai_assistant_settings ALTER COLUMN timeout_seconds SET DEFAULT 45;
UPDATE ai_assistant_settings SET timeout_seconds = 45 WHERE timeout_seconds = 15;
