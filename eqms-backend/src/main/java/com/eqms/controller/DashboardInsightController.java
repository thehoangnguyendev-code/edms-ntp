package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.dashboard.DashboardAttentionItem;
import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.dashboard.DashboardAttentionService;
import com.eqms.service.dashboard.DashboardInsightService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** The module cards of the dashboard's widget library (DASH-INSIGHTS-2026-12-03): which ones the person may add, and the figures of one. */
@RestController
@RequestMapping("/dashboard/insights")
public class DashboardInsightController {

    private final DashboardInsightService insights;
    private final DashboardAttentionService attention;
    private final CurrentUserService currentUserService;
    private final PermissionEvaluationService permissions;

    public DashboardInsightController(DashboardInsightService insights, DashboardAttentionService attention, CurrentUserService currentUserService, PermissionEvaluationService permissions) {
        this.insights = insights;
        this.attention = attention;
        this.currentUserService = currentUserService;
        this.permissions = permissions;
    }

    @GetMapping
    public ResponseEntity<Map<String, List<String>>> available() {
        var user = requireDashboard();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("keys", insights.available(user)));
    }

    /** "Needs attention": the cards the person may open whose figure passed its rule, most urgent first. */
    @GetMapping("/attention")
    public ResponseEntity<Map<String, List<DashboardAttentionItem>>> attention() {
        var user = requireDashboard();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("items", attention.attention(user)));
    }

    @GetMapping("/{key}")
    public ResponseEntity<DashboardInsightResponse> load(@PathVariable String key) {
        var user = requireDashboard();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(insights.load(user, key));
    }

    private com.eqms.entity.UserAccount requireDashboard() {
        var user = currentUserService.requireCurrentUser();
        if (!permissions.hasPermission(user, "dashboard.module.view")) {
            throw new AccessDeniedException("Dashboard view permission required");
        }
        return user;
    }
}
