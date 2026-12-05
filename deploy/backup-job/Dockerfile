# Tools of the server-side backup (DEC-BACKUP-2026-12-04-01): the PostgreSQL 17 client tools of the database image,
# rsync for the MinIO data folder and the NAS copy, mcli (MinIO client) and curl/jq for the report to EQMS.
# It holds no credentials; everything comes from backup.env at run time.
FROM postgres:17-alpine
RUN apk add --no-cache rsync coreutils curl jq minio-client tzdata bash findutils
ENV TZ=Asia/Ho_Chi_Minh
ENTRYPOINT ["bash"]
