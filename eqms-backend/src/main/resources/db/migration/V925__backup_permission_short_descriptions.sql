-- DEC-BACKUP-2026-12-05-02: shorter descriptions, so that a permission card shows in full what its holder may do and is told.
UPDATE permissions SET description = 'Record a restore. Is told when the rehearsal is due.' WHERE code = 'backup.rehearsal.record';
UPDATE permissions SET description = 'E-sign a restore record (not own). Is told when one waits.' WHERE code = 'backup.rehearsal.approve';
UPDATE permissions SET description = 'Is told of backup, WAL, NAS and report key problems. Needs View.' WHERE code = 'backup.alert.receive';
