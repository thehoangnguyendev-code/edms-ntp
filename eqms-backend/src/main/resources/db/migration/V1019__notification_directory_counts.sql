-- Counts cover all statuses and recipients, including soft-deleted notices.
CREATE INDEX IF NOT EXISTS idx_user_notifications_type ON user_notifications (type);
CREATE INDEX IF NOT EXISTS idx_notification_email_outbox_event_code ON notification_email_outbox (event_code);

-- Review queue, object history and My Records. Keep the existing descending training index.
CREATE INDEX IF NOT EXISTS idx_documents_review_date ON documents (review_date);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_id_created_at ON audit_logs (entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_training_records_person_completed_id ON training_records (person_user_id, completed_on, id);
