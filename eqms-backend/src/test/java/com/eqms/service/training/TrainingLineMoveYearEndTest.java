package com.eqms.service.training;

import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import com.eqms.service.DistributedSchedulerLockService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Date;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** SOP.0003 5.3.6: a topic of December that was not completed moves to January of the next year (test case TC-TR-1023). */
class TrainingLineMoveYearEndTest {
    @Test
    void aDecemberLineMovesToJanuaryOfTheNextYearAndKeepsItsFirstMonth() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID line = UUID.randomUUID();
        Map<String, Object> row = new HashMap<>();
        row.put("id", line);
        row.put("requirement_id", UUID.randomUUID());
        row.put("planned_month", Date.valueOf("2026-12-01"));
        row.put("request_no", "REQ/2026-001");
        row.put("title", "GMP basics");
        when(jdbc.queryForList(contains("from training_requirement_lines"), any(Object[].class))).thenReturn(List.of(row));
        when(jdbc.update(contains("update training_requirement_lines"), any(Object[].class))).thenReturn(1);
        TrainingReminderScheduler scheduler = new TrainingReminderScheduler(jdbc, mock(UserAccountRepository.class), mock(TrainingNotifier.class), mock(DistributedSchedulerLockService.class),
                mock(TrainingRecipients.class), mock(TrainingImpactService.class), mock(TrainingApprovalService.class), mock(TrainingAccess.class), mock(AuditTrailService.class));

        ReflectionTestUtils.invokeMethod(scheduler, "linesMovedToNextMonth", LocalDate.of(2027, 1, 2));

        verify(jdbc).update(anyString(), eq(LocalDate.of(2027, 1, 1)), eq(LocalDate.of(2026, 12, 1)), anyString(), eq(line));
    }
}
