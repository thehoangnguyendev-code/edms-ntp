package com.eqms.repository;

import com.eqms.entity.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface AuditLogRepository extends JpaRepository<AuditLog, UUID>, JpaSpecificationExecutor<AuditLog> {
    /** The kinds of record and the action codes in use: what the labels of a search or of an Action filter are matched against (REPORT-AUDIT-DISPLAY-2026-11-17). */
    @Query("select distinct a.entityType from AuditLog a where a.entityType is not null")
    List<String> findDistinctEntityTypes();

    @Query("select distinct a.actionType from AuditLog a where a.actionType is not null")
    List<String> findDistinctActionTypes();

    // Separator/case-insensitive on entity_type (which has no single historical spelling --
    // DOCUMENT/documents/DocumentRecord, "Controlled Copy"/CONTROLLED_COPY/ControlledCopyRecord).
    // entityId equality keeps the match unambiguous.
    @Query("""
            select auditLog
            from AuditLog auditLog
            where replace(replace(upper(auditLog.entityType), ' ', ''), '_', '')
                  = replace(replace(upper(:entityType), ' ', ''), '_', '')
              and auditLog.entityId = :entityId
            order by auditLog.createdAt desc
            """)
    List<AuditLog> findAllByEntityTypeAndEntityIdOrderByCreatedAtDesc(
            @Param("entityType") String entityType,
            @Param("entityId") UUID entityId
    );

    // entity_type has no single historical convention (DOCUMENT / documents / DocumentRecord,
    // "Controlled Copy" / ControlledCopyRecord, ...). Strip BOTH spaces and underscores and
    // upper-case before comparing so every spelling of the same concept matches; entityId equality
    // keeps it unambiguous.
    @Query("""
            select auditLog
            from AuditLog auditLog
            where replace(replace(upper(auditLog.entityType), ' ', ''), '_', '')
                  = replace(replace(upper(:entityType), ' ', ''), '_', '')
              and auditLog.entityId = :entityId
            order by auditLog.createdAt desc
            """)
    List<AuditLog> findAllByNormalizedEntityTypeAndEntityId(
            @Param("entityType") String entityType,
            @Param("entityId") UUID entityId
    );

    List<AuditLog> findAllByUsernameIgnoreCase(String username);

    List<AuditLog> findAllByCreatedAtBetweenOrderByCreatedAtAsc(java.time.Instant start, java.time.Instant end);

    // Match the canonical stored spellings (see AuditTrailService.ENTITY_TYPE_STORAGE_CANONICAL);
    // 'DOCUMENT_REVISION' never matched a real row (revisions store 'REVISION').
    // Newest first by the time of the event, else the time it was written: a row without an event time (old seed rows) must not lead
    // the list, which it did with "ORDER BY eventTime DESC" because PostgreSQL puts NULL first in a descending order.
    @Query("""
            SELECT a FROM AuditLog a
            WHERE a.entityType IN ('DOCUMENT', 'REVISION', 'CONTROLLED_COPY', 'CONTROLLED_COPY_DISTRIBUTION_BATCH')
            ORDER BY COALESCE(a.eventTime, a.createdAt) DESC
            LIMIT 20
            """)
    List<AuditLog> findRecentSystemActivity();

    @Query(value = """
            SELECT COUNT(*) FROM audit_logs
            WHERE event_time >= NOW() - INTERVAL '30 days'
            """, nativeQuery = true)
    long countEventsLast30Days();

    @Query(value = """
            SELECT TO_CHAR(DATE_TRUNC('day', event_time AT TIME ZONE 'UTC'), 'DD Mon') AS label,
                   COUNT(*) AS value
            FROM audit_logs
            WHERE event_time >= NOW() - INTERVAL '30 days'
            GROUP BY DATE_TRUNC('day', event_time AT TIME ZONE 'UTC')
            ORDER BY DATE_TRUNC('day', event_time AT TIME ZONE 'UTC')
            """, nativeQuery = true)
    List<Object[]> countAuditEventsGroupedByDay();
}
