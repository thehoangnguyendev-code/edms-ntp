package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.dto.dashboard.DashboardInsightResponse.Item;
import com.eqms.dto.dashboard.DashboardInsightResponse.Point;
import com.eqms.dto.system.DependencyStatus;
import com.eqms.service.DependencyHealthService;
import com.eqms.service.StorageUsageSnapshotService;
import com.eqms.service.dashboard.DashboardInsightService.Card;
import com.eqms.service.dashboard.DashboardInsightService.Insight;
import com.eqms.util.AuditMenuModule;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * System Administration, Application Settings, Backup & Restore and Self-Service cards. Each is open to the holders of the permission of the
 * screen it summarises (the storage screen, the system information, the notification policy, the backup module, the knowledge-share oversight);
 * those screens already show every record to them.
 */
@Component
public class OperationsInsights implements DashboardInsightService.Source {

    /** Fixed windows (owner decision 2026-12-03). */
    static final int LINK_DAYS = 7;
    private static final int ROWS = 5;

    private final JdbcTemplate jdbc;
    private final StorageUsageSnapshotService storage;
    private final DependencyHealthService dependencies;

    public OperationsInsights(JdbcTemplate jdbc, StorageUsageSnapshotService storage, DependencyHealthService dependencies) {
        this.jdbc = jdbc;
        this.storage = storage;
        this.dependencies = dependencies;
    }

    @Override
    public List<Card> cards() {
        return List.of(
                new Card("system-storage-usage", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("settings.config_integrations.manage"), user -> storageUsage()),
                new Card("system-integrations", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("settings.config_integrations.view", "settings.system_info.view"), user -> integrations()),
                new Card("system-notification-queue", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("settings.notification_policy.view", "settings.notification_policy.manage"), user -> notificationQueue()),
                new Card("knowledge-share-links", AuditMenuModule.SELF_SERVICE, List.of("security.access_review.view", "security.object_rules.manage"), user -> shareLinks())
        );
    }

    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    private static String iso(Timestamp at) {
        return at == null ? null : at.toInstant().toString();
    }

    /** The newest measured size of the file store, by area, and the size at the end of each of the last 30 days that were measured. */
    DashboardInsightResponse storageUsage() {
        List<StorageUsageSnapshotService.Snapshot> history = storage.history();
        if (history.isEmpty()) return Insight.of("system-storage-usage").bucket("NOT_MEASURED", 0).build();
        StorageUsageSnapshotService.Snapshot newest = history.getFirst();
        Insight insight = Insight.of("system-storage-usage").value(newest.totalBytes()).total(newest.objectVersions());
        List<Map.Entry<String, Long>> domains = new ArrayList<>();
        if (newest.byDomain() != null) newest.byDomain().fields().forEachRemaining(field -> domains.add(Map.entry(field.getKey(), field.getValue().asLong())));
        domains.stream().sorted(Map.Entry.<String, Long>comparingByValue().reversed()).limit(ROWS)
                .forEach(entry -> insight.item(new Item(entry.getKey(), null, entry.getValue(), null, null, null)));
        insight.item(new Item("MEASURED_AT", null, null, null, newest.measuredAt().toString(), null));
        LocalDate first = LocalDate.now(DateTimeFormatUtils.ZONE).minusDays(29);
        Map<LocalDate, Long> lastOfDay = new LinkedHashMap<>();
        history.stream().sorted(Comparator.comparing(StorageUsageSnapshotService.Snapshot::measuredAt)).forEach(snapshot -> {
            LocalDate day = snapshot.measuredAt().atZone(DateTimeFormatUtils.ZONE).toLocalDate();
            if (!day.isBefore(first)) lastOfDay.put(day, snapshot.totalBytes());
        });
        // a day without a measurement is not drawn as 0 bytes: the series lists only the days that were measured
        insight.series(lastOfDay.entrySet().stream().map(e -> new Point(e.getKey().toString(), e.getValue(), null)).toList());
        return insight.build();
    }

    /** Whether each service the application depends on answers now (the same probe as the System Information screen). */
    DashboardInsightResponse integrations() {
        List<DependencyStatus> statuses = dependencies.check();
        long down = statuses.stream().filter(status -> !"UP".equals(status.status())).count();
        Insight insight = Insight.of("system-integrations").value(down).total((long) statuses.size());
        statuses.forEach(status -> insight.item(new Item(status.status(), status.name(), null, status.impact(),
                status.checkedAt() == null ? null : status.checkedAt().toString(), status.code())));
        return insight.build();
    }

    /** Notifications still waiting to be sent, and e-mails that failed or whose sending is unknown, in the last 30 days. */
    DashboardInsightResponse notificationQueue() {
        Insight insight = Insight.of("system-notification-queue");
        long waiting = 0;
        for (Map<String, Object> row : jdbc.queryForList("select status, count(*) as n from notification_dispatch_queue where status <> 'SENT' group by status order by status")) {
            long n = ((Number) row.get("n")).longValue();
            waiting += n;
            insight.bucket("QUEUE_" + row.get("status"), n);
        }
        long problems = 0;
        for (Map<String, Object> row : jdbc.queryForList("select status, count(*) as n from notification_email_outbox where status <> 'SENT' and created_at >= now() - interval '30 days' group by status order by status")) {
            long n = ((Number) row.get("n")).longValue();
            problems += n;
            insight.bucket("EMAIL_" + row.get("status"), n);
        }
        return insight.value(waiting + problems).total(waiting).thresholdDays(30).build();
    }

    /** Knowledge-share links that work now, those that stop within seven days, and the people who opened one in the last 30 days. */
    DashboardInsightResponse shareLinks() {
        String live = " from knowledge_share_links where revoked_at is null and (expires_at is null or expires_at > now())";
        long active = count("select count(*)" + live);
        long ending = count("select count(*)" + live + " and expires_at <= now() + interval '" + LINK_DAYS + " days'");
        long opened = count("select count(*) from knowledge_share_link_redemptions where last_opened_at >= now() - interval '30 days'");
        List<Item> rows = jdbc.query("select id, label, scope_kind, expires_at" + live + " and expires_at <= now() + interval '" + LINK_DAYS + " days' order by expires_at limit " + ROWS,
                (rs, n) -> new Item(rs.getString("scope_kind"), rs.getString("label"), null, null, iso(rs.getTimestamp("expires_at")), rs.getString("id")));
        return Insight.of("knowledge-share-links").value(active).total(ending).thresholdDays(LINK_DAYS)
                .bucket("ACTIVE", active).bucket("ENDING", ending).bucket("OPENED_30_DAYS", opened).items(rows).build();
    }
}
