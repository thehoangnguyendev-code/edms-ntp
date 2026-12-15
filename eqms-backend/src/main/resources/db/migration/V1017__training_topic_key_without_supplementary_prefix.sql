-- A passed supplementary training (training of the people who failed or were absent) is written in the record with the topic "Supplementary training: <topic>".
-- The key of a topic no longer counts that prefix, so the record counts for a requirement that is only a topic name (owner 2026-12-15, C1). Records are not rewritten.
CREATE OR REPLACE FUNCTION training_topic_key(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(lower(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '^(supplementary training: )+', '')
$$;
