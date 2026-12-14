package com.eqms.service.backup;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.DistributedSchedulerLockService;
import com.eqms.service.EffectivePermissionService;
import com.eqms.service.NotificationDispatcher;
import com.eqms.service.OperationalNotificationEvents;
import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * What the Backup Overview shows and what the backup alerts say, computed in one place so the screen and the alerts never disagree
 * (DEC-BACKUP-2026-12-04-01). Each check has a state: OK, WARNING or FAILED. A check that is not OK opens one alert; the people who must act
 * are told once when it opens (and again only if it gets worse), and the alert closes by itself when the check is OK again.
 * Who is told is given by permission (Security & Authorization): the backup checks go to the holders of backup.alert.receive, an overdue rehearsal to the holders of backup.rehearsal.record,
 * a record waiting for a decision to the holders of backup.rehearsal.approve.
 */
@Service
public class BackupMonitoringStatusService {

    private static final Logger log = LoggerFactory.getLogger(BackupMonitoringStatusService.class);
    static final String ACTION_OVERVIEW = "/backup-restore/overview";
    static final String ACTION_RECORDS = "/backup-restore/restore-records";
    public static final String MANAGE = "backup.admin.manage";
    public static final String RECEIVE = "backup.alert.receive";
    public static final String RECORD = "backup.rehearsal.record";
    public static final String APPROVE = "backup.rehearsal.approve";

    /** One check: a stable code, its state, a subject (empty, or the record it is about), a sentence in English and in Vietnamese, and the facts for the screen. */
    public record Check(String code, String state, String subject, String detail, String detailVi, Map<String, Object> facts, String audience) {
    }

    private final JdbcTemplate jdbc;
    private final BackupReportService reports;
    private final RestoreRecordService records;
    private final BackupMonitoringSettingsService settings;
    private final UserAccountRepository users;
    private final EffectivePermissionService permissions;
    private final NotificationDispatcher dispatcher;
    private final DistributedSchedulerLockService lockService;

    public BackupMonitoringStatusService(JdbcTemplate jdbc, BackupReportService reports, RestoreRecordService records, BackupMonitoringSettingsService settings,
                                         UserAccountRepository users, EffectivePermissionService permissions, NotificationDispatcher dispatcher,
                                         DistributedSchedulerLockService lockService) {
        this.jdbc = jdbc;
        this.reports = reports;
        this.records = records;
        this.settings = settings;
        this.users = users;
        this.permissions = permissions;
        this.dispatcher = dispatcher;
        this.lockService = lockService;
    }

    // ------------------------------------------------------------------------------------------------------------------------------- checks

    public List<Check> checks(ZonedDateTime now) {
        BackupMonitoringSettingsService.Settings s = settings.get();
        List<Check> out = new ArrayList<>();
        ZonedDateTime night = reports.expectedNightStart(s.nightlyDeadline(), now);
        out.add(nightly("NIGHTLY_DB", "DB", "database backup", "sao lưu cơ sở dữ liệu", night));
        out.add(nightly("NIGHTLY_FILES", "FILES", "files backup", "sao lưu tệp", night));
        out.add(wal(s));
        out.add(replication(s, now));
        out.add(nas("NAS1_SPACE", "NAS1", s));
        out.add(nas2(s));
        out.add(rehearsal(s, now));
        out.add(reportKey(s));
        for (Map<String, Object> pending : records.pendingApproval()) {
            Map<String, Object> facts = new LinkedHashMap<>();
            facts.put("recordNumber", pending.get("record_number"));
            facts.put("mode", pending.get("mode"));
            facts.put("result", pending.get("result"));
            facts.put("recordedAt", BackupReportService.instant(pending.get("recorded_at")));
            out.add(new Check("RECORD_AWAITING_DECISION", "WARNING", String.valueOf(pending.get("record_number")),
                    "Restore record " + pending.get("record_number") + " is waiting for a decision.",
                    "Hồ sơ khôi phục " + pending.get("record_number") + " đang chờ quyết định.", facts, APPROVE));
        }
        return out;
    }

    private Check nightly(String code, String kind, String what, String whatVi, ZonedDateTime night) {
        Map<String, Object> report = reports.reportOfNight(kind, night);
        Map<String, Object> last = reports.latest(kind, true);
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("nightOf", night.plusHours(2).toLocalDate().toString());
        facts.put("report", report == null ? null : reportFacts(report));
        facts.put("lastGood", last == null ? null : reportFacts(last));
        if (report == null) {
            return new Check(code, "FAILED", "", "No " + what + " was reported for the night of "
                    + DateTimeFormatUtils.formatDate(night.plusHours(2).toLocalDate()) + ".",
                    "Không có báo cáo " + whatVi + " nào cho đêm " + DateTimeFormatUtils.formatDate(night.plusHours(2).toLocalDate()) + ".", facts, RECEIVE);
        }
        String status = String.valueOf(report.get("status"));
        if ("FAILED".equals(status)) {
            return new Check(code, "FAILED", "", "The " + what + " " + report.get("report_number") + " failed: " + report.get("message"),
                    "Lần " + whatVi + " " + report.get("report_number") + " thất bại: " + report.get("message"), facts, RECEIVE);
        }
        if ("WARNING".equals(status)) {
            return new Check(code, "WARNING", "", "The " + what + " " + report.get("report_number") + " finished with a warning: " + report.get("message"),
                    "Lần " + whatVi + " " + report.get("report_number") + " hoàn tất có cảnh báo: " + report.get("message"), facts, RECEIVE);
        }
        return new Check(code, "OK", "", "The " + what + " " + report.get("report_number") + " succeeded.", "Lần " + whatVi + " " + report.get("report_number") + " thành công.", facts, RECEIVE);
    }

    private Check wal(BackupMonitoringSettingsService.Settings s) {
        Map<String, Object> w = reports.walArchive();
        Map<String, Object> facts = new LinkedHashMap<>(w);
        facts.put("maxAgeMinutes", s.walMaxAgeMinutes());
        if (!"on".equals(w.get("archiveMode")) && !"always".equals(w.get("archiveMode"))) {
            return new Check("WAL_ARCHIVE", "FAILED", "", "WAL archiving is switched off in PostgreSQL.",
                    "Lưu trữ WAL đang tắt trong PostgreSQL.", facts, RECEIVE);
        }
        if (Boolean.TRUE.equals(w.get("failing"))) {
            return new Check("WAL_ARCHIVE", "FAILED", "", "PostgreSQL cannot archive WAL segment " + w.get("lastFailedWal") + " to the NAS.",
                    "PostgreSQL không ghi được đoạn WAL " + w.get("lastFailedWal") + " lên NAS.", facts, RECEIVE);
        }
        Object minutes = w.get("minutesSinceLast");
        if (minutes == null) {
            return new Check("WAL_ARCHIVE", "FAILED", "", "PostgreSQL has not archived any WAL segment since it started.",
                    "Chưa có đoạn WAL nào được lưu trữ kể từ khi PostgreSQL khởi động.", facts, RECEIVE);
        }
        if (((Number) minutes).longValue() > s.walMaxAgeMinutes()) {
            return new Check("WAL_ARCHIVE", "FAILED", "", "No WAL segment has reached the NAS for " + minutes + " minutes.",
                    "Đã " + minutes + " phút không có đoạn WAL nào lên NAS.", facts, RECEIVE);
        }
        return new Check("WAL_ARCHIVE", "OK", "", "The last WAL segment reached the NAS " + minutes + " minutes ago.",
                    "Đoạn WAL gần nhất đã lên NAS cách đây " + minutes + " phút.", facts, RECEIVE);
    }

    private Check replication(BackupMonitoringSettingsService.Settings s, ZonedDateTime now) {
        Map<String, Object> latest = reports.latest("REPLICATE", false);
        Map<String, Object> good = reports.latest("REPLICATE", true);
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("maxAgeHours", s.replicationMaxAgeHours());
        facts.put("report", latest == null ? null : reportFacts(latest));
        facts.put("lastGood", good == null ? null : reportFacts(good));
        if (latest == null) return new Check("NAS2_COPY", "FAILED", "", "No copy to NAS2 has been reported.",
                    "Chưa có báo cáo sao chép nào sang NAS2.", facts, RECEIVE);
        if ("FAILED".equals(latest.get("status"))) {
            return new Check("NAS2_COPY", "FAILED", "", "The copy to NAS2 " + latest.get("report_number") + " failed: " + latest.get("message"),
                    "Lần sao chép sang NAS2 " + latest.get("report_number") + " thất bại: " + latest.get("message"), facts, RECEIVE);
        }
        Instant finished = ((Timestamp) good.get("finished_at")).toInstant();
        long hours = Duration.between(finished, now.toInstant()).toHours();
        if (hours >= s.replicationMaxAgeHours()) {
            return new Check("NAS2_COPY", "FAILED", "", "NAS2 has not been brought up to date for " + hours + " hours.",
                    "NAS2 chưa được cập nhật trong " + hours + " giờ.", facts, RECEIVE);
        }
        return new Check("NAS2_COPY", "OK", "", "NAS2 was brought up to date by " + good.get("report_number") + ".",
                    "NAS2 đã được cập nhật bởi " + good.get("report_number") + ".", facts, RECEIVE);
    }

    private Check nas(String code, String name, BackupMonitoringSettingsService.Settings s) {
        List<Map<String, Object>> rows = jdbc.queryForList("select nas_free_bytes, nas_total_bytes, received_at, report_number from backup_reports "
                + "where kind <> 'RESTORE' and nas_total_bytes > 0 order by received_at desc limit 1");
        if (rows.isEmpty()) return space(code, name, null, null, null, s);
        Map<String, Object> r = rows.getFirst();
        return space(code, name, ((Number) r.get("nas_free_bytes")).longValue(), ((Number) r.get("nas_total_bytes")).longValue(),
                BackupReportService.instant(r.get("received_at")), s);
    }

    private Check nas2(BackupMonitoringSettingsService.Settings s) {
        Map<String, Object> latest = reports.latest("REPLICATE", false);
        if (latest == null) return space("NAS2_SPACE", "NAS2", null, null, null, s);
        JsonNode d = parse(latest.get("details_text"));
        long total = d.path("nas2TotalBytes").asLong(0);
        if (total <= 0) return space("NAS2_SPACE", "NAS2", null, null, null, s);
        return space("NAS2_SPACE", "NAS2", d.path("nas2FreeBytes").asLong(0), total, BackupReportService.instant(latest.get("received_at")), s);
    }

    private static Check space(String code, String name, Long free, Long total, String at, BackupMonitoringSettingsService.Settings s) {
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("freeBytes", free);
        facts.put("totalBytes", total);
        facts.put("measuredAt", at);
        facts.put("warningPercent", s.nasWarningPercent());
        facts.put("criticalPercent", s.nasCriticalPercent());
        if (free == null || total == null || total <= 0) {
            facts.put("usedPercent", null);
            return new Check(code, "UNKNOWN", "", "No report has said how full " + name + " is yet.",
                    "Chưa có báo cáo nào cho biết dung lượng đã dùng của " + name + ".", facts, RECEIVE);
        }
        int used = (int) Math.floor((total - free) * 100.0 / total);
        facts.put("usedPercent", used);
        if (used >= s.nasCriticalPercent()) return new Check(code, "FAILED", "", name + " is " + used + "% full.",
                    "Đã dùng " + used + "% dung lượng " + name + ".", facts, RECEIVE);
        if (used >= s.nasWarningPercent()) return new Check(code, "WARNING", "", name + " is " + used + "% full.",
                    "Đã dùng " + used + "% dung lượng " + name + ".", facts, RECEIVE);
        return new Check(code, "OK", "", name + " is " + used + "% full.",
                    "Đã dùng " + used + "% dung lượng " + name + ".", facts, RECEIVE);
    }

    private Check rehearsal(BackupMonitoringSettingsService.Settings s, ZonedDateTime now) {
        Map<String, Object> last = records.lastGoodRehearsal();
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("intervalMonths", s.rehearsalIntervalMonths());
        if (last == null) {
            facts.put("last", null);
            facts.put("dueOn", null);
            return new Check("REHEARSAL", "FAILED", "", "No approved restore rehearsal is recorded yet.",
                    "Chưa có lần diễn tập khôi phục nào được phê duyệt.", facts, RECORD);
        }
        ZonedDateTime performed = ((Timestamp) last.get("performed_at")).toInstant().atZone(DateTimeFormatUtils.ZONE);
        java.time.LocalDate due = performed.toLocalDate().plusMonths(s.rehearsalIntervalMonths());
        Map<String, Object> lastFacts = new LinkedHashMap<>();
        lastFacts.put("recordNumber", last.get("record_number"));
        lastFacts.put("performedAt", performed.toInstant().toString());
        lastFacts.put("result", last.get("result"));
        facts.put("last", lastFacts);
        facts.put("dueOn", due.toString());
        java.time.LocalDate today = now.toLocalDate();
        if (today.isAfter(due)) {
            return new Check("REHEARSAL", "FAILED", "", "The restore rehearsal was due on " + DateTimeFormatUtils.formatDate(due) + ".",
                    "Lần diễn tập khôi phục đã đến hạn vào " + DateTimeFormatUtils.formatDate(due) + ".", facts, RECORD);
        }
        if (!today.plusDays(30).isBefore(due)) {
            return new Check("REHEARSAL", "WARNING", "", "The next restore rehearsal is due on " + DateTimeFormatUtils.formatDate(due) + ".",
                    "Lần diễn tập khôi phục tiếp theo đến hạn vào " + DateTimeFormatUtils.formatDate(due) + ".", facts, RECORD);
        }
        return new Check("REHEARSAL", "OK", "", "The next restore rehearsal is due on " + DateTimeFormatUtils.formatDate(due) + ".",
                    "Lần diễn tập khôi phục tiếp theo đến hạn vào " + DateTimeFormatUtils.formatDate(due) + ".", facts, RECORD);
    }

    private static Check reportKey(BackupMonitoringSettingsService.Settings s) {
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("keySet", s.keySet());
        facts.put("allowedSources", s.allowedSources().size());
        if (!s.keySet()) return new Check("REPORT_KEY", "FAILED", "", "There is no report key: the backup server cannot send its reports.",
                    "Chưa có khoá báo cáo: máy chủ sao lưu không gửi được báo cáo.", facts, RECEIVE);
        if (s.allowedSources().isEmpty()) return new Check("REPORT_KEY", "FAILED", "", "No sender address is allowed: the backup server cannot send its reports.",
                    "Chưa có địa chỉ gửi nào được phép: máy chủ sao lưu không gửi được báo cáo.", facts, RECEIVE);
        return new Check("REPORT_KEY", "OK", "", "Reports are accepted with the key ending in " + s.keyHint() + ".",
                    "Báo cáo được nhận bằng khoá có đuôi " + s.keyHint() + ".", facts, RECEIVE);
    }

    private Map<String, Object> reportFacts(Map<String, Object> r) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("reportNumber", r.get("report_number"));
        out.put("status", r.get("status"));
        out.put("startedAt", BackupReportService.instant(r.get("started_at")));
        out.put("finishedAt", BackupReportService.instant(r.get("finished_at")));
        out.put("sizeBytes", r.get("size_bytes"));
        out.put("fileCount", r.get("file_count"));
        out.put("location", r.get("location"));
        out.put("message", r.get("message"));
        return out;
    }

    private JsonNode parse(Object text) {
        try {
            return reports.json().readTree(text == null ? "{}" : String.valueOf(text));
        } catch (Exception e) {
            return reports.json().createObjectNode();
        }
    }

    // ------------------------------------------------------------------------------------------------------------------------------ overview

    public Map<String, Object> overview() {
        ZonedDateTime now = ZonedDateTime.now(DateTimeFormatUtils.ZONE);
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> list = new ArrayList<>();
        for (Check c : checks(now)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("code", c.code());
            row.put("state", c.state());
            row.put("subject", c.subject());
            row.put("detail", c.detail());
            row.put("facts", c.facts());
            list.add(row);
        }
        out.put("checkedAt", now.toInstant().toString());
        out.put("checks", list);
        out.put("openAlerts", jdbc.queryForList("select code, subject, severity, detail, opened_at, notified_at from backup_monitoring_alerts where cleared_at is null order by opened_at desc")
                .stream().map(a -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("code", a.get("code"));
                    m.put("subject", a.get("subject"));
                    m.put("severity", a.get("severity"));
                    m.put("detail", a.get("detail"));
                    m.put("openedAt", BackupReportService.instant(a.get("opened_at")));
                    m.put("notifiedAt", BackupReportService.instant(a.get("notified_at")));
                    return m;
                }).toList());
        return out;
    }

    // -------------------------------------------------------------------------------------------------------------------------------- alerts

    @Scheduled(fixedDelayString = "${eqms.backup-monitoring.check-ms:300000}", initialDelay = 90_000)
    public void scheduled() {
        try (var lease = lockService.tryAcquire("backup-monitoring-alerts", Duration.ofMinutes(4))) {
            if (!lease.acquired()) return;
            evaluate(ZonedDateTime.now(DateTimeFormatUtils.ZONE));
        } catch (RuntimeException e) {
            log.warn("The backup checks did not run this time: {}", e.getMessage());
        }
    }

    /** One pass: opens, worsens and closes alerts, then tells the people about the alerts not told yet. Returns how many alerts were told. */
    public int evaluate(ZonedDateTime now) {
        List<Check> checks = checks(now);
        Map<String, Check> bad = new HashMap<>();
        for (Check c : checks) if ("FAILED".equals(c.state()) || "WARNING".equals(c.state())) bad.put(c.code() + "|" + c.subject(), c);
        // close what is fine again (or got better or worse: a new alert is opened below)
        for (Map<String, Object> open : jdbc.queryForList("select id, code, subject, severity from backup_monitoring_alerts where cleared_at is null")) {
            Check c = bad.get(open.get("code") + "|" + open.get("subject"));
            if (c == null || !severity(c).equals(open.get("severity"))) {
                jdbc.update("update backup_monitoring_alerts set cleared_at = now() where id = ?", open.get("id"));
            }
        }
        for (Check c : bad.values()) {
            jdbc.update("insert into backup_monitoring_alerts (code, subject, severity, detail) values (?, ?, ?, ?) on conflict do nothing",
                    c.code(), c.subject(), severity(c), cut(c.detail(), 1000));
        }
        int told = 0;
        Map<String, List<UserAccount>> audiences = new HashMap<>();
        for (Map<String, Object> alert : jdbc.queryForList("select id, code, subject, severity, detail from backup_monitoring_alerts where cleared_at is null and notified_at is null order by opened_at")) {
            Check c = bad.get(alert.get("code") + "|" + alert.get("subject"));
            String audience = c == null ? RECEIVE : c.audience();
            List<UserAccount> to = audiences.computeIfAbsent(audience, this::holders);
            UUID id = BackupReportService.uuid(alert.get("id"));
            if (!to.isEmpty()) {
                String title = titleEn(String.valueOf(alert.get("code")));
                String url = APPROVE.equals(audience) || RECORD.equals(audience) ? ACTION_RECORDS : ACTION_OVERVIEW;
                Map<String, String> variables = NotificationDispatcher.noticeVariables(title, String.valueOf(alert.get("detail")), url);
                // the Vietnamese wording of backup.alert shows titleVi and messageVi (migration V923)
                variables.put("titleVi", titleVi(String.valueOf(alert.get("code"))));
                boolean decision = "RECORD_AWAITING_DECISION".equals(String.valueOf(alert.get("code")));
                variables.put("inAppTitle", decision ? "Restore decision needed" : "Backup alert");
                variables.put("inAppTitleVi", decision ? "Chờ bạn quyết định khôi phục" : "Cảnh báo sao lưu");
                variables.put("messageVi", c == null ? variables.get("message") : DateTimeFormatUtils.normalizeText(c.detailVi()));
                try {
                    dispatcher.dispatchIndependently(OperationalNotificationEvents.BACKUP_ALERT, to, variables);
                } catch (RuntimeException e) {
                    log.warn("Backup alert {} was not told: {}", alert.get("code"), e.getMessage());
                    continue;
                }
            } else {
                log.warn("Backup alert {} has nobody to tell: no active person holds {}", alert.get("code"), audience);
            }
            // nobody to tell is kept as told, so the alert is not retried every five minutes; the overview still shows it
            jdbc.update("update backup_monitoring_alerts set notified_at = now() where id = ?", id);
            told++;
        }
        return told;
    }

    /** The check names of the screen (features/backup-monitoring/labels.ts) in the Vietnamese of the frontend catalog. */
    private static final Map<String, String> CHECK_VI = Map.of(
            "NIGHTLY_DB", "Sao lưu cơ sở dữ liệu hằng đêm", "NIGHTLY_FILES", "Sao lưu tệp hằng đêm", "WAL_ARCHIVE", "Lưu trữ WAL",
            "NAS2_COPY", "Sao chép sang NAS2", "NAS1_SPACE", "Dung lượng NAS1", "NAS2_SPACE", "Dung lượng NAS2",
            "REHEARSAL", "Diễn tập khôi phục", "REPORT_KEY", "Khoá báo cáo");

    /** The same names in English, as the Backup Overview shows them. */
    private static final Map<String, String> CHECK_EN = Map.of(
            "NIGHTLY_DB", "Nightly Database Backup", "NIGHTLY_FILES", "Nightly Files Backup", "WAL_ARCHIVE", "WAL Archive",
            "NAS2_COPY", "Copy to NAS2", "NAS1_SPACE", "NAS1 Space", "NAS2_SPACE", "NAS2 Space",
            "REHEARSAL", "Restore Rehearsal", "REPORT_KEY", "Report Key");

    static String titleEn(String code) {
        return "RECORD_AWAITING_DECISION".equals(code) ? "Restore record awaiting your decision"
                : "Backup alert: " + CHECK_EN.getOrDefault(code, code);
    }

    static String titleVi(String code) {
        return "RECORD_AWAITING_DECISION".equals(code) ? "Hồ sơ khôi phục đang chờ bạn quyết định"
                : "Cảnh báo sao lưu: " + CHECK_VI.getOrDefault(code, code);
    }

    private static String severity(Check c) {
        return "FAILED".equals(c.state()) ? "HIGH" : "MEDIUM";
    }

    /** The active people who hold a permission. */
    List<UserAccount> holders(String permission) {
        List<UserAccount> out = new ArrayList<>();
        for (UserAccount user : users.findAllByStatus(UserStatus.Active)) {
            try {
                if (permissions.getEffectivePermissionCodes(user).contains(permission)) out.add(user);
            } catch (RuntimeException e) {
                log.debug("Permissions of {} not read: {}", user.getUsername(), e.getMessage());
            }
        }
        out.sort(Comparator.comparing(u -> String.valueOf(u.getFullName()), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    private static String cut(String text, int max) {
        return text == null ? "" : text.length() > max ? text.substring(0, max) : text;
    }
}
