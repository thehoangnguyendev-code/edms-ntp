package com.eqms.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * The token of the monitoring server, sent as "Authorization: Scrape &lt;token&gt;". The scheme is not "Bearer" on purpose: it is
 * never read as a person's sign-in token.
 */
public final class MetricsScrapeToken {

    private static final String SCHEME = "Scrape ";
    /** A shorter token is refused: it would be a weak password on an address without a rate limit. */
    private static final int MINIMUM_LENGTH = 32;

    private MetricsScrapeToken() {
    }

    public static boolean matches(String authorizationHeader, String configuredToken) {
        if (configuredToken == null || configuredToken.length() < MINIMUM_LENGTH) return false;
        if (authorizationHeader == null || !authorizationHeader.startsWith(SCHEME)) return false;
        return MessageDigest.isEqual(
                authorizationHeader.substring(SCHEME.length()).getBytes(StandardCharsets.UTF_8),
                configuredToken.getBytes(StandardCharsets.UTF_8));
    }
}
