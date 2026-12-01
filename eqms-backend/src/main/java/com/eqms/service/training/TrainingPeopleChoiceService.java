package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.DocumentAuthorizationService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The search for people that the screens which let a person choose people use (the people who were trained on paper in a Legacy Import, the recipients of a scheduled report): active users by name,
 * user name or employee ID, and the groups they belong to (business unit, department). It writes nothing. The people of a training are not chosen here: the author of a document does not know who must
 * be trained, the training matrix does (SOP.0003 5.3.1, 5.3.4), and the list of a training is made on the training activity.
 */
@Service
public class TrainingPeopleChoiceService {
    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final DocumentAuthorizationService documents;

    public TrainingPeopleChoiceService(JdbcTemplate jdbc, TrainingAccess access, DocumentAuthorizationService documents) {
        this.jdbc = jdbc;
        this.access = access;
        this.documents = documents;
    }

    @Transactional(readOnly = true)
    public com.eqms.dto.user.PageResponse<Map<String, Object>> queryPeople(UserAccount actor, String search,
            String businessUnit, String department, int page, int limit) {
        requireCanChoose(actor);
        String like = "%" + escapeLike((search == null ? "" : search.trim()).toLowerCase(Locale.ROOT)) + "%";
        String where = " where u.status='Active' and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(u.username) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.employee_code,'')) like eqms_fold(?) escape '\\')";
        List<Object> args = new ArrayList<>(List.of(like, like, like));
        if (businessUnit != null && !businessUnit.isBlank()) { where += " and u.business_unit=?"; args.add(businessUnit); }
        if (department != null && !department.isBlank()) { where += " and u.department=?"; args.add(department); }
        Long total = jdbc.queryForObject("select count(*) from app_users u" + where, Long.class, args.toArray());
        int safePage = Math.max(1, page);
        int size = Math.min(50, Math.max(1, limit));
        args.add(size);
        args.add((long) (safePage - 1) * size);
        var data = TrainingRows.camel(jdbc.queryForList("select u.id, u.full_name, u.username, u.email, u.employee_code, u.department, u.position, u.business_unit, u.avatar from app_users u"
                + where + " order by lower(u.full_name), u.id limit ? offset ?", args.toArray()));
        return new com.eqms.dto.user.PageResponse<>(data, new com.eqms.dto.user.PaginationResponse(safePage, size,
                total == null ? 0 : total, total == null ? 0 : (int) Math.ceil((double) total / size)));
    }

    private void requireCanChoose(UserAccount actor) {
        if (!(documents.canManageDocumentWorkspace(actor) || documents.canCreateDocument(actor) || access.has(actor, "training.activity.organize"))) throw new SecurityException(TrainingAccess.DENIED);
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    /** Active people by name or user name, in every department: a document is read across the company. Only what is needed to recognise the person. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> people(UserAccount actor, String search, int limit) {
        requireCanChoose(actor);
        String like = "%" + escapeLike((search == null ? "" : search.trim()).toLowerCase(Locale.ROOT)) + "%";
        return TrainingRows.camel(jdbc.queryForList("""
            select u.id, u.full_name, u.username, u.email, u.employee_code, u.department, u.position, u.business_unit, u.avatar from app_users u
             where u.status = 'Active' and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(u.username) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.employee_code,'')) like eqms_fold(?) escape '\\')
             order by u.full_name limit ?
            """, like, like, like, Math.min(Math.max(limit, 1), 50)));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> groups(UserAccount actor, String by) {
        requireCanChoose(actor);
        String column = column(by);
        return TrainingRows.camel(jdbc.queryForList("select " + column + " as name, count(*) as total from app_users where status='Active' and " + column + " is not null and trim(" + column + ") <> '' group by " + column + " order by " + column));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> inGroups(UserAccount actor, String by, List<String> names) {
        requireCanChoose(actor);
        String column = column(by);
        if (names == null || names.isEmpty()) return List.of();
        String marks = String.join(",", names.stream().map(n -> "?").toList());
        return TrainingRows.camel(jdbc.queryForList("select u.id, u.full_name, u.username, u.email, u.employee_code, u.department, u.position, u.business_unit, u.avatar from app_users u where u.status='Active' and u." + column
                + " in (" + marks + ") order by u.full_name limit 500", names.toArray()));
    }

    private static final Map<String, String> GROUP_COLUMNS = Map.of(
            "BUSINESS_UNIT", "business_unit",
            "DEPARTMENT", "department");

    private static String column(String by) {
        return com.eqms.util.SqlIdentifier.requireAllowed(by, GROUP_COLUMNS, "TRAINING_GROUP_INVALID");
    }
}
