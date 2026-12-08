package com.eqms.service;

import com.eqms.entity.UserUiPreference;
import com.eqms.repository.UserUiPreferenceRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Stores each user's own interface preferences so they follow the user to any browser. The controller always passes the
 * authenticated user id, so a user can only read or write their own rows. Only the keys listed in {@link #VALIDATORS} exist,
 * each with a value shape that is checked on every write; anything else is refused rather than stored.
 */
@Service
public class UserUiPreferenceService {

    /** The notification list pinned to the side of the layout: {@code {"pinned": true|false}}. */
    public static final String NOTIFICATION_DOCK = "notification-dock";

    /** The menu entries the user starred in the sidebar: {@code {"ids": ["menu-id", ...]}}, in the order they were starred. */
    public static final String SIDEBAR_FAVORITES = "sidebar-favorites";
    public static final String DASHBOARD_LAYOUT = "dashboard-layout";
    static final int MAX_FAVORITES = 200;
    static final int MAX_FAVORITE_ID_LENGTH = 100;

    private static final Map<String, Consumer<JsonNode>> VALIDATORS = Map.of(
            NOTIFICATION_DOCK, UserUiPreferenceService::validateNotificationDock,
            SIDEBAR_FAVORITES, UserUiPreferenceService::validateSidebarFavorites,
            DASHBOARD_LAYOUT, UserUiPreferenceService::validateDashboardLayout
    );

    private final UserUiPreferenceRepository repository;
    private final ObjectMapper objectMapper;

    public UserUiPreferenceService(UserUiPreferenceRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    /** The saved value, or empty when the user never changed this preference. */
    @Transactional(readOnly = true)
    public Optional<JsonNode> find(UUID userId, String key) {
        requireKnownKey(key);
        return repository.findByUserIdAndPrefKey(userId, key).map(row -> parseStored(row.getValue()));
    }

    @Transactional
    public JsonNode save(UUID userId, String key, JsonNode value) {
        requireKnownKey(key);
        VALIDATORS.get(key).accept(value);
        UserUiPreference row = repository.findByUserIdAndPrefKey(userId, key).orElseGet(() -> {
            UserUiPreference created = new UserUiPreference();
            created.setId(UUID.randomUUID());
            created.setUserId(userId);
            created.setPrefKey(key);
            return created;
        });
        row.setValue(value.toString());
        row.setUpdatedAt(Instant.now());
        repository.save(row);
        return value;
    }

    @Transactional
    public void reset(UUID userId, String key) {
        requireKnownKey(key);
        repository.findByUserIdAndPrefKey(userId, key).ifPresent(repository::delete);
    }

    static void validateNotificationDock(JsonNode value) {
        if (value == null || !value.isObject()) {
            throw new IllegalArgumentException("The notification dock preference must be a JSON object");
        }
        value.fieldNames().forEachRemaining(field -> {
            if (!"pinned".equals(field)) {
                throw new IllegalArgumentException("Unknown notification dock setting: " + field);
            }
        });
        JsonNode pinned = value.get("pinned");
        if (pinned == null || !pinned.isBoolean()) {
            throw new IllegalArgumentException("The notification dock setting 'pinned' must be true or false");
        }
    }

    static void validateSidebarFavorites(JsonNode value) {
        if (value == null || !value.isObject()) {
            throw new IllegalArgumentException("The sidebar favourites preference must be a JSON object");
        }
        value.fieldNames().forEachRemaining(field -> {
            if (!"ids".equals(field)) {
                throw new IllegalArgumentException("Unknown sidebar favourites setting: " + field);
            }
        });
        JsonNode ids = value.get("ids");
        if (ids == null || !ids.isArray() || ids.size() > MAX_FAVORITES) {
            throw new IllegalArgumentException("The sidebar favourites 'ids' must be a list of at most " + MAX_FAVORITES + " menu ids");
        }
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (JsonNode id : ids) {
            if (!id.isTextual() || id.asText().isBlank() || id.asText().length() > MAX_FAVORITE_ID_LENGTH || !seen.add(id.asText())) {
                throw new IllegalArgumentException("Each sidebar favourite must be a distinct, non-blank menu id of at most " + MAX_FAVORITE_ID_LENGTH + " characters");
            }
        }
    }

    /** Every card a layout may mention. An id never grants access: the page draws only the cards its viewer is authorised for. */
    static final java.util.Set<String> DASHBOARD_WIDGET_IDS = java.util.Set.of("overview-my-figures", "overview-my-work", "overview-attention", "user-kpis", "admin-kpis", "audit-activity", "revision-pipeline", "effective-by-type", "documents-by-status", "system-monitoring", "pending-work", "document-activity", "workflow-pipeline", "my-documents", "admin-total-users", "admin-total-documents", "admin-revisions-in-flight", "admin-audit-events", "user-pending-actions", "user-pending-review", "user-pending-approval", "user-effective-documents", "user-pending-training", "system-uptime", "database-connections", "active-sessions", "failed-logins", "users-by-status", "compliance-queues", "system-runtime", "locked-accounts", "electronic-signatures",
        "backup-last-success", "backup-completed", "backup-failed", "backup-unverified", "backup-daily", "backup-attention", "backup-ledger", "backup-store-check", "backup-manual-copy",
        "notifications-unread", "notifications-recent", "training-my-tasks", "training-my-signatures", "reports-recent-runs", "reports-failed-runs", "audit-recent-events", "open-access-reviews", "open-audit-trail-reviews", "open-controlled-copy-discrepancies",
        "notifications-personal", "notifications-by-type", "notifications-delivery-failures", "training-my-task-list", "training-my-approval-list", "training-my-records", "training-activities-in-progress", "training-activities-overdue", "training-activities-awaiting-qa",
        // the module cards of the widget library (DashboardInsightService, DASH-INSIGHTS-2026-12-03)
        "doc-review-due", "doc-my-review-due", "doc-stuck-revisions", "doc-cycle-time", "doc-new-effective", "doc-controlled-copies", "doc-uncontrolled-copies", "doc-publishing-failures",
        "training-compliance", "training-gaps", "training-sessions-upcoming", "training-absent-makeup", "training-failed-retraining", "training-self-reading", "training-pending-approval", "training-matrix-gaps", "training-certificates-expiring",
        "report-schedules-upcoming", "report-templates-pending-approval", "report-top-types",
        "audit-by-module", "audit-reviews-open", "audit-configuration-changes",
        "security-mfa-not-enabled", "security-temporary-access-expiring", "security-sod-violations", "security-inactive-accounts", "security-no-access-profile", "security-failed-logins-daily",
        "system-storage-usage", "system-announcements-active", "system-integrations", "system-notification-queue", "system-maintenance-state",
        // the two backup cards were removed (DEC-BACKUP-2026-12-04-01); a saved layout that still names them stays valid
        "backup-restore-rehearsal", "backup-size-trend", "knowledge-share-links",
        "current-time", "month-calendar");
    /** Room for every card above once (the list of a layout never repeats an id). */
    private static final int MAX_DASHBOARD_WIDGETS = 120;
    /** A card's width in twelfths of a wide dashboard: 3, 4, 6, 8, 9 or 12 (the frontend's DASHBOARD_WIDTHS). */
    static final java.util.Set<String> DASHBOARD_WIDTHS = java.util.Set.of("quarter", "third", "half", "two-thirds", "three-quarters", "full");
    private static final int MIN_DASHBOARD_ROWS = 2;
    private static final int MAX_DASHBOARD_ROWS = 16;
    /** The dashboard grid (react-grid-layout): 12 columns; rows of 8 px, 16 px apart. */
    private static final int GRID_COLUMNS = 12;
    private static final int MAX_GRID_ROW = 100000;
    private static final int MIN_GRID_HEIGHT = 4;
    private static final int MAX_GRID_HEIGHT = 200;

    private static int wholeNumber(JsonNode value, int min, int max, String message) {
        if (value == null || !value.isInt() || value.asInt() < min || value.asInt() > max) throw new IllegalArgumentException(message);
        return value.asInt();
    }

    /** Layout preferences never grant access to a widget or its data. */
    static void validateDashboardLayout(JsonNode value) {
        if (value == null || !value.isObject()) throw new IllegalArgumentException("Dashboard layout must be an object");
        value.fieldNames().forEachRemaining(field -> {
            if (!"widgets".equals(field)) throw new IllegalArgumentException("Unknown dashboard layout setting: " + field);
        });
        JsonNode widgets = value.get("widgets");
        if (widgets == null || !widgets.isArray() || widgets.size() > MAX_DASHBOARD_WIDGETS) throw new IllegalArgumentException("Dashboard widgets must be a list of at most " + MAX_DASHBOARD_WIDGETS + " items");
        var seen = new java.util.HashSet<String>();
        for (JsonNode widget : widgets) {
            if (!widget.isObject()) throw new IllegalArgumentException("Invalid dashboard widget");
            boolean placed = widget.has("w");
            // a card has a place and size on the 12-column grid (x, y, w, h), or, in a layout saved before 2026-12-04, a width and an optional height
            java.util.Set<String> fields = placed ? java.util.Set.of("id", "visible", "x", "y", "w", "h") : java.util.Set.of("id", "visible", "width", "height");
            widget.fieldNames().forEachRemaining(field -> {
                if (!fields.contains(field)) throw new IllegalArgumentException("Unknown widget setting: " + field);
            });
            JsonNode id = widget.get("id"), visible = widget.get("visible");
            if (id == null || !id.isTextual() || !DASHBOARD_WIDGET_IDS.contains(id.asText()) || !seen.add(id.asText())) throw new IllegalArgumentException("Invalid or duplicate widget ID");
            if (visible == null || !visible.isBoolean()) throw new IllegalArgumentException("Widget visibility must be true or false");
            if (placed) {
                int w = wholeNumber(widget.get("w"), 1, GRID_COLUMNS, "Widget width must be 1 to " + GRID_COLUMNS + " columns");
                int x = wholeNumber(widget.get("x"), 0, GRID_COLUMNS - 1, "Widget column must be 0 to " + (GRID_COLUMNS - 1));
                wholeNumber(widget.get("y"), 0, MAX_GRID_ROW, "Widget row must be 0 to " + MAX_GRID_ROW);
                if (x + w > GRID_COLUMNS) throw new IllegalArgumentException("Widget does not fit in " + GRID_COLUMNS + " columns");
                JsonNode h = widget.get("h");
                if (h != null && !h.isNull()) wholeNumber(h, MIN_GRID_HEIGHT, MAX_GRID_HEIGHT, "Widget height must be " + MIN_GRID_HEIGHT + " to " + MAX_GRID_HEIGHT + " rows");
                continue;
            }
            JsonNode width = widget.get("width");
            if (width == null || !width.isTextual() || !DASHBOARD_WIDTHS.contains(width.asText())) throw new IllegalArgumentException("Invalid widget width");
            // height: rows of 80 px the card's content is tall; absent means as tall as its content
            JsonNode height = widget.get("height");
            if (height != null && !height.isNull() && (!height.isInt() || height.asInt() < MIN_DASHBOARD_ROWS || height.asInt() > MAX_DASHBOARD_ROWS)) {
                throw new IllegalArgumentException("Widget height must be a whole number of rows from " + MIN_DASHBOARD_ROWS + " to " + MAX_DASHBOARD_ROWS);
            }
        }
    }

    private static void requireKnownKey(String key) {
        if (key == null || !VALIDATORS.containsKey(key)) {
            throw new IllegalArgumentException("Unknown interface preference");
        }
    }

    private JsonNode parseStored(String json) {
        try {
            return objectMapper.readTree(json);
        } catch (Exception e) {
            // A corrupt row must not break the screen; the client then keeps its default.
            return objectMapper.createObjectNode();
        }
    }
}
