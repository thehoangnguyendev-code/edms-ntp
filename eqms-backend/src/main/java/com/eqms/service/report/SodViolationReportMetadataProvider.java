package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "SoD Violations" (REPORT-PHASE2-2026-12-06, owner ticked B4a): what each scan of the segregation-of-duties rules (SoD Violation Review) found: for each rule that was broken, the two permissions that
 * must not be held together, how serious it is, and how many access profiles and people hold both. A person needs security.sod.view and the template is given to the whole system scope only. The names of the
 * profiles and the people are not columns; the figures are.
 */
@Component
public class SodViolationReportMetadataProvider extends ReportSourceBase {
    public SodViolationReportMetadataProvider() {
        column("scannedAt", "Scanned At", ReportQueryKit.timestamp("sc.scanned_at"));
        column("rule", "Rule", "v.x->>'constraintName'");
        column("severity", "Severity", ReportQueryKit.labelCase("v.x->>'severity'", "BLOCK", "Blocked", "WARN", "Warning"));
        column("permissionA", "First Permission", "coalesce(pa.name, (v.x->>'permissionCodeA') || ' (removed permission)')");
        column("permissionB", "Second Permission", "coalesce(pb.name, (v.x->>'permissionCodeB') || ' (removed permission)')");
        column("profiles", "Access Profiles Holding Both", "jsonb_array_length(coalesce(v.x->'violatingAccessProfiles', '[]'::jsonb))");
        group("Figures", "people", "People Holding Both", "jsonb_array_length(coalesce(v.x->'violatingUserCombinations', '[]'::jsonb))");
        group("Scan", "scannedBy", "Scanned By", ReportQueryKit.person("sc.scanned_by"));
        group("Scan", "violationsInScan", "Violations Found in the Scan", "sc.violation_count");
        group("Rule", "regulation", "Regulatory Reference", "v.x->>'regulationRef'");
        dateColumn("scannedAt");
        search("Search violations", "v.x->>'constraintName'");
        lookup("severity", "Severity", "v.x->>'severity'");
        range("scanned", "Scanned", "scannedAt", ReportQueryKit.day("sc.scanned_at"));
    }

    public String code() { return "SOD_VIOLATIONS"; }
    public String name() { return "SoD Violations"; }
    public String category() { return SECURITY_AND_AUTHORIZATION; }
    public String description() { return "What each scan of the segregation-of-duties rules found: the broken rule, its two permissions, how serious it is and how many profiles and people hold both."; }
    public List<String> usePermissions() { return List.of("security.sod.view"); }
    public List<String> allowedScopes() { return List.of("SYSTEM"); }
    public String identityColumn() { return "md5('sod:' || sc.id::text || ':' || coalesce(v.x->>'constraintId', ''))::uuid"; }
    public String defaultSort() { return "scannedAt"; }
    public List<String> requiredFields() { return List.of("scannedAt", "rule", "severity"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        ReportQueryKit.requireSystemScope(scopes);
        List<Object> args = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
                from sod_violation_scans sc cross join lateral jsonb_array_elements(case when jsonb_typeof(sc.results)='array' then sc.results else '[]'::jsonb end) as v(x)
                left join permissions pa on pa.code=v.x->>'permissionCodeA' left join permissions pb on pb.code=v.x->>'permissionCodeB' where true
                """);
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
