-- DEC-TRAINING-2026-12-06-01 (SOP.0003 5.3.6): the people who prepare the training room are named in Training Properties and told by e-mail
-- when a training with a room is notified, and again when the day or the room changes or the session no longer needs the room.
CREATE TABLE IF NOT EXISTS training_venue_contacts (
    user_id  uuid PRIMARY KEY REFERENCES app_users(id),
    added_by uuid REFERENCES app_users(id),
    added_at timestamptz NOT NULL DEFAULT now()
);

-- What the last notice about a session said; a row exists only while the room is expected to be held for the session.
CREATE TABLE IF NOT EXISTS training_venue_notices (
    session_id uuid PRIMARY KEY REFERENCES training_sessions(id) ON DELETE CASCADE,
    told_on    date,
    told_venue text,
    told_at    timestamptz NOT NULL DEFAULT now()
);
