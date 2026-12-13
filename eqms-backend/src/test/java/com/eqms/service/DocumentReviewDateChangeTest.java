package com.eqms.service;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.DocumentStatusDefinition;
import com.eqms.entity.UserAccount;
import com.eqms.util.DateTimeFormatUtils;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Owner 2026-12-14: Document Control can bring the Review Date of an effective document forward (never past Valid Until), signed, with a reason; no revision is opened for it. */
class DocumentReviewDateChangeTest {

    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final DocumentAuthorizationService authorization = mock(DocumentAuthorizationService.class);
    private final ElectronicSignatureService signatures = mock(ElectronicSignatureService.class);
    private final AuditTrailService audit = mock(AuditTrailService.class);
    private final EntityManager entityManager = mock(EntityManager.class);
    private final DocumentPeriodicReviewService service = new DocumentPeriodicReviewService(jdbc, authorization, signatures, audit);
    private final UserAccount officer = new UserAccount();
    private final UUID id = UUID.randomUUID();
    private final LocalDate today = LocalDate.now(DateTimeFormatUtils.ZONE);
    private final LocalDate validUntil = today.plusYears(2);
    private final DocumentRecord document = mock(DocumentRecord.class);

    @BeforeEach
    void setUp() {
        officer.setId(UUID.randomUUID());
        ReflectionTestUtils.setField(service, "entityManager", entityManager);
        when(entityManager.find(DocumentRecord.class, id, LockModeType.PESSIMISTIC_WRITE)).thenReturn(document);
        DocumentStatusDefinition active = mock(DocumentStatusDefinition.class);
        when(active.getCode()).thenReturn("ACTIVE");
        org.mockito.Mockito.doReturn(active).when(document).getStatus();
        when(document.getValidUntil()).thenReturn(validUntil);
        when(document.getReviewDate()).thenReturn(validUntil);
        when(document.getDocumentNumber()).thenReturn("SOP.0016");
        when(document.getDocumentName()).thenReturn("Gowning");
        when(authorization.canManageDocumentWorkspace(officer)).thenReturn(true);
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenReturn(new ElectronicSignature());
    }

    private DocumentPeriodicReviewService.ReviewDateRequest request(LocalDate date, String reason) {
        return new DocumentPeriodicReviewService.ReviewDateRequest(date.toString(), reason, "token");
    }

    @Test
    void theOfficerBringsTheReviewDateForwardWithASignatureAndAnAuditRecord() {
        LocalDate sooner = today.plusMonths(6);

        assertThat(service.changeReviewDate(officer, id, request(sooner, "A new regulation"))).containsEntry("reviewDate", sooner.toString());

        verify(jdbc).update(contains("set review_date = ?"), eq(java.sql.Date.valueOf(sooner)), eq(id));
        verify(signatures).createEntitySignature(eq("documents"), eq(id), eq("SOP.0016"), eq(officer), eq("token"), eq("REVIEW_DATE_CHANGED"), anyString(), eq("A new regulation"),
                eq(DateTimeFormatUtils.formatDate(validUntil)), eq(DateTimeFormatUtils.formatDate(sooner)));
        verify(audit).logAs(eq(officer), eq("DOCUMENT"), eq("SOP.0016 - Gowning"), eq(id), eq("UPDATE"), any(), any(), contains("A new regulation"), any());
    }

    @Test
    void onlyDocumentControlMayChangeIt() {
        when(authorization.canManageDocumentWorkspace(officer)).thenReturn(false);
        assertThatThrownBy(() -> service.changeReviewDate(officer, id, request(today.plusMonths(1), "x"))).isInstanceOf(AccessDeniedException.class);
        verify(jdbc, never()).update(anyString(), any(), any());
    }

    @Test
    void theDateCannotPassValidUntilNorLieInThePast() {
        assertThatThrownBy(() -> service.changeReviewDate(officer, id, request(validUntil.plusDays(1), "x"))).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Valid Until");
        assertThatThrownBy(() -> service.changeReviewDate(officer, id, request(today.minusDays(1), "x"))).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("past");
        verify(jdbc, never()).update(anyString(), any(), any());
    }

    @Test
    void aReasonAndASignatureAreRequired() {
        assertThatThrownBy(() -> service.changeReviewDate(officer, id, request(today.plusMonths(1), "  "))).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("reason");
        assertThatThrownBy(() -> service.changeReviewDate(officer, id, new DocumentPeriodicReviewService.ReviewDateRequest(today.plusMonths(1).toString(), "x", null)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("signature");
        verify(jdbc, never()).update(anyString(), any(), any());
    }

    @Test
    void anUnchangedDateIsRefused() {
        assertThatThrownBy(() -> service.changeReviewDate(officer, id, request(validUntil, "x"))).isInstanceOf(IllegalArgumentException.class);
        verify(jdbc, never()).update(anyString(), any(), any());
    }
}
