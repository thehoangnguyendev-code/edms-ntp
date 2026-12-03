package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardAttentionItem;
import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.entity.UserAccount;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.ToLongFunction;

/**
 * "Needs attention" of the dashboard (DEC-DASH-2026-12-03-02): the cards of the library whose figure is above zero, sorted by how urgent they are.
 * A rule reads a card the person may open, through the same permission check as the card itself, so this list never shows more than the cards would.
 */
@Service
public class DashboardAttentionService {

    private static final Logger log = LoggerFactory.getLogger(DashboardAttentionService.class);
    static final String CRITICAL = "CRITICAL";
    static final String WARNING = "WARNING";

    /** A card, the figure of it that matters, and how urgent a figure above zero is. Order: most urgent first, as the screen lists them. */
    record Rule(String key, String severity, ToLongFunction<DashboardInsightResponse> count) {
    }

    static final List<Rule> RULES = List.of(
            new Rule("doc-review-due", CRITICAL, d -> bucket(d, "OVERDUE")),
            new Rule("training-self-reading", CRITICAL, d -> bucket(d, "OVERDUE")),
            new Rule("doc-publishing-failures", CRITICAL, DashboardAttentionService::value),
            new Rule("system-notification-queue", CRITICAL, d -> bucket(d, "EMAIL_FAILED")),
            new Rule("system-integrations", CRITICAL, DashboardAttentionService::value),
            new Rule("training-certificates-expiring", CRITICAL, d -> bucket(d, "EXPIRED")),
            new Rule("security-sod-violations", WARNING, DashboardAttentionService::value),
            new Rule("doc-stuck-revisions", WARNING, DashboardAttentionService::value),
            new Rule("backup-restore-rehearsal", WARNING, d -> bucket(d, "FAILED")),
            new Rule("training-absent-makeup", WARNING, DashboardAttentionService::value),
            new Rule("training-failed-retraining", WARNING, DashboardAttentionService::value),
            new Rule("security-temporary-access-expiring", WARNING, DashboardAttentionService::value)
    );

    /** The cards that feed the list, for the catalogue test. */
    public static List<String> ruleKeys() {
        return RULES.stream().map(Rule::key).toList();
    }

    private final DashboardInsightService insights;

    public DashboardAttentionService(DashboardInsightService insights) {
        this.insights = insights;
    }

    public List<DashboardAttentionItem> attention(UserAccount user) {
        Set<String> open = new HashSet<>(insights.available(user));
        List<DashboardAttentionItem> items = new ArrayList<>();
        for (Rule rule : RULES) {
            if (!open.contains(rule.key())) continue;
            try {
                long count = rule.count().applyAsLong(insights.load(user, rule.key()));
                if (count > 0) items.add(new DashboardAttentionItem(rule.key(), rule.severity(), count, false));
            } catch (RuntimeException e) {
                // one card that cannot be counted must not hide the others, and must not read as "nothing to see"
                log.warn("Dashboard attention: card {} could not be counted", rule.key(), e);
                items.add(new DashboardAttentionItem(rule.key(), rule.severity(), null, true));
            }
        }
        return items;
    }

    static long value(DashboardInsightResponse d) {
        return d.value() == null ? 0 : d.value();
    }

    /** The count of a bucket (an item without label, record or time), 0 when the card has no such bucket. */
    static long bucket(DashboardInsightResponse d, String code) {
        return d.items().stream()
                .filter(item -> code.equals(item.code()) && item.label() == null && item.id() == null && item.at() == null)
                .map(DashboardInsightResponse.Item::count)
                .filter(java.util.Objects::nonNull)
                .findFirst().orElse(0L);
    }
}
