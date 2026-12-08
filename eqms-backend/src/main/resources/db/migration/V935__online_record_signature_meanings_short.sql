-- DEC-DOC-2026-12-06-06 (follow-up): the text written into a document for a signature is "Electronically <meaning>", so the meanings of the online record signatures are short.
-- Only a meaning still at its first wording is changed: one an administrator already edited in the E-Sign Configuration stays as it is.
UPDATE electronic_signature_meanings SET display_name = 'Submitted' WHERE code = 'ONLINE_RECORD_SUBMITTED' AND display_name = 'Online Record Update Submitted';
UPDATE electronic_signature_meanings SET display_name = 'Signed' WHERE code = 'ONLINE_RECORD_SIGNED' AND display_name = 'Online Record Update Signed';
UPDATE electronic_signature_meanings SET display_name = 'Approved' WHERE code = 'ONLINE_RECORD_APPROVED' AND display_name = 'Online Record Update Approved';
UPDATE electronic_signature_meanings SET display_name = 'Rejected' WHERE code = 'ONLINE_RECORD_REJECTED' AND display_name = 'Online Record Update Rejected';
UPDATE electronic_signature_meanings SET display_name = 'Activated the signature chain' WHERE code = 'ONLINE_RECORD_CHAIN_ACTIVATED' AND display_name = 'Online Record Signature Chain Activated';
UPDATE electronic_signature_meanings SET display_name = 'Replaced a signer' WHERE code = 'ONLINE_RECORD_SIGNER_REPLACED' AND display_name = 'Online Record Signer Replaced';
