package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** The list of prints and e-mails of the personal training records (SOP.0003 5.3.10, owner 2026-12-04): permission, department scope, filters as parameters, fixed sort expressions. */
class TrainingRecordDeliveryPageTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final TrainingAccess access = mock(TrainingAccess.class);
    private final UserAccount actor = mock(UserAccount.class);
    private final TrainingRecordDeliveryService service = new TrainingRecordDeliveryService(jdbc, null, null, null, null, access);

    @BeforeEach
    void setUp() {
        when(jdbc.queryForObject(anyString(), eq(Long.class), any(Object[].class))).thenReturn(0L);
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenReturn(List.of());
    }

    private String[] pageCall() {
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Object[]> args = ArgumentCaptor.forClass(Object[].class);
        verify(jdbc).queryForList(sql.capture(), args.capture());
        return new String[] {sql.getValue(), Arrays.toString(args.getValue())};
    }

    @Test
    void withoutTheExportPermissionNothingIsRead() {
        doThrow(new AccessDeniedException("no")).when(access).require(actor, "training.record.export");
        assertThatThrownBy(() -> service.page(actor, null, null, null, null, null, 1, 10)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    void aPersonWithoutTheScopeOfAllDepartmentsSeesOnlyTheirDepartment() {
        when(access.allDepartments(actor)).thenReturn(false);
        when(actor.getDepartment()).thenReturn("QC");
        service.page(actor, null, null, null, null, null, 1, 10);
        String[] call = pageCall();
        assertThat(call[0]).contains("lower(trim(coalesce(u.department,''))) = lower(trim(?))");
        assertThat(call[1]).contains("QC");
    }

    @Test
    void filtersAreParametersAndAnUnknownKindIsIgnored() {
        when(access.allDepartments(actor)).thenReturn(true);
        Map<String, Object> result = service.page(actor, "50%", "EMAILED", 2025, null, null, 1, 10);
        String[] call = pageCall();
        assertThat(call[0]).contains("d.kind = ?").contains("d.record_year = ?").contains("escape").doesNotContain("EMAILED").doesNotContain("50");
        assertThat(call[1]).contains("EMAILED").contains("2025").contains("%50\\%%");
        assertThat(result).containsKeys("data", "pagination");

        clearInvocations(jdbc);
        service.page(actor, null, "DELETED", null, null, null, 1, 10);
        assertThat(pageCall()[0]).doesNotContain("d.kind = ?");
    }

    @Test
    void anUnknownSortFallsBackToTheDateAndThePageSizeIsCapped() {
        when(access.allDepartments(actor)).thenReturn(true);
        service.page(actor, null, null, null, "id; drop table x", "sideways", 0, 5000);
        String[] call = pageCall();
        assertThat(call[0]).contains("order by d.done_at desc").doesNotContain("drop table");
        assertThat(call[1]).endsWith("100, 0]");
    }
}
