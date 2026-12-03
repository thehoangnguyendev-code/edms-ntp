package com.eqms.dto.dashboard;

import java.util.List;

/**
 * The figures of one dashboard card of the widget library (DASH-INSIGHTS-2026-12-03). Every number is counted by the server for the person who asks,
 * within what that person may see; a card never receives rows it may not show.
 *
 * <ul>
 *   <li>{@code value}: the headline figure; {@code total} the figure it is read against (null when the card has none).</li>
 *   <li>{@code items}: a breakdown ({@code code} is a stable machine value the screen translates) or a short list of records
 *       ({@code label} is the record's own name, shown as it is).</li>
 *   <li>{@code series}: a figure per day or month, oldest first, with no gap (an empty bucket is 0).</li>
 *   <li>{@code thresholdDays}: the fixed number of days the card counts with, when it has one.</li>
 * </ul>
 */
public record DashboardInsightResponse(
        String key,
        Long value,
        Long total,
        Double percent,
        Integer thresholdDays,
        List<Item> items,
        List<Point> series,
        String generatedAt
) {
    public record Item(String code, String label, Long count, String detail, String at, String id) {
        public static Item bucket(String code, long count) {
            return new Item(code, null, count, null, null, null);
        }
    }

    public record Point(String bucket, Long count, Double average) {
    }
}
