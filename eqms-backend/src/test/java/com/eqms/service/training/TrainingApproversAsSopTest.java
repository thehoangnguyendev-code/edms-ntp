package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * SOP.0003 5.3.5: "Trưởng đơn vị liên quan và Trưởng phòng QA xem xét và phê duyệt" (flow chart: QM). The check only decides the notice; two different people always approve.
 * Owner 2026-12-04, option A: when the head of the unit is the head of QA or the Quality Manager, that person with any other eligible person is as the SOP expects.
 */
class TrainingApproversAsSopTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final TrainingAccess access = mock(TrainingAccess.class);
    private final TrainingSettingsService settings = mock(TrainingSettingsService.class);
    private final UserAccountRepository users = mock(UserAccountRepository.class);
    private TrainingActivityService service;

    private final UUID qcDept = UUID.randomUUID(), qaDept = UUID.randomUUID();
    private final UUID headQc = UUID.randomUUID(), headQa = UUID.randomUUID(), qm = UUID.randomUUID(), other = UUID.randomUUID(), another = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new TrainingActivityService(jdbc, access, null, null, settings, null, null, users, null, null, null, null, null, null);
        when(settings.qaDepartmentId()).thenReturn(qaDept);
        when(jdbc.queryForList(anyString(), eq(UUID.class), eq(qcDept))).thenReturn(List.of(headQc));
        when(jdbc.queryForList(anyString(), eq(UUID.class), eq(qaDept))).thenReturn(List.of(headQa));
        for (UUID id : List.of(headQc, headQa, qm, other, another)) {
            UserAccount person = mock(UserAccount.class);
            when(users.findById(id)).thenReturn(Optional.of(person));
            when(access.codes(person)).thenReturn(id.equals(qm) ? Set.of("training.quality_manager") : Set.of());
        }
    }

    private boolean asSop(UUID organizerDepartment, UUID first, UUID second) {
        Boolean result = ReflectionTestUtils.invokeMethod(service, "approversAsSopExpects", Map.<String, Object>of("organizer_department_id", organizerDepartment), first, second);
        return Boolean.TRUE.equals(result);
    }

    @Test
    void headOfTheUnitWithTheHeadOfQaOrTheQualityManagerInEitherOrder() {
        assertThat(asSop(qcDept, headQc, headQa)).isTrue();
        assertThat(asSop(qcDept, headQa, headQc)).isTrue();
        assertThat(asSop(qcDept, headQc, qm)).isTrue();
        assertThat(asSop(qcDept, qm, headQc)).isTrue();
    }

    @Test
    void withoutTheHeadOfTheUnitOrWithoutQaItIsANotice() {
        assertThat(asSop(qcDept, headQa, qm)).isFalse();
        assertThat(asSop(qcDept, headQc, other)).isFalse();
        assertThat(asSop(qcDept, other, another)).isFalse();
    }

    @Test
    void whenQaOrganizesTheHeadOfQaHoldsBothRolesAndAnyOtherEligiblePersonCompletesThePair() {
        assertThat(asSop(qaDept, headQa, other)).isTrue();
        assertThat(asSop(qaDept, other, headQa)).isTrue();
        assertThat(asSop(qaDept, other, another)).isFalse();
    }
}
