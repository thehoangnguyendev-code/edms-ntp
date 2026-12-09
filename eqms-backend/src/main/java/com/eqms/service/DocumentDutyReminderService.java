package com.eqms.service;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.report.ReportTypeService;
import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * DC-DUTY-REMINDERS-2026-12-01: the recurring duties of Document Control that SOP.0001 gives to the Document Control Officers (DCO) are told to them by e-mail and in the application
 * on an interval the Admin sets in Document Properties, in months or in days (for example every 4 months or every 60 days):
 * <ul>
 *   <li>REVIEW_PLAN (5.3.6, APD.0001): the documents whose periodic review falls in the coming months, to prepare the review plan;</li>
 *   <li>EFFECTIVE_LIST (5.3.3): the list of Effective documents is exported from Reports once a year;</li>
 *   <li>CONTROLLED_COPY_LIST (5.3.4): the list of all controlled copies is exported from Reports every month.</li>
 * </ul>
 * The people told are the active holders of the Document Control workspace permission ({@code documents.workspace.operate}); for the two lists also those who may use the report type. A due day is
 * claimed in {@code document_duty_state} before the notice goes, so two servers or two passes never tell it twice; a server that was down catches up on the next pass. The system never sends a
 * notice for a duty the Admin switched off, and a review plan with nothing in it is not sent.
 */
@Service
public class DocumentDutyReminderService {
    private static final Logger log = LoggerFactory.getLogger(DocumentDutyReminderService.class);
    static final int MAX_LISTED = 12;

    public enum Duty {
        REVIEW_PLAN(OperationalNotificationEvents.REVIEW_PLAN_DUE, "DOCUMENT_STATUS", 3, "MONTHS"),
        EFFECTIVE_LIST(OperationalNotificationEvents.EFFECTIVE_LIST_DUE, "DOCUMENT_STATUS", 12, "MONTHS"),
        CONTROLLED_COPY_LIST(OperationalNotificationEvents.CONTROLLED_COPY_LIST_DUE, "CONTROLLED_COPIES", 1, "MONTHS");

        final String event;
        final String reportType;
        final int defaultValue;
        final String defaultUnit;

        Duty(String event, String reportType, int defaultValue, String defaultUnit) {
            this.event = event;
            this.reportType = reportType;
            this.defaultValue = defaultValue;
            this.defaultUnit = defaultUnit;
        }
    }

    /** What the Admin set for a duty ({@code lookaheadMonths} is used by the review plan only). */
    public record Setting(boolean enabled, int value, String unit, int lookaheadMonths) {
        LocalDate after(LocalDate base) {
            return "DAYS".equals(unit) ? base.plusDays(value) : base.plusMonths(value);
        }
    }

    private final JdbcTemplate jdbc;
    private final UserAccountRepository users;
    private final NotificationDispatcher dispatcher;
    private final DistributedSchedulerLockService lockService;
    private final SystemConfigurationService configuration;
    private final DocumentAuthorizationService documentAuthorization;
    private final ReportTypeService reportTypes;

    public DocumentDutyReminderService(JdbcTemplate jdbc, UserAccountRepository users, NotificationDispatcher dispatcher, DistributedSchedulerLockService lockService,
                                       SystemConfigurationService configuration, DocumentAuthorizationService documentAuthorization, ReportTypeService reportTypes) {
        this.jdbc = jdbc;
        this.users = users;
        this.dispatcher = dispatcher;
        this.lockService = lockService;
        this.configuration = configuration;
        this.documentAuthorization = documentAuthorization;
        this.reportTypes = reportTypes;
    }

    /** Every hour at :20: a pass that finds nothing due does nothing, so a server that was down catches up. */
    @Scheduled(cron = "${eqms.document-duty-reminders.cron:0 20 * * * *}", zone = "Asia/Ho_Chi_Minh")
    public void remind() {
        try (var lease = lockService.tryAcquire("document-duty-reminders", Duration.ofMinutes(10))) {
            if (!lease.acquired()) return;
            run(LocalDate.now(DateTimeFormatUtils.ZONE));
        } catch (Exception failure) {
            log.warn("The Document Control duty reminders were not sent this time: {}", failure.getMessage());
        }
    }

    /** One pass for the given day; returns how many notices were sent (one for each duty that was due). */
    public int run(LocalDate today) {
        int sent = 0;
        for (Duty duty : Duty.values()) {
            try {
                if (runOne(duty, today)) sent++;
            } catch (RuntimeException failure) {
                log.warn("The duty reminder {} could not be sent: {}", duty, failure.getMessage());
            }
        }
        return sent;
    }

    private boolean runOne(Duty duty, LocalDate today) {
        Setting setting = setting(duty);
        // counting starts the first day the system sees the duty, so that nothing is sent on the day the feature is deployed
        jdbc.update("insert into document_duty_state(duty_code, anchor_on) values (?, ?) on conflict do nothing", duty.name(), java.sql.Date.valueOf(today));
        if (!setting.enabled()) return false;
        Map<String, Object> state = jdbc.queryForMap("select anchor_on, last_sent_on from document_duty_state where duty_code = ?", duty.name());
        LocalDate last = state.get("last_sent_on") == null ? null : ((java.sql.Date) state.get("last_sent_on")).toLocalDate();
        LocalDate base = last != null ? last : ((java.sql.Date) state.get("anchor_on")).toLocalDate();
        if (setting.after(base).isAfter(today)) return false;
        // claim the day: only one server wins
        int claimed = last == null
                ? jdbc.update("update document_duty_state set last_sent_on = ?, updated_at = now() where duty_code = ? and last_sent_on is null", java.sql.Date.valueOf(today), duty.name())
                : jdbc.update("update document_duty_state set last_sent_on = ?, updated_at = now() where duty_code = ? and last_sent_on = ?", java.sql.Date.valueOf(today), duty.name(), java.sql.Date.valueOf(last));
        if (claimed != 1) return false;
        Notice notice = notice(duty, setting, today);
        if (notice == null) {
            jdbc.update("update document_duty_state set last_count = 0 where duty_code = ?", duty.name());
            return false;
        }
        List<UserAccount> to = recipients(duty);
        jdbc.update("update document_duty_state set last_count = ? where duty_code = ?", notice.count(), duty.name());
        if (to.isEmpty()) {
            log.warn("The duty reminder {} was due but nobody holds the permission to receive it", duty);
            return false;
        }
        Map<String, String> variables = NotificationDispatcher.noticeVariables(notice.title(), notice.message(), "/report/templates");
        variables.put("titleVi", notice.titleVi());
        variables.put("messageVi", notice.messageVi());
        dispatcher.dispatchIndependently(duty.event, to, variables);
        return true;
    }

    /** The notice in English and in Vietnamese: the Vietnamese wording of the event shows titleVi and messageVi. */
    record Notice(String title, String message, int count, String titleVi, String messageVi) {
    }

    /** The text of the notice, or null when there is nothing to tell (a review plan with no document in it). */
    Notice notice(Duty duty, Setting setting, LocalDate today) {
        switch (duty) {
            case REVIEW_PLAN -> {
                LocalDate until = today.plusMonths(setting.lookaheadMonths());
                List<Map<String, Object>> rows = jdbc.queryForList("""
                        select document_number, document_name, review_date from documents
                         where status_code = 'ACTIVE' and not is_template and review_date is not null and review_date <= ?
                         order by review_date, document_number limit 500
                        """, java.sql.Date.valueOf(until));
                if (rows.isEmpty()) return null;
                long overdue = rows.stream().filter(r -> ((java.sql.Date) r.get("review_date")).toLocalDate().isBefore(today)).count();
                StringBuilder list = new StringBuilder();
                for (int i = 0; i < Math.min(rows.size(), MAX_LISTED); i++) {
                    Map<String, Object> r = rows.get(i);
                    list.append(i == 0 ? "" : "; ").append(r.get("document_number")).append(" (").append(DateTimeFormatUtils.formatDate(((java.sql.Date) r.get("review_date")).toLocalDate())).append(")");
                }
                if (rows.size() > MAX_LISTED) list.append("; +").append(rows.size() - MAX_LISTED);
                String until1 = DateTimeFormatUtils.formatDate(until);
                return new Notice("Document review plan: " + rows.size() + " document(s) to review",
                        rows.size() + " Effective document(s) reach their periodic review date by " + until1
                                + (overdue > 0 ? " (" + overdue + " already overdue)" : "") + ": " + list
                                + ". Open Reports, run the Document Register with Next Periodic Review up to " + until1 + " and give the review plan (APD.0001) to the Authors (SOP.0001 5.3.6).",
                        rows.size(),
                        "Kế hoạch rà soát tài liệu: " + rows.size() + " tài liệu cần rà soát",
                        rows.size() + " tài liệu Effective đến hạn rà soát định kỳ trước " + until1
                                + (overdue > 0 ? " (" + overdue + " tài liệu đã quá hạn)" : "") + ": " + list
                                + ". Mở Báo cáo, chạy Document Register với Ngày rà soát định kỳ tiếp theo đến " + until1 + " và gửi kế hoạch rà soát (APD.0001) cho các tác giả (SOP.0001 5.3.6).");
            }
            case EFFECTIVE_LIST -> {
                Integer count = jdbc.queryForObject("select count(*) from documents where status_code = 'ACTIVE' and not is_template", Integer.class);
                int n = count == null ? 0 : count;
                return new Notice("Export the list of Effective documents",
                        "It is time to export the list of Effective documents (" + n + " now): open Reports, run the Document Register filtered on the status Effective, with the document name, number, revision, status, author, co-authors, effective date and valid-until date, and keep the file (SOP.0001 5.3.3).",
                        n,
                        "Xuất danh sách tài liệu Effective",
                        "Đã đến kỳ xuất danh sách tài liệu Effective (hiện có " + n + " tài liệu): mở Báo cáo, chạy Document Register lọc trạng thái Effective với các cột tên tài liệu, mã, phiên bản, trạng thái, tác giả, đồng tác giả, ngày hiệu lực, ngày hết hiệu lực và lưu file (SOP.0001 5.3.3).");
            }
            case CONTROLLED_COPY_LIST -> {
                Integer count = jdbc.queryForObject("select count(*) from controlled_copies", Integer.class);
                int n = count == null ? 0 : count;
                return new Notice("Export the list of all Controlled Copies",
                        "It is time to export the list of all Controlled Copies (" + n + " registered): open Reports, run the Controlled Copies report and keep the file (SOP.0001 5.3.4).",
                        n,
                        "Xuất danh sách toàn bộ bản sao có kiểm soát",
                        "Đã đến kỳ xuất danh sách toàn bộ bản sao có kiểm soát (đã đăng ký " + n + " bản): mở Báo cáo, chạy báo cáo Controlled Copies và lưu file (SOP.0001 5.3.4).");
            }
            default -> throw new IllegalStateException();
        }
    }

    // ------------------------------------------------------------------------------------------------------------------------------ settings

    /** The setting of a duty as saved in Document Properties (the default when the Admin never changed it). */
    public Setting setting(Duty duty) {
        JsonNode node = null;
        try {
            JsonNode documents = configuration.requireConfiguration().getDocumentsConfig();
            JsonNode all = documents == null ? null : documents.get("documentDutyReminders");
            node = all == null ? null : all.get(duty.name());
        } catch (RuntimeException failure) {
            // the default below
        }
        return read(duty, node);
    }

    static Setting read(Duty duty, JsonNode node) {
        if (node == null || !node.isObject()) return new Setting(true, duty.defaultValue, duty.defaultUnit, 3);
        String unit = "DAYS".equals(node.path("unit").asText()) ? "DAYS" : "MONTHS";
        int max = "DAYS".equals(unit) ? 3660 : 120;
        int value = node.path("value").asInt(duty.defaultValue);
        if (value < 1 || value > max) value = duty.defaultValue;
        int lookahead = node.path("lookaheadMonths").asInt(3);
        if (lookahead < 1 || lookahead > 24) lookahead = 3;
        return new Setting(!node.has("enabled") || node.path("enabled").asBoolean(true), value, unit, lookahead);
    }

    /** Refuses a value the screen cannot produce (a direct call); the whole object is optional. */
    public static void requireValid(JsonNode all) {
        if (all == null || all.isNull()) return;
        if (!all.isObject()) throw new IllegalArgumentException("Document duty reminders must be an object");
        all.fieldNames().forEachRemaining(code -> {
            try {
                Duty.valueOf(code);
            } catch (IllegalArgumentException unknown) {
                throw new IllegalArgumentException("Unknown document duty reminder: " + code);
            }
        });
        for (Duty duty : Duty.values()) {
            JsonNode node = all.get(duty.name());
            if (node == null || node.isNull()) continue;
            if (!node.isObject()) throw new IllegalArgumentException("Document duty reminder " + duty + " must be an object");
            if (node.has("enabled") && !node.get("enabled").isBoolean()) throw new IllegalArgumentException("Document duty reminder " + duty + ": enabled must be true or false");
            String unit = node.path("unit").asText("MONTHS");
            if (!"MONTHS".equals(unit) && !"DAYS".equals(unit)) throw new IllegalArgumentException("Document duty reminder " + duty + ": the unit must be MONTHS or DAYS");
            int max = "DAYS".equals(unit) ? 3660 : 120;
            if (!node.path("value").canConvertToInt() || node.path("value").asInt() < 1 || node.path("value").asInt() > max) {
                throw new IllegalArgumentException("Document duty reminder " + duty + ": the interval must be between 1 and " + max + " " + unit.toLowerCase(java.util.Locale.ROOT));
            }
            if (node.has("lookaheadMonths") && (!node.get("lookaheadMonths").canConvertToInt() || node.get("lookaheadMonths").asInt() < 1 || node.get("lookaheadMonths").asInt() > 24)) {
                throw new IllegalArgumentException("Document duty reminder " + duty + ": the months ahead must be between 1 and 24");
            }
        }
    }

    // ------------------------------------------------------------------------------------------------------------------------------ recipients

    /** The active people told about a duty: the Document Control workspace permission, and for a list also the right to use its report type. */
    public List<UserAccount> recipients(Duty duty) {
        List<UserAccount> out = new ArrayList<>();
        for (UserAccount user : users.findAll()) {
            if (user.getStatus() != UserStatus.Active || !documentAuthorization.canManageDocumentWorkspace(user)) continue;
            if (!reportTypes.mayUse(user, duty.reportType)) continue;
            out.add(user);
        }
        out.sort(java.util.Comparator.comparing(u -> String.valueOf(u.getFullName()), String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    /** What the Document Properties screen shows the Admin: the saved setting of each duty, when it was last told and is next due, and who receives it. */
    public Map<String, Object> overview() {
        LocalDate today = LocalDate.now(DateTimeFormatUtils.ZONE);
        List<Map<String, Object>> duties = new ArrayList<>();
        for (Duty duty : Duty.values()) {
            Setting setting = setting(duty);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("code", duty.name());
            row.put("enabled", setting.enabled());
            row.put("value", setting.value());
            row.put("unit", setting.unit());
            row.put("lookaheadMonths", setting.lookaheadMonths());
            List<Map<String, Object>> state = jdbc.queryForList("select anchor_on, last_sent_on from document_duty_state where duty_code = ?", duty.name());
            LocalDate last = null;
            LocalDate base = today;
            if (!state.isEmpty()) {
                last = state.get(0).get("last_sent_on") == null ? null : ((java.sql.Date) state.get(0).get("last_sent_on")).toLocalDate();
                base = last != null ? last : ((java.sql.Date) state.get(0).get("anchor_on")).toLocalDate();
            }
            row.put("lastSentOn", last == null ? null : last.toString());
            LocalDate next = setting.after(base);
            row.put("nextDueOn", setting.enabled() ? (next.isBefore(today) ? today : next).toString() : null);
            List<Map<String, Object>> people = new ArrayList<>();
            for (UserAccount user : recipients(duty)) {
                Map<String, Object> person = new LinkedHashMap<>();
                person.put("fullName", user.getFullName());
                person.put("department", user.getDepartment());
                person.put("employeeCode", user.getEmployeeCode());
                people.add(person);
            }
            row.put("recipients", people);
            duties.add(row);
        }
        return Map.of("duties", duties);
    }
}
