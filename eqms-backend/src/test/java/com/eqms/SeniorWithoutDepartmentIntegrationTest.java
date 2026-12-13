package com.eqms;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** V994: only the matrix and the job role of a senior management holder may have no department; every other one still needs it. */
@SpringBootTest
class SeniorWithoutDepartmentIntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void aMatrixOfADepartmentOrTheFactoryStillNeedsItsDepartment() {
        assertThatThrownBy(() -> jdbc.update("insert into training_matrices(id, department_id, code, scope) values (gen_random_uuid(), null, 'TM-NO-DEPT-1', 'DEPARTMENT')"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("insert into training_matrices(id, department_id, code, scope) values (gen_random_uuid(), null, 'TM-NO-DEPT-2', 'FACTORY')"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void aJobRoleWithoutDepartmentMustBeThatOfASeniorManagementHolder() {
        assertThatThrownBy(() -> jdbc.update("insert into training_job_roles(id, department_id, code, name) values (gen_random_uuid(), null, 'JR-NO-DEPT', 'No department role')"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(jdbc.queryForObject("select is_nullable from information_schema.columns where table_name = 'training_matrices' and column_name = 'department_id'", String.class)).isEqualTo("YES");
    }

    @Test
    void aPositionMayHaveNoDepartmentInTheDatabase() {
        assertThat(jdbc.queryForObject("select is_nullable from information_schema.columns where table_name = 'positions' and column_name = 'department_id'", String.class)).isEqualTo("YES");
    }
}
