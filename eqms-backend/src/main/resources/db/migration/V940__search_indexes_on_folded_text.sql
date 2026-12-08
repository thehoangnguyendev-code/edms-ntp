-- Since V867 a search compares eqms_fold(column) (no case, no Vietnamese marks), while the trigram indexes of V440, V838 and V839 are on lower(column):
-- PostgreSQL cannot use them for it. These are the indexes on the expression that is searched, for the columns the search box of the top bar compares.
-- Reading only: no stored value changes.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_documents_number_fold_trgm ON documents USING gin (public.eqms_fold(document_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_documents_name_fold_trgm ON documents USING gin (public.eqms_fold(document_name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_document_revisions_number_fold_trgm ON document_revisions USING gin (public.eqms_fold(document_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_document_revisions_revision_name_fold_trgm ON document_revisions USING gin (public.eqms_fold(revision_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_document_revisions_revision_number_fold_trgm ON document_revisions USING gin (public.eqms_fold(revision_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_document_revisions_document_name_fold_trgm ON document_revisions USING gin (public.eqms_fold(document_name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_controlled_copies_number_fold_trgm ON controlled_copies USING gin (public.eqms_fold(controlled_copy_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_controlled_copies_document_number_fold_trgm ON controlled_copies USING gin (public.eqms_fold(document_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_controlled_copies_document_title_fold_trgm ON controlled_copies USING gin (public.eqms_fold(document_title) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_uncontrolled_copies_number_fold_trgm ON uncontrolled_copies USING gin (public.eqms_fold(uncontrolled_copy_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_uncontrolled_copies_document_number_fold_trgm ON uncontrolled_copies USING gin (public.eqms_fold(document_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_uncontrolled_copies_document_title_fold_trgm ON uncontrolled_copies USING gin (public.eqms_fold(document_title) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_app_users_full_name_fold_trgm ON app_users USING gin (public.eqms_fold(full_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_app_users_employee_code_fold_trgm ON app_users USING gin (public.eqms_fold(employee_code) gin_trgm_ops);
