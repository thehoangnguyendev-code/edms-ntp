package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.dto.dashboard.DashboardInsightResponse.Item;
import com.eqms.dto.dashboard.DashboardInsightResponse.Point;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.SystemConfigurationService;
import com.eqms.service.dashboard.DashboardInsightService.Card;
import com.eqms.service.dashboard.DashboardInsightService.Insight;
import com.eqms.util.AuditActionVerb;
import com.eqms.util.AuditMenuModule;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reports, Audit Trail and Security & Authorization cards. Report figures keep to what the person's own screens list (their schedules and runs
 * unless they may see all); audit and security figures are open to the holders of the permission of the screen they summarise, which already
 * shows every record.
 */
@Component
public class OversightInsights implements DashboardInsightService.Source {

    /** Fixed windows (owner decision 2026-12-03). */
    static final int INACTIVE_DAYS = 90;
    static final int GRANT_DAYS = 7;
    static final int SCHEDULE_DAYS = 7;
    private static final int ROWS = 5;
    private static final List<String> AUDIT_VIEW = List.of("audit.view", "audittrail.module.view", "VIEW_AUDIT_TRAIL");
    private static final List<String> USER_VIEW = List.of("settings.user.view");
    /** The modules whose changes count as configuration and access changes. */
    private static final List<String> CONFIGURATION_MODULES = List.of(AuditMenuModule.SYSTEM_ADMINISTRATION, AuditMenuModule.SECURITY, AuditMenuModule.APPLICATION_SETTINGS);

    private final JdbcTemplate jdbc;
    private final PermissionEvaluationService permissions;
    private final SystemConfigurationService configuration;

    public OversightInsights(JdbcTemplate jdbc, PermissionEvaluationService permissions, SystemConfigurationService configuration) {
        this.jdbc = jdbc;
        this.permissions = permissions;
        this.configuration = configuration;
    }

    @Override
    public List<Card> cards() {
        return List.of(
                new Card("report-schedules-upcoming", AuditMenuModule.REPORTS, List.of("reports.schedule.view", "report.module.view"), this::schedules),
                new Card("report-templates-pending-approval", AuditMenuModule.REPORTS, List.of("reports.definition.approve", "reports.definition.approve_gmp"), this::templateApprovals),
                new Card("report-top-types", AuditMenuModule.REPORTS, List.of("reports.run.view_own", "report.module.view"), this::topReports),
                new Card("audit-by-module", AuditMenuModule.AUDIT_TRAIL, AUDIT_VIEW, user -> auditByModule()),
                new Card("audit-reviews-open", AuditMenuModule.AUDIT_TRAIL, List.of("audit.review.view"), user -> auditReviews()),
                new Card("audit-configuration-changes", AuditMenuModule.AUDIT_TRAIL, AUDIT_VIEW, user -> configurationChanges()),
                new Card("security-mfa-not-enabled", AuditMenuModule.SECURITY, USER_VIEW, user -> mfa()),
                new Card("security-temporary-access-expiring", AuditMenuModule.SECURITY, USER_VIEW, user -> temporaryAccess()),
                new Card("security-sod-violations", AuditMenuModule.SECURITY, List.of("security.sod.view", "security.sod.manage"), user -> sod()),
                new Card("security-inactive-accounts", AuditMenuModule.SECURITY, USER_VIEW, user -> inactive()),
                new Card("security-no-access-profile", AuditMenuModule.SECURITY, USER_VIEW, user -> noProfile()),
                new Card("security-failed-logins-daily", AuditMenuModule.SECURITY, USER_VIEW, user -> failedLogins())
        );
    }

    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    private static String iso(Timestamp at) {
        return at == null ? null : at.toInstant().toString();
    }

    // ---- Reports -------------------------------------------------------------------------------------------------------------

    /** The schedules the Scheduled Reports list shows the person (all with the manage permission, otherwise their own): next runs and suspended ones. */
    DashboardInsightResponse schedules(UserAccount user) {
        boolean all = permissions.hasPermission(user, "reports.schedule.manage");
        String mine = all ? "" : " and s.creator_user_id = ?";
        Object[] who = all ? new Object[0] : new Object[]{user.getId()};
        Timestamp until = Timestamp.from(Instant.now().plus(SCHEDULE_DAYS, ChronoUnit.DAYS));
        long next = count("select count(*) from report_schedules s where s.status = 'ACTIVE' and s.active and s.next_run_at <= ?" + mine, argsWithFirst(until, who));
        long active = count("select count(*) from report_schedules s where s.status = 'ACTIVE' and s.active" + mine, who);
        long stopped = count("select count(*) from report_schedules s where (s.status <> 'ACTIVE' or not s.active)" + mine, who);
        List<Item> rows = jdbc.query("select s.id, s.name, s.schedule_number, s.next_run_at from report_schedules s where s.status = 'ACTIVE' and s.active and s.next_run_at <= ?" + mine
                        + " order by s.next_run_at limit " + ROWS,
                (rs, n) -> new Item("SCHEDULED", rs.getString("name"), null, rs.getString("schedule_number"), iso(rs.getTimestamp("next_run_at")), rs.getString("id")),
                argsWithFirst(until, who));
        return Insight.of("report-schedules-upcoming").value(next).total(active).thresholdDays(SCHEDULE_DAYS)
                .bucket("NEXT_RUNS", next).bucket("ACTIVE", active).bucket("STOPPED", stopped).items(rows).build();
    }

    private static Object[] argsWithFirst(Object first, Object[] rest) {
        Object[] out = new Object[rest.length + 1];
        out[0] = first;
        System.arraycopy(rest, 0, out, 1, rest.length);
        return out;
    }

    /** Templates and template revisions waiting for approval, of the kind the person may approve (GMP templates need the GMP approval permission). */
    DashboardInsightResponse templateApprovals(UserAccount user) {
        boolean gmp = permissions.hasPermission(user, "reports.definition.approve_gmp");
        boolean plain = permissions.hasPermission(user, "reports.definition.approve");
        String kinds = gmp && plain ? "" : gmp ? " and coalesce(d.gmp_use, false)" : " and not coalesce(d.gmp_use, false)";
        String pending = "select d.code, d.display_name, coalesce(rv.submitted_at, d.submitted_at) as submitted_at, rv.revision from report_definitions d "
                + "left join report_template_revisions rv on rv.definition_code = d.code and rv.status = 'PENDING_APPROVAL' "
                + "where d.deleted_at is null and (rv.id is not null or (d.approval_status = 'PENDING_APPROVAL' and not exists "
                + "(select 1 from report_template_revisions e where e.definition_code = d.code and e.status = 'EFFECTIVE')))" + kinds;
        long total = count("select count(*) from (" + pending + ") x");
        List<Item> rows = jdbc.query(pending + " order by 3 nulls last limit " + ROWS,
                (rs, n) -> new Item("PENDING_APPROVAL", rs.getString("display_name"), null,
                        rs.getObject("revision") == null ? rs.getString("code") : rs.getString("code") + " · " + rs.getInt("revision"),
                        iso(rs.getTimestamp("submitted_at")), rs.getString("code")));
        return Insight.of("report-templates-pending-approval").value(total).items(rows).build();
    }

    /** The report types run most in the last 30 days, among the runs the Report Run History shows the person. */
    DashboardInsightResponse topReports(UserAccount user) {
        boolean all = permissions.hasPermission(user, "reports.run.view_all");
        String mine = all ? "" : " and r.requester_user_id = ?";
        Object[] who = all ? new Object[0] : new Object[]{user.getId()};
        String window = " from report_runs r left join report_definitions d on d.code = r.definition_code where r.queued_at >= now() - interval '30 days'" + mine;
        long runs = count("select count(*)" + window, who);
        List<Item> rows = jdbc.query("select r.definition_code, max(coalesce(d.display_name, r.report_title, r.definition_code)) as name, count(*) as runs, "
                        + "count(*) filter (where r.status in ('FAILED','DEAD_LETTERED')) as failed" + window
                        + " group by r.definition_code order by count(*) desc, 2 limit " + ROWS,
                (rs, n) -> new Item("REPORT_TYPE", rs.getString("name"), rs.getLong("runs"), null, null, rs.getString("definition_code")),
                who);
        return Insight.of("report-top-types").value(runs).thresholdDays(30).items(rows).build();
    }

    // ---- Audit Trail ---------------------------------------------------------------------------------------------------------

    /** Audit events of the last 30 days by the module whose menu the object belongs to. */
    DashboardInsightResponse auditByModule() {
        String module = AuditMenuModule.sqlCase("a.entity_type");
        List<Map<String, Object>> rows = jdbc.queryForList("select " + module + " as module, count(*) as events from audit_logs a "
                + "where a.created_at >= now() - interval '30 days' group by 1 order by 2 desc");
        long total = rows.stream().mapToLong(row -> ((Number) row.get("events")).longValue()).sum();
        Insight insight = Insight.of("audit-by-module").value(total).thresholdDays(30);
        rows.forEach(row -> insight.bucket(String.valueOf(row.get("module")), ((Number) row.get("events")).longValue()));
        return insight.build();
    }

    /** Audit trail reviews still open, the oldest first, and how long ago the last completed review's period ended. */
    DashboardInsightResponse auditReviews() {
        long open = count("select count(*) from audit_trail_review_campaigns where status = 'IN_PROGRESS'");
        List<java.sql.Date> lastEnd = jdbc.queryForList("select max(review_period_end) from audit_trail_review_campaigns where status = 'COMPLETED'", java.sql.Date.class);
        LocalDate today = LocalDate.now(DateTimeFormatUtils.ZONE);
        Insight insight = Insight.of("audit-reviews-open").value(open);
        if (!lastEnd.isEmpty() && lastEnd.getFirst() != null) {
            insight.bucket("DAYS_SINCE_LAST_REVIEWED_PERIOD", ChronoUnit.DAYS.between(lastEnd.getFirst().toLocalDate(), today));
        } else {
            insight.bucket("NEVER_COMPLETED", 0);
        }
        insight.items(jdbc.query("select id, campaign_number, name, created_at, review_period_start, review_period_end from audit_trail_review_campaigns "
                        + "where status = 'IN_PROGRESS' order by created_at limit " + ROWS,
                (rs, n) -> new Item("IN_PROGRESS", rs.getString("campaign_number") == null ? rs.getString("name") : rs.getString("campaign_number"),
                        ChronoUnit.DAYS.between(rs.getTimestamp("created_at").toInstant(), Instant.now()), rs.getString("name"),
                        iso(rs.getTimestamp("created_at")), rs.getString("id"))));
        return insight.build();
    }

    /** The newest changes to configuration, security and application settings, and how many there were in 30 days. */
    DashboardInsightResponse configurationChanges() {
        String module = AuditMenuModule.sqlCase("a.entity_type");
        String in = String.join(",", CONFIGURATION_MODULES.stream().map(m -> "?").toList());
        Object[] modules = CONFIGURATION_MODULES.toArray();
        long total = count("select count(*) from audit_logs a where a.created_at >= now() - interval '30 days' and " + module + " in (" + in + ")", modules);
        List<Item> rows = jdbc.query("select a.id, " + module + " as module, a.action_type, coalesce(a.entity_code, a.entity_name, a.entity_type) as object, "
                        + "coalesce(a.user_full_name, a.username) as who, a.created_at from audit_logs a where " + module + " in (" + in + ") order by a.created_at desc limit " + ROWS,
                (rs, n) -> new Item(rs.getString("module"), rs.getString("object"), null,
                        AuditActionVerb.of(rs.getString("action_type")) + (rs.getString("who") == null ? "" : " · " + rs.getString("who")),
                        iso(rs.getTimestamp("created_at")), rs.getString("id")),
                modules);
        return Insight.of("audit-configuration-changes").value(total).thresholdDays(30).items(rows).build();
    }

    // ---- Security & Authorization --------------------------------------------------------------------------------------------

    /** Active accounts without two-factor authentication, against all active accounts, and whether the policy asks for it. */
    DashboardInsightResponse mfa() {
        long active = count("select count(*) from app_users where status = 'Active'");
        long without = count("select count(*) from app_users where status = 'Active' and not coalesce(mfa_enabled, false)");
        return Insight.of("security-mfa-not-enabled").value(without).total(active).percent(DashboardInsightService.percentOf(active - without, active))
                .bucket(configuration.isMfaRequiredGlobally() ? "POLICY_REQUIRED" : "POLICY_OPTIONAL", 0).build();
    }

    /** Time-limited access that ends within seven days. */
    DashboardInsightResponse temporaryAccess() {
        Timestamp until = Timestamp.from(Instant.now().plus(GRANT_DAYS, ChronoUnit.DAYS));
        long active = count("select count(*) from time_limited_user_grants where status = 'ACTIVE' and end_at > now()");
        long ending = count("select count(*) from time_limited_user_grants where status = 'ACTIVE' and end_at > now() and end_at <= ?", until);
        List<Item> rows = jdbc.query("select g.id, u.full_name, g.reason, g.end_at from time_limited_user_grants g join app_users u on u.id = g.user_id "
                        + "where g.status = 'ACTIVE' and g.end_at > now() and g.end_at <= ? order by g.end_at limit " + ROWS,
                (rs, n) -> new Item("ENDING", rs.getString("full_name"), null, rs.getString("reason"), iso(rs.getTimestamp("end_at")), rs.getString("id")),
                until);
        return Insight.of("security-temporary-access-expiring").value(ending).total(active).thresholdDays(GRANT_DAYS).items(rows).build();
    }

    /** The result of the newest Segregation of Duties scan. */
    DashboardInsightResponse sod() {
        List<Map<String, Object>> scans = jdbc.queryForList("select violation_count, scanned_at from sod_violation_scans order by scanned_at desc limit 1");
        if (scans.isEmpty()) return Insight.of("security-sod-violations").bucket("NEVER_SCANNED", 0).build();
        Map<String, Object> scan = scans.getFirst();
        long violations = ((Number) scan.get("violation_count")).longValue();
        return Insight.of("security-sod-violations").value(violations)
                .item(new Item("LAST_SCAN", null, violations, null, iso((Timestamp) scan.get("scanned_at")), null)).build();
    }

    /** Active accounts not signed in for 90 days (or never, when created more than 90 days ago). */
    DashboardInsightResponse inactive() {
        String stale = " from app_users where status = 'Active' and ((last_login_at is not null and last_login_at < now() - interval '" + INACTIVE_DAYS + " days') "
                + "or (last_login_at is null and created_at < now() - interval '" + INACTIVE_DAYS + " days'))";
        long total = count("select count(*)" + stale);
        long never = count("select count(*)" + stale + " and last_login_at is null");
        List<Item> rows = jdbc.query("select id, full_name, employee_code, last_login_at" + stale + " order by last_login_at nulls first, full_name limit " + ROWS,
                (rs, n) -> new Item(rs.getTimestamp("last_login_at") == null ? "NEVER_SIGNED_IN" : "LAST_SIGN_IN", rs.getString("full_name"), null,
                        rs.getString("employee_code"), iso(rs.getTimestamp("last_login_at")), rs.getString("id")));
        return Insight.of("security-inactive-accounts").value(total).thresholdDays(INACTIVE_DAYS)
                .bucket("LAST_SIGN_IN", total - never).bucket("NEVER_SIGNED_IN", never).items(rows).build();
    }

    /** Active accounts that hold no Access Profile, so they cannot use any function behind a permission. */
    DashboardInsightResponse noProfile() {
        String none = " from app_users u where u.status = 'Active' and not exists (select 1 from user_access_profiles p where p.user_id = u.id)";
        long total = count("select count(*)" + none);
        List<Item> rows = jdbc.query("select u.id, u.full_name, u.employee_code, u.department, u.created_at" + none + " order by u.created_at desc limit " + ROWS,
                (rs, n) -> new Item("UNASSIGNED", rs.getString("full_name"), null,
                        rs.getString("employee_code") == null ? rs.getString("department") : rs.getString("employee_code") + (rs.getString("department") == null ? "" : " · " + rs.getString("department")),
                        iso(rs.getTimestamp("created_at")), rs.getString("id")));
        return Insight.of("security-no-access-profile").value(total).items(rows).build();
    }

    /** Failed sign-in attempts per day, the last 30 days (UTC+7 days), with no gap. */
    DashboardInsightResponse failedLogins() {
        LocalDate today = LocalDate.now(DateTimeFormatUtils.ZONE);
        LocalDate first = today.minusDays(29);
        Map<LocalDate, Long> byDay = new LinkedHashMap<>();
        for (LocalDate day = first; !day.isAfter(today); day = day.plusDays(1)) byDay.put(day, 0L);
        jdbc.query("select (created_at at time zone 'Asia/Ho_Chi_Minh')::date as day, count(*) as n from auth_audit_logs "
                        + "where event_type = 'login_failed' and created_at >= ? group by 1",
                rs -> {
                    LocalDate day = rs.getDate("day").toLocalDate();
                    if (byDay.containsKey(day)) byDay.put(day, rs.getLong("n"));
                }, Timestamp.from(first.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
        List<Point> series = byDay.entrySet().stream().map(e -> new Point(e.getKey().toString(), e.getValue(), null)).toList();
        long total = series.stream().mapToLong(Point::count).sum();
        return Insight.of("security-failed-logins-daily").value(total).total(series.getLast().count()).thresholdDays(30).series(series).build();
    }
}
