package com.eqms.service;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.dto.dashboard.DashboardActivityPointResponse;
import com.eqms.dto.dashboard.DashboardAdminStatsResponse;
import com.eqms.dto.dashboard.DashboardDocumentTypeCountResponse;
import com.eqms.dto.dashboard.DashboardMyTaskResponse;
import com.eqms.dto.dashboard.DashboardRecentActivityResponse;
import com.eqms.dto.dashboard.DashboardSummaryResponse;
import com.eqms.entity.AuditLog;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserStatus;
import com.eqms.repository.AuditLogRepository;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.repository.UserAccountRepository;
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

    public DashboardService(
            DocumentRecordRepository documentRepo,
            DocumentRevisionRepository revisionRepo,
            AuditLogRepository auditLogRepo,
            UserAccountRepository userRepo
    ) {
        this.documentRepo = documentRepo;
        this.revisionRepo = revisionRepo;
        this.auditLogRepo = auditLogRepo;
        this.userRepo = userRepo;
    }

    public DashboardSummaryResponse getSummary(AuthenticatedUser currentUser) {
        // A Document Master becomes ACTIVE when it has an Effective Revision. EFFECTIVE is a
        // Revision-only lifecycle state, so querying it on the Document table always undercounts.
        long totalEffective = documentRepo.countByStatus_Code("ACTIVE");
        long total = documentRepo.count();
        long pendingReview = revisionRepo.countByStatus_Code("PENDING_REVIEW");
        long pendingApproval = revisionRepo.countByStatus_Code("PENDING_APPROVAL");
        long pendingTraining = revisionRepo.countByStatus_Code("PENDING_TRAINING");
        long myTasks = revisionRepo.findMyPendingTasks(
                currentUser.userId(), MY_TASK_STATUSES, MY_TASK_PARTICIPANT_TYPES
        ).size();
        return new DashboardSummaryResponse(totalEffective, pendingReview, pendingApproval, pendingTraining, myTasks, total);
    }

    public List<DashboardActivityPointResponse> getDocumentActivity(String period) {
        List<Object[]> rows = switch (period) {
            case "quarter" -> documentRepo.countDocumentsGroupedByQuarter();
            case "year" -> documentRepo.countDocumentsGroupedByYear();
            default -> documentRepo.countDocumentsGroupedByMonth();
        };
        return rows.stream()
                .map(r -> new DashboardActivityPointResponse(
                        String.valueOf(r[0]),
                        ((Number) r[1]).longValue()
                ))
                .toList();
    }

    /**
     * Effective Documents per Document Type. "Effective" is the Document Master status ACTIVE, exactly as
     * getSummary() counts it, so the rows add up to summary.totalEffectiveDocuments.
     */
    public List<DashboardDocumentTypeCountResponse> getEffectiveDocumentsByType() {
        return documentRepo.countDocumentsGroupedByTypeForStatus("ACTIVE").stream()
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
