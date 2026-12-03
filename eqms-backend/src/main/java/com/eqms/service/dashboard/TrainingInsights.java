package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.dto.dashboard.DashboardInsightResponse.Item;
import com.eqms.entity.UserAccount;
import com.eqms.service.dashboard.DashboardInsightService.Card;
import com.eqms.service.dashboard.DashboardInsightService.Insight;
import com.eqms.service.training.TrainingAccess;
import com.eqms.service.training.TrainingActivityService;
import com.eqms.service.training.TrainingComplianceService;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Training Management cards. Compliance figures come from the Training Compliance screen's own service (the person's department, or any
 * department for those who may see all). Activity, session and participant figures keep to the activities the person may open in the
 * Training Activities list: the organiser department, or every department with the all-departments permission, and the activities with
 * people of a department the person heads (the same condition as {@link TrainingActivityService#list}).
 */
@Component
public class TrainingInsights implements DashboardInsightService.Source {

    private static final String MODULE = "Training Management";
    private static final String LIVE = "('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION')";
    private static final String ATTENDED = "('ATTENDED','ONLINE','READ_CONFIRMED')";
    /** Fixed windows (owner decision 2026-12-03). */
    static final int SESSION_DAYS = 7;
    static final int CERTIFICATE_DAYS = 60;
    private static final int ROWS = 5;

    private final TrainingComplianceService compliance;
    private final TrainingActivityService activities;
    private final TrainingAccess access;
    private final JdbcTemplate jdbc;

    public TrainingInsights(TrainingComplianceService compliance, TrainingActivityService activities, TrainingAccess access, JdbcTemplate jdbc) {
        this.compliance = compliance;
        this.activities = activities;
        this.access = access;
        this.jdbc = jdbc;
    }

    @Override
    public List<Card> cards() {
        List<String> complianceView = List.of("training.compliance.view");
        List<String> activityView = List.of("training.activity.view");
        return List.of(
                new Card("training-compliance", MODULE, complianceView, this::complianceRate),
                new Card("training-gaps", MODULE, complianceView, this::gaps),
                new Card("training-sessions-upcoming", MODULE, activityView, this::upcomingSessions),
                new Card("training-absent-makeup", MODULE, activityView, this::absent),
                new Card("training-failed-retraining", MODULE, activityView, this::failed),
                new Card("training-self-reading", MODULE, activityView, this::selfReading),
                new Card("training-pending-approval", MODULE, activityView, this::pendingApproval),
                new Card("training-matrix-gaps", MODULE, complianceView, this::matrixGaps),
                new Card("training-certificates-expiring", MODULE, List.of("settings.user.view"), user -> certificates())
        );
    }

    private static LocalDate today() {
        return LocalDate.now(DateTimeFormatUtils.ZONE);
    }

    private static long number(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }

    /** The compliance summary of the person's department, or null when the person belongs to no department of the dictionary. */
    private Map<String, Object> summary(UserAccount user) {
        try {
            return compliance.summary(user, null);
        } catch (IllegalArgumentException noDepartment) {
            if ("TRAINING_DEPARTMENT_REQUIRED".equals(noDepartment.getMessage())) return null;
            throw noDepartment;
        }
    }

    private static DashboardInsightResponse noDepartment(String key) {
        return Insight.of(key).bucket("NO_DEPARTMENT", 0).build();
    }

    /** Share of the required trainings done, in the person's department, with the positions that lag most. */
    DashboardInsightResponse complianceRate(UserAccount user) {
        Map<String, Object> summary = summary(user);
        if (summary == null) return noDepartment("training-compliance");
        long required = number(summary.get("required"));
        long ok = number(summary.get("ok"));
        Insight insight = Insight.of("training-compliance").value(ok).total(required).percent(DashboardInsightService.percentOf(ok, required));
        if (summary.get("positions") instanceof List<?> positions) {
            positions.stream().limit(ROWS).forEach(row -> {
                if (row instanceof Map<?, ?> position) {
                    insight.item(new Item("POSITION", String.valueOf(position.get("name")), number(position.get("percentTrained")),
                            null, null, String.valueOf(position.get("id"))));
                }
            });
        }
        return insight.build();
    }

    /** What is left to train in the department: never done, to redo after a new revision, and the yearly trainings due. */
    DashboardInsightResponse gaps(UserAccount user) {
        Map<String, Object> summary = summary(user);
        if (summary == null) return noDepartment("training-gaps");
        long missing = number(summary.get("missing"));
        long update = number(summary.get("updateNeeded"));
        long due = number(summary.get("due"));
        Insight insight = Insight.of("training-gaps").value(update).total(missing + update + due)
                .bucket("UPDATE_NEEDED", update).bucket("MISSING", missing).bucket("DUE", due);
        if (compliance.gapTrainings(user, null).get("data") instanceof List<?> rows) {
            rows.stream().limit(ROWS).forEach(row -> {
                if (row instanceof Map<?, ?> gap) {
                    String code = gap.get("code") == null ? null : String.valueOf(gap.get("code"));
                    insight.item(new Item(number(gap.get("updateNeeded")) > 0 ? "UPDATE_NEEDED" : "MISSING",
                            code == null ? String.valueOf(gap.get("title")) : code + " · " + gap.get("title"),
                            number(gap.get("people")), null, null, String.valueOf(gap.get("id"))));
                }
            });
        }
        return insight.build();
    }

    /** The activities the person may open in the Training Activities list, as a condition on {@code t} (training_activities). */
    private String scope(UserAccount user, List<Object> args) {
        access.require(user, "training.activity.view");
        if (access.allDepartments(user)) return " 1=1 ";
        UUID own = access.departmentOf(user);
        args.add(own == null ? new UUID(0, 0) : own);
        args.add(user.getId());
        return " (t.organizer_department_id = ? or exists (select 1 from training_participants hp join departments hd on lower(btrim(hd.name)) = lower(btrim(hp.department)) "
                + "where hp.activity_id = t.id and hd.department_head_id = ?)) ";
    }

    private long count(String sql, List<Object> args) {
        Long value = jdbc.queryForObject(sql, Long.class, args.toArray());
        return value == null ? 0 : value;
    }

    /** Sessions planned in the next seven days. */
    DashboardInsightResponse upcomingSessions(UserAccount user) {
        List<Object> args = new ArrayList<>();
        String where = " from training_sessions s join training_activities t on t.id = s.activity_id where " + scope(user, args)
                + " and t.status in " + LIVE + " and s.status = 'PLANNED' and s.scheduled_on between ? and ?";
        args.add(Date.valueOf(today()));
        args.add(Date.valueOf(today().plusDays(SESSION_DAYS)));
        long total = count("select count(*)" + where, args);
        List<Item> rows = jdbc.query("select s.id, t.training_number, s.session_no, s.scheduled_on, s.method, coalesce(s.venue, s.online_platform) as place, "
                        + "(select count(*) from training_participants p where p.session_id = s.id) as people" + where
                        + " order by s.scheduled_on, t.training_number limit " + ROWS,
                (rs, n) -> new Item(rs.getString("method"), rs.getString("training_number") + " · " + rs.getInt("session_no"),
                        rs.getLong("people"), rs.getString("place"), rs.getDate("scheduled_on").toLocalDate().toString(), rs.getString("id")),
                args.toArray());
        return Insight.of("training-sessions-upcoming").value(total).thresholdDays(SESSION_DAYS).items(rows).build();
    }

    /** People marked absent who have not attended the same training since (a make-up is still to be held). */
    DashboardInsightResponse absent(UserAccount user) {
        return peopleByActivity(user, "training-absent-makeup",
                " p.state = 'ABSENT' and not exists (select 1 from training_participants q where q.activity_id = p.activity_id and q.person_user_id = p.person_user_id and q.state in " + ATTENDED + ")");
    }

    /** People who failed the assessment and have not passed the same training since (retraining is still to be done). */
    DashboardInsightResponse failed(UserAccount user) {
        return peopleByActivity(user, "training-failed-retraining",
                " p.result = 'FAILED' and not exists (select 1 from training_participants q join training_activities qa on qa.id = q.activity_id "
                        + "where q.person_user_id = p.person_user_id and q.result = 'PASSED' and (q.activity_id = p.activity_id or qa.parent_activity_id = p.activity_id) and q.created_at >= p.created_at)");
    }

    private DashboardInsightResponse peopleByActivity(UserAccount user, String key, String condition) {
        List<Object> args = new ArrayList<>();
        String where = " from training_participants p join training_activities t on t.id = p.activity_id where " + scope(user, args)
                + " and t.status <> 'CANCELLED' and p.person_user_id is not null and " + condition;
        long people = count("select count(distinct (p.activity_id, p.person_user_id))" + where, args);
        List<Item> rows = jdbc.query("select t.id, t.training_number, max(t.document_number) as document_number, count(distinct p.person_user_id) as people" + where
                        + " group by t.id, t.training_number order by count(distinct p.person_user_id) desc, t.training_number limit " + ROWS,
                (rs, n) -> new Item("ACTIVITY", rs.getString("training_number"), rs.getLong("people"), rs.getString("document_number"), null, rs.getString("id")),
                args.toArray());
        return Insight.of(key).value(people).items(rows).build();
    }

    /** Self-reading not confirmed yet in the running activities, how many of them are past the activity's due date, and those confirmed. */
    DashboardInsightResponse selfReading(UserAccount user) {
        List<Object> scopeArgs = new ArrayList<>();
        String base = " from training_participants p join training_sessions s on s.id = p.session_id join training_activities t on t.id = p.activity_id where " + scope(user, scopeArgs)
                + " and t.status in ('NOTIFIED','IN_PROGRESS') and s.method = 'SELF_READING' and s.status <> 'CANCELLED' and p.person_user_id is not null";
        long open = count("select count(*)" + base + " and p.state <> 'READ_CONFIRMED'", scopeArgs);
        List<Object> lateArgs = new ArrayList<>(scopeArgs);
        lateArgs.add(Date.valueOf(today()));
        long late = count("select count(*)" + base + " and p.state <> 'READ_CONFIRMED' and t.due_date < ?", lateArgs);
        long confirmed = count("select count(*)" + base + " and p.state = 'READ_CONFIRMED'", scopeArgs);
        return Insight.of("training-self-reading").value(open).total(open + confirmed)
                .bucket("NOT_READ", open - late).bucket("OVERDUE", late).bucket("READ_CONFIRMED", confirmed).build();
    }

    /** Activities waiting for approval, through the Training Activities list itself; and how many of them wait for the person. */
    @SuppressWarnings("unchecked")
    DashboardInsightResponse pendingApproval(UserAccount user) {
        Map<String, Object> page = activities.list(user, null, "PENDING_APPROVAL", null, null, null, null, false,
                TrainingActivityService.ListFilters.NONE, "createdAt", "desc", 1, ROWS);
        Map<String, Object> mine = activities.list(user, null, "PENDING_APPROVAL", null, null, null, null, false,
                TrainingActivityService.ListFilters.WAITING, "createdAt", "desc", 1, 1);
        long total = number(((Map<String, Object>) page.get("pagination")).get("total"));
        long waiting = number(((Map<String, Object>) mine.get("pagination")).get("total"));
        Insight insight = Insight.of("training-pending-approval").value(total).total(waiting);
        if (page.get("data") instanceof List<?> rows) {
            rows.forEach(row -> {
                if (row instanceof Map<?, ?> activity) {
                    insight.item(new Item("PENDING_APPROVAL", String.valueOf(activity.get("trainingNumber")), null,
                            activity.get("documentNumber") == null ? null : String.valueOf(activity.get("documentNumber")),
                            activity.get("createdAt") == null ? null : String.valueOf(activity.get("createdAt")), String.valueOf(activity.get("id"))));
                }
            });
        }
        return insight.build();
    }

    /** Where the training matrix of the department does not reach: people without a position for training, new employees with gaps, no effective matrix. */
    DashboardInsightResponse matrixGaps(UserAccount user) {
        Map<String, Object> summary = summary(user);
        if (summary == null) return noDepartment("training-matrix-gaps");
        long withoutPosition = number(summary.get("peopleWithoutPosition"));
        long newWithGaps = number(summary.get("newEmployeesWithGaps"));
        boolean matrix = Boolean.TRUE.equals(summary.get("hasEffectiveMatrix"));
        return Insight.of("training-matrix-gaps").value(withoutPosition + newWithGaps + (matrix ? 0 : 1))
                .bucket("PEOPLE_WITHOUT_POSITION", withoutPosition).bucket("NEW_EMPLOYEES_WITH_GAPS", newWithGaps)
                .bucket("NO_EFFECTIVE_MATRIX", matrix ? 0 : 1).build();
    }

    /** Certificates of active people that expire within 60 days or have expired (the profile of the person, User Management). */
    DashboardInsightResponse certificates() {
        LocalDate today = today();
        Date limit = Date.valueOf(today.plusDays(CERTIFICATE_DAYS));
        Long expired = jdbc.queryForObject("select count(*) from user_certifications c join app_users u on u.id = c.user_id where u.status = 'Active' and c.expiry_date < ?", Long.class, Date.valueOf(today));
        Long soon = jdbc.queryForObject("select count(*) from user_certifications c join app_users u on u.id = c.user_id where u.status = 'Active' and c.expiry_date between ? and ?", Long.class, Date.valueOf(today), limit);
        List<Item> rows = jdbc.query("select u.id, u.full_name, c.name, c.expiry_date from user_certifications c join app_users u on u.id = c.user_id "
                        + "where u.status = 'Active' and c.expiry_date <= ? order by c.expiry_date limit " + ROWS,
                (rs, n) -> {
                    LocalDate expiry = rs.getDate("expiry_date").toLocalDate();
                    return new Item(expiry.isBefore(today) ? "EXPIRED" : "EXPIRING", rs.getString("full_name"), null, rs.getString("name"), expiry.toString(), rs.getString("id"));
                }, limit);
        long e = expired == null ? 0 : expired, s = soon == null ? 0 : soon;
        return Insight.of("training-certificates-expiring").value(e + s).thresholdDays(CERTIFICATE_DAYS)
                .bucket("EXPIRED", e).bucket("EXPIRING", s).items(rows).build();
    }
}
