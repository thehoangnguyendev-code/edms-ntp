package com.eqms;

import com.eqms.dto.dashboard.DashboardDocumentTypeCountResponse;
import com.eqms.entity.UserAccount;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.DashboardService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Tag;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The dashboard's Document Control figures run against the real mapping and count only what the person could find in the
 * Document and Revision lists: everything for a person who may list every document, nothing for a new person who is neither
 * author, owner, participant nor in a department that grants records (DEC-DASH-2026-12-03-02 amendment 9).
 */
@SpringBootTest
@Transactional
class DashboardEffectiveDocumentsByTypeIntegrationTest {

    @Autowired private DashboardService dashboardService;
    @Autowired private DocumentRecordRepository documentRepository;
    @Autowired private UserAccountRepository userAccountRepository;

    private UserAccount admin() {
        return userAccountRepository.findByUsername("admin").orElseThrow();
    }

    @Test
    void personWhoSeesEveryDocument_rowsAddUpToTheEffectiveDocumentCountAndAreOrderedLargestFirst() {
        List<DashboardDocumentTypeCountResponse> rows = dashboardService.getEffectiveDocumentsByType(admin());

        long active = documentRepository.countByStatus_Code("ACTIVE");
        assertThat(rows.stream().mapToLong(DashboardDocumentTypeCountResponse::documents).sum()).isEqualTo(active);
        assertThat(dashboardService.getSummary(admin()).totalEffectiveDocuments()).isEqualTo(active);
        assertThat(dashboardService.getSummary(admin()).totalDocuments()).isEqualTo(documentRepository.count());
        assertThat(rows).extracting(DashboardDocumentTypeCountResponse::documents).isSortedAccordingTo(java.util.Comparator.reverseOrder());
        assertThat(rows).allSatisfy(row -> {
            assertThat(row.documents()).isPositive();
            assertThat(row.typeId()).isNotNull();
            assertThat(row.name()).isNotBlank();
        });
        assertThat(rows).extracting(DashboardDocumentTypeCountResponse::typeId).doesNotHaveDuplicates();
    }

    @Test
    @Tag("needs-seeded-data")
    void personWithNoDocumentAccess_seesNoDocumentControlFigures() {
        assertThat(documentRepository.countByStatus_Code("ACTIVE")).as("DEV has effective documents to hide").isPositive();
        UserAccount outsider = new UserAccount();
        outsider.setUsername("dash.outsider." + UUID.randomUUID());
        outsider.setEmail(UUID.randomUUID() + "@example.test");
        outsider.setFullName("Dashboard outsider fixture");
        outsider.setRoleName("USER");
        outsider.setPasswordHash(new BCryptPasswordEncoder().encode(UUID.randomUUID().toString()));
        userAccountRepository.saveAndFlush(outsider);

        var summary = dashboardService.getSummary(outsider);

        assertThat(summary.totalDocuments()).isZero();
        assertThat(summary.totalEffectiveDocuments()).isZero();
        assertThat(summary.pendingReview()).isZero();
        assertThat(summary.pendingApproval()).isZero();
        assertThat(summary.pendingTraining()).isZero();
        assertThat(summary.myPendingTasks()).isZero();
        assertThat(dashboardService.getEffectiveDocumentsByType(outsider)).isEmpty();
    }
}
