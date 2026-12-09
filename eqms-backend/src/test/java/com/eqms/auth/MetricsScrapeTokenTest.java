package com.eqms.auth;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class MetricsScrapeTokenTest {

    private static final String TOKEN = "0123456789abcdef0123456789abcdef";

    @Test
    void acceptsOnlyTheExactTokenWithItsOwnScheme() {
        assertThat(MetricsScrapeToken.matches("Scrape " + TOKEN, TOKEN)).isTrue();
        assertThat(MetricsScrapeToken.matches(null, TOKEN)).isFalse();
        assertThat(MetricsScrapeToken.matches("Bearer " + TOKEN, TOKEN)).isFalse();
        assertThat(MetricsScrapeToken.matches("Scrape " + TOKEN + "x", TOKEN)).isFalse();
        assertThat(MetricsScrapeToken.matches("Scrape " + TOKEN.substring(1), TOKEN)).isFalse();
    }

    @Test
    void staysClosedWithoutAStrongToken() {
        assertThat(MetricsScrapeToken.matches("Scrape ", "")).isFalse();
        assertThat(MetricsScrapeToken.matches("Scrape ", null)).isFalse();
        assertThat(MetricsScrapeToken.matches("Scrape short", "short")).isFalse();
    }
}
