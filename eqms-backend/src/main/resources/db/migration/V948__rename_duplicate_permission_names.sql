-- Two pairs of permissions shared one display name, so an Access Profile editor showed two identical rows. Names only; codes do not change.

UPDATE permissions SET name = 'View Audit Trail Records' WHERE code = 'audit.view';

UPDATE permissions SET name = 'View Training Management Settings' WHERE code = 'training.settings.view';
