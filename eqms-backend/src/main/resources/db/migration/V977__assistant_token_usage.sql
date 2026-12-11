-- Assistant (ASSISTANT-USAGE-2026-12-10): the tokens the AI service reported, added up by day and model for the cost view of Integrations > API Key.
-- No person, question or answer is kept here; it is cost control, not audit evidence.
CREATE TABLE ai_assistant_token_usage (
    usage_date date NOT NULL,
    model varchar(200) NOT NULL,
    calls integer NOT NULL,
    input_tokens bigint NOT NULL,
    output_tokens bigint NOT NULL,
    PRIMARY KEY (usage_date, model)
);
