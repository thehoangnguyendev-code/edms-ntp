-- DEC-DOC-2026-12-06-06 (follow-up): a box has no meaning of its own. The APD shows the position of each signer, and the signature is written the way the E-Sign Configuration writes
-- every signature (its meaning is the one of the electronic signature made).
ALTER TABLE online_record_chain_steps DROP COLUMN IF EXISTS label;
ALTER TABLE online_record_version_signatures DROP COLUMN IF EXISTS label;
