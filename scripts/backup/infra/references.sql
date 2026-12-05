-- Every file the EQMS database refers to in MinIO: bucket | key | version id | SHA-256 stored by the database ('' when none)
-- | 't' when the key came from a URI (it may then be URL-encoded: the scripts decode it).
-- Same columns as the old backup agent (MissingFileRestorer.REGISTRY). Some rows hold a URI
-- "minio://<bucket>/<key>?versionId=<id>" instead of a plain key (DEV 2026-12-05: report_artifacts 171/171, executed_records 2/2;
-- bucket and version inside the URI equal the separate columns in every row): it is split into bucket, key and version.
-- Used by backup-files.sh (nightly folder check) and verify-restore.sh (restore check), so both check the same list.
select distinct
  case when k like 'minio://%' then split_part(substring(k from 9), '/', 1) else b end,
  case when k like 'minio://%' then regexp_replace(substring(k from 10 + length(split_part(substring(k from 9), '/', 1))), '\?.*$', '') else k end,
  coalesce(case when k like 'minio://%' then substring(k from 'versionId=([^&]+)') end, v, ''),
  coalesce(c, ''),
  case when k like 'minio://%' then 't' else 'f' end
from (
  select source_storage_bucket b, source_storage_object_key k, source_storage_version_id v, source_file_checksum c from document_revisions
  union all select fillable_template_storage_bucket, fillable_template_storage_object_key, fillable_template_storage_version_id, fillable_template_checksum from document_revisions
  union all select source_storage_bucket, source_storage_object_key, source_storage_version_id, source_file_checksum from document_revision_template_lineage
  union all select controlled_copy_storage_bucket, controlled_copy_storage_object_key, controlled_copy_storage_version_id, controlled_copy_checksum from controlled_copies
  union all select storage_bucket, storage_object_key, storage_version_id, sha256 from controlled_copy_recall_items
  union all select uncontrolled_copy_storage_bucket, uncontrolled_copy_storage_object_key, uncontrolled_copy_storage_version_id, uncontrolled_copy_checksum from uncontrolled_copies
  union all select storage_bucket, storage_object_key, storage_version_id, checksum from executed_records
  union all select bucket, object_key, object_version, sha256 from report_artifacts
) r where k is not null and (b is not null or k like 'minio://%');
