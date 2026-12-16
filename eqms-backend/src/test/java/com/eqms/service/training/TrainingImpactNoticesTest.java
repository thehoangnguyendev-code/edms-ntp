package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The e-mails that tell a department that a document is distributed to it and waits for the assessment of its impact on the training matrix (SOP.0003 5.3.1): once for each line and person. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingImpactNoticesTest {

    @Mock JdbcTemplate jdbc;
    @Mock TrainingRecipients recipients;
    @Mock TrainingNotifier notifier;

    private final UUID qaLine = UUID.randomUUID();
    private final UUID productionLine = UUID.randomUUID();
    private final UUID qa = UUID.randomUUID();
    private final UUID production = UUID.randomUUID();
    private final UserAccount qaHead = mock(UserAccount.class);
    private final UserAccount productionHead = mock(UserAccount.class);
    private TrainingImpactNotices notices;

    private Map<String, Object> row(UUID department, String name) {
        return Map.of("department_id", department, "department_name", name, "document_number", "SOP.10500", "document_name", "Cleaning of rooms", "revision_number", "01");
    }

    @BeforeEach
    void setUp() {
        notices = new TrainingImpactNotices(jdbc, recipients, notifier);
        when(jdbc.queryForList(contains("from document_distribution dd join documents doc"), eq(qaLine))).thenReturn(List.of(row(qa, "Quality Assurance")));
        when(jdbc.queryForList(contains("from document_distribution dd join documents doc"), eq(productionLine))).thenReturn(List.of(row(production, "Production")));
        when(recipients.impactAssessors(qa)).thenReturn(List.of(qaHead));
        when(recipients.impactAssessors(production)).thenReturn(List.of(productionHead));
    }

    @Test
    void eachDepartmentOfTheListIsToldOnceForTheLineWithAKeyThatMakesItOnce() {
        int told = notices.required(List.of(qaLine, productionLine));

        assertThat(told).isEqualTo(2);
        verify(notifier).sendKeyed(eq("TRAINING_IMPACT_ASSESSMENT_REQUIRED"), eq(qaHead), eq(null), eq("Training: assess impact"), argThat((String body) -> body.contains("SOP.10500") && body.contains("is distributed to Quality Assurance")),
                eq("TRAINING_DOCUMENT_IMPACT_LINE"), eq(qaLine), eq("impact-required:" + qaLine), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        verify(notifier).sendKeyed(eq("TRAINING_IMPACT_ASSESSMENT_REQUIRED"), eq(productionHead), eq(null), anyString(), contains("is distributed to Production"),
                eq("TRAINING_DOCUMENT_IMPACT_LINE"), eq(productionLine), eq("impact-required:" + productionLine), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void theRevisionThatWaitsForItsApprovalGetsTheStrongerReminderWithItsOwnKey() {
        int told = notices.blocking(List.of(productionLine));

        assertThat(told).isEqualTo(1);
        verify(notifier).sendKeyed(eq("TRAINING_IMPACT_ASSESSMENT_OVERDUE"), eq(productionHead), eq(null), eq("Training: assessment overdue"),
                contains("approval of SOP.10500 - Cleaning of rooms (revision 01) cannot be completed"), eq("TRAINING_DOCUMENT_IMPACT_LINE"), eq(productionLine), eq("impact-overdue:" + productionLine), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        verify(notifier, never()).sendKeyed(eq("TRAINING_IMPACT_ASSESSMENT_REQUIRED"), any(), any(), anyString(), anyString(), anyString(), any(), anyString(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void nothingIsSentForATemplateOrAnUnknownLineOrWhenNoLineIsLeftToTell() {
        UUID unknown = UUID.randomUUID();
        when(jdbc.queryForList(contains("from document_distribution dd join documents doc"), eq(unknown))).thenReturn(List.of());

        assertThat(notices.required(List.of(unknown))).isZero();
        assertThat(notices.required(List.of())).isZero();
        assertThat(notices.blocking(null)).isZero();
        verify(notifier, never()).sendKeyed(anyString(), any(), any(), anyString(), anyString(), anyString(), any(), anyString(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void aDepartmentWithNobodyToTellIsSkippedWithoutFailing() {
        when(recipients.impactAssessors(production)).thenReturn(List.of());

        assertThat(notices.required(List.of(productionLine, qaLine))).isEqualTo(1);
    }
}
