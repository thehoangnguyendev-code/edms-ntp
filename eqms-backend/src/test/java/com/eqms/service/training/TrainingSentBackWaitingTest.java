package com.eqms.service.training;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** "Waiting for me" also holds what was sent back to the person: it is theirs to correct until they send it again. Real database. */
@SpringBootTest
@Transactional
class TrainingSentBackWaitingTest {
    @Autowired JdbcTemplate jdbc;

    private UUID me;
    private UUID other;
    private UUID department;

    private void people() {
        List<UUID> users = jdbc.queryForList("select id from app_users order by id limit 2", UUID.class);
        List<UUID> departments = jdbc.queryForList("select id from departments limit 1", UUID.class);
        assumeTrue(users.size() == 2 && !departments.isEmpty(), "needs two users and a department");
        me = users.get(0);
        other = users.get(1);
        department = departments.get(0);
    }

    private static String shortCode() { return UUID.randomUUID().toString().substring(0, 8); }

    @Test
    void aRejectedRequirementWaitsForItsPreparerUntilItIsSentAgain() {
        people();
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_requirements(id, request_no, year, kind, department_id, status, due_by, prepared_by, reject_reason) values (?,?,2026,'ANNUAL',?,'DRAFT',current_date,?,'fix it')",
                id, "SB-" + shortCode(), department, me);
        String sql = "select count(*) from training_requirements r where r.id = ? and " + TrainingWaiting.requirement("r");

        assertThat(jdbc.queryForObject(sql, Long.class, id, me, me)).isEqualTo(1);
        assertThat(jdbc.queryForObject(sql, Long.class, id, other, other)).isZero();
        jdbc.update("update training_requirements set status='PENDING_REVIEW', reject_reason=null where id=?", id);
        assertThat(jdbc.queryForObject(sql, Long.class, id, me, me)).isZero();
    }

    @Test
    void aRejectedMatrixVersionWaitsForItsPreparer() {
        people();
        UUID matrix = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, code, department_id) values (?,?,?)", matrix, "SB-" + shortCode(), department);
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status, prepared_by, reject_reason) values (?,?,1,'DRAFT',?,'fix it')", UUID.randomUUID(), matrix, me);
        String sql = "select count(*) from training_matrices m where m.id = ? and " + TrainingWaiting.matrix("m.id");

        assertThat(jdbc.queryForObject(sql, Long.class, matrix, me, me)).isEqualTo(1);
        assertThat(jdbc.queryForObject(sql, Long.class, matrix, other, other)).isZero();
    }

    @Test
    void rejectedContentWaitsForTheOrganizerUntilItIsSubmittedAgain() {
        people();
        UUID id = UUID.randomUUID();
        String number = "SB-" + shortCode();
        jdbc.update("insert into training_activities(id, training_number, base_number, organizer_department_id, year, serial, kind, status, created_by) values (?,?,?,?,2026,?,'INITIAL','PLANNED',?)",
                id, number, number, department, 900000, me);
        jdbc.update("insert into training_approval_assignments(id, object_type, object_id, step_code, assignee_user_id, assigned_at, status, reason) values (?,'TRAINING_ACTIVITY',?,'CONTENT_APPROVE_FIRST',?, now() - interval '2 hours','CANCELLED','wrong test')",
                UUID.randomUUID(), id, other);
        String sql = "select count(*) from training_activities t where t.id = ? and " + TrainingWaiting.activity("t.id");

        assertThat(jdbc.queryForObject(sql, Long.class, id, me, me, me, me)).isEqualTo(1);
        assertThat(jdbc.queryForObject(sql, Long.class, id, other, other, other, other)).isZero();
        jdbc.update("insert into training_approval_assignments(id, object_type, object_id, step_code, assignee_user_id, assigned_at) values (?,'TRAINING_ACTIVITY',?,'CONTENT_APPROVE_FIRST',?, now())",
                UUID.randomUUID(), id, other);
        jdbc.update("update training_activities set status='PENDING_APPROVAL' where id=?", id);
        assertThat(jdbc.queryForObject(sql, Long.class, id, me, me, me, me)).isZero();
    }
}
