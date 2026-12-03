package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.dto.dashboard.DashboardInsightResponse.Item;
import com.eqms.dto.dashboard.DashboardInsightResponse.Point;
import com.eqms.dto.system.DependencyStatus;
import com.eqms.maintenance.MaintenanceController;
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
 * screen it summarises (the storage screen, the announcements, the notification policy, the backup module, the knowledge-share oversight);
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
    private final MaintenanceController maintenance;

    public OperationsInsights(JdbcTemplate jdbc, StorageUsageSnapshotService storage, DependencyHealthService dependencies, MaintenanceController maintenance) {
        this.jdbc = jdbc;
        this.storage = storage;
        this.dependencies = dependencies;
        this.maintenance = maintenance;
    }

    @Override
    public List<Card> cards() {
        return List.of(
                new Card("system-storage-usage", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("settings.config_integrations.manage"), user -> storageUsage()),
                new Card("system-announcements-active", AuditMenuModule.APPLICATION_SETTINGS, List.of("settings.announcement.view", "settings.announcement.manage"), user -> announcements()),
                new Card("system-integrations", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("settings.config_integrations.view", "settings.system_info.view"), user -> integrations()),
                new Card("system-notification-queue", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("settings.notification_policy.view", "settings.notification_policy.manage"), user -> notificationQueue()),
                new Card("system-maintenance-state", AuditMenuModule.SYSTEM_ADMINISTRATION, List.of("dashboard.module.view"), user -> maintenanceState()),
                new Card("backup-restore-rehearsal", AuditMenuModule.BACKUP_RESTORE, List.of("backup.module.view"), user -> rehearsals()),
                new Card("backup-size-trend", AuditMenuModule.BACKUP_RESTORE, List.of("backup.module.view"), user -> backupSize()),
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

    /** Announcements shown now, and those that will start later. */
    DashboardInsightResponse announcements() {
        String live = " from system_announcements where enabled and starts_at <= now() and (ends_at is null or ends_at > now())";
        long now = count("select count(*)" + live);
        long later = count("select count(*) from system_announcements where enabled and starts_at > now()");
        List<Item> rows = jdbc.query("select id, title, severity, announcement_number, ends_at" + live + " order by starts_at desc limit " + ROWS,
                (rs, n) -> new Item(rs.getString("severity"), rs.getString("title"), null, rs.getString("announcement_number"), iso(rs.getTimestamp("ends_at")), rs.getString("id")));
        return Insight.of("system-announcements-active").value(now).total(later).items(rows).build();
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

    /** The maintenance window as everyone sees it (the public status the sign-in page reads). */
    DashboardInsightResponse maintenanceState() {
        Map<String, Object> state = maintenance.status().getBody();
        if (state == null) return Insight.of("system-maintenance-state").bucket("UNKNOWN", 0).build();
        Object ends = state.get("endsAt");
        return Insight.of("system-maintenance-state")
                .bucket(String.valueOf(state.get("state")), 0)
                .bucket(Boolean.TRUE.equals(state.get("manual")) ? "MANUAL_ON" : "MANUAL_OFF", 0)
                .item(new Item("ENDS_AT", null, null, null, ends == null ? null : String.valueOf(ends), null))
                .build();
    }

    /** The restore rehearsals: the newest, and how many passed or failed in the last year. */
    DashboardInsightResponse rehearsals() {
        long passed = count("select count(*) from backup_run_summary where kind = 'REHEARSAL' and status = 'PASSED' and coalesce(finished_at, started_at) >= now() - interval '365 days'");
        long failed = count("select count(*) from backup_run_summary where kind = 'REHEARSAL' and status = 'FAILED' and coalesce(finished_at, started_at) >= now() - interval '365 days'");
        List<Item> rows = jdbc.query("select source_id, reference, backup_number, status, coalesce(finished_at, started_at) as at, restore_seconds from backup_run_summary "
                        + "where kind = 'REHEARSAL' order by coalesce(finished_at, started_at) desc nulls last limit " + ROWS,
                (rs, n) -> new Item(rs.getString("status"), rs.getString("reference") == null ? rs.getString("backup_number") : rs.getString("reference"),
                        rs.getObject("restore_seconds") == null ? null : rs.getLong("restore_seconds"), rs.getString("backup_number"),
                        iso(rs.getTimestamp("at")), rs.getString("source_id")));
        return Insight.of("backup-restore-rehearsal").value(passed).total(passed + failed).thresholdDays(365)
                .bucket("PASSED", passed).bucket("FAILED", failed).items(rows).build();
    }

    /** The size of the newest completed backup of each day, the last 30 days (days without a backup are left out, never drawn as 0). */
    DashboardInsightResponse backupSize() {
        LocalDate first = LocalDate.now(DateTimeFormatUtils.ZONE).minusDays(29);
        List<Point> series = jdbc.query("select day, size_bytes from (select (finished_at at time zone 'Asia/Ho_Chi_Minh')::date as day, size_bytes, "
                        + "row_number() over (partition by (finished_at at time zone 'Asia/Ho_Chi_Minh')::date order by finished_at desc) as k "
                        + "from backup_run_summary where kind = 'BACKUP' and status = 'COMPLETED' and size_bytes is not null and finished_at >= ?) x where k = 1 order by day",
                (rs, n) -> new Point(rs.getDate("day").toLocalDate().toString(), rs.getLong("size_bytes"), null),
                Timestamp.from(first.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
        Insight insight = Insight.of("backup-size-trend").thresholdDays(30).series(series);
        if (!series.isEmpty()) insight.value(series.getLast().count()).total(series.getFirst().count());
        return insight.build();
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
