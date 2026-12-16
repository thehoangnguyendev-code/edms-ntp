package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.service.EffectivePermissionService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Who may do what in Training Management (SDS-TR-001 section 8). Permissions come from the Access Profiles of the person, read each time (the one exception is
 * {@link #rememberCodes()}, for the length of one batch run); nothing is tied to a role name or an account. A permission applies to the person's own department unless the person also holds
 * {@code training.scope.all}.
 */
@Component
public class TrainingAccess {
    public static final String DENIED = "TRAINING_SCOPE_DENIED";
    /** Lets a person act on the data of every department, not only the own one. */
    public static final String SCOPE_ALL = "training.scope.all";
    /** Lets a person READ the data of every department; it never allows a step (THIET_KE_HAI_MUC_NHIN_THAY_2026_12_09). */
    public static final String SCOPE_VIEW_ALL = "training.scope.view_all";

    /** Shows the training status of the people in a senior management Position (DEC-TRAINING-2026-12-12-02). */
    public static final String SENIOR_STATUS_VIEW = "training.senior_status.view";

    private final EffectivePermissionService permissions;
    private final JdbcTemplate jdbc;

    public TrainingAccess(EffectivePermissionService permissions, JdbcTemplate jdbc) {
        this.permissions = permissions;
        this.jdbc = jdbc;
    }

    public Set<String> codes(UserAccount user) {
        if (user == null || user.getId() == null || user.getStatus() != UserStatus.Active) return Set.of();
        Map<UUID, Set<String>> memo = runMemo.get();
        if (memo == null) return permissions.getEffectivePermissionCodes(user);
        return memo.computeIfAbsent(user.getId(), id -> permissions.getEffectivePermissionCodes(user));
    }

    private final ThreadLocal<Map<UUID, Set<String>>> runMemo = new ThreadLocal<>();

    /** Open while a batch run lasts. */
    public interface Run extends AutoCloseable {
        @Override
        void close();
    }

    /**
     * For one batch run on this thread (the reminders): the permissions of each person are worked out once, not once for every object they are checked against. A request outside a run always
     * reads them again.
     */
    public Run rememberCodes() {
        if (runMemo.get() != null) return () -> { };
        runMemo.set(new HashMap<>());
        return runMemo::remove;
    }

    public boolean has(UserAccount user, String... anyOf) {
        Set<String> actual = codes(user);
        return Arrays.stream(anyOf).anyMatch(actual::contains);
    }

    /**
     * The person is named in the flow of this activity, so SOP.0003 gives them work on it: the trainer of a session (5.3.5 "Giảng viên chuẩn bị Tài liệu và nội dung"), one of the two chosen
     * approvers or a person given an approval step (5.3.5 "Trưởng đơn vị liên quan và Trưởng phòng QA xem xét và phê duyệt"), or the person who confirmed the attendee list (5.3.4). Such a person
     * reads that activity without the permission to view activities (owner 2026-12-04, option 1A); what they may change is still decided by the Hybrid engine.
     */
    public boolean namedInActivityFlow(UserAccount user, UUID activityId) {
        if (user == null || user.getId() == null || activityId == null || user.getStatus() != UserStatus.Active) return false;
        Integer n = jdbc.queryForObject("""
            select (select count(*) from training_sessions s where s.activity_id = ? and s.trainer_user_id = ?)
                 + (select count(*) from training_activity_approvers a where a.activity_id = ? and ? in (a.first_user_id, a.second_user_id))
                 + (select count(*) from training_approval_assignments g where g.object_type = 'TRAINING_ACTIVITY' and g.object_id = ? and g.assignee_user_id = ?)
                 + (select count(*) from training_activities t where t.id = ? and t.list_prepared_by = ?)
            """, Integer.class, activityId, user.getId(), activityId, user.getId(), activityId, user.getId(), activityId, user.getId());
        return n != null && n > 0;
    }

    /** The person may see the training status of senior management people (Compliance, Matrix Completion, Personnel Review). */
    public boolean seesSeniorStatus(UserAccount user) {
        return codes(user).contains(SENIOR_STATUS_VIEW);
    }

    /** Refuses unless the person holds at least one of the permissions. The refusal says nothing about the object. */
    public void require(UserAccount user, String... anyOf) {
        if (!has(user, anyOf)) throw new SecurityException(DENIED);
    }

    public boolean allDepartments(UserAccount user) {
        return codes(user).contains(SCOPE_ALL);
    }

    /** Reads every department: the permission to view all, or the older one that also allows acting. For lists, details and files; a step still uses {@link #inScope}. */
    public boolean readsAllDepartments(UserAccount user) {
        Set<String> held = codes(user);
        return held.contains(SCOPE_VIEW_ALL) || held.contains(SCOPE_ALL);
    }

    /** The department is in what the person may read. */
    public boolean inReadScope(UserAccount user, UUID departmentId) {
        if (readsAllDepartments(user)) return true;
        UUID own = departmentOf(user);
        return own != null && own.equals(departmentId);
    }

    public void requireReadScope(UserAccount user, UUID departmentId) {
        if (!inReadScope(user, departmentId)) throw new SecurityException(DENIED);
    }

    /** The department of the person (matched by name, as the user table keeps the department as text); null when it cannot be matched. */
    public UUID departmentOf(UserAccount user) {
        if (user == null || user.getDepartment() == null || user.getDepartment().isBlank()) return null;
        List<UUID> rows = jdbc.queryForList("select id from departments where lower(trim(name)) = lower(trim(?))", UUID.class, user.getDepartment());
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** The person belongs to the department itself; the permission to see every department does not count (a step that only the people of the department take). */
    public boolean inOwnDepartment(UserAccount user, UUID departmentId) {
        UUID own = departmentOf(user);
        return own != null && own.equals(departmentId);
    }

    public boolean inScope(UserAccount user, UUID departmentId) {
        if (allDepartments(user)) return true;
        UUID own = departmentOf(user);
        return own != null && own.equals(departmentId);
    }

    public void requireScope(UserAccount user, UUID departmentId) {
        if (!inScope(user, departmentId)) throw new SecurityException(DENIED);
    }
}
