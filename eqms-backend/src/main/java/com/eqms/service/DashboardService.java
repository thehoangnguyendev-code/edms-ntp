package com.eqms.service;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.dto.dashboard.DashboardActivityPointResponse;
import com.eqms.dto.dashboard.DashboardAdminStatsResponse;
import com.eqms.dto.dashboard.DashboardDocumentTypeCountResponse;
import com.eqms.dto.dashboard.DashboardMyTaskResponse;
import com.eqms.dto.dashboard.DashboardRecentActivityResponse;
import com.eqms.dto.dashboard.DashboardSummaryResponse;
import com.eqms.entity.AuditLog;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.DocumentType;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.AuditLogRepository;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.repository.UserAccountRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Root;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@Transactional(readOnly = true)
public class DashboardService {

    private static final Set<String> MY_TASK_STATUSES = Set.of("PENDING_REVIEW", "PENDING_APPROVAL");
    private static final Set<String> MY_TASK_PARTICIPANT_TYPES = Set.of("REVIEWER", "APPROVER");

    private final DocumentRecordRepository documentRepo;
    private final DocumentRevisionRepository revisionRepo;
    private final AuditLogRepository auditLogRepo;
    private final UserAccountRepository userRepo;
    private final DocumentAuthorizationService authorization;
    private final EntityManager entityManager;

    public DashboardService(
            DocumentRecordRepository documentRepo,
            DocumentRevisionRepository revisionRepo,
            AuditLogRepository auditLogRepo,
            UserAccountRepository userRepo,
            DocumentAuthorizationService authorization,
            EntityManager entityManager
    ) {
        this.documentRepo = documentRepo;
        this.revisionRepo = revisionRepo;
        this.auditLogRepo = auditLogRepo;
        this.userRepo = userRepo;
        this.authorization = authorization;
        this.entityManager = entityManager;
    }

    /*
     * The Document Control figures of the dashboard count only what the person could find in the Document list and the
     * Revision list: the very row filters of those lists (DocumentService / RevisionService buildSpecification), skipped for a
     * person who may list every document. A figure never reveals documents the person cannot open (DEC-DASH-2026-12-03-02 am. 9).
     */
    private Specification<DocumentRecord> visibleDocuments(UserAccount user) {
        boolean all = authorization.canListAllDocuments(user);
        return (root, query, cb) -> all ? cb.conjunction() : authorization.documentListVisibilityPredicate(user, root, query, cb);
    }

    private Specification<DocumentRevisionRecord> visibleRevisions(UserAccount user) {
        boolean all = authorization.canListAllDocuments(user);
        return (root, query, cb) -> all ? cb.conjunction() : authorization.revisionListVisibilityPredicate(user, root, query, cb);
    }

    private static <T> Specification<T> statusIs(String code) {
        return (root, query, cb) -> cb.equal(root.get("status").get("code"), code);
    }

    public DashboardSummaryResponse getSummary(UserAccount currentUser) {
        // A Document Master becomes ACTIVE when it has an Effective Revision. EFFECTIVE is a
        // Revision-only lifecycle state, so querying it on the Document table always undercounts.
        Specification<DocumentRecord> documents = visibleDocuments(currentUser);
        Specification<DocumentRevisionRecord> revisions = visibleRevisions(currentUser);
        long totalEffective = documentRepo.count(documents.and(statusIs("ACTIVE")));
        long total = documentRepo.count(documents);
        long pendingReview = revisionRepo.count(revisions.and(statusIs("PENDING_REVIEW")));
        long pendingApproval = revisionRepo.count(revisions.and(statusIs("PENDING_APPROVAL")));
        long pendingTraining = revisionRepo.count(revisions.and(statusIs("PENDING_TRAINING")));
        long myTasks = revisionRepo.findMyPendingTasks(
                currentUser.getId(), MY_TASK_STATUSES, MY_TASK_PARTICIPANT_TYPES
        ).size();
        return new DashboardSummaryResponse(totalEffective, pendingReview, pendingApproval, pendingTraining, myTasks, total);
    }

    /**
     * Effective Documents per Document Type. "Effective" is the Document Master status ACTIVE, exactly as
     * getSummary() counts it, so the rows add up to summary.totalEffectiveDocuments.
     */
    public List<DashboardDocumentTypeCountResponse> getEffectiveDocumentsByType(UserAccount currentUser) {
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Object[]> query = cb.createQuery(Object[].class);
        Root<DocumentRecord> document = query.from(DocumentRecord.class);
        Join<DocumentRecord, DocumentType> type = document.join("documentType");
        Expression<Long> count = cb.count(document);
        query.multiselect(type.get("id"), type.get("shortCode"), type.get("name"), count)
                .where(cb.equal(document.get("status").get("code"), "ACTIVE"), visibleDocuments(currentUser).toPredicate(document, query, cb))
                .groupBy(type.get("id"), type.get("shortCode"), type.get("name"))
                .orderBy(cb.desc(count), cb.asc(type.get("name")));
        return entityManager.createQuery(query).getResultList().stream()
                .map(r -> new DashboardDocumentTypeCountResponse(
                        (UUID) r[0],
                        String.valueOf(r[1]),
                        String.valueOf(r[2]),
                        ((Number) r[3]).longValue()
                ))
                .toList();
    }

    public List<DashboardMyTaskResponse> getMyTasks(AuthenticatedUser currentUser) {
        return getMyTasks(currentUser, "");
    }

    public List<DashboardMyTaskResponse> getMyTasks(AuthenticatedUser currentUser, String search) {
        return revisionRepo.findMyPendingTasksMatching(
                        currentUser.userId(), MY_TASK_STATUSES, MY_TASK_PARTICIPANT_TYPES,
                        search == null ? "" : search.trim().replace("!", "!!").replace("%", "!%").replace("_", "!_"), org.springframework.data.domain.PageRequest.of(0, 20)
                ).stream()
                .map(this::toMyTaskResponse)
                .toList();
    }

    public DashboardAdminStatsResponse getAdminStats() {
        long totalUsers = userRepo.count();
        long activeUsers = userRepo.countByStatus(UserStatus.Active);
        long inactiveUsers = totalUsers - activeUsers;
        long totalDocuments = documentRepo.count();

        // Status codes must match the real values documents are stored with (see
        // DocumentService.cancelDocument()/obsoleteDocument(), which set "CLOSED_CANCELLED"/
        // "OBSOLETED" -- not the stale "CANCELLED"/"OBSOLETE" this previously counted against,
        // which always returned 0.
        Map<String, Long> documentsByStatus = Map.of(
                "ACTIVE", documentRepo.countByStatus_Code("ACTIVE"),
                "DRAFT", documentRepo.countByStatus_Code("DRAFT"),
                "OBSOLETED", documentRepo.countByStatus_Code("OBSOLETED"),
                "CLOSED_CANCELLED", documentRepo.countByStatus_Code("CLOSED_CANCELLED")
        );

        Map<String, Long> revisionsByStatus = Map.of(
                "PENDING_REVIEW", revisionRepo.countByStatus_Code("PENDING_REVIEW"),
                "PENDING_APPROVAL", revisionRepo.countByStatus_Code("PENDING_APPROVAL"),
                "PENDING_TRAINING", revisionRepo.countByStatus_Code("PENDING_TRAINING"),
                "READY_FOR_PUBLISHING", revisionRepo.countByStatus_Code("READY_FOR_PUBLISHING")
        );

        long auditEvents = auditLogRepo.countEventsLast30Days();
        List<DashboardActivityPointResponse> auditByDay = auditLogRepo.countAuditEventsGroupedByDay()
                .stream()
                .map(r -> new DashboardActivityPointResponse(String.valueOf(r[0]), ((Number) r[1]).longValue()))
                .toList();

        return new DashboardAdminStatsResponse(
                totalUsers, activeUsers, inactiveUsers,
                totalDocuments, documentsByStatus, revisionsByStatus,
                auditEvents, auditByDay
        );
    }

    public List<DashboardRecentActivityResponse> getRecentActivity() {
        return auditLogRepo.findRecentSystemActivity().stream()
                .map(this::toRecentActivityResponse)
                .toList();
    }

    private DashboardMyTaskResponse toMyTaskResponse(DocumentRevisionRecord r) {
        String taskType = "PENDING_REVIEW".equals(r.getStatus().getCode()) ? "REVIEW" : "APPROVAL";
        return new DashboardMyTaskResponse(
                r.getId(),
                r.getDocument().getId(),
                r.getDocumentNumber(),
                r.getDocumentName(),
                r.getRevisionNumber(),
                r.getStatus().getCode(),
                taskType,
                r.getCreatedAt()
        );
    }

    private DashboardRecentActivityResponse toRecentActivityResponse(AuditLog a) {
        return new DashboardRecentActivityResponse(
                a.getId(),
                a.getEntityType(),
                a.getEntityName(),
                a.getEntityCode(),
                // an old row may have no action; its action type is always written
                a.getAction() != null ? a.getAction() : a.getActionType(),
                a.getActionType(),
                a.getUserFullName(),
                AuditStatusWords.display(a.getEntityType(), a.getFromStatus()),
                AuditStatusWords.display(a.getEntityType(), a.getToStatus()),
                a.getEventTime() != null ? a.getEventTime() : a.getCreatedAt()
        );
    }
}
