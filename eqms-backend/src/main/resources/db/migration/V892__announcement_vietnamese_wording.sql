-- DEC-ANN-2026-11-29: the Vietnamese wording of a system announcement, kept with the English one. Both empty = no Vietnamese wording (everybody reads the English one).
ALTER TABLE system_announcements ADD COLUMN IF NOT EXISTS title_vi VARCHAR(150);
ALTER TABLE system_announcements ADD COLUMN IF NOT EXISTS message_vi TEXT;
