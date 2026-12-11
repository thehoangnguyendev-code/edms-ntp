package com.eqms.service.ai;

import com.fasterxml.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.net.URI;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;

/**
 * What is left on the account of the AI service and what the account has used in its billing period. Only Command Code is read, from the interface its own
 * command line tool uses (/alpha/billing and /alpha/usage); it is not documented and may change, so anything unexpected is a failure, never a zero.
 */
public record AiBalance(String status, String message, BigDecimal monthlyCredits, BigDecimal purchasedCredits, BigDecimal freeCredits,
                        Window fiveHour, Window weekly, Window monthly, Account account) {

    public static final String OK = "OK";
    public static final String NO_PROVIDER = "NO_PROVIDER";
    public static final String NOT_OFFERED = "NOT_OFFERED";
    public static final String FAILED = "FAILED";

    static final String HOST = "api.commandcode.ai";

    /** A limit of the plan: how much of it is used and when it starts again. */
    public record Window(BigDecimal used, BigDecimal cap, Instant resetAt) {}

    /** One day (UTC) of the account. */
    public record Day(LocalDate date, long tokens, long runs) {}

    /** The whole account in the billing period, every program that uses it. */
    public record Account(long totalTokens, long inputTokens, long outputTokens, long runs, Instant periodStart, Instant periodEnd, List<Day> daily) {}

    static AiBalance without(String status, String message) {
        return new AiBalance(status, message, null, null, null, null, null, null, null);
    }

    /** The exact host over HTTPS: the key is never sent anywhere else. */
    static boolean offeredBy(String baseUrl) {
        URI uri = URI.create(baseUrl);
        return "https".equalsIgnoreCase(uri.getScheme()) && HOST.equalsIgnoreCase(uri.getHost());
    }

    static AiBalance read(JsonNode body) {
        JsonNode credits = body.path("credits");
        BigDecimal monthly = number(credits.path("monthlyCredits"));
        if (monthly == null) return without(FAILED, "The service did not give the balance in the expected form");
        JsonNode windows = credits.has("windowLimits") ? credits.path("windowLimits") : body.path("windowLimits");
        return new AiBalance(OK, null, monthly, number(credits.path("purchasedCredits")), number(credits.path("freeCredits")),
                window(windows.path("fiveHour")), window(windows.path("weekly")), null, null);
    }

    /** The end of the billing period, from /alpha/billing/subscriptions; null when it does not say. */
    static Instant periodEnd(JsonNode subscription) {
        return time(subscription.path("data").path("currentPeriodEnd"));
    }

    /**
     * Adds the account of the billing period from /alpha/usage/summary. The plan's monthly credits are what is left plus what the period has used, so no
     * table of plans is kept here.
     */
    AiBalance withAccount(JsonNode summary, Instant periodEnd, List<Day> daily) {
        if (!summary.path("totalTokens").isNumber()) return this;
        Account account = new Account(summary.path("totalTokens").asLong(), summary.path("totalTokensIn").asLong(), summary.path("totalTokensOut").asLong(),
                summary.path("totalCount").asLong(), time(summary.path("periodStart")), periodEnd, daily);
        BigDecimal used = number(summary.path("totalMonthlyCredits"));
        Window month = used == null || used.add(monthlyCredits).signum() <= 0 ? null : new Window(used, used.add(monthlyCredits), periodEnd);
        return new AiBalance(status, message, monthlyCredits, purchasedCredits, freeCredits, fiveHour, weekly, month, account);
    }

    private static Window window(JsonNode node) {
        BigDecimal used = number(node.path("used"));
        BigDecimal cap = number(node.path("cap"));
        return used == null || cap == null || cap.signum() <= 0 ? null : new Window(used, cap, time(node.path("resetAt")));
    }

    private static BigDecimal number(JsonNode node) {
        if (node.isNumber()) return node.decimalValue();
        if (!node.isTextual()) return null;
        try {
            return new BigDecimal(node.asText().trim());
        } catch (NumberFormatException notANumber) {
            return null;
        }
    }

    /** Milliseconds, seconds or an ISO time. */
    private static Instant time(JsonNode node) {
        if (node.isNumber() && node.asLong() > 0) {
            long value = node.asLong();
            return value > 20_000_000_000L ? Instant.ofEpochMilli(value) : Instant.ofEpochSecond(value);
        }
        try {
            return node.isTextual() ? Instant.parse(node.asText()) : null;
        } catch (DateTimeParseException unreadable) {
            return null;
        }
    }
}
