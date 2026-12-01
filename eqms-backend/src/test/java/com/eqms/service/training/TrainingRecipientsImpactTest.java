package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Who is told that a document waits for the assessment of its impact on the matrix (SOP.0003 5.3.1): the Department Head, and the people who may assess when the head cannot. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingRecipientsImpactTest {

    @Mock JdbcTemplate jdbc;
    @Mock UserAccountRepository users;
    @Mock TrainingAccess access;

    private final UUID department = UUID.randomUUID();
    private TrainingRecipients recipients;

    @BeforeEach
    void setUp() {
        recipients = new TrainingRecipients(jdbc, users, access);
        when(jdbc.queryForList(contains("select name from departments where id=?"), eq(String.class), eq(department))).thenReturn(List.of("Quality Assurance"));
    }

    private UserAccount user(UUID id, UserStatus status) {
        UserAccount user = mock(UserAccount.class);
        when(user.getId()).thenReturn(id);
        when(user.getStatus()).thenReturn(status);
        when(users.findById(id)).thenReturn(Optional.of(user));
        return user;
    }

    private void head(UUID id) {
        when(jdbc.queryForList(contains("select department_head_id from departments where id=?"), eq(UUID.class), eq(department))).thenReturn(Collections.singletonList(id));
    }

    private void people(UUID... ids) {
        when(jdbc.queryForList(contains("from app_users where status='Active' and lower(trim(department))"), eq(UUID.class), any(Object[].class))).thenReturn(List.of(ids));
    }

    @Test
    void theDepartmentHeadIsToldWithoutNeedingAnyPermissionOfTraining() {
        UUID headId = UUID.randomUUID(), clerkId = UUID.randomUUID();
        UserAccount head = user(headId, UserStatus.Active);
        UserAccount clerk = user(clerkId, UserStatus.Active);
        head(headId);
        people(headId, clerkId);
        when(access.has(head, "training.matrix.manage")).thenReturn(true);
        when(access.has(clerk, "training.matrix.manage")).thenReturn(true);

        // the head can assess, so the head is enough: nobody else is bothered
        assertThat(recipients.impactAssessors(department)).containsExactly(head);
    }

    @Test
    void whenTheHeadCannotAssessThePeopleWhoCanAreToldAsWell() {
        UUID headId = UUID.randomUUID(), clerkId = UUID.randomUUID();
        UserAccount head = user(headId, UserStatus.Active);
        UserAccount clerk = user(clerkId, UserStatus.Active);
        head(headId);
        people(headId, clerkId);
        when(access.has(head, "training.matrix.manage")).thenReturn(false);
        when(access.has(clerk, "training.matrix.manage")).thenReturn(true);

        assertThat(recipients.impactAssessors(department)).containsExactly(head, clerk);
    }

    @Test
    void aDepartmentWithoutAnActiveHeadIsToldThroughThePeopleWhoCanAssess() {
        UUID headId = UUID.randomUUID(), clerkId = UUID.randomUUID();
        user(headId, UserStatus.Suspended);
        UserAccount clerk = user(clerkId, UserStatus.Active);
        head(headId);
        people(clerkId);
        when(access.has(clerk, "training.matrix.manage")).thenReturn(true);

        assertThat(recipients.impactAssessors(department)).containsExactly(clerk);
    }

    @Test
    void aDepartmentWithNoHeadAtAllAndNobodyWhoCanAssessTellsNobodyAndDoesNotFail() {
        head(null);
        people();

        assertThat(recipients.impactAssessors(department)).isEmpty();
        assertThat(recipients.impactAssessors(null)).isEmpty();
    }
}
