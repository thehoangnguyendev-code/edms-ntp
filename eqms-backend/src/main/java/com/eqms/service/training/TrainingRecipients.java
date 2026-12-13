package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Who has to be told: the active people of a department who hold a permission (the unit head, the training coordinator). The permission is read each time from the
 * Access Profiles through {@link TrainingAccess}; nothing is tied to a role name. The people of a department are those whose department text matches its name, as everywhere else in Training.
 */
@Component
public class TrainingRecipients {
    private final JdbcTemplate jdbc;
    private final UserAccountRepository users;
    private final TrainingAccess access;

    public TrainingRecipients(JdbcTemplate jdbc, UserAccountRepository users, TrainingAccess access) {
        this.jdbc = jdbc;
        this.users = users;
        this.access = access;
    }

    /** Active people of the department who hold the permission. A permission held for all departments (training.scope.all) is not enough: the person must belong to the department. */
    public List<UserAccount> holders(String permission, UUID departmentId) {
        List<UserAccount> out = new ArrayList<>();
        if (departmentId == null) return out;
        List<String> names = jdbc.queryForList("select name from departments where id=?", String.class, departmentId);
        if (names.isEmpty()) return out;
        for (UUID id : jdbc.queryForList("select id from app_users where status='Active' and lower(trim(department)) = lower(trim(?))", UUID.class, names.getFirst())) {
            users.findById(id).filter(user -> access.has(user, permission)).ifPresent(out::add);
        }
        return out;
    }

    /** Active people who hold the permission, whatever their department (the preparers of the senior management matrices). */
    public List<UserAccount> holdersAnywhere(String permission) {
        List<UserAccount> out = new ArrayList<>();
        for (UUID id : jdbc.queryForList("select id from app_users where status='Active'", UUID.class)) {
            users.findById(id).filter(user -> access.has(user, permission)).ifPresent(out::add);
        }
        return out;
    }

    /**
     * Who is told that a document waits for the assessment of its impact on the matrix of a department (SOP.0003 5.3.1, owner decision 2026-11-28): the Department Head, who builds the matrix
     * (section 3). When the department has no active head, or the head does not hold the permission to assess, the people of the department who do are told as well, so that the notice
     * always reaches someone who can act on it. The head needs no permission to be told.
     */
    public List<UserAccount> impactAssessors(UUID departmentId) {
        List<UserAccount> out = new ArrayList<>();
        if (departmentId == null) return out;
        UUID headId = jdbc.queryForList("select department_head_id from departments where id=?", UUID.class, departmentId).stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
        UserAccount head = headId == null ? null : users.findById(headId).filter(user -> user.getStatus() == UserStatus.Active).orElse(null);
        if (head != null) out.add(head);
        if (head == null || !access.has(head, "training.matrix.manage")) {
            for (UserAccount holder : holders("training.matrix.manage", departmentId)) {
                if (out.stream().noneMatch(known -> known.getId().equals(holder.getId()))) out.add(holder);
            }
        }
        return out;
    }
    /**
     * The people who receive the lists of a training and confirm it (Document Control, owner decision 2026-11-28; the permission {@code training.activity.close} is given to the Document Control
     * profile): active people who hold it and may act on the department. The permission to see every department (training.scope.all) is what lets a person of another department act.
     */
    public List<UserAccount> closers(UUID departmentId) {
        List<UserAccount> out = new ArrayList<>();
        for (UUID id : jdbc.queryForList("select id from app_users where status='Active'", UUID.class)) {
            users.findById(id).filter(user -> access.has(user, "training.activity.close") && (departmentId == null || access.inScope(user, departmentId))).ifPresent(out::add);
        }
        return out;
    }
}
