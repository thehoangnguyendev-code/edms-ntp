package com.eqms.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** What every pooled connection is set to: the time of the site (DEF-TZ-2026-12-02-01) and no JIT compiling (PERF-JIT-2026-12-08). */
@SpringBootTest
class DatabaseConnectionSettingsTest {

    @Autowired private JdbcTemplate jdbc;

    @Test
    void aPooledConnectionWorksInSiteTimeWithoutJit() {
        assertEquals("off", jdbc.queryForObject("show jit", String.class));
        assertEquals("Asia/Ho_Chi_Minh", jdbc.queryForObject("show timezone", String.class));
    }
}
