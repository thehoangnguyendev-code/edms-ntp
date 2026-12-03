package com.eqms;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.service.DocumentAuthorizationService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.mockito.Answers;
import org.mockito.ArgumentCaptor;
import org.springframework.data.jpa.domain.Specification;
import com.eqms.repository.AuditLogRepository;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.DashboardService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DashboardServiceTest {

    @Mock DocumentRecordRepository documentRepository;
    @Mock DocumentRevisionRepository revisionRepository;
    @Mock AuditLogRepository auditLogRepository;
    @Mock UserAccountRepository userRepository;
    @Mock DocumentAuthorizationService authorization;
    @Mock(answer = Answers.RETURNS_DEEP_STUBS) Root<DocumentRecord> documentRoot;
    @Mock(answer = Answers.RETURNS_DEEP_STUBS) Root<DocumentRevisionRecord> revisionRoot;
    @Mock CriteriaQuery<Object> query;
    @Mock CriteriaBuilder cb;

    @Test
    void summary_restrictedPerson_countsOnlyThroughTheDocumentAndRevisionListFilters() {
        UserAccount user = user();
        when(authorization.canListAllDocuments(user)).thenReturn(false);
        when(documentRepository.count(any(Specification.class))).thenReturn(4L);
        when(revisionRepository.count(any(Specification.class))).thenReturn(1L);
        when(revisionRepository.findMyPendingTasks(eq(user.getId()), anySet(), anySet())).thenReturn(List.of());

        var summary = service().getSummary(user);

        assertThat(summary.totalEffectiveDocuments()).isEqualTo(4L);
        ArgumentCaptor<Specification<DocumentRecord>> documents = ArgumentCaptor.forClass(Specification.class);
        verify(documentRepository, times(2)).count(documents.capture());
        ArgumentCaptor<Specification<DocumentRevisionRecord>> revisions = ArgumentCaptor.forClass(Specification.class);
        verify(revisionRepository, times(3)).count(revisions.capture());
        documents.getAllValues().forEach(spec -> spec.toPredicate(documentRoot, query, cb));
        revisions.getAllValues().forEach(spec -> spec.toPredicate(revisionRoot, query, cb));
        verify(authorization, times(2)).documentListVisibilityPredicate(user, documentRoot, query, cb);
        verify(authorization, times(3)).revisionListVisibilityPredicate(user, revisionRoot, query, cb);
        verify(documentRepository, never()).count();
        verify(documentRepository, never()).countByStatus_Code(any());
        verify(revisionRepository, never()).countByStatus_Code(any());
    }

    @Test
    void summary_personWhoMayListEveryDocument_addsNoRowFilter() {
        UserAccount user = user();
        when(authorization.canListAllDocuments(user)).thenReturn(true);
        when(documentRepository.count(any(Specification.class))).thenReturn(7L);
        when(revisionRepository.findMyPendingTasks(eq(user.getId()), anySet(), anySet())).thenReturn(List.of());

        service().getSummary(user);

        ArgumentCaptor<Specification<DocumentRecord>> documents = ArgumentCaptor.forClass(Specification.class);
        verify(documentRepository, times(2)).count(documents.capture());
        documents.getAllValues().forEach(spec -> spec.toPredicate(documentRoot, query, cb));
        verify(authorization, never()).documentListVisibilityPredicate(any(), any(), any(), any());
    }

    private static UserAccount user() {
        UserAccount user = new UserAccount();
        user.setId(UUID.fromString("00000000-0000-0000-0000-000000000001"));
        return user;
    }

    @Test
    void recentActivity_oldRowWithoutActionOrEventTime_usesActionTypeAndWrittenTime() {
        var old = new com.eqms.entity.AuditLog();
        old.setEntityType("DOCUMENT");
        old.setActionType("CREATE");
        java.time.Instant written = java.time.Instant.parse("2026-08-11T01:54:10Z");
        old.setCreatedAt(written);
        when(auditLogRepository.findRecentSystemActivity()).thenReturn(List.of(old));

        var row = service().getRecentActivity().get(0);

        assertThat(row.action()).isEqualTo("CREATE");
        assertThat(row.eventTime()).isEqualTo(written);
    }

    private DashboardService service() {
        return new DashboardService(documentRepository, revisionRepository, auditLogRepository, userRepository, authorization, mock(EntityManager.class));
    }

    @Test void pendingWorkSearchIsBoundToCurrentUserAndLimitedAfterRepositoryFiltering() {
        UUID actor = UUID.randomUUID();
        var principal = new AuthenticatedUser(actor, UUID.randomUUID(), "user", "USER", Set.of());
        when(revisionRepository.findMyPendingTasksMatching(eq(actor), anySet(), anySet(), eq("literal!%!_!!"), org.mockito.ArgumentMatchers.any(org.springframework.data.domain.Pageable.class))).thenReturn(List.of());
        assertThat(service().getMyTasks(principal, "literal%_!")).isEmpty();
        var page = org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        verify(revisionRepository).findMyPendingTasksMatching(eq(actor), anySet(), anySet(), eq("literal!%!_!!"), page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(20);
        assertThat(page.getValue().getPageNumber()).isZero();
    }
}
