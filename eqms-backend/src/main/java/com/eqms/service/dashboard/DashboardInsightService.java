package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * The cards of the widget library that each module adds to the dashboard (DASH-INSIGHTS-2026-12-03).
 *
 * <p>A card belongs to one module and is open to a person who holds one of the permissions of the screen it summarises (the same permission the
 * menu of that screen asks for). Its figures are counted through the module's own list rules, so a card shows exactly what the person could
 * find on that screen, never more. The list of cards a person may add comes from here too, so the screen never decides it by itself.</p>
 */
@Service
public class DashboardInsightService {

    /**
     * One card: its key, the module it is listed under (the menu name), the permissions that open it (one of them is enough), how it is counted, and a
     * permission that is needed on top of those, or null.
     */
    public record Card(String key, String module, List<String> anyOf, Function<UserAccount, DashboardInsightResponse> load, String alsoRequires) {
        public Card(String key, String module, List<String> anyOf, Function<UserAccount, DashboardInsightResponse> load) {
            this(key, module, anyOf, load, null);
        }
    }

    /** A module that contributes cards. */
    public interface Source {
        List<Card> cards();
    }

    private final Map<String, Card> cards = new LinkedHashMap<>();
    private final PermissionEvaluationService permissions;

    public DashboardInsightService(List<Source> sources, PermissionEvaluationService permissions) {
        this.permissions = permissions;
        for (Source source : sources) {
            for (Card card : source.cards()) {
                if (cards.putIfAbsent(card.key(), card) != null) {
                    throw new IllegalStateException("Duplicate dashboard card " + card.key());
                }
            }
        }
    }

    /** The keys of the cards the person may add, in a stable order. */
    public List<String> available(UserAccount user) {
        List<String> keys = new ArrayList<>();
        for (Card card : cards.values()) {
            if (allowed(user, card)) keys.add(card.key());
        }
        return keys;
    }

    public DashboardInsightResponse load(UserAccount user, String key) {
        Card card = cards.get(key);
        if (card == null) {
            throw new IllegalArgumentException("DASHBOARD_CARD_UNKNOWN");
        }
        if (!allowed(user, card)) {
            throw new AccessDeniedException("Dashboard card permission required");
        }
        return card.load().apply(user);
    }

    private boolean allowed(UserAccount user, Card card) {
        return permissions.hasAnyPermission(user, card.anyOf().toArray(String[]::new))
                && (card.alsoRequires() == null || permissions.hasPermission(user, card.alsoRequires()));
    }

    /** A small builder so each card reads as what it counts. */
    public static final class Insight {
        private final String key;
        private Long value;
        private Long total;
        private Double percent;
        private Integer thresholdDays;
        private final List<DashboardInsightResponse.Item> items = new ArrayList<>();
        private List<DashboardInsightResponse.Point> series;

        private Insight(String key) {
            this.key = key;
        }

        public static Insight of(String key) {
            return new Insight(key);
        }

        public Insight value(long value) { this.value = value; return this; }
        public Insight total(Long total) { this.total = total; return this; }
        public Insight percent(Double percent) { this.percent = percent; return this; }
        public Insight thresholdDays(int days) { this.thresholdDays = days; return this; }
        public Insight bucket(String code, long count) { items.add(DashboardInsightResponse.Item.bucket(code, count)); return this; }
        public Insight item(DashboardInsightResponse.Item item) { items.add(item); return this; }
        public Insight items(List<DashboardInsightResponse.Item> more) { items.addAll(more); return this; }
        public Insight series(List<DashboardInsightResponse.Point> points) { this.series = points; return this; }

        public DashboardInsightResponse build() {
            return new DashboardInsightResponse(key, value, total, percent, thresholdDays, List.copyOf(items),
                    series == null ? List.of() : List.copyOf(series), Instant.now().toString());
        }
    }

    /** A share in percent with one decimal, or null when there is nothing to divide by. */
    public static Double percentOf(long part, long whole) {
        return whole <= 0 ? null : Math.round(part * 1000.0 / whole) / 10.0;
    }
}
