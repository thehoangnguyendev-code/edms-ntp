package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Sign-in Sessions" (REPORT-PHASE2-2026-12-06, owner ticked B4c): the sessions of the people who signed in (Logged in Users): the person, the status, when the session started, was last used and ended, and
 * why it ended. A person needs settings.user.view and audit.view, because the device, the network address and the browser are fields of the Sensitive group (they describe a person's equipment and place). Never a column:
 * a token or anything of one, or the number of failed re-authentications.
 */
@Component
public class ActiveSessionReportMetadataProvider extends ReportSourceBase {
    public ActiveSessionReportMetadataProvider() {
        column("employeeCode", "Employee Code", "u.employee_code");
        column("person", "Person", "u.full_name");
        column("status", "Session Status", ReportQueryKit.words("s.status"));
        column("startedAt", "Signed In At", ReportQueryKit.timestamp("s.created_at"));
        column("lastActivityAt", "Last Activity At", ReportQueryKit.timestamp("s.last_activity_at"));
        group("Person", "department", "Department", "u.department");
        group("Dates", "expiresAt", "Expires At", ReportQueryKit.timestamp("s.expires_at"));
        group("Dates", "endedAt", "Ended At", ReportQueryKit.timestamp("s.revoked_at"));
        group("Dates", "lockedAt", "Locked At", ReportQueryKit.timestamp("s.locked_at"));
        group("Dates", "endReason", "Reason the Session Ended", ReportQueryKit.words("s.revoked_reason"));
        sensitive("Sensitive", "device", "Device", "s.device_name");
        sensitive("Sensitive", "networkAddress", "Network Address", "s.ip_address::text");
        sensitive("Sensitive", "browser", "Browser", "s.user_agent");
        dateColumn("startedAt"); dateColumn("lastActivityAt"); dateColumn("expiresAt"); dateColumn("endedAt"); dateColumn("lockedAt");
        search("Search sessions", "u.employee_code", "u.full_name");
        lookup("status", "Session Status", "s.status");
        lookup("department", "Department", "u.department");
        range("started", "Signed in", "startedAt", ReportQueryKit.day("s.created_at"));
    }

    public String code() { return "SIGN_IN_SESSIONS"; }
    public String name() { return "Sign-in Sessions"; }
    public String category() { return SECURITY_AND_AUTHORIZATION; }
    public String description() { return "Sessions of the people who signed in: status, start, last use, end and the reason it ended; device, address and browser are Sensitive fields."; }
    public List<String> usePermissions() { return List.of("settings.user.view"); }
    public List<String> requiredPermissions() { return List.of("audit.view"); }
    public List<String> allowedScopes() { return List.of("DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "s.id"; }
    public String defaultSort() { return "startedAt"; }
    public List<String> requiredFields() { return List.of("person", "status", "startedAt"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "u.department");
        String grants = ReportQueryKit.grantsOf(actor, scopes, ReportQueryKit.EVERYTHING, own, new ReportQueryKit.Cond("false", List.of()), args);
        StringBuilder sql = new StringBuilder("from auth_sessions s join app_users u on u.id=s.user_id where (").append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
