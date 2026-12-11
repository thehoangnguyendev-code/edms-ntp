-- Configuration > Integrations > API Key (AI-PROVIDERS-2026-12-10): the AI services the assistant may use, one row per account.
--
-- The API key is stored encrypted (AES-GCM) by the application and is never read back to a screen, an audit record or a log; key_hint keeps its last four
-- characters so a person can tell which key is saved. The cipher is bound to the row id and the address, so a key cannot be moved to another address.
CREATE TABLE ai_provider (
    id uuid PRIMARY KEY,
    name varchar(80) NOT NULL,
    preset varchar(32) NOT NULL,
    base_url varchar(300) NOT NULL,
    model varchar(120),
    key_ciphertext text,
    key_hint varchar(8),
    key_changed_at timestamptz,
    enabled boolean NOT NULL DEFAULT true,
    is_default boolean NOT NULL DEFAULT false,
    last_test_success boolean,
    last_test_message varchar(500),
    last_test_steps jsonb,
    last_tested_at timestamptz,
    last_tested_by uuid REFERENCES app_users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_ai_provider_name ON ai_provider (lower(name));
-- at most one provider is the one the assistant uses
CREATE UNIQUE INDEX ux_ai_provider_default ON ai_provider (is_default) WHERE is_default;

-- One row of settings. The AI help of the assistant is off until a person with the Manage permission turns it on.
CREATE TABLE ai_assistant_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    enabled boolean NOT NULL DEFAULT false,
    daily_limit integer NOT NULL DEFAULT 20 CHECK (daily_limit BETWEEN 1 AND 500),
    timeout_seconds integer NOT NULL DEFAULT 15 CHECK (timeout_seconds BETWEEN 3 AND 60)
);
INSERT INTO ai_assistant_settings (id) VALUES (true);

-- How many questions of a person were sent to the AI service on a day (cost control, not audit evidence).
CREATE TABLE ai_assistant_usage (
    user_id uuid NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
    usage_date date NOT NULL,
    calls integer NOT NULL,
    PRIMARY KEY (user_id, usage_date)
);
