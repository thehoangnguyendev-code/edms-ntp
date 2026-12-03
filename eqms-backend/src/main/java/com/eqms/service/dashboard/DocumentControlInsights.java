package com.eqms.service.dashboard;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.dto.dashboard.DashboardInsightResponse.Item;
import com.eqms.dto.dashboard.DashboardInsightResponse.Point;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.service.ControlledCopyService;
import com.eqms.service.DocumentAuthorizationService;
import com.eqms.service.DocumentService;
import com.eqms.service.UncontrolledCopyService;
import com.eqms.service.dashboard.DashboardInsightService.Card;
import com.eqms.service.dashboard.DashboardInsightService.Insight;
import com.eqms.util.DateTimeFormatUtils;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Document Control cards. Documents, controlled and uncontrolled copies are counted through the very list methods of their screens, so the
 * department level, the "named in the flow" rule and the view-all permissions apply unchanged. Revisions are read with the same row filter as
 * the revision list ({@link DocumentAuthorizationService#revisionListVisibilityPredicate}).
 */
@Component
public class DocumentControlInsights implements DashboardInsightService.Source {

    /** A revision is "stuck" when it has stayed in the same step this many days (fixed, owner decision 2026-12-03). */
    static final int STUCK_DAYS = 14;
    static final List<String> WAITING_STEPS = List.of("PENDING_REVIEW", "PENDING_APPROVAL", "PENDING_TRAINING", "READY_FOR_PUBLISHING");
    private static final String EFFECTIVE_DOCUMENT = "ACTIVE";
    private static final String MODULE = "Document Control";
    private static final int ROWS = 5;
    private static final DateTimeFormatter DMY = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final DocumentService documents;
    private final ControlledCopyService controlledCopies;
    private final UncontrolledCopyService uncontrolledCopies;
    private final DocumentRevisionRepository revisions;
    private final DocumentAuthorizationService authorization;
    private final CurrentUserService currentUser;
    private final JdbcTemplate jdbc;

    public DocumentControlInsights(DocumentService documents, ControlledCopyService controlledCopies, UncontrolledCopyService uncontrolledCopies,
                                   DocumentRevisionRepository revisions, DocumentAuthorizationService authorization,
                                   CurrentUserService currentUser, JdbcTemplate jdbc) {
        this.documents = documents;
        this.controlledCopies = controlledCopies;
        this.uncontrolledCopies = uncontrolledCopies;
        this.revisions = revisions;
        this.authorization = authorization;
        this.currentUser = currentUser;
        this.jdbc = jdbc;
    }

    @Override
    public List<Card> cards() {
        List<String> module = List.of("documents.module.view");
        return List.of(
                new Card("doc-review-due", MODULE, module, user -> reviewDue("doc-review-due", "all")),
                new Card("doc-my-review-due", MODULE, module, user -> reviewDue("doc-my-review-due", "owned-by-me")),
                new Card("doc-stuck-revisions", MODULE, module, this::stuckRevisions),
                new Card("doc-cycle-time", MODULE, module, this::cycleTime),
                new Card("doc-new-effective", MODULE, module, this::newEffective),
                new Card("doc-controlled-copies", MODULE, module, user -> controlledCopies()),
                new Card("doc-uncontrolled-copies", MODULE, List.of("documents.uncontrolled_copy.view", "documents.uncontrolled_copy.request"), user -> uncontrolledCopies()),
                new Card("doc-publishing-failures", MODULE, List.of("dashboard.admin.view"), user -> publishingFailures())
        );
    }

    private static LocalDate today() {
        return LocalDate.now(DateTimeFormatUtils.ZONE);
    }

    private long countDocuments(String scope, String effectiveFrom, String effectiveTo, String reviewFrom, String reviewTo) {
        return documents.listDocuments(scope, null, null, EFFECTIVE_DOCUMENT, null, null, null, null, null, null, null, null,
                null, null, effectiveFrom, effectiveTo, null, null, reviewFrom, reviewTo, null, null,
                "created", "desc", 1, 1).pagination().total();
    }

    /** Effective documents whose periodic review falls due within 90 days, and those already past it (SOP.0001 5.3.6). */
    DashboardInsightResponse reviewDue(String key, String scope) {
        LocalDate today = today();
        long overdue = countDocuments(scope, null, null, null, today.minusDays(1).toString());
        long due30 = countDocuments(scope, null, null, today.toString(), today.plusDays(30).toString());
        long due60 = countDocuments(scope, null, null, today.plusDays(31).toString(), today.plusDays(60).toString());
        long due90 = countDocuments(scope, null, null, today.plusDays(61).toString(), today.plusDays(90).toString());
        List<Item> rows = documents.listDocuments(scope, null, null, EFFECTIVE_DOCUMENT, null, null, null, null, null, null, null, null,
                        null, null, null, null, null, null, null, today.plusDays(90).toString(), null, null, "reviewDate", "asc", 1, ROWS)
                .data().stream()
                .map(document -> {
                    String due = isoOf(document.reviewDate());
                    boolean late = due != null && LocalDate.parse(due).isBefore(today);
                    return new Item(late ? "OVERDUE" : "DUE", document.documentNumber(), null, document.documentName(), due, document.id());
                })
                .toList();
        return Insight.of(key).value(overdue + due30).total(overdue + due30 + due60 + due90)
                .bucket("OVERDUE", overdue).bucket("DUE_30", due30).bucket("DUE_60", due60).bucket("DUE_90", due90)
                .items(rows).build();
    }

    /** The dd/MM/yyyy a list returns, as an ISO date the screen formats itself; null when there is none. */
    private static String isoOf(String shown) {
        if (shown == null || shown.isBlank()) return null;
        try {
            return LocalDate.parse(shown.trim().substring(0, Math.min(10, shown.trim().length())), DMY).toString();
        } catch (DateTimeParseException ex) {
            try {
                return LocalDate.parse(shown.trim().substring(0, 10)).toString();
            } catch (RuntimeException ignored) {
                return null;
            }
        }
    }

    /** The revisions the person may see in the revision list (the same row filter), restricted further by {@code extra}. */
    private Specification<DocumentRevisionRecord> visibleRevisions(UserAccount user, Specification<DocumentRevisionRecord> extra) {
        boolean all = authorization.canListAllDocuments(user);
        Specification<DocumentRevisionRecord> visible = (root, query, cb) -> {
            if (all) return cb.conjunction();
            query.distinct(true);
            return authorization.revisionListVisibilityPredicate(user, root, query, cb);
        };
        return visible.and(extra);
    }

    @Transactional(readOnly = true)
    DashboardInsightResponse stuckRevisions(UserAccount ignored) {
        UserAccount user = currentUser.requireCurrentUser();
        List<DocumentRevisionRecord> waiting = revisions.findAll(visibleRevisions(user,
                (root, query, cb) -> root.get("status").get("code").in(WAITING_STEPS)));
        Map<String, Instant> entered = enteredCurrentStep(waiting);
        Instant now = Instant.now();
        Map<String, Long> byStep = new LinkedHashMap<>();
        WAITING_STEPS.forEach(step -> byStep.put(step, 0L));
        record Stuck(DocumentRevisionRecord revision, String step, long days) {}
        List<Stuck> stuck = new ArrayList<>();
        for (DocumentRevisionRecord revision : waiting) {
            String step = revision.getStatus().getCode();
            Instant since = entered.getOrDefault(revision.getId() + "|" + step, revision.getUpdatedAt());
            long days = since == null ? 0 : Duration.between(since, now).toDays();
            if (days >= STUCK_DAYS) {
                byStep.merge(step, 1L, Long::sum);
                stuck.add(new Stuck(revision, step, days));
            }
        }
        Insight insight = Insight.of("doc-stuck-revisions").value(stuck.size()).total((long) waiting.size()).thresholdDays(STUCK_DAYS);
        byStep.forEach(insight::bucket);
        stuck.stream().sorted(Comparator.comparingLong(Stuck::days).reversed()).limit(ROWS)
                .forEach(s -> insight.item(new Item(s.step(), label(s.revision()), s.days(), s.revision().getDocumentName(),
                        null, s.revision().getId().toString())));
        return insight.build();
    }

    private static String label(DocumentRevisionRecord revision) {
        String number = revision.getDocumentNumber() == null ? "" : revision.getDocumentNumber();
        return revision.getRevisionNumber() == null ? number : number + " · " + revision.getRevisionNumber();
    }

    /** When each revision entered the step it is in: the newest history line that moved it there. Key: "revisionId|STEP". */
    private Map<String, Instant> enteredCurrentStep(List<DocumentRevisionRecord> waiting) {
        Map<String, Instant> out = new HashMap<>();
        List<UUID> ids = waiting.stream().map(DocumentRevisionRecord::getId).toList();
        for (int from = 0; from < ids.size(); from += 500) {
            List<UUID> chunk = ids.subList(from, Math.min(ids.size(), from + 500));
            String marks = chunk.stream().map(id -> "?").collect(Collectors.joining(","));
            jdbc.query("select revision_id, to_status, max(created_at) as at from revision_workflow_history where revision_id in (" + marks + ") group by revision_id, to_status",
                    rs -> {
                        java.sql.Timestamp at = rs.getTimestamp("at");
                        if (at != null) out.put(rs.getObject("revision_id", UUID.class) + "|" + rs.getString("to_status"), at.toInstant());
                    }, chunk.toArray());
        }
        return out;
    }

    /** Days from opening a revision to its effective date, per month of the effective date, for the last six months. */
    @Transactional(readOnly = true)
    DashboardInsightResponse cycleTime(UserAccount ignored) {
        UserAccount user = currentUser.requireCurrentUser();
        YearMonth thisMonth = YearMonth.from(today());
        LocalDate from = thisMonth.minusMonths(5).atDay(1);
        LocalDate to = today();
        List<DocumentRevisionRecord> done = revisions.findAll(visibleRevisions(user, (root, query, cb) -> {
            Predicate dated = cb.between(root.get("effectiveDate"), from, to);
            return cb.and(dated, root.get("status").get("code").in(Set.of("EFFECTIVE", "OBSOLETED")));
        }));
        Map<YearMonth, List<Long>> perMonth = new LinkedHashMap<>();
        for (int i = 5; i >= 0; i--) perMonth.put(thisMonth.minusMonths(i), new ArrayList<>());
        List<Long> all = new ArrayList<>();
        for (DocumentRevisionRecord revision : done) {
            if (revision.getCreatedAt() == null || revision.getEffectiveDate() == null) continue;
            long days = ChronoUnit.DAYS.between(revision.getCreatedAt().atZone(DateTimeFormatUtils.ZONE).toLocalDate(), revision.getEffectiveDate());
            // a revision brought in from the old system was recorded after it became effective: it says nothing about the time it took
            if (days < 0) continue;
            perMonth.get(YearMonth.from(revision.getEffectiveDate())).add(days);
            all.add(days);
        }
        List<Point> series = perMonth.entrySet().stream()
                .map(entry -> new Point(entry.getKey().toString(), (long) entry.getValue().size(), average(entry.getValue())))
                .toList();
        Double overall = average(all);
        return Insight.of("doc-cycle-time").value(overall == null ? 0 : Math.round(overall)).total((long) all.size()).series(series).build();
    }

    private static Double average(List<Long> values) {
        return values.isEmpty() ? null : Math.round(values.stream().mapToLong(Long::longValue).average().orElse(0) * 10) / 10.0;
    }

    /** Documents that became effective in the last 30 days, and revisions whose effective date is still ahead. */
    @Transactional(readOnly = true)
    DashboardInsightResponse newEffective(UserAccount ignored) {
        UserAccount user = currentUser.requireCurrentUser();
        LocalDate today = today();
        long recent = countDocuments("all", today.minusDays(29).toString(), today.toString(), null, null);
        long upcoming = revisions.count(visibleRevisions(user, (root, query, cb) -> cb.and(
                cb.greaterThan(root.get("effectiveDate"), today),
                cb.not(root.get("status").get("code").in(Set.of("DRAFT", "CLOSED_CANCELLED", "OBSOLETED"))))));
        List<Item> rows = documents.listDocuments("all", null, null, EFFECTIVE_DOCUMENT, null, null, null, null, null, null, null, null,
                        null, null, today.minusDays(29).toString(), today.toString(), null, null, null, null, null, null, "effectiveDate", "desc", 1, ROWS)
                .data().stream()
                .map(document -> new Item("EFFECTIVE", document.documentNumber(), null, document.documentName(), isoOf(document.effectiveDate()), document.id()))
                .toList();
        return Insight.of("doc-new-effective").value(recent).total(upcoming).thresholdDays(30).items(rows).build();
    }

    /** Copies in use, those whose expiry date falls within 30 days, and those waiting to be handed out -- through the Controlled Copy list itself. */
    DashboardInsightResponse controlledCopies() {
        LocalDate today = today();
        long distributed = countControlled("DISTRIBUTED", null, null);
        long expiring = countControlled("DISTRIBUTED", today.toString(), today.plusDays(30).toString());
        long ready = countControlled("READY_FOR_DISTRIBUTION", null, null);
        return Insight.of("doc-controlled-copies").value(distributed).thresholdDays(30)
                .bucket("DISTRIBUTED", distributed).bucket("EXPIRING_30", expiring).bucket("READY_FOR_DISTRIBUTION", ready).build();
    }

    private long countControlled(String status, String expiryFrom, String expiryTo) {
        return controlledCopies.list(1, 1, null, status, null, null, null, null, null, null, expiryFrom, expiryTo, null, null, null, "created", "desc")
                .pagination().total();
    }

    /** Uncontrolled copies handed out per month, the last six months -- through the Uncontrolled Copy list itself. */
    DashboardInsightResponse uncontrolledCopies() {
        YearMonth thisMonth = YearMonth.from(today());
        List<Point> series = new ArrayList<>();
        long sum = 0;
        for (int i = 5; i >= 0; i--) {
            YearMonth month = thisMonth.minusMonths(i);
            long count = uncontrolledCopies.list(1, 1, null, "DISTRIBUTED", null, null, null, null, null,
                    month.atDay(1).toString(), month.atEndOfMonth().toString(), "created", "desc").pagination().total();
            series.add(new Point(month.toString(), count, null));
            sum += count;
        }
        return Insight.of("doc-uncontrolled-copies").value(series.getLast().count()).total(sum).series(series).build();
    }

    /** Publishing jobs that failed in the last 30 days (a technical fault to look into; administrators only). */
    DashboardInsightResponse publishingFailures() {
        long failed = count("select count(*) from publishing_workspace_jobs where status = 'FAILED' and created_at >= now() - interval '30 days'");
        long all = count("select count(*) from publishing_workspace_jobs where created_at >= now() - interval '30 days'");
        List<Item> rows = jdbc.query("select j.id, r.document_number, r.revision_number, j.error_message, coalesce(j.completed_at, j.created_at) as at "
                        + "from publishing_workspace_jobs j left join document_revisions r on r.id = j.revision_id "
                        + "where j.status = 'FAILED' and j.created_at >= now() - interval '30 days' order by j.created_at desc limit " + ROWS,
                (rs, n) -> new Item("FAILED",
                        rs.getString("document_number") == null ? null : rs.getString("document_number") + (rs.getString("revision_number") == null ? "" : " · " + rs.getString("revision_number")),
                        null, rs.getString("error_message"), rs.getTimestamp("at").toInstant().toString(), rs.getString("id")));
        return Insight.of("doc-publishing-failures").value(failed).total(all).thresholdDays(30).items(rows).build();
    }

    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

}
