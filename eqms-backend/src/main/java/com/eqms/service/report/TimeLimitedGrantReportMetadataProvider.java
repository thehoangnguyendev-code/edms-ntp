package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Time-Limited Users" (REPORT-PHASE2-2026-12-06, owner ticked B4b): the accounts that were given access for a limited time (Time-Limited User): the person, the period, the status, who gave it and who
 * cancelled it, and why. A person needs settings.user.view; the department scope is the department of the person. Never a column: anything of the sign-in of the person.
 */
@Component
public class TimeLimitedGrantReportMetadataProvider extends ReportSourceBase {
    public TimeLimitedGrantReportMetadataProvider() {
        column("employeeCode", "Employee Code", "u.employee_code");
        column("person", "Person", "u.full_name");
        column("startAt", "Access From", ReportQueryKit.timestamp("g.start_at"));
        column("endAt", "Access Until", ReportQueryKit.timestamp("g.end_at"));
        column("status", "Status", ReportQueryKit.words("g.status"));
        group("Person", "department", "Department", "u.department");
        group("Person", "position", "Position", "u.position");
        group("People", "createdBy", "Given By", ReportQueryKit.person("g.created_by"));
        group("People", "cancelledBy", "Cancelled By", ReportQueryKit.person("g.cancelled_by"));
        group("Dates", "createdAt", "Given At", ReportQueryKit.timestamp("g.created_at"));
        group("Dates", "cancelledAt", "Cancelled At", ReportQueryKit.timestamp("g.cancelled_at"));
        group("Dates", "expiryWarnedAt", "Expiry Warning Sent At", ReportQueryKit.timestamp("g.expiry_warned_at"));
        group("Reasons", "reason", "Reason", "g.reason");
        group("Reasons", "cancelReason", "Reason for Cancelling", "g.cancel_reason");
        group("Reasons", "signed", "Electronic Signature", ReportQueryKit.yesNo("g.signature_id is not null"));
        dateColumn("startAt"); dateColumn("endAt"); dateColumn("createdAt"); dateColumn("cancelledAt"); dateColumn("expiryWarnedAt");
        search("Search time-limited users", "u.employee_code", "u.full_name");
        lookup("status", "Status", "g.status");
        lookup("department", "Department", "u.department");
        range("start", "Access from", "startAt", ReportQueryKit.day("g.start_at"));
    }

    public String code() { return "TIME_LIMITED_GRANTS"; }
    public String name() { return "Time-Limited Users"; }
    public String category() { return SECURITY_AND_AUTHORIZATION; }
    public String description() { return "Accounts given access for a limited time: the person, the period, the status, who gave and cancelled it, and why."; }
    public List<String> usePermissions() { return List.of("settings.user.view"); }
    public List<String> allowedScopes() { return List.of("DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "g.id"; }
    public String defaultSort() { return "startAt"; }
    public List<String> requiredFields() { return List.of("person", "startAt", "endAt", "status"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "u.department");
        String grants = ReportQueryKit.grantsOf(actor, scopes, ReportQueryKit.EVERYTHING, own, new ReportQueryKit.Cond("false", List.of()), args);
        StringBuilder sql = new StringBuilder("from time_limited_user_grants g join app_users u on u.id=g.user_id where (").append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
