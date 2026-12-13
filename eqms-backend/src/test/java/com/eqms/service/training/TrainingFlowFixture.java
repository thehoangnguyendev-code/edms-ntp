package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.UUID;

/** Departments, positions and people with exactly the permissions a test gives them, on the Testcontainers database. */
final class TrainingFlowFixture {
    private final JdbcTemplate jdbc;
    private final UserAccountRepository users;

    TrainingFlowFixture(JdbcTemplate jdbc, UserAccountRepository users) {
        this.jdbc = jdbc;
        this.users = users;
    }

    UUID department() {
        UUID id = UUID.randomUUID();
        String tag = tag();
        jdbc.update("insert into departments(id, code, name, is_active, created_at, updated_at) values (?,?,?,true,now(),now())", id, "T" + tag, "Test department " + tag);
        return id;
    }

    UUID position(UUID department, boolean senior) {
        UUID id = UUID.randomUUID();
        String tag = tag();
        jdbc.update("insert into training_job_roles(id, department_id, code, name, senior_management) values (?,?,?,?,?)", id, department, "P" + tag, "Test position " + tag, senior);
        return id;
    }

    /** A job title of the Positions dictionary. */
    UUID jobTitle(UUID department, boolean senior) {
        UUID id = UUID.randomUUID();
        String tag = tag();
        jdbc.update("insert into positions(id, department_id, code, name, senior_management, is_active, created_at, updated_at) values (?,?,?,?,?,true,now(),now())",
                id, department, "J" + tag, "Test title " + tag, senior);
        return id;
    }

    /** What the account of the person says their job title is. */
    UserAccount holding(UserAccount person, UUID jobTitle) {
        // the tick of the account is pre-filled from the job title, as the user screen does it
        jdbc.update("update app_users set position = p.name, senior_management = p.senior_management from positions p where p.id = ? and app_users.id = ?", jobTitle, person.getId());
        return users.findById(person.getId()).orElseThrow();
    }

    /** An active person of the department who holds the permissions through an access profile of their own. */
    UserAccount user(UUID department, String... permissions) {
        UUID id = UUID.randomUUID(), profile = UUID.randomUUID(), set = UUID.randomUUID();
        String tag = tag();
        jdbc.update("""
                insert into app_users select (jsonb_populate_record(null::app_users, to_jsonb(a) || jsonb_build_object(
                       'id', ?::text, 'username', ?::text, 'email', ?::text, 'employee_code', ?::text, 'full_name', ?::text, 'department_id', ?::text, 'department', (select name from departments where id = ?)))).*
                  from app_users a where a.username = 'admin'
                """, id.toString(), "t" + tag, "t" + tag + "@example.test", "E" + tag, "Test person " + tag, department.toString(), department);
        jdbc.update("insert into roles(id, code, name, is_system, is_active, type) values (?,?,?,false,true,'CUSTOM')", profile, "AP_T" + tag, "Test profile " + tag);
        jdbc.update("insert into permission_sets(id, code, name) values (?,?,?)", set, "PS_T" + tag, "Test set " + tag);
        for (String code : permissions) jdbc.update("insert into permission_set_items(permission_set_id, permission_id) select ?, p.id from permissions p where p.code = ?", set, code);
        jdbc.update("insert into access_profile_permission_sets(access_profile_id, permission_set_id, assigned_at) values (?,?,now())", profile, set);
        jdbc.update("insert into user_access_profiles(user_id, access_profile_id, assigned_at) values (?,?,now())", id, profile);
        return users.findById(id).orElseThrow();
    }

    private static String tag() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }
}
