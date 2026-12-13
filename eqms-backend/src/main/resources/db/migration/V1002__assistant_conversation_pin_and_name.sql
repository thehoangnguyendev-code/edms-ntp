-- Assistant (owner request 2026-12-13): a person pins conversations and names them. A name the person gave is kept when the first question is edited.
ALTER TABLE assistant_conversation ADD COLUMN pinned_at timestamptz;
ALTER TABLE assistant_conversation ADD COLUMN renamed boolean NOT NULL DEFAULT false;
