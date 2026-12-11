-- V890 / V930: no UUID in a browser address. Separate from V973, which was already applied when this was added.
SELECT eqms_register_public_url_table('ai_provider', 'id');
