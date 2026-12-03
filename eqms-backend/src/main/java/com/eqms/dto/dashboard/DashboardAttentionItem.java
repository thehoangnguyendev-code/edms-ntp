package com.eqms.dto.dashboard;

/**
 * One line of "Needs attention" on the dashboard: a card whose figure passed its rule. {@code severity} is CRITICAL (to act on) or WARNING
 * (to watch); {@code failed} says the card could not be counted, so the screen says so instead of leaving the line out.
 */
public record DashboardAttentionItem(String key, String severity, Long count, boolean failed) {
}
